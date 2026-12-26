import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) {
            return 'three-vendor';
          }
          if (id.includes('node_modules/@gltf-transform') || id.includes('node_modules/meshoptimizer')) {
            return 'gltf-vendor';
          }
          if (id.includes('node_modules/jszip')) {
            return 'jszip-vendor';
          }
          return undefined;
        },
      },
    },
  },
});
