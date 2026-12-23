import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const fromWeb = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig(({ mode }) => {
  const admin = mode === 'admin';
  const space = admin ? 'admin' : 'public';
  const proxy = { '/api': { target: process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:3000', changeOrigin: false } };

  return {
    root: fromWeb(`./entries/${space}`),
    publicDir: fromWeb('./public'),
    cacheDir: fromWeb(`./node_modules/.vite/${space}`),
    plugins: [react(), tailwindcss()],
    resolve: { alias: { '@': fromWeb('./src') } },
    server: { host: '127.0.0.1', port: admin ? 5174 : 5173, strictPort: true, proxy },
    preview: { host: '127.0.0.1', port: admin ? 4174 : 4173, strictPort: true, proxy },
    build: { outDir: fromWeb(`./dist/${space}`), emptyOutDir: true },
  };
});
