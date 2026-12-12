# @moeinmnia/icon

A **tree-shakable React icon library** with **1,104 icons** in the `linear` style, shipped as zero-dependency SVG components. Icons are named by what they are (`wallet`, `heart`, `bitcoin-btc`) — nothing else in the name. The `bold`, `outline`, `twotone`, `bulk` and `broken` entry points exist but are empty until those styles are imported.

```tsx
import { Heart, Camera } from '@moeinmnia/icon/bold';
import { Heart as HeartLinear } from '@moeinmnia/icon/linear';

<Heart />                            // 24px, inherits currentColor
<Heart size={32} className="text-red-500" />
<Camera strokeWidth={2} />         // stroke-based styles only
<Heart title="Like" />               // role="img" + <title>; otherwise aria-hidden
<ArrowLeft mirror />                 // flips horizontally for RTL layouts
```

## Features

- **One entry point per style** (currently `linear`) — import only what you use; bundlers tree-shake the rest
- **`currentColor` by default** — works with CSS, Tailwind `text-*`, or the `color` prop
- **RSC-compatible** — no hooks, no `"use client"` directive needed
- **Type-safe** — full TypeScript declarations, PascalCase exports
- **shadcn-style CLI** — copy just the icons you need into your own codebase and drop the dependency entirely

## Installation

```bash
npm install @moeinmnia/icon
```

## Usage

Every style has its own subpath export:

```tsx
import { Wallet } from "@moeinmnia/icon/linear";
import { Wallet } from "@moeinmnia/icon/bold";
import { Wallet } from "@moeinmnia/icon/outline";
import { Wallet } from "@moeinmnia/icon/twotone";
import { Wallet } from "@moeinmnia/icon/bulk";
import { Wallet } from "@moeinmnia/icon/broken";
```

### Component props

| Prop          | Type               | Default        | Notes                          |
| ------------- | ------------------ | -------------- | ------------------------------ |
| `size`        | `number \| string` | `24`           | width & height                 |
| `color`       | `string`           | `currentColor` |                                |
| `strokeWidth` | `number`           | —              | linear / twotone / broken only |
| `mirror`      | `boolean`          | `false`        | horizontal flip for RTL        |
| `title`       | `string`           | —              | adds `role="img"` + `<title>`  |
| `...svgProps` | —                  | —              | any other SVG attribute        |

### CLI (shadcn-style)

```bash
npx @moeinmnia/icon search wallet
npx @moeinmnia/icon list --category=Brands
npx @moeinmnia/icon add heart camera --out=src/components/icons
```

`add` copies plain `.ts` files plus one tiny `icon-base.ts` into your project — **zero runtime dependency** on this package:

```tsx
import { Heart } from "./components/icons/linear";
```

## How icons are stored

Each path keeps its **own opacity / paint mode**, so `bulk` and `twotone` keep their 0.4 layer, `bold`/`outline` are fills and `linear`/`broken` are strokes:

```ts
export const Camera = icon("Camera", "bulk", [
  ["M6.76 22H17.24…", 0.4],
  ["M13.5 8.75H10.5…"],
]);
```

Odd-sized artwork is centred on the 24-grid, never stretched. Artwork that can't be expressed as plain paths (gradients, masks, transforms) falls back to raw markup instead of being dropped — see `data/generate-report.json`.

## Categories and naming

| category | what | notes |
|---|---|---|
| `Misc` | core icon set (906) | 24×24, stroke 1.5 |
| `Brands` | crypto coins and brand marks (97) | e.g. `bitcoin-btc`, `cardano-ada` |
| `UI` | app UI set (101) | 16×16 grid, stroke 1.2 — scales to `size` like the rest |

Two different icons that share a name get a numeric suffix (`clock`, `clock-2`; the second one is the one that was exported later).
`data/import-map.json` lists every icon's original file name, and `data/import-excluded.json` lists exports that were left out because they can't be converted to clean paths (they use `<mask>` / `<use>`): re-export them with *Outline stroke* in Figma.

## Importing exported SVG folders

```bash
node scripts/import-zips.mjs <folder with z0..zN> data   # -> data/linear/*.svg + manifest
npm run build && npm test
```

## Syncing from Figma

```bash
export FIGMA_TOKEN=figd_xxx      # Figma → Settings → Security → Personal access tokens
export FIGMA_FILE=<your-file-key>  # optional; falls back to the built-in default
npm run sync                     # downloads data/<style>/<slug>.svg for every icon (cached per file version)
npm run build                    # generate + bundle
npm test && npm run verify       # unit tests + pixel-compare against Figma exports
```

- Component names may use an optional `<prefix>/<style>/` scheme (e.g. `icons/linear/heart`) or plain names — both are handled.
- Duplicate names are numbered `arrow-left`, `arrow-left-2`, … in reading order; byte-identical duplicates are collapsed.
- **Numbering is per style** — check `data/sync-report.json` → `renamed`.

## Scripts

| Command            | What it does                                                  |
| ------------------ | ------------------------------------------------------------- |
| `npm run sync`     | Pull icon SVGs from the Figma file into `data/`               |
| `npm run generate` | Regenerate `src/<style>.ts` + `src/catalog.json` from `data/` |
| `npm run build`    | Full build: generate + bundle + copy catalog                  |
| `npm test`         | Unit tests (naming, Figma parsing, runtime, SVG)              |
| `npm run verify`   | Pixel-compare every icon against its Figma export             |

## License

MIT © [moeinmnia](https://github.com/moeinmnia)
