import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'], testTimeout: 20000,
    // Vite has to load Rapier's wasm: Node would give it a second copy of its JavaScript half.
    server: { deps: { inline: [/@dimforge/] } },
  },
})
