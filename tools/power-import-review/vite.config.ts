// Bundles tools/power-import-review/server.ts into one CommonJS file with every dependency inlined (SheetJS, zod, seedrandom).
// Run with `npm run build:power`.
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig({
  root,
  configFile: false,
  publicDir: false,
  logLevel: 'warn',
  ssr: { noExternal: true, target: 'node' },
  build: {
    ssr: 'tools/power-import-review/server.ts',
    outDir: 'power/rehearsal-import-review/server',
    emptyOutDir: false,
    minify: false,
    target: 'node22',
    rollupOptions: { output: { format: 'cjs', entryFileNames: 'review.cjs', codeSplitting: false } },
  },
});