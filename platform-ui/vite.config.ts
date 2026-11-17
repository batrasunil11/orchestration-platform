import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// The engine's REST APIs are proxied so the browser never needs CORS; ENGINE_URL points a second dev
// server at another engine (for example one started on 8081 for a check)
const engine = { target: process.env.ENGINE_URL ?? 'http://localhost:8080', changeOrigin: true };

// The platform reads the libraries it is built on from their source, so a change there shows at once
const packages = (name: string) => fileURLToPath(new URL(`../packages/${name}/src/index.ts`, import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@orchestration/client': packages('client'),
      '@orchestration/forms': packages('forms'),
      '@orchestration/dashboard': packages('dashboard'),
      '@orchestration/dmn-tree': packages('dmn-tree')
    }
  },
  server: {
    port: 5173,
    proxy: {
      '/api': engine,
      '/process-api': engine,
      '/dmn-api': engine,
      '/cmmn-api': engine
    },
    fs: { allow: ['..'] }
  }
});
