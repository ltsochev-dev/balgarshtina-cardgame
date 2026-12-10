import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: ['src/index.ts'],
  format: 'esm',
  platform: 'node',
  target: 'node24',
  outDir: 'dist',
  sourcemap: true,
  fixedExtension: false, // package is "type": "module", so plain .js
  // npm dependencies stay external and load from node_modules at runtime;
  // workspace packages ship as TS source, so they are bundled into the server.
  deps: { alwaysBundle: [/^@balgarshtina\//] },
});
