// The bot plays a whole run on hard (spec: bot.test.ts; ~12 s, so in a file of its own).
import { describe, expect, it } from 'vitest';
import { playRun } from '../../src/bot/bot';
import { SEED, SLOW, endsOrStops, playsWell } from './bot-checks';

describe('the bot plays a whole run on hard', () => {
  it('every shot delivers; 10 homes or more, a canister caught, at most 2 crashes; it ends or hits the limit', () => {
    const r = playRun(SEED, 'hard');
    expect(r.level).toBe('hard');
    playsWell(r);
    endsOrStops(r);
  }, SLOW);
});
