import { existsSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

const server = `http://localhost:${process.env.PORT ?? 3000}`;

export default defineConfig({
  root: 'client',
  publicDir: 'public',
  build: { outDir: '../dist', emptyOutDir: true, target: 'es2022' },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: server },
      '/ws': { target: server, ws: true },
      '/packs': {
        target: server,
        // Files baked into client/public/packs are served from there, without the game server.
        bypass: (req) => (existsSync(`client/public${req.url?.split('?')[0]}`) ? req.url : undefined),
      },
    },
  },
  test: { root: '.', include: ['tests/**/*.test.ts'], environment: 'node' },
});
