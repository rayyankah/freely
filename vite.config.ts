import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';

// In `npm run dev`, requests to /api/* go to the same handler that Vercel runs.
function api(): Plugin {
  return {
    name: 'freely-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url || !req.url.startsWith('/api/')) return next();
        try {
          const { app } = await server.ssrLoadModule('/server/app.ts');
          const { handleNode } = await server.ssrLoadModule('/server/node.ts');
          await handleNode(req, res, app);
        } catch (err) {
          next(err);
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [api()],
  build: { outDir: 'dist', sourcemap: false },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
