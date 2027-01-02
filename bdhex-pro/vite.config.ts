import { defineConfig } from 'vite';

// base './' is mandatory for file/WebView serving (no leading-slash assets).
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 1000,
  },
  server: { host: true, port: 5173 },
});
