import { defineConfig } from 'vitest/config';

// `npm run balance`: the bot plays whole runs and prints how they went
// (tests/balance/). Kept out of `npm test`: it takes a few minutes.
export default defineConfig({
  test: {
    include: ['tests/balance/**/*.test.ts'],
    environment: 'node',
  },
});
