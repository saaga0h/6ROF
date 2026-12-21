// The bot plays a whole run on old school (spec: bot.test.ts; ~14 s, so in a file of its own).
import { describe, expect, it } from 'vitest';
import { playRun } from '../../src/bot/bot';
import { SEED, SLOW, endsOrStops } from './bot-checks';

describe('the bot plays a whole run on old school', () => {
  it('the wind throws some shots off, but it still delivers and scores; it ends or hits the limit', () => {
    const r = playRun(SEED, 'oldschool');
    expect(r.deliveries).toBeGreaterThanOrEqual(3);
    expect(r.score).toBeGreaterThan(0);
    expect(r.shots).toBeGreaterThanOrEqual(r.deliveries + r.misses);
    endsOrStops(r);
  }, SLOW);
});
