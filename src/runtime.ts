import {
  createElement,
  forwardRef,
  type ForwardRefExoticComponent,
  type ReactNode,
  type RefAttributes,
  type SVGProps,
} from 'react';

export type IconStyle = 'linear' | 'bold' | 'outline' | 'twotone' | 'bulk' | 'broken';

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'children' | 'ref'> {
  /** Width & height. Number = px. Default 24. */
  size?: number | string;
  /** Stroke width for stroked styles (linear / twotone / broken). Default 1.5. */
  strokeWidth?: number | string;
  /** Accessible name. When set the icon gets role="img" + <title>; otherwise it is aria-hidden. */
  title?: string;
  /** Flip horizontally — use for directional icons (arrows, chevrons) in RTL layouts. */
  mirror?: boolean;
}

/** Per-path overrides. Only present when a path deviates from the style default. */
export interface PathExtra {
  /** paint mode: s = stroke, f = fill, b = both */
  m?: 's' | 'f' | 'b';
  /** stroke width */
  w?: number;
  /** stroke linecap */
  c?: 'butt' | 'round' | 'square';
  /** stroke linejoin */
  j?: 'miter' | 'round' | 'bevel';
  /** stroke miterlimit (only meaningful with a miter join) */
  l?: number;
  /** fill-rule evenodd */
  r?: 1;
}
/** [d, opacity?, extra?] */
export type PathNode = readonly [d: string, opacity?: number, extra?: PathExtra];
/** [x, y, size] — only for artwork that is not a 24x24 square */
export type ViewBox = readonly [x: number, y: number, size: number];

export interface IconData {
  readonly name: string;
  readonly style: IconStyle;
  /** Structured paths, or raw SVG inner markup for artwork that can't be expressed as paths. */
  readonly nodes: readonly PathNode[] | string;
  readonly viewBox?: ViewBox;
}

export type IconComponent = ForwardRefExoticComponent<IconProps & RefAttributes<SVGSVGElement>> & {
  readonly iconData: IconData;
};

const STROKE_STYLES: ReadonlySet<IconStyle> = new Set(['linear', 'twotone', 'broken']);
const INK = 'currentColor';
const DEFAULT_STROKE_WIDTH = 1.5;

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function pathProps(
  node: PathNode,
  rootIsStroke: boolean,
  strokeWidth: number | string,
): Record<string, unknown> {
  const [d, opacity, extra] = node;
  const props: Record<string, unknown> = { d };
  if (opacity !== undefined && opacity !== 1) props.opacity = opacity;
  if (!extra) return props;

  const mode = extra.m ?? (rootIsStroke ? 's' : 'f');
  const usesStroke = mode !== 'f';
  if (extra.m) {
    props.fill = mode === 's' ? 'none' : INK;
    props.stroke = usesStroke ? INK : 'none';
  }
  if (usesStroke) {
    // The <svg> root only carries stroke attributes for stroked styles.
    if (!rootIsStroke || extra.w !== undefined) props.strokeWidth = extra.w ?? strokeWidth;
    if (!rootIsStroke || extra.c) props.strokeLinecap = extra.c ?? 'round';
    if (!rootIsStroke || extra.j) props.strokeLinejoin = extra.j ?? 'round';
    if (extra.l !== undefined) props.strokeMiterlimit = extra.l;
  }
  if (extra.r) props.fillRule = 'evenodd';
  return props;
}

/** Factory used by the generated files. Marked pure so unused icons are tree-shaken away. */
export function icon(
  name: string,
  style: IconStyle,
  nodes: readonly PathNode[] | string,
  viewBox?: ViewBox,
): IconComponent {
  const rootIsStroke = STROKE_STYLES.has(style);
  // ViewBox is [x, y, size] of a square canvas -> an SVG viewBox needs all four numbers
  const vb = viewBox ? `${viewBox[0]} ${viewBox[1]} ${viewBox[2]} ${viewBox[2]}` : '0 0 24 24';

  const Component = forwardRef<SVGSVGElement, IconProps>(function Icon(
    { size = 24, strokeWidth = DEFAULT_STROKE_WIDTH, title, mirror, style: css, ...rest },
    ref,
  ) {
    const labelled = Boolean(title || rest['aria-label'] || rest['aria-labelledby']);
    const props: Record<string, unknown> = {
      ref,
      xmlns: 'http://www.w3.org/2000/svg',
      width: size,
      height: size,
      viewBox: vb,
      ...(rootIsStroke
        ? { fill: 'none', stroke: INK, strokeWidth, strokeLinecap: 'round', strokeLinejoin: 'round' }
        : { fill: INK }),
      ...(labelled ? { role: 'img' } : { 'aria-hidden': true, focusable: 'false' }),
      ...(mirror ? { style: { transform: 'scaleX(-1)', ...css } } : css ? { style: css } : null),
      ...rest,
    };

    if (typeof nodes === 'string') {
      props.dangerouslySetInnerHTML = { __html: (title ? `<title>${escapeHtml(title)}</title>` : '') + nodes };
      return createElement('svg', props);
    }
    const children: ReactNode[] = nodes.map((n, i) => createElement('path', { key: i, ...pathProps(n, rootIsStroke, strokeWidth) }));
    if (title) children.unshift(createElement('title', { key: 't' }, title));
    return createElement('svg', props, ...children);
  });

  Component.displayName = name;
  return Object.assign(Component, { iconData: { name, style, nodes, viewBox } as IconData });
}
