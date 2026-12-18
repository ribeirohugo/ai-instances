import { defineConfig } from 'vitest/config'

// Unit tests for code that runs without Electron (src/shared, src/main helpers,
// src/renderer formatting) and for the settings of the Store package (msix).
// electron.vite.config.ts builds the app itself.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'msix/*.test.mjs'],
    environment: 'node'
  }
})
