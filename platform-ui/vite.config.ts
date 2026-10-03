import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The engine's REST APIs are proxied so the browser never needs CORS; ENGINE_URL points a second dev
// server at another engine (for example one started on 8081 for a check)
const engine = { target: process.env.ENGINE_URL ?? 'http://localhost:8080', changeOrigin: true };

export default defineConfig({
  plugins: [react()],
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
