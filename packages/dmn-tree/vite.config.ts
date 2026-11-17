import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Library build: one ESM file; React is the application's own
export default defineConfig({
  plugins: [react()],
  build: {
    lib: { entry: 'src/index.ts', formats: ['es'], fileName: 'index' },
    sourcemap: true,
    rollupOptions: { external: ['react', 'react/jsx-runtime'] }
  },
  // the parser reads XML with the browser's DOMParser; jsdom provides one for the tests
  test: { environment: 'jsdom' }
});
