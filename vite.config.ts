import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './', // relative asset paths: works on any host or sub-path
  build: { chunkSizeWarningLimit: 1000 }, // three.js is ~700 kB; fine for a game
  server: { port: 5173, strictPort: true },
  preview: { port: 4174, strictPort: true },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    // The old-town alley check takes ~2 s locally but ~7 s on a CI runner;
    // the 5 s default made it flaky there. The limit is only a hang guard.
    testTimeout: 20_000,
  },
});
