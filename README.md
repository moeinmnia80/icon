# @moeinmnia/icon

Vuesax / Iconsax icons as tree-shakable React components — **6 styles**, generated straight from the
[Figma file](https://www.figma.com/design/5doQbW4A5yDtgZdC6F7ntW) (no hand-copied paths).

```tsx
import { Heart, Camera } from '@moeinmnia/icon/bold';
import { Heart as HeartLinear } from '@moeinmnia/icon/linear';

<Heart />                                  // 24px, inherits text colour
<Heart size={32} className="text-red-500" />
<Camera strokeWidth={2} />                 // linear / twotone / broken only
<Heart title="Like" />                     // role="img" + <title>; otherwise aria-hidden
<ArrowLeft mirror />                       // flips horizontally for RTL layouts
```

Styles: `linear` · `bold` · `outline` · `twotone` · `bulk` · `broken` — one entry point each, so you only ship what you import.
Colour comes from `currentColor` (CSS / Tailwind `text-*`, or the `color` prop). Works in React Server Components (no hooks, no `"use client"`).

## Copy icons into your project (shadcn-style)

```bash
npx @moeinmnia/icon add heart camera --style=bold --out=src/components/icons
npx @moeinmnia/icon search wallet
npx @moeinmnia/icon list --style=bulk --category=Money
```

You get plain `.ts` files + one tiny `icon-base.ts`; no runtime dependency on this package.

## How icons are stored (why every icon looks different now)

Each path keeps its **own** opacity / paint mode, so `bulk` and `twotone` keep their 0.4 layer, `bold`/`outline` are fills and
`linear`/`broken` are strokes:

```ts
export const Camera = icon('Camera', 'bulk', [['M6.76 22H17.24…', 0.4], ['M13.5 8.75H10.5…'], ['M12 18.13…']]);
```

Odd-sized artwork (20×20, 16×20) is centred on the 24-grid, never stretched. Artwork that can't be expressed as plain paths
(gradients, masks, transforms, other colours) falls back to raw markup instead of being dropped — see `data/generate-report.json`.

## Updating from Figma

```bash
export FIGMA_TOKEN=figd_xxx      # Figma → Settings → Security → Personal access tokens → "File content: Read"
npm run sync                     # downloads data/<style>/<slug>.svg for every icon (cached per file version)
npm run build                    # generate + bundle
npm test && npm run verify       # unit tests + pixel-compare every icon against its Figma export
```

* `npm run sync -- --style=bold` syncs one style, `--force` ignores the cache.
* Names: `vuesax/linear/ethereum-(eth)` → `ethereum-eth` → `EthereumEth`; digit-leading names get an `Icon` prefix (`Icon3dCubeScan`).
* The file contains many *different* icons sharing one name (e.g. 4× `arrow-left`). They are numbered `arrow-left`, `arrow-left-2`, … in
  reading order (frame → y → x); byte-identical duplicates are collapsed. **Numbering is per style** — `-2` in Bold is not guaranteed to be the
  same drawing as `-2` in Linear. Check `data/sync-report.json` → `renamed`.

## License

Code: MIT. The artwork comes from the community Figma file linked above — keep its attribution and check its licence before publishing.
