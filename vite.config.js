import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Three pages: / (home), /play (the old cube site), /work/<category> (one page for every category).
// In dev, /play and /work/* are rewritten here; on Vercel, vercel.json does the same.
const pages = {
  name: 'pages',
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      const [path, q = ''] = req.url.split('?');
      if (path === '/play' || path === '/play/') req.url = '/play/index.html' + (q ? '?' + q : '');
      else if (/^\/work(\/[^./]+)?\/?$/.test(path)) req.url = '/work/index.html' + (q ? '?' + q : '');
      next();
    });
  },
};

export default defineConfig({
  plugins: [pages],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        play: resolve(import.meta.dirname, 'play/index.html'),
        work: resolve(import.meta.dirname, 'work/index.html'),
      },
    },
  },
});
