import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Library build: ESM, the host application's React and MUI are not bundled; CSS lands in dist/forms.css.
// In development (vitest, and the apps of this repository) the client package is read from its source.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const EXTERNAL = [...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.peerDependencies ?? {}), 'react/jsx-runtime'];

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@orchestration/client': fileURLToPath(new URL('../client/src/index.ts', import.meta.url)) }
  },
  build: {
    lib: { entry: 'src/index.ts', formats: ['es'], fileName: 'index', cssFileName: 'forms' },
    sourcemap: true,
    rollupOptions: {
      // every dependency and peer dependency is installed by the application, never bundled into the library
      external: (id) => EXTERNAL.some((dep) => id === dep || id.startsWith(`${dep}/`))
    }
  },
  test: { environment: 'node' }
});
