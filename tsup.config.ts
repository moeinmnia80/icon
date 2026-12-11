import { defineConfig } from 'tsup';
import { copyFileSync, cpSync } from 'node:fs';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    linear: 'src/linear.ts',
    bold: 'src/bold.ts',
    outline: 'src/outline.ts',
    twotone: 'src/twotone.ts',
    bulk: 'src/bulk.ts',
    broken: 'src/broken.ts',
  },
  format: ['esm', 'cjs'],
  dts: true,
  splitting: true, // runtime is shared between style entry points
  treeshake: true,
  clean: true,
  minify: false,
  external: ['react'],
  target: 'es2020',
  onSuccess: async () => {
    copyFileSync('src/catalog.json', 'dist/catalog.json');
    cpSync('src/data', 'dist/data', { recursive: true }); // icon data for the CLI
  },
});
