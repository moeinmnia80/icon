// Figma REST helpers (zero dependencies, Node >= 18). Pure functions are unit-tested; the client takes an injectable fetch.
import { slugify, PAGE_TO_STYLE } from './naming.mjs';

const API = 'https://api.figma.com/v1';
const MAX_ICON_BOX = 48; // px — anything bigger is a layout frame, not an icon
const GENERIC_NAMES = /^(component|styles?|frame|group|rectangle)(\s*\d*)?$/i;

export const styleOfPage = (pageName) => PAGE_TO_STYLE[String(pageName).trim().toLowerCase()] ?? null;

/**
 * Walk one page's document and return every icon component.
 * Category = name of the top-level frame the component lives in.
 */
export function collectComponents(pageDoc, style) {
  const found = [];
  const warnings = [];
  (pageDoc.children ?? []).forEach((frame, frameIndex) => {
    const visit = (node) => {
      if (node.type === 'COMPONENT') {
        const box = node.absoluteBoundingBox ?? { x: 0, y: 0, width: 24, height: 24 };
        const m = /^vuesax\/([^/]+)\//i.exec(node.name);
        if (box.width > MAX_ICON_BOX || box.height > MAX_ICON_BOX) return;
        if (!m && GENERIC_NAMES.test(node.name)) return;
        if (m && styleOfPage(m[1]) && styleOfPage(m[1]) !== style) {
          warnings.push(`skipped "${node.name}" on the ${style} page (labelled ${m[1]})`);
          return;
        }
        const base = slugify(node.name);
        if (!base) return;
        found.push({
          id: node.id,
          figmaName: node.name,
          base,
          category: frame.name,
          frameIndex,
          x: box.x,
          y: box.y,
        });
        return; // never descend into a component
      }
      node.children?.forEach(visit);
    };
    if (frame.type === 'COMPONENT') visit(frame);
    else frame.children?.forEach(visit);
  });
  return { found, warnings };
}

/**
 * Give every icon a unique slug inside one style.
 * - byte-identical artwork under the same name is collapsed (the file contains true duplicates)
 * - genuinely different artwork sharing a name gets -2, -3 … in reading order (frame, y, x)
 * `svgOf(item)` must return the exported SVG text.
 */
export function assignSlugs(items, svgOf) {
  const groups = new Map();
  for (const it of items) (groups.get(it.base) ?? groups.set(it.base, []).get(it.base)).push(it);

  const out = [];
  const collapsed = [];
  const renamed = [];
  const squash = (s) => s.replace(/\s+/g, ' ').trim();

  for (const [base, group] of groups) {
    group.sort((a, b) => a.frameIndex - b.frameIndex || a.y - b.y || a.x - b.x);
    const distinct = [];
    const seen = new Set();
    for (const it of group) {
      const key = squash(svgOf(it));
      if (seen.has(key)) collapsed.push(it.figmaName);
      else {
        seen.add(key);
        distinct.push(it);
      }
    }
    distinct.forEach((it, i) => {
      const slug = i === 0 ? base : `${base}-${i + 1}`;
      if (i > 0) renamed.push(`${base} -> ${slug}`);
      out.push({ ...it, slug });
    });
  }
  return { items: out, collapsed, renamed };
}

