import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const serverUrl = process.env.SERVER_URL ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    // `pnpm share` serves the dev server through a Cloudflare quick tunnel on a random subdomain.
    allowedHosts: ['.trycloudflare.com'],
    proxy: {
      '/api': serverUrl,
      '/admin': serverUrl,
      '/healthz': serverUrl,
      '/ws': { target: serverUrl, ws: true },
    },
  },
});
