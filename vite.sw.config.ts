import { defineConfig } from 'vite'

/**
 * Separate Vite build config for the service worker.
 * Produces dist/sw.js as a self-contained IIFE bundle
 * with the workbox __WB_MANIFEST placeholder intact.
 */
export default defineConfig({
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  build: {
    lib: {
      entry: 'src/sw.ts',
      formats: ['iife'],
      name: 'sw',
      fileName: () => 'sw.js',
    },
    outDir: 'dist',
    emptyOutDir: false,
    rollupOptions: {
      output: {
        entryFileNames: 'sw.js',
        inlineDynamicImports: true,
      },
    },
  },
})
