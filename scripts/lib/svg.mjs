// Minimal, zero-dependency SVG normaliser for Figma exports.
//
// Goal: turn a raw Figma SVG into a tiny, *lossless* description:
//   { vb, nodes: [[d, opacity?, extra?], ...] }   or   { raw } when it can't be expressed safely.
// Nothing is ever silently dropped: anything unsupported falls back to `raw` markup.

import { STYLES } from './naming.mjs';

/** Default paint model of each style: 's' = stroked paths, 'f' = filled paths. */
export const STYLE_MODE = {
  linear: 's',
  twotone: 's',
  broken: 's',
  bold: 'f',
  bulk: 'f',
  outline: 'f',
};
export const DEFAULT_STROKE = { w: 1.5, c: 'round', j: 'round' };
// Ink colours of the exported sets: Vuesax core, brand/crypto marks, UI-app set. All become currentColor.
// (#acacb9 / #6c6d77 / #4d4d4d are the muted second tone of three UI icons; they are flattened to one ink.)
const INK_COLORS = new Set(['#292d32', '#17191c', '#51526c', '#acacb9', '#6c6d77', '#4d4d4d']);
const INK_RE = /#292d32|#17191c|#51526c|#acacb9|#6c6d77|#4d4d4d/gi;

// ---------------------------------------------------------------- parsing

