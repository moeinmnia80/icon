// Naming rules shared by sync / generate / CLI. Zero dependencies.

export const STYLES = ['linear', 'bold', 'outline', 'twotone', 'bulk', 'broken'];

/** Figma page name -> style id. Page names come from the community file. */
export const PAGE_TO_STYLE = {
  linear: 'linear',
  bold: 'bold',
  outline: 'outline',
  'two tone': 'twotone',
  twotone: 'twotone',
  bulk: 'bulk',
  broken: 'broken',
};

/**
 * "vuesax/linear/ethereum-(eth)" -> "ethereum-eth"
 * "vuesax/linear/battery-2/3full" -> "battery-2-3full"
 * "document-normal" (no prefix)    -> "document-normal"
 */
export function slugify(figmaName) {
  const bare = String(figmaName).replace(/^vuesax\/[^/]+\//i, '');
  return bare
    .toLowerCase()
    .replace(/&/g, '-')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** "arrow-left-2" -> "ArrowLeft2" ; "3d-cube" -> "Icon3dCube" (identifiers can't start with a digit) */
export function toPascal(slug) {
  const body = slug
    .split('-')
    .filter(Boolean)
    .map((p) => p[0].toUpperCase() + p.slice(1))
    .join('');
  return /^[0-9]/.test(body) ? `Icon${body}` : body;
}

const STYLE_WORDS = /[\s\-‌‍]*\b(linear|bold|outline|two\s*tone|twotone|bulk|broken)\b[\s\-‌‍]*/gi;
const CATEGORY_FIXES = { essetional: 'Essential' };

/** "Archive-bold" -> "Archive", "Time - ‌Bold" -> "Time", "linear" -> "Misc" */
export function cleanCategory(name) {
  const cleaned = String(name).replace(STYLE_WORDS, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Misc';
  return CATEGORY_FIXES[cleaned.toLowerCase()] ?? cleaned;
}
