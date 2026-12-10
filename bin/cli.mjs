#!/usr/bin/env node
// npx @moeinmnia/icon add heart camera --style bold --out src/components/icons
// Copies icons into YOUR codebase (shadcn-style): only the icons you use, zero dependency on this package at runtime.
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

// catalog.json ships in dist/; fall back to src/ for local dev checkouts.
const catalogPath = [
  join(pkgRoot, "dist", "catalog.json"),
  join(pkgRoot, "src", "catalog.json"),
].find(existsSync);

if (!catalogPath) {
  console.error(`\u2716 @moeinmnia/icon: catalog.json is missing from this package install.
  The published tarball is incomplete. Try:
    npm install @moeinmnia/icon@latest
  If you maintain this package: rebuild before publishing
    npm run build && npm pack --dry-run   (check that dist/catalog.json is listed)`);
  process.exit(1);
}

const catalog = JSON.parse(readFileSync(catalogPath, "utf8"));
const STYLES = Object.keys(catalog.styles);

const argv = process.argv.slice(2);
const flags = Object.fromEntries(
  argv
    .filter((a) => a.startsWith("--"))
    .map((a) => {
      const [k, v] = a.slice(2).split("=");
      return [k, v ?? true];
    }),
);
const [cmd, ...rest] = argv.filter((a) => !a.startsWith("--"));
const die = (m) => {
  console.error(`\u2716 ${m}`);
  process.exit(1);
};

const kebab = (s) =>
  s
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
const stylesFor = () => {
  const s = flags.style ?? "linear";
  if (s === "all") return STYLES;
  const list = String(s).split(",");
  for (const x of list)
    if (!STYLES.includes(x))
      die(`unknown style "${x}". Styles: ${STYLES.join(", ")}`);
  return list;
};

function help() {
  console.log(`@moeinmnia/icon

  list   [--style=linear] [--category=Money]      list icons
  search <text> [--style=all]                     find icons by name/category
  add    <icon...> [--style=bold|a,b|all] [--out=src/components/icons] [--force]
                                                  copy icons (+ a tiny runtime) into your project
  styles                                          show available styles

examples
  npx @moeinmnia/icon add heart camera --style=bold
  npx @moeinmnia/icon add wallet --style=all`);
}

function find(style, query) {
  const slug = kebab(query);
  return catalog.styles[style].find((e) => e.name === query || e.slug === slug);
}

async function add() {
  if (!rest.length) die("which icons? e.g.  add heart camera --style=bold");
  const out = resolve(String(flags.out ?? "src/components/icons"));
  mkdirSync(out, { recursive: true });

  const base = join(out, "icon-base.ts");
  if (!existsSync(base) || flags.force) {
    writeFileSync(base, readFileSync(join(pkgRoot, "src/runtime.ts"), "utf8"));
    console.log(`+ ${base}`);
  }

  let missing = 0;
  for (const style of stylesFor()) {
    const mod = await import(
      pathToFileURL(join(pkgRoot, "dist", `${style}.js`)).href
    );
    const dir = join(out, style);
    mkdirSync(dir, { recursive: true });
    for (const q of rest) {
      const entry = find(style, q);
      if (!entry) {
        const close = catalog.styles[style]
          .filter((e) => e.slug.includes(kebab(q)))
          .slice(0, 5)
          .map((e) => e.slug);
        console.error(
          `\u2716 [${style}] "${q}" not found${close.length ? ` — did you mean: ${close.join(", ")}?` : ""}`,
        );
        missing++;
        continue;
      }
      const { nodes, viewBox } = mod[entry.name].iconData;
      const file = join(dir, `${entry.slug}.ts`);
      if (existsSync(file) && !flags.force) {
        console.log(`= ${file} (exists, use --force)`);
        continue;
      }
      const vb = viewBox ? `, ${JSON.stringify(viewBox)}` : "";
      writeFileSync(
        file,
        `import { icon } from '../icon-base';\n\nexport const ${entry.name} = /*#__PURE__*/ icon(${JSON.stringify(entry.name)}, ${JSON.stringify(style)}, ${JSON.stringify(nodes)}${vb});\n`,
      );
      console.log(`+ ${file}`);
    }
    const barrel = readdirSync(dir)
      .filter((f) => f.endsWith(".ts") && f !== "index.ts")
      .sort()
      .map((f) => `export * from './${f.slice(0, -3)}';`)
      .join("\n");
    writeFileSync(join(dir, "index.ts"), barrel + "\n");
  }
  if (missing) process.exitCode = 1;
  else
    console.log(
      `\nimport { ${rest
        .map((r) => find(stylesFor()[0], r)?.name)
        .filter(Boolean)
        .join(
          ", ",
        )} } from '${flags.out ?? "src/components/icons"}/${stylesFor()[0]}';`,
    );
}

switch (cmd) {
  case "add":
    await add();
    break;
  case "styles":
    for (const s of STYLES)
      console.log(`${s.padEnd(8)} ${catalog.styles[s].length}`);
    break;
  case "list": {
    for (const s of stylesFor()) {
      const items = catalog.styles[s].filter(
        (e) =>
          !flags.category ||
          e.category.toLowerCase() === String(flags.category).toLowerCase(),
      );
      console.log(`${s} (${items.length})`);
      for (const e of items)
        console.log(
          `  ${e.slug.padEnd(28)} ${e.name.padEnd(28)} ${e.category}`,
        );
    }
    break;
  }
  case "search": {
    const q = kebab(rest.join(" "));
    if (!q) die("search for what?");
    for (const s of flags.style ? stylesFor() : STYLES) {
      const hits = catalog.styles[s].filter(
        (e) => e.slug.includes(q) || kebab(e.category).includes(q),
      );
      if (hits.length)
        console.log(`${s}: ${hits.map((e) => e.slug).join(", ")}`);
    }
    break;
  }
  default:
    help();
}
