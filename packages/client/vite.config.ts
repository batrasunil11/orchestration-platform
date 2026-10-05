import { defineConfig } from 'vite';

// Library build: one ESM file, no bundled dependencies (the package has none at run time)
export default defineConfig({
  build: {
    lib: { entry: 'src/index.ts', formats: ['es'], fileName: 'index' },
    sourcemap: true
  }
});
