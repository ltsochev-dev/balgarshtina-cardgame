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
  // src/db/migrate.ts finds the migrations next to the bundle; the pod has no drizzle-kit.
  // AdminJS checks that its component files exist even when it serves the prebuilt bundle.
  copy: [
    { from: 'src/db/migrations', to: 'dist' },
    { from: 'src/admin/components', to: 'dist' },
  ],
  deps: { alwaysBundle: [/^@balgarshtina\//] },
});
