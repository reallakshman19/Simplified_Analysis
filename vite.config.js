import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { isoDrawPreviewPlugin } from './scripts/iso-draw-runtime.mjs'
import { localAccdbConverter } from './scripts/local-accdb-converter.mjs'

// Inject build timestamp for VersionBadge component
const buildTime = new Date().toISOString();

// https://vite.dev/config/
export default defineConfig({
  base: '/Simplified_Analysis/',
  plugins: [react(), tailwindcss(), ...(process.env.VITE_ISO_DRAW_PREVIEW === '1' ? [isoDrawPreviewPlugin()] : []), localAccdbConverter(process.env.SA_LFEA_CHECKOUT, {
    checkout:process.env.SA_BM3_LFEA_CHECKOUT,profileDir:process.env.SA_BM3_PROFILE_DIR,
  })],
  define: {
    __BUILD_TIME__: JSON.stringify(buildTime),
  },
  // Workers are ES modules (started with { type: 'module' }), so the 3D Calc worker can load
  // its tasks with import() (run/tasks.js); the default 'iife' cannot split code.
  worker: { format: 'es' },
  build: {
    rollupOptions: {
      output: {
        // Large libraries in their own files, cached apart from the app code (S1).
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/[\\/]node_modules[\\/](three|three-stdlib|@react-three)[\\/]/.test(id)) return 'three';
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return 'react';
          return undefined;
        },
      },
    },
  },
  server: {
    watch: {
      ignored: ['**/benchmarks/**', '**/reports/**']
    }
  }
})
