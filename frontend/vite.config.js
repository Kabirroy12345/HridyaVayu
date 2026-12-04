import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';

function serveRepoAssetsInDev() {
  const repoRoot = path.resolve(__dirname, '..');
  const mimeTypes = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
  };

  return {
    name: 'serve-repo-assets-dev',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const urlPath = (req.url || '').split('?')[0];
        let diskPath = null;
        if (urlPath.startsWith('/web_ui/assets/')) {
          diskPath = path.join(repoRoot, 'web_ui', 'assets', decodeURIComponent(urlPath.replace('/web_ui/assets/', '')));
        } else if (urlPath.startsWith('/figures/')) {
          diskPath = path.join(repoRoot, 'figures', decodeURIComponent(urlPath.replace('/figures/', '')));
        } else if (urlPath.startsWith('/slideshow/')) {
          diskPath = path.join(repoRoot, 'slideshow', decodeURIComponent(urlPath.replace('/slideshow/', '')));
        }

        if (diskPath && fs.existsSync(diskPath) && fs.statSync(diskPath).isFile()) {
          const ext = path.extname(diskPath).toLowerCase();
          res.setHeader('Content-Type', mimeTypes[ext] || 'application/octet-stream');
          fs.createReadStream(diskPath).pipe(res);
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), serveRepoAssetsInDev()],
  base: '/web_ui/',
  publicDir: false,
  build: {
    outDir: path.resolve(__dirname, '../web_ui'),
    emptyOutDir: false,
    assetsDir: 'assets',
    rollupOptions: {
      output: {
        manualChunks: {
          charts: ['chart.js', 'react-chartjs-2'],
          icons: ['lucide-react'],
        },
        entryFileNames: 'assets/hv-app-[hash].js',
        chunkFileNames: 'assets/hv-chunk-[hash].js',
        assetFileNames: 'assets/hv-[name]-[hash][extname]',
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:7860',
      '/predict': 'http://127.0.0.1:7860',
      '/health': 'http://127.0.0.1:7860',
      '/upload-sensor-data': 'http://127.0.0.1:7860',
      '/submit-quiz': 'http://127.0.0.1:7860',
      '/get-user': 'http://127.0.0.1:7860',
      '/save-profile': 'http://127.0.0.1:7860',
      '/get-user-data': 'http://127.0.0.1:7860',
      '/get-quiz-responses': 'http://127.0.0.1:7860',
      '/get-alerts': 'http://127.0.0.1:7860',
      '/use-inhaler': 'http://127.0.0.1:7860',
      '/get-inhaler-usage': 'http://127.0.0.1:7860',
      '/send-data-to-ai': 'http://127.0.0.1:7860',
    },
  },
});
