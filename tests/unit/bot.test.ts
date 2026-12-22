// The bot (Day 15): a player made of code that flies whole runs on the sim,
// with no browser, to see how the game plays out (npm run balance prints its
// runs for difficulty tuning). Spec, as agreed with the user:
// - It plays like a player: each tick it only picks controls (keys); the run
//   steps by the game's own rules (stepRun), with the level's wind on old school.
// - It aims with the exact landing prediction (predictLanding, easy's
//   headlight) on every level: it fires single presses (never holds Space),
//   only when a present would deliver to a home not delivered to and no
//   present of its own is already heading for. On easy and hard (calm air)
//   every shot delivers: no misses, nothing landing again. Old school's wind
//   throws some off.
// - It plays well enough to mean something: on easy and hard a run delivers
//   to 10 homes or more, scores above 0, gets a fuel canister dropped and
//   catches one, and crashes at most twice. On old school it still delivers
//   (3 or more) and scores above 0.
// - A run lasts until it ends (the engine stalls and the sleigh is down) or
//   hits the limit (15 minutes of game time by default): it says which.
// - Easy and hard play by the same rules and the bot sees the same on both,
//   so they come out the same.
// - Same seed, same level: the same run.
// - Karjupukki (Day 16): if he comes (BotRun.boss: 'won', 'lost', or
//   'unfinished' when the run ended first; null: never came), it chases him
//   and fires whenever a present would reach him (giftInSight, like a home).
//   Whether he comes and how it goes is for the balance report: a bot that
//   never misses holds ×5 nearly all run, and he needs four ×5 streaks. A lump
//   of his coal hitting is counted apart (coalHits), not as one of its crashes.
// A whole run takes ~12 s, so each level's is in its own file
// (bot-easy/-hard/-oldschool.test.ts), and Vitest plays them side by side;
// here only short runs.
import { describe, expect, it } from 'vitest';
import { LIMIT, playRun } from '../../src/bot/bot';
import { SEED, SLOW } from './bot-checks';

describe('the bot, on short runs', () => {
  it('the limit is 15 minutes of game time; a run stopped by it says so', () => {
    expect(LIMIT).toBe(15 * 60);
    const short = playRun(SEED, 'hard', 20);
    expect(short.ended).toBe('limit');
    expect(short.seconds).toBeCloseTo(20, 1);
  }, SLOW);

  it('easy and hard come out the same (same rules, the bot sees the same)', () => {
    const [easy, hard] = [playRun(SEED, 'easy', 120), playRun(SEED, 'hard', 120)];
    expect(hard.deliveries, 'precondition: it played').toBeGreaterThan(0);
    expect({ ...easy, level: 'hard' }).toEqual(hard);
  }, SLOW);

  it('same seed, same level: the same run', () => {
    expect(playRun(SEED, 'oldschool', 60)).toEqual(playRun(SEED, 'oldschool', 60));
    expect({ ...playRun(7, 'hard', 60), seed: SEED }, 'another city: another run').not.toEqual(playRun(SEED, 'hard', 60));
  }, SLOW);
});