const TAG_RE =
  /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([A-Za-z][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
const ATTR_RE = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

export function parseSvg(text) {
  const root = { tag: '#root', attrs: {}, children: [] };
  const stack = [root];
  let m;
  TAG_RE.lastIndex = 0;
  while ((m = TAG_RE.exec(text))) {
    if (!m[2]) continue; // comment / xml prolog
    const [, closing, tag, rawAttrs, selfClose] = m;
    if (closing) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const attrs = {};
    let a;
    ATTR_RE.lastIndex = 0;
    while ((a = ATTR_RE.exec(rawAttrs))) attrs[a[1]] = a[2] ?? a[3];
    const node = { tag, attrs, children: [] };
    stack[stack.length - 1].children.push(node);
    if (!selfClose) stack.push(node);
  }
  const svg = root.children.find((c) => c.tag === 'svg');
  if (!svg) throw new Error('no <svg> root found');
  return svg;
}

export function serialize(node) {
  const attrs = Object.entries(node.attrs)
    .map(([k, v]) => ` ${k}="${v}"`)
    .join('');
  if (!node.children.length) return `<${node.tag}${attrs}/>`;
  return `<${node.tag}${attrs}>${node.children.map(serialize).join('')}</${node.tag}>`;
}

// ---------------------------------------------------------------- raw markup safety
//
// Artwork that cannot be written as plain paths is kept as raw markup and rendered with dangerouslySetInnerHTML
// in every app that installs the package. The source is a Figma file, i.e. someone else's input, so the markup
// is checked against an allow-list on its way out of the generator. It fails CLOSED: anything unknown is an
// error (the icon is skipped and listed in data/generate-report.json), never silently stripped, so a bad icon
// can neither ship nor change shape without anyone noticing.

export class UnsafeSvg extends Error {}

const RAW_TAGS = new Set([
  'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon',
  'defs', 'clipPath', 'mask', 'linearGradient', 'radialGradient', 'stop',
]);
const RAW_ATTRS = new Set([
  'id', 'd', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'fx', 'fy', 'width', 'height', 'points',
  'transform', 'fill', 'fill-opacity', 'fill-rule', 'clip-rule', 'stroke', 'stroke-width', 'stroke-linecap',
  'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-dasharray', 'stroke-dashoffset', 'opacity',
  'clip-path', 'mask', 'offset', 'stop-color', 'stop-opacity', 'gradientUnits', 'gradientTransform', 'clipPathUnits',
  'maskUnits', 'maskContentUnits', 'spreadMethod',
]);
/** the only functional notation allowed in a value: a reference to an element of the same icon */
const LOCAL_URL = /^url\(#[\w-]+\)$/;
const SAFE_VALUE = /^[^<>&"'`\u0000-\u001f]*$/;

function checkRaw(node) {
  if (!RAW_TAGS.has(node.tag)) throw new UnsafeSvg(`<${node.tag}> is not allowed in raw markup`);
  for (const [k, v] of Object.entries(node.attrs)) {
    if (!RAW_ATTRS.has(k)) throw new UnsafeSvg(`attribute "${k}" is not allowed in raw markup`);
    if (!SAFE_VALUE.test(v)) throw new UnsafeSvg(`unsafe characters in ${k}`);
    if (/url\s*\(/i.test(v) && !LOCAL_URL.test(v.trim())) throw new UnsafeSvg(`external reference in ${k}`);
    if (/javascript:|data:/i.test(v)) throw new UnsafeSvg(`script or data URL in ${k}`);
  }
  node.children.forEach(checkRaw);
}

/** serialize(), after the allow-list check */
export function serializeSafe(node) {
  checkRaw(node);
  return serialize(node);
}

// ---------------------------------------------------------------- numbers & paths

const NUM_RE = /-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;

export function fmt(n) {
  const r = Math.round(n * 1000) / 1000;
  return Object.is(r, -0) ? '0' : String(r);
}

/** Round to 3 decimals (removes Figma float noise like 8.68998). Arc commands are left alone (flag packing). */
export function roundPath(d) {
  const clean = d.replace(/\s+/g, ' ').trim();
  if (/[aA]/.test(clean)) return clean;
  return clean.replace(NUM_RE, (n) => fmt(parseFloat(n)));
}

const n = (v, fallback = 0) => (v === undefined ? fallback : parseFloat(v));

function rectToPath(a) {
  const x = n(a.x), y = n(a.y), w = n(a.width), h = n(a.height);
  let rx = a.rx !== undefined ? n(a.rx) : a.ry !== undefined ? n(a.ry) : 0;
  let ry = a.ry !== undefined ? n(a.ry) : rx;
  rx = Math.min(rx, w / 2);
  ry = Math.min(ry, h / 2);
  if (!rx && !ry) return `M${fmt(x)} ${fmt(y)}H${fmt(x + w)}V${fmt(y + h)}H${fmt(x)}Z`;
  return (
    `M${fmt(x + rx)} ${fmt(y)}H${fmt(x + w - rx)}A${fmt(rx)} ${fmt(ry)} 0 0 1 ${fmt(x + w)} ${fmt(y + ry)}` +
    `V${fmt(y + h - ry)}A${fmt(rx)} ${fmt(ry)} 0 0 1 ${fmt(x + w - rx)} ${fmt(y + h)}` +
    `H${fmt(x + rx)}A${fmt(rx)} ${fmt(ry)} 0 0 1 ${fmt(x)} ${fmt(y + h - ry)}` +
    `V${fmt(y + ry)}A${fmt(rx)} ${fmt(ry)} 0 0 1 ${fmt(x + rx)} ${fmt(y)}Z`
  );
}
const ellipseToPath = (cx, cy, rx, ry) =>
  `M${fmt(cx - rx)} ${fmt(cy)}A${fmt(rx)} ${fmt(ry)} 0 1 0 ${fmt(cx + rx)} ${fmt(cy)}A${fmt(rx)} ${fmt(ry)} 0 1 0 ${fmt(cx - rx)} ${fmt(cy)}Z`;

function shapeToPath(tag, a) {
  switch (tag) {
    case 'path':
      return a.d ?? '';
    case 'rect':
      return rectToPath(a);
    case 'circle':
      return ellipseToPath(n(a.cx), n(a.cy), n(a.r), n(a.r));
    case 'ellipse':
      return ellipseToPath(n(a.cx), n(a.cy), n(a.rx), n(a.ry));
    case 'line':
      return `M${fmt(n(a.x1))} ${fmt(n(a.y1))}L${fmt(n(a.x2))} ${fmt(n(a.y2))}`;
    case 'polyline':
    case 'polygon': {
      const pts = (a.points ?? '').trim().split(/[\s,]+/).map(Number);
      if (pts.length < 4 || pts.some(Number.isNaN)) return '';
      let d = `M${fmt(pts[0])} ${fmt(pts[1])}`;
      for (let i = 2; i + 1 < pts.length; i += 2) d += `L${fmt(pts[i])} ${fmt(pts[i + 1])}`;
      return tag === 'polygon' ? d + 'Z' : d;
    }
    default:
      return null;
  }
}

// ---------------------------------------------------------------- normalisation

class Unsupported extends Error {}
const bail = (why) => {
  throw new Unsupported(why);
};

/** 'cc' = ink colour (-> currentColor), 'none', or throws for any other colour. */
function color(v) {
  const c = String(v).trim().toLowerCase();
  if (c === 'none' || c === 'transparent') return 'none';
  if (c === 'currentcolor' || INK_COLORS.has(c) || c === '#000' || c === '#000000' || c === 'black') return 'cc';
  return bail(`colour ${v}`);
}

const INHERITED = {
  fill: 'fill',
  stroke: 'stroke',
  'stroke-width': 'sw',
  'stroke-linecap': 'cap',
  'stroke-linejoin': 'join',
  'stroke-miterlimit': 'miter',
  'fill-rule': 'rule',
  'fill-opacity': 'fo',
  'stroke-opacity': 'so',
};
const SHAPES = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon']);
const IGNORED = new Set(['title', 'desc', 'metadata', 'defs', 'style']);

function* walk(node, ctx, clipOk) {
  for (const child of node.children) {
    const a = child.attrs;
    if (IGNORED.has(child.tag)) {
      if (child.tag === 'style') bail('<style> block');
      continue;
    }
    for (const [k, v] of Object.entries(a)) {
      if (k === 'transform') bail('transform');
      if (k === 'mask' || k === 'filter') bail(k);
      if (k === 'clip-path' && !clipOk.has(String(v).replace(/^url\(#?|\)$/g, ''))) bail('clip-path');
      if (/url\(/.test(v) && k !== 'clip-path') bail(`url() in ${k}`);
    }
    const next = { ...ctx };
    for (const [attr, key] of Object.entries(INHERITED)) if (a[attr] !== undefined) next[key] = a[attr];
    if (a.opacity !== undefined) next.opacity = ctx.opacity * parseFloat(a.opacity);

    if (child.tag === 'g') {
      if (a.opacity !== undefined && parseFloat(a.opacity) < 1 && child.children.length > 1) bail('group opacity');
      yield* walk(child, next, clipOk);
    } else if (SHAPES.has(child.tag)) {
      const d = shapeToPath(child.tag, a);
      if (d === null) bail(child.tag);
      if (d.trim()) yield { d, ctx: next, own: a };
    } else {
      bail(`<${child.tag}>`);
    }
  }
}

/** A clipPath that is just a full-canvas rect is a Figma artefact, safe to ignore. */
function harmlessClips(svg, w, h) {
  const ok = new Set();
  const visit = (node) => {
    for (const c of node.children) {
      if (c.tag === 'clipPath') {
        const kids = c.children;
        const r = kids.length === 1 && kids[0].tag === 'rect' ? kids[0].attrs : null;
        if (r && n(r.x) <= 0 && n(r.y) <= 0 && n(r.width) >= w && n(r.height) >= h) ok.add(c.attrs.id);
      }
      visit(c);
    }
  };
  visit(svg);
  return ok;
}

function viewBoxOf(svg) {
  let w, h;
  if (svg.attrs.viewBox) {
    const [x, y, vw, vh] = svg.attrs.viewBox.trim().split(/[\s,]+/).map(Number);
    if (x !== 0 || y !== 0) bail('viewBox origin');
    [w, h] = [vw, vh];
  } else {
    [w, h] = [n(svg.attrs.width, 24), n(svg.attrs.height, 24)];
  }
  return [w, h];
}

/**
 * Normalise one Figma SVG.
 * @returns {{ok:true, vb:null|[number,number,number], nodes:Array} | {ok:false, reason:string, vb, raw:string}}
 */
export function normalizeSvg(text, style) {
  if (!STYLES.includes(style)) throw new Error(`unknown style "${style}"`);
  const svg = parseSvg(text);
  const [w, h] = viewBoxOf(svg);
  // Square artwork keeps its own grid (16x16 -> viewBox 0 0 16 16) so it scales to fill `size` like every other
  // icon. Non-square artwork is centred on a square canvas, never stretched.
  const S = Math.max(w, h);
  const vb = w === 24 && h === 24 ? null : w === h ? [0, 0, S] : [0 - (S - w) / 2, 0 - (S - h) / 2, S];

  try {
    const clipOk = harmlessClips(svg, w, h);
    const base = {
      fill: svg.attrs.fill ?? 'black',
      stroke: svg.attrs.stroke ?? 'none',
      sw: svg.attrs['stroke-width'] ?? '1',
      cap: svg.attrs['stroke-linecap'] ?? 'butt',
      join: svg.attrs['stroke-linejoin'] ?? 'miter',
      miter: svg.attrs['stroke-miterlimit'] ?? '4',
      rule: 'nonzero',
      fo: '1',
      so: '1',
      opacity: svg.attrs.opacity !== undefined ? parseFloat(svg.attrs.opacity) : 1,
    };
    const defaultMode = STYLE_MODE[style];
    const nodes = [];

    for (const { d, ctx } of walk(svg, base, clipOk)) {
      const fill = color(ctx.fill);
      const stroke = color(ctx.stroke);
      const mode = fill !== 'none' && stroke !== 'none' ? 'b' : fill !== 'none' ? 'f' : stroke !== 'none' ? 's' : null;
      if (!mode) continue; // invisible element
      const usesStroke = mode !== 'f';
      const usesFill = mode !== 's';

      let o = ctx.opacity;
      const fo = parseFloat(ctx.fo), so = parseFloat(ctx.so);
      if (usesFill && usesStroke && fo !== so) bail('fill/stroke opacity differ');
      o *= usesFill ? fo : so;
      o = Math.round(o * 1000) / 1000;

      const extra = {};
      if (mode !== defaultMode) extra.m = mode;
      if (usesStroke) {
        const sw = parseFloat(ctx.sw);
        if (ctx.join === 'miter' && parseFloat(ctx.miter) !== 4) extra.l = parseFloat(ctx.miter);
        if (sw !== DEFAULT_STROKE.w) extra.w = sw;
        if (ctx.cap !== DEFAULT_STROKE.c) extra.c = ctx.cap;
        if (ctx.join !== DEFAULT_STROKE.j) extra.j = ctx.join;
      }
      if (usesFill && ctx.rule === 'evenodd') extra.r = 1;

      const hasExtra = Object.keys(extra).length > 0;
      const node = [roundPath(d)];
      if (o !== 1 || hasExtra) node.push(o);
      if (hasExtra) node.push(extra);
      nodes.push(node);
    }
    if (!nodes.length) bail('empty icon');
    return { ok: true, vb, nodes };
  } catch (e) {
    if (!(e instanceof Unsupported)) throw e;
    // Last-resort: keep the artwork exactly as exported, only swapping the ink colour.
    const raw = svg.children
      .map(serializeSafe)
      .join('')
      .replace(INK_RE, 'currentColor');
    return { ok: false, reason: e.message, vb, raw };
  }
}
