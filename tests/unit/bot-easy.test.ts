// The bot plays a whole run on easy (spec: bot.test.ts; ~12 s, so in a file of its own).
import { describe, expect, it } from 'vitest';
import { playRun } from '../../src/bot/bot';
import { SEED, SLOW, endsOrStops, playsWell } from './bot-checks';

describe('the bot plays a whole run on easy', () => {
  it('every shot delivers; 10 homes or more, a canister caught, at most 2 crashes; it ends or hits the limit', () => {
    const r = playRun(SEED, 'easy');
    expect(r.level).toBe('easy');
    playsWell(r);
    endsOrStops(r);
  }, SLOW);
});
