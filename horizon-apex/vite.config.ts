import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 5196,
    strictPort: true,
    host: true,
  },
  preview: {
    port: 5196,
    strictPort: true,
    host: true,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
});
