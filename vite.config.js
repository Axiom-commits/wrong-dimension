import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { host: true },
  build: {
    target: 'es2019',
    chunkSizeWarningLimit: 1500,
  },
});
