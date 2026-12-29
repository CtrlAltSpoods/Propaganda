import { existsSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { defineConfig } from 'vitest/config';

const server = `http://localhost:${process.env.PORT ?? 3000}`;

export default defineConfig({
  root: 'client',
  publicDir: 'public',
  build: { outDir: '../dist', emptyOutDir: true, target: 'es2022' },
  server: {
    port: 5173,
    // Beside the client, only the baked packs may be read as plain files.
    fs: { allow: ['.', '../packs'] },
    proxy: {
      '/api': { target: server },
      '/ws': { target: server, ws: true },
      '/packs': {
        target: server,
        // Files baked on this computer are served as they are, so previews need no game server.
        bypass: (req) => {
          const path = decodeURIComponent(req.url?.split('?')[0] ?? '');
          if (existsSync(`client/public${path}`)) return req.url;
          const file = resolve(path.slice(1));
          return file.startsWith(resolve('packs') + sep) && existsSync(file) ? `/@fs/${file.replaceAll('\\', '/')}` : undefined;
        },
      },
    },
  },
  // Some tests build whole maps. On a busy computer that can take longer than the usual five seconds.
  test: { root: '.', include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 30_000 },
});
