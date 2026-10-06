import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// Library build: ESM, the host's React, MUI and the sibling packages stay external; CSS lands in dist/dashboard.css.
const sibling = (name: string) => fileURLToPath(new URL(`../${name}/src/index.ts`, import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@orchestration/client': sibling('client'), '@orchestration/forms': sibling('forms') }
  },
  build: {
    lib: { entry: 'src/index.ts', formats: ['es'], fileName: 'index', cssFileName: 'dashboard' },
    sourcemap: true,
    rollupOptions: {
      external: (id) => /^(react|react-dom|react\/jsx-runtime|@mui\/material|@mui\/icons-material|@emotion\/react|@emotion\/styled|@orchestration\/client|@orchestration\/forms)(\/|$)/.test(id)
    }
  },
  test: { environment: 'node' }
});
