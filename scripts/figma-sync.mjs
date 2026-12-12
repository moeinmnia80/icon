#!/usr/bin/env node
// Pull every icon of the Vuesax/UIX Figma file into data/<style>/<slug>.svg
//
//   FIGMA_TOKEN=figd_xxx npm run sync                 # everything
//   FIGMA_TOKEN=figd_xxx npm run sync -- --style=bold # one style
//   npm run sync -- --force                           # ignore cache
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { STYLES } from "./lib/naming.mjs";
import {
  assignSlugs,
  collectComponents,
  createClient,
  pool,
  styleOfPage,
} from "./lib/figma.mjs";

const DEFAULT_FILE = "5doQbW4A5yDtgZdC6F7ntW";
const BATCH = 60; // ids per /images call (keeps the URL short)

export async function sync({
  token,
  fileKey = DEFAULT_FILE,
  styles = STYLES,
  force = false,
  root = join(dirname(fileURLToPath(import.meta.url)), ".."),
  fetchImpl,
  log = console.log,
  concurrency = 8,
}) {
  if (!token)
    throw new Error(
      'Set FIGMA_TOKEN (Figma → Settings → Security → Personal access tokens → scope "File content: Read").',
    );
  const api = createClient({ token, fetchImpl, log });
  const manifestPath = join(root, "data/manifest.json");
  const manifest = existsSync(manifestPath)
    ? JSON.parse(readFileSync(manifestPath, "utf8"))
    : { styles: {} };

  const meta = await api.getFileMeta(fileKey);
  const sameVersion = manifest.version === meta.version;
  log(
    `file "${meta.name}" version ${meta.version}${sameVersion && !force ? " (unchanged — reusing cached svgs)" : ""}`,
  );

  const pages = meta.document.children
    .map((p) => ({ ...p, style: styleOfPage(p.name) }))
    .filter((p) => p.style && styles.includes(p.style));

  const summary = {
    styles: {},
    warnings: [],
    collapsed: 0,
    renamed: [],
    failed: [],
  };

  for (const page of pages) {
    const { style } = page;
    log(`\n[${style}] reading page "${page.name}"`);
    const { found, warnings } = collectComponents(
      await api.getPage(fileKey, page.id, {
        onProgress: (d, n) =>
          (d % 10 === 0 || d === n) && log(`  frames ${d}/${n}`),
      }),
      style,
    );
    summary.warnings.push(...warnings);

    const dir = join(root, "data", style);
    mkdirSync(dir, { recursive: true });
    const cacheDir = join(
      root,
      ".figma-cache",
      String(meta.version).replace(/[^\w.-]/g, "_"),
      style,
    );
    mkdirSync(cacheDir, { recursive: true });
    const cachePath = (id) =>
      join(cacheDir, `${id.replace(/[^\w-]/g, "_")}.svg`);

    // 1. export every component as SVG (batched, retried, cached per file version)
    const svgById = new Map();
    const todo = [];
    for (const it of found) {
      if (!force && existsSync(cachePath(it.id)))
        svgById.set(it.id, readFileSync(cachePath(it.id), "utf8"));
      else todo.push(it);
    }
    log(`[${style}] ${found.length} components, ${todo.length} to download`);
    const batches = [];
    for (let i = 0; i < todo.length; i += BATCH)
      batches.push(todo.slice(i, i + BATCH));
    let done = 0;
    await pool(batches, 3, async (batch) => {
      const urls = await api.getSvgUrls(
        fileKey,
        batch.map((b) => b.id),
      );
      await pool(batch, concurrency, async (it) => {
        const url = urls[it.id];
        if (!url)
          return summary.failed.push({
            style,
            name: it.figmaName,
            reason: "no render url",
          });
        try {
          const text = await api.download(url);
          writeFileSync(cachePath(it.id), text);
          svgById.set(it.id, text);
        } catch (e) {
          summary.failed.push({ style, name: it.figmaName, reason: e.message });
        }
      });
      done += batch.length;
      log(`  ${done}/${todo.length}`);
    });

    // 2. unique slugs (+ collapse byte-identical duplicates)
    const ready = found.filter((it) => svgById.has(it.id));
    const { items, collapsed, renamed } = assignSlugs(ready, (it) =>
      svgById.get(it.id),
    );
    summary.collapsed += collapsed.length;
    summary.renamed.push(...renamed.map((r) => `${style}: ${r}`));

    // 3. write data files + drop stale ones (only if nothing failed for this style)
    const keep = new Set();
    const styleManifest = {};
    for (const it of items) {
      writeFileSync(join(dir, `${it.slug}.svg`), svgById.get(it.id));
      keep.add(`${it.slug}.svg`);
      styleManifest[it.slug] = {
        id: it.id,
        name: it.figmaName,
        category: it.category,
      };
    }
    if (!summary.failed.some((f) => f.style === style)) {
      for (const f of readdirSync(dir))
        if (f.endsWith(".svg") && !keep.has(f)) rmSync(join(dir, f));
    }
    manifest.styles[style] = styleManifest;
    summary.styles[style] = items.length;
    log(`[${style}] wrote ${items.length} icons`);
  }

  manifest.fileKey = fileKey;
  manifest.version = meta.version;
  manifest.lastModified = meta.lastModified;
  manifest.syncedAt = new Date().toISOString();
  // a failed export must not be remembered as "synced at this version"
  if (summary.failed.length) delete manifest.version;
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 1) + "\n");
  writeFileSync(
    join(root, "data/sync-report.json"),
    JSON.stringify(summary, null, 2) + "\n",
  );
  return summary;
}

// ---- CLI
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const arg = (n) =>
    process.argv.find((a) => a.startsWith(`--${n}=`))?.split("=")[1];
  try {
    const s = await sync({
      token: arg("token") ?? process.env.FIGMA_TOKEN,
      fileKey: arg("file") ?? process.env.FIGMA_FILE ?? DEFAULT_FILE,
      styles: arg("style")?.split(",") ?? STYLES,
      force: process.argv.includes("--force"),
    });
    const total = Object.values(s.styles).reduce((a, b) => a + b, 0);
    console.log(`\n✔ ${total} icons synced`, s.styles);
    if (s.collapsed)
      console.log(`  ${s.collapsed} byte-identical duplicates collapsed`);
    if (s.renamed.length)
      console.log(
        `  ${s.renamed.length} same-name/different-artwork icons got -2, -3… suffixes (see data/sync-report.json)`,
      );
    if (s.warnings.length)
      console.log(
        `  ${s.warnings.length} warnings (see data/sync-report.json)`,
      );
    if (s.failed.length) {
      console.error(`  ✖ ${s.failed.length} exports failed — re-run to retry`);
      process.exitCode = 1;
    }
    console.log("\nnext:  npm run build && npm test && npm run verify");
  } catch (e) {
    console.error(`✖ ${e.message}`);
    process.exit(1);
  }
}
