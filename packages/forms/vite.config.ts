import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// Library build: ESM, the host application's React and MUI are not bundled; CSS lands in dist/forms.css.
// In development (vitest, and the apps of this repository) the client package is read from its source.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@orchestration/client': fileURLToPath(new URL('../client/src/index.ts', import.meta.url)) }
  },
  build: {
    lib: { entry: 'src/index.ts', formats: ['es'], fileName: 'index', cssFileName: 'forms' },
    sourcemap: true,
    rollupOptions: {
      external: (id) => /^(react|react-dom|react\/jsx-runtime|@mui\/material|@mui\/icons-material|@emotion\/react|@emotion\/styled|@orchestration\/client)(\/|$)/.test(id)
    }
  },
  test: { environment: 'node' }
});
