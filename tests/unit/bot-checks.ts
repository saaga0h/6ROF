// What a whole run of the bot must show (spec: bot.test.ts), shared by the
// per-level files so Vitest plays the levels' runs side by side.
import { expect } from 'vitest';
import { LIMIT, type BotRun } from '../../src/bot/bot';

export const SEED = 1225;
export const SLOW = 180_000; // a whole run is up to 54 000 ticks

// Easy and hard (calm air): every shot delivers; 10 homes or more, a canister caught, at most 2 crashes.
export function playsWell(r: BotRun) {
  expect(r.shots, 'every shot delivers').toBe(r.deliveries);
  expect(r.misses).toBe(0);
  expect(r.deliveries).toBeGreaterThanOrEqual(10);
  expect(r.score).toBeGreaterThan(0);
  expect(r.drops, 'a streak of 3 drops a canister').toBeGreaterThanOrEqual(1);
  expect(r.catches, 'and it goes for it').toBeGreaterThanOrEqual(1);
  expect(r.crashes, 'its own crashes (coal apart)').toBeLessThanOrEqual(2);
}

// A run ends (the engine stalled, the sleigh down) or hits the limit, and says which.
export function endsOrStops(r: BotRun) {
  if (r.ended === 'limit') expect(r.seconds).toBeCloseTo(LIMIT, 1);
  else expect(r.seconds).toBeLessThan(LIMIT);
  expect(r.seconds).toBeGreaterThan(60);
}
