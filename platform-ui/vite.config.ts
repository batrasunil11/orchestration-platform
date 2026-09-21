import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The engine's REST APIs are proxied so the browser never needs CORS
const engine = { target: 'http://localhost:8080', changeOrigin: true };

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
