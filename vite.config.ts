import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  base: './',
  // Keep the sprite catalog out of the entry bundle and cache each image independently.
  build: { assetsInlineLimit: path => path.includes('/art/runtime/') ? false : undefined },
  server: { host: true, port: 5173 },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    silent: false,
  },
})
