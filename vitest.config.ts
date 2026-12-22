import { defineConfig } from 'vitest/config'
import { resolve } from 'path'

export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    // Keep the text of CSS imported with ?raw, which Vitest otherwise blanks
    css: { include: [/\?raw$/] },
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
  },
})
