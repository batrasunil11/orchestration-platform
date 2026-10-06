import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Library build: ESM, the host's React, MUI and the sibling packages stay external; CSS lands in dist/dashboard.css.
const sibling = (name: string) => fileURLToPath(new URL(`../${name}/src/index.ts`, import.meta.url));

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const EXTERNAL = [...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.peerDependencies ?? {}), 'react/jsx-runtime'];

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@orchestration/client': sibling('client'), '@orchestration/forms': sibling('forms') }
  },
  build: {
    lib: { entry: 'src/index.ts', formats: ['es'], fileName: 'index', cssFileName: 'dashboard' },
    sourcemap: true,
    rollupOptions: {
      // every dependency and peer dependency is installed by the application, never bundled into the library
      external: (id) => EXTERNAL.some((dep) => id === dep || id.startsWith(`${dep}/`))
    }
  },
  test: { environment: 'node' }
});