// ------------------------------------------------------------------ HTTP client

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createClient({ token, fetchImpl = globalThis.fetch, log = () => {}, maxRetries = 6 }) {
  async function request(url, { json = true } = {}) {
    for (let attempt = 0; ; attempt++) {
      let res;
      try {
        res = await fetchImpl(url, {
          headers: url.startsWith(API) ? { 'X-Figma-Token': token } : {},
          signal: AbortSignal.timeout(180_000),
        });
        // the body is read INSIDE the try: undici throws "terminated" while streaming a big response
        if (res.ok) return json ? await res.json() : await res.text();
      } catch (e) {
        const why = e?.cause?.code ?? e?.name ?? 'network error';
        if (attempt >= maxRetries) throw new Error(`${e.message} (${why}) for ${url.slice(0, 120)} — check your connection / VPN and re-run, finished files are cached.`);
        const wait = Math.min(2 ** attempt * 1000, 30000);
        log(`  ${e.message} (${why}) — retrying in ${Math.round(wait / 1000)}s [${attempt + 1}/${maxRetries}]`);
        await sleep(wait);
        continue;
      }
      if (res.status === 403) throw new Error('Figma said 403 — token is invalid/expired or lacks the "File content: Read" scope.');
      if (res.status === 404) throw new Error('Figma said 404 — wrong file key, or the token can’t see this file (open it once in your account / "Duplicate to drafts").');
      const retryable = res.status === 429 || res.status >= 500;
      if (!retryable || attempt >= maxRetries) throw new Error(`HTTP ${res.status} for ${url.slice(0, 120)}`);
      const retryAfter = Number(res.headers?.get?.('retry-after'));
      // A multi-day Retry-After means the monthly quota of a Starter / View-Collab seat is used up (Tier 1 = ~6 requests per month).
      // Waiting would look like a hang, so stop and explain.
      if (res.status === 429 && retryAfter > 300) {
        const h = (n) => res.headers?.get?.(n) ?? 'unknown';
        const days = (retryAfter / 86400).toFixed(1);
        throw new Error(
          `Figma rate limit: Retry-After is ${retryAfter}s (~${days} days). plan-tier=${h('x-figma-plan-tier')}, limit-type=${h('x-figma-rate-limit-type')}.\n` +
            '  Tier-1 endpoints (file / nodes / images) allow only ~6 requests per MONTH for files in a Starter plan or with a View/Collab seat.\n' +
            '  Re-running will not help. Use a file inside a paid plan with a Full/Dev seat, or import SVGs without the REST API.',
        );
      }
      const wait = retryAfter * 1000 || Math.min(2 ** attempt * 1000, 30000);
      log(`  ${res.status} — retrying in ${Math.round(wait / 1000)}s`);
      await sleep(wait);
    }
  }
  return {
    getFileMeta: (key) => request(`${API}/files/${key}?depth=1`),
    // The community file has ~1000 icons per page: one `depth=5` call for the whole page is tens of MB and
    // the connection dies mid-download ("terminated"). So: list the frames (tiny), then fetch each frame alone.
    async getPage(key, pageId, { onProgress = () => {} } = {}) {
      const shallow = await request(`${API}/files/${key}/nodes?ids=${encodeURIComponent(pageId)}&depth=1`);
      const page = shallow.nodes?.[pageId]?.document;
      if (!page) throw new Error(`page ${pageId} not returned by Figma`);
      const stubs = page.children ?? [];
      const frames = new Array(stubs.length);
      let done = 0;
      await pool(stubs, 3, async (stub, i) => {
        if (stub.id) {
          const data = await request(`${API}/files/${key}/nodes?ids=${encodeURIComponent(stub.id)}&depth=4`);
          frames[i] = data.nodes?.[stub.id]?.document ?? stub;
        } else frames[i] = stub;
        onProgress(++done, stubs.length);
      });
      return { ...page, children: frames };
    },
    async getSvgUrls(key, ids) {
      const q = `ids=${ids.map(encodeURIComponent).join(',')}&format=svg&svg_include_id=false&svg_simplify_stroke=true`;
      const data = await request(`${API}/images/${key}?${q}`);
      if (data.err) throw new Error(`images API: ${data.err}`);
      return data.images ?? {};
    },
    download: (url) => request(url, { json: false }),
  };
}

/** run `fn` over items with bounded concurrency, preserving no order guarantees */
export async function pool(items, limit, fn) {
  let i = 0;
  const worker = async () => {
    while (i < items.length) {
      const idx = i++;
      await fn(items[idx], idx);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}
