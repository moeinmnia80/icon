#!/usr/bin/env node
// npx @moeinmnia/icon add heart camera --style=bold --out=src/components/icons
// Copies icons into YOUR codebase (shadcn-style): only the icons you use, zero dependency on this package at runtime.
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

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

// Icon data (paths) per style. Plain JSON: the CLI never imports the React bundles, so it needs no React,
// starts instantly and executes no package code.
const loadData = (style) => {
  const file = [join(pkgRoot, "dist", "data", `${style}.json`), join(pkgRoot, "src", "data", `${style}.json`)].find(existsSync);
  if (!file) die(`icon data for "${style}" is missing from this install. Try: npm install @moeinmnia/icon@latest`);
  return JSON.parse(readFileSync(file, "utf8"));
};
// styles without any icon are never offered (an old catalog may still list them as empty arrays)
const STYLES = Object.keys(catalog.styles).filter((s) => catalog.styles[s].length > 0);

const die = (m) => {
  console.error(`\u2716 ${m}`);
  process.exit(1);
};

// Flags that take a value accept both `--style=bold` and `--style bold`. Anything else starting with `--` is a
// boolean switch. Unknown flags are an error: a typo such as `--sytle=bold` must not silently fall back to a default.
const VALUE_FLAGS = new Set(['style', 'out', 'category']);
const SWITCHES = new Set(['force', 'help']);
const flags = {};
const positional = [];
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '-h') {
    flags.help = true;
    continue;
  }
  if (!a.startsWith('--')) {
    positional.push(a);
    continue;
  }
  const eq = a.indexOf('=');
  const name = a.slice(2, eq === -1 ? undefined : eq);
  if (SWITCHES.has(name)) {
    flags[name] = true;
  } else if (VALUE_FLAGS.has(name)) {
    const value = eq === -1 ? argv[++i] : a.slice(eq + 1);
    if (!value || value.startsWith('--')) die(`--${name} needs a value, e.g. --${name}=${name === 'out' ? 'src/icons' : name === 'style' ? 'bold' : 'Money'}`);
    flags[name] = value;
  } else {
    die(`unknown flag "--${name}". Run without arguments for help.`);
  }
}
const [cmd, ...rest] = positional;

const kebab = (s) =>
  s
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
const stylesFor = () => {
  const s = flags.style ?? "linear";
  if (s === "all") return STYLES;
  const list = [...new Set(s.split(","))];
  for (const x of list)
    if (!STYLES.includes(x))
      die(`unknown style "${x}". Styles: ${STYLES.join(", ")}`);
  return list;
};

// The catalog is data from a package we installed, but it is also what names the files we write. Check it
// anyway: a slug may never be a path, a name may never be anything but an identifier.
const SAFE_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SAFE_NAME = /^[A-Za-z_$][\w$]*$/;
const assertSafe = (entry) => {
  if (!SAFE_SLUG.test(entry.slug) || !SAFE_NAME.test(entry.name))
    die(`refusing to write icon "${entry.slug}" (${entry.name}): the catalog entry is not a plain name`);
};

function help() {
  console.log(`@moeinmnia/icon

  list   [--style=linear] [--category=Money]      list icons
  search <text> [--style=all]                     find icons by name/category
  add    <icon...> [--style=bold|a,b|all] [--out=src/components/icons] [--force]
                                                  copy icons (+ a tiny runtime) into your project
                                                  (flags also work as "--style bold")
  styles                                          show available styles

examples
  npx @moeinmnia/icon add heart camera --style=bold
  npx @moeinmnia/icon add wallet --style=all`);
}

function find(style, query) {
  const slug = kebab(query);
  return catalog.styles[style].find((e) => e.name === query || e.slug === slug);
}

function add() {
  if (!rest.length) die("which icons? e.g.  add heart camera --style=bold");
  const styles = stylesFor(); // validated before anything is written
  const outArg = flags.out ?? "src/components/icons";
  const out = resolve(outArg);
  mkdirSync(out, { recursive: true });

  const base = join(out, "icon-base.ts");
  if (!existsSync(base) || flags.force) {
    writeFileSync(base, readFileSync(join(pkgRoot, "src/runtime.ts"), "utf8"));
    console.log(`+ ${base}`);
  }

  let missing = 0;
  for (const style of styles) {
    const data = loadData(style);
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
      assertSafe(entry);
      const icon = data[entry.slug];
      if (!icon) {
        console.error(`\u2716 [${style}] "${entry.slug}" is in the catalog but has no icon data`);
        missing++;
        continue;
      }
      const { nodes, viewBox } = icon;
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
  else {
    const names = rest.map((r) => find(styles[0], r)?.name).filter(Boolean);
    console.log(`\nimport { ${names.join(", ")} } from '${outArg}/${styles[0]}';`);
  }
}

if (flags.help) {
  help();
  process.exit(0);
}

switch (cmd) {
  case "add":
    add();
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
    let total = 0;
    for (const s of flags.style ? stylesFor() : STYLES) {
      const hits = catalog.styles[s].filter(
        (e) => e.slug.includes(q) || kebab(e.category).includes(q),
      );
      if (hits.length) {
        total += hits.length;
        console.log(`${s}: ${hits.map((e) => e.slug).join(", ")}`);
      }
    }
    if (!total) {
      console.log(`No icons match "${rest.join(" ")}".`);
      const n = Math.max(...STYLES.map((s) => catalog.styles[s].length));
      if (n < 50)
        console.log(
          `Note: this install only contains ${n} icons per style — the Figma sync probably did not run before publishing.`,
        );
    }
    break;
  }
  default:
    help();
    // `--help` and a bare invocation are fine; a command we do not know is a mistake worth a non-zero exit
    if (cmd && !flags.help) process.exitCode = 1;
}
