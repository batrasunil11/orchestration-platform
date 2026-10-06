import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The engine is reached through /engine on this dev server, so the browser never needs CORS. In production
// point the client at the engine's URL (src/app.config.ts) and list this app's origin under
// platform.cors.allowed-origins in the engine, or keep a reverse proxy in front of both.
const engine = process.env.ENGINE_URL ?? 'http://localhost:8080';

// Inside the platform's repository the @orchestration packages are read from their source (hot reload,
// no build step); a stand-alone app uses the installed packages and this list stays empty.
const source = (rel: string) => fileURLToPath(new URL(`../../packages/${rel}`, import.meta.url));
const alias = existsSync(source('client/src/index.ts'))
  ? [
      { find: /^@orchestration\/client$/, replacement: source('client/src/index.ts') },
      { find: /^@orchestration\/forms$/, replacement: source('forms/src/index.ts') },
      { find: /^@orchestration\/forms\/style\.css$/, replacement: source('forms/src/forms.css') },
      { find: /^@orchestration\/dashboard$/, replacement: source('dashboard/src/index.ts') },
      { find: /^@orchestration\/dashboard\/style\.css$/, replacement: source('dashboard/src/cases.css') }
    ]
  : [];

export default defineConfig({
  plugins: [react()],
  resolve: { alias },
  server: {
    port: Number('5175'),
    proxy: { '/engine': { target: engine, changeOrigin: true, rewrite: (path) => path.replace(/^\/engine/, '') } },
    fs: { allow: ['..', '../..'] }
  }
});
