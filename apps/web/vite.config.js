/**
 * Vite Configuration for APIWatch Frontend
 * Integrates React plugin and Tailwind CSS v4 Vite plugin
 */
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('/clsx/') || id.includes('/tailwind-merge/')) {
            return 'vendor-core';
          }
          if (id.includes('/recharts/') || id.includes('/victory-vendor/')) {
            return 'vendor-charts';
          }
          if (id.includes('/@xyflow/') || id.includes('/@dagrejs/')) {
            return 'vendor-flow';
          }
          if (id.includes('/lucide-react/')) {
            return 'vendor-icons';
          }
          if (
            id.includes('/node_modules/react/') ||
            id.includes('/node_modules/react-dom/') ||
            id.includes('/node_modules/react-router') ||
            id.includes('/node_modules/scheduler/')
          ) {
            return 'vendor-react';
          }
          if (
            id.includes('/@tanstack/') ||
            id.includes('/axios/') ||
            id.includes('/zod/') ||
            id.includes('/cmdk/')
          ) {
            return 'vendor-core';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    open: false,
  },
});
