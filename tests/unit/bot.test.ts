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
import { describe, expect, it } from 'vitest';
import { LIMIT, playRun, type BotRun } from '../../src/bot/bot';
import type { Level } from '../../src/sim/levels';

const SEED = 1225;
const runs = new Map<Level, BotRun>();
const played = (level: Level) => runs.get(level) ?? runs.set(level, playRun(SEED, level)).get(level)!;
const SLOW = 180_000; // a whole run is up to 54 000 ticks

describe('the bot plays whole runs', () => {
  for (const level of ['easy', 'hard'] as const) {
    it(`${level}: every shot delivers; 10 homes or more, a canister caught, at most 2 crashes`, () => {
      const r = played(level);
      expect(r.level).toBe(level);
      expect(r.shots, 'every shot delivers').toBe(r.deliveries);
      expect(r.misses).toBe(0);
      expect(r.deliveries).toBeGreaterThanOrEqual(10);
      expect(r.score).toBeGreaterThan(0);
      expect(r.drops, 'a streak of 3 drops a canister').toBeGreaterThanOrEqual(1);
      expect(r.catches, 'and it goes for it').toBeGreaterThanOrEqual(1);
      expect(r.crashes).toBeLessThanOrEqual(2);
    }, SLOW);
  }

  it('old school: the wind throws some shots off, but it still delivers and scores', () => {
    const r = played('oldschool');
    expect(r.deliveries).toBeGreaterThanOrEqual(3);
    expect(r.score).toBeGreaterThan(0);
    expect(r.shots).toBeGreaterThanOrEqual(r.deliveries + r.misses);
  }, SLOW);

  it('a run ends (the engine stalled, the sleigh down) or hits the limit, and says which', () => {
    expect(LIMIT).toBe(15 * 60);
    for (const level of ['easy', 'hard', 'oldschool'] as const) {
      const r = played(level);
      if (r.ended === 'limit') expect(r.seconds, level).toBeCloseTo(LIMIT, 1);
      else expect(r.seconds, level).toBeLessThan(LIMIT);
      expect(r.seconds, level).toBeGreaterThan(60);
    }
    const short = playRun(SEED, 'hard', 20);
    expect(short.ended).toBe('limit');
    expect(short.seconds).toBeCloseTo(20, 1);
  }, SLOW);

  it('easy and hard come out the same (same rules, the bot sees the same)', () => {
    expect({ ...played('easy'), level: 'hard' }).toEqual(played('hard'));
  }, SLOW);

  it('same seed, same level: the same run', () => {
    expect(playRun(SEED, 'oldschool', 60)).toEqual(playRun(SEED, 'oldschool', 60));
    expect({ ...playRun(7, 'hard', 60), seed: SEED }, 'another city: another run').not.toEqual(playRun(SEED, 'hard', 60));
  }, SLOW);
});
