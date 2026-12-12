#!/usr/bin/env node
// Fails `npm publish` if the tarball would be missing files the CLI needs at runtime.
import { existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const required = [
  "dist/catalog.json",
  "dist/index.js",
  "dist/index.cjs",
  "dist/index.d.ts",
  "bin/cli.mjs",
  "src/runtime.ts",
];
const missing = required.filter((f) => !existsSync(join(root, f)));
if (missing.length) {
  console.error(
    `\u2716 publish blocked — missing from package:\n  ${missing.join("\n  ")}\nRun "npm run build" first.`,
  );
  process.exit(1);
}
const styles = Object.keys(JSON.parse(readFileSync(join(root, "dist/catalog.json"), "utf8")).styles);
for (const style of styles) {
  if (!existsSync(join(root, `dist/data/${style}.json`))) {
    console.error(`\u2716 publish blocked — missing dist/data/${style}.json (the CLI reads icon data from it)`);
    process.exit(1);
  }
  for (const ext of ["js", "cjs", "d.ts"]) {
    const f = `dist/${style}.${ext}`;
    if (!existsSync(join(root, f))) {
      console.error(`\u2716 publish blocked — missing ${f}`);
      process.exit(1);
    }
  }
}
console.log(
  `\u2713 package contents verified (${required.length} core files + ${styles.length} style entry point(s))`,
);
