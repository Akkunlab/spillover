import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'unit', include: ['tests/*.test.ts'], environment: 'node' } },
      { test: { name: 'dom', include: ['tests/dom/*.test.ts'], environment: 'happy-dom' } },
    ],
  },
})
