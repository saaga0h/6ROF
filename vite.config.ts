import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './', // relative asset paths: works on any host or sub-path
  build: { chunkSizeWarningLimit: 1000 }, // three.js is ~700 kB; fine for a game
  server: { port: 5173, strictPort: true },
  preview: { port: 4174, strictPort: true },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
});
