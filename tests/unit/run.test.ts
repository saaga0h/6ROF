// A run (Day 10, its end reworked on Day 11): from takeoff until the engine
// stalls and the sleigh is down. Spec, as agreed with the user:
// - A new run: the sleigh at its spawn with a warm engine and a full tank,
//   score 0, no presents in the air, no homes delivered, its clock at 0.
// - Each tick the run's clock moves on, and the sleigh and its presents step
//   as before (engine heat and fuel: tests/unit/engine.test.ts).
// - The end: the engine has stalled (cold) and the sleigh is down on the
//   street (or the ground), with fuel left or not: fuel only saves you in the
//   air. Stalled but still in the air is not the end yet: it's gliding down,
//   and boosting might still bring the engine back. After the end nothing moves.
// - Fly again = a new run (score 0, no presents, warm and refuelled, no fuel
//   canister), no reload.
// - Fuel canisters (Day 11, step 2; where and how they fall: canister.test.ts):
//   every time the streak reaches ×3 one drops, at once, unless one is still
//   in the air (only one at a time; no drop is saved up for later). ×4 and ×5
//   drop none. The sleigh catches it by flying within 4 m of it (centre to
//   centre): +30 fuel, up to a full tank, and a warm engine at once (it saves a
//   stalled one). One that lands is lost. The run says, for that step only,
//   whether one dropped, was caught or was lost (for the feed).
// - Pacing: never boosting, the run ends in about 2 minutes (110–135 s);
//   boosting 1 s in every 4 makes it last about 4 (3.5–5). Holding boost all
//   the time burns the tank fast and ends sooner than that. Warm city, cold
//   sky: the same rhythm low among the buildings outlasts it high up.
// - Best score: the highest final score of a run, kept per level in the
//   browser (as text; anything unreadable counts as no best yet). A negative
//   score is a best too, while it is the only one.
import { describe, expect, it } from 'vitest';
import { NO_CONTROLS, spawnSleigh, type Controls, type Sleigh } from '../../src/sim/flight';
import { FLOOR } from '../../src/sim/config';
import { bestAfter, bestFrom, newRun, stepRun, type Run } from '../../src/sim/run';
import type { Canister } from '../../src/sim/canister';
import { BOOST, EMPTY, at, cityWith, near } from './helpers';
import { newCannon } from '../../src/sim/presents';
import type { Building } from '../../src/sim/city';

const TICK = 1 / 60;
const FIRE: Controls = { ...NO_CONTROLS, fire: true };
const withSleigh = (over: Parameters<typeof at>[0], canister: Canister | null = null): Run => ({ ...newRun(), sleigh: at(over), canister });
// Play with controls picked by the sleigh and the run's clock until the run ends (or `limit` seconds).
function playUntil(controlsAt: (s: Sleigh, t: number) => Controls, limit = 900): Run {
  let r = newRun();
  while (!r.over && r.time < limit) r = stepRun(r, controlsAt(r.sleigh, r.time), TICK, EMPTY);
  return r;
}
const playUntilOver = (controlsAt: (t: number) => Controls) => playUntil((_, t) => controlsAt(t));

describe('a new run', () => {
  it('the sleigh at its spawn, a warm engine and a full tank, score 0, no presents, nothing delivered, clock at 0', () => {
    const r = newRun();
    expect(r.sleigh).toEqual(spawnSleigh());
    expect(r.sleigh.heat).toBe(1);
    expect(r.sleigh.fuel).toBe(100);
    expect(r.cannon.score).toBe(0);
    expect(r.cannon.presents).toEqual([]);
    expect(r.cannon.delivered).toEqual([]);
    expect(r.cannon.streak).toBe(0);
    expect(r.time).toBe(0);
    expect(r.over).toBe(false);
    expect(r.canister).toBe(null);
    expect(r.drops).toBe(0);
    expect(r.canisterNews).toBe(null);
  });
  it('fly again: after 20 s of firing at the street and boosting (presents in the air, score below 0, fuel used), a new run starts clean', () => {
    // A press every 2 s: a held Space would hit the 10-present cap, and a
    // present removed by the cap never lands, so never scores.
    let r = newRun();
    for (let i = 0; i < 20 * 60; i++) r = stepRun(r, i % 120 === 0 ? { ...FIRE, boost: true } : NO_CONTROLS, TICK, EMPTY);
    expect(r.cannon.presents.length, 'precondition: presents in the air').toBeGreaterThan(0);
    expect(r.sleigh.fuel, 'precondition: fuel used').toBeLessThan(100);
    expect(r.cannon.score, 'precondition: misses scored').toBeLessThan(0);
    const again = newRun();
    expect(again.cannon.score).toBe(0);
    expect(again.cannon.presents).toEqual([]);
    expect(again.sleigh).toEqual(spawnSleigh());
    expect(again.sleigh.fuel).toBe(100);
    expect(again.time).toBe(0);
  });
});

describe('a tick of the run', () => {
  it('moves the clock on by the tick', () => {
    let r = newRun();
    for (let i = 0; i < 90; i++) r = stepRun(r, NO_CONTROLS, TICK, EMPTY);
    near(r.time, 1.5, 1e-9, 'clock');
  });
  it('steps the sleigh and fires presents', () => {
    const r = stepRun(newRun(), FIRE, TICK, EMPTY);
    expect(r.sleigh.z).toBeLessThan(0); // flying north
    expect(r.cannon.presents).toHaveLength(1);
  });
});

describe('the end', () => {
  it('a stalled engine down on the street: the run is over', () => {
    expect(stepRun(withSleigh({ y: FLOOR, heat: 0, fuel: 0 }), NO_CONTROLS, TICK, EMPTY).over).toBe(true);
  });
  it('even with fuel left: fuel only saves you in the air', () => {
    expect(stepRun(withSleigh({ y: FLOOR, heat: 0, fuel: 100 }), NO_CONTROLS, TICK, EMPTY).over).toBe(true);
  });
  it('stalled but still in the air: not over yet, over once it is down (within 30 s from 30 m)', () => {
    let r = withSleigh({ y: 30, heat: 0, fuel: 0 });
    r = stepRun(r, NO_CONTROLS, TICK, EMPTY);
    expect(r.over).toBe(false);
    while (!r.over && r.time < 30) r = stepRun(r, NO_CONTROLS, TICK, EMPTY);
    expect(r.over).toBe(true);
    expect(r.sleigh.y).toBeLessThanOrEqual(FLOOR + 0.01);
  });
  it('on the street with the engine still running (sputtering, 0.1): not over, you can still boost back up', () => {
    expect(stepRun(withSleigh({ y: FLOOR, heat: 0.1 }), NO_CONTROLS, TICK, EMPTY).over).toBe(false);
  });
  it('after the end nothing moves: not the sleigh, the presents, a canister, the score or the clock', () => {
    const over = stepRun(withSleigh({ y: FLOOR, heat: 0 }, { x: 500, y: 60, z: 500 }), FIRE, TICK, EMPTY);
    expect(over.over).toBe(true);
    const later = stepRun(over, { ...FIRE, boost: true }, 1, EMPTY);
    expect(later).toEqual(over);
  });
});

describe('pacing: how long a run lasts', () => {
  const rhythm = (t: number) => t % 4 < 1; // boost 1 s in every 4
  const idle = playUntilOver(() => NO_CONTROLS);
  const steady = playUntilOver((t) => ({ ...NO_CONTROLS, boost: rhythm(t) }));
  const held = playUntilOver(() => BOOST);
  // Low: ↓ until under 10 m. High: ↑ until over 70 m. Both with the steady rhythm.
  const low = playUntil((s, t) => ({ ...NO_CONTROLS, boost: rhythm(t), down: s.y > 10 }));
  const high = playUntil((s, t) => ({ ...NO_CONTROLS, boost: rhythm(t), up: s.y < 70 }));

  it('never boosting: over in about 2 minutes (110–135 s)', () => {
    expect(idle.over).toBe(true);
    expect(idle.time).toBeGreaterThanOrEqual(110);
    expect(idle.time).toBeLessThanOrEqual(135);
  });
  it('boosting 1 s in every 4: about 4 minutes (3.5–5)', () => {
    expect(steady.over).toBe(true);
    expect(steady.time).toBeGreaterThanOrEqual(210);
    expect(steady.time).toBeLessThanOrEqual(300);
  });
  it('holding boost all the time burns the tank fast: over sooner than the steady rhythm', () => {
    expect(held.over).toBe(true);
    expect(held.time).toBeLessThan(steady.time - 30);
  });
  it('warm city, cold sky: the same rhythm low among the buildings outlasts it high up', () => {
    expect(low.over && high.over).toBe(true);
    expect(low.time).toBeGreaterThan(high.time + 30);
  });
});

describe('fuel canisters', () => {
  // Fired level from the spawn, a present lands on this home's rooftop after
  // ~3.67 s (paper value, tests/unit/scoring.test.ts): a new delivery.
  const HOME: Building = { minX: -6, maxX: 6, minZ: -86, maxZ: -74, height: 10, shade: 0, kind: 'house', chimneys: [] };
  const WITH_HOME = cityWith([HOME]);
  const FAR: Canister = { x: 500, y: 60, z: 500 }; // in the air, nowhere near the sleigh
  // Fire once, then fly on until the present has landed: every step's run.
  function deliver(from: Run): Run[] {
    const steps: Run[] = [];
    let r = from;
    for (let i = 0; i < 5 * 60; i++) steps.push((r = stepRun(r, i === 0 ? FIRE : NO_CONTROLS, TICK, WITH_HOME)));
    return steps;
  }
  const streakOf = (streak: number, over: Partial<Run> = {}): Run => ({ ...newRun(), cannon: { ...newCannon(), streak }, ...over });

  it('the streak reaching ×3 drops one at once: 60–150 m from the sleigh', () => {
    const steps = deliver(streakOf(2));
    const i = steps.findIndex((r) => r.cannon.streak === 3);
    expect(i, 'precondition: the delivery made it ×3').toBeGreaterThan(0);
    expect(steps[i - 1]!.canister).toBe(null);
    const r = steps[i]!;
    expect(r.canisterNews).toBe('drop');
    expect(r.drops).toBe(1);
    const dist = Math.hypot(r.canister!.x - r.sleigh.x, r.canister!.z - r.sleigh.z);
    expect(dist).toBeGreaterThanOrEqual(60 - 1e-9);
    expect(dist).toBeLessThanOrEqual(150 + 1e-9);
    expect(steps[i + 1]!.canisterNews, 'the news is for that step only').toBe(null);
  });
  it('reaching ×4 drops none', () => {
    const steps = deliver(streakOf(3));
    expect(steps.at(-1)!.cannon.streak, 'precondition: the delivery made it ×4').toBe(4);
    expect(steps.every((r) => r.canister === null && r.drops === 0)).toBe(true);
  });
  it('only one at a time: with one still in the air, reaching ×3 drops no other', () => {
    const steps = deliver(streakOf(2, { canister: FAR, drops: 1 }));
    expect(steps.at(-1)!.cannon.streak, 'precondition: the delivery made it ×3').toBe(3);
    expect(steps.every((r) => r.drops === 1 && r.canisterNews !== 'drop')).toBe(true);
    expect(steps.at(-1)!.canister!.x, 'the same one, still falling').toBe(FAR.x);
  });
  it('one that lands is lost: gone, and the run says so for that step', () => {
    let r = withSleigh({}, { x: 500, y: 3, z: 500 });
    while (r.canister && r.time < 5) r = stepRun(r, NO_CONTROLS, TICK, EMPTY);
    expect(r.canister).toBe(null);
    expect(r.canisterNews).toBe('lost');
    expect(r.sleigh.fuel, 'no fuel for a lost one').toBe(100);
  });
  it('flying into it catches it: +30 fuel and a warm engine at once; gone, and the run says so', () => {
    const r = stepRun(withSleigh({ heat: 0.4, fuel: 50 }, { x: 0, y: 33, z: 0 }), NO_CONTROLS, TICK, EMPTY);
    expect(r.canister).toBe(null);
    expect(r.canisterNews).toBe('caught');
    expect(r.sleigh.fuel).toBe(80);
    expect(r.sleigh.heat).toBe(1);
  });
  it('within 4 m of the sleigh: 3.5 m to the side catches it, 5 m above does not', () => {
    expect(stepRun(withSleigh({}, { x: 3.5, y: 30, z: 0 }), NO_CONTROLS, TICK, EMPTY).canisterNews).toBe('caught');
    const missed = stepRun(withSleigh({ fuel: 50 }, { x: 0, y: 35, z: 0 }), NO_CONTROLS, TICK, EMPTY);
    expect(missed.canister).not.toBe(null);
    expect(missed.sleigh.fuel).toBe(50);
  });
  it('up to a full tank: 90 + 30 is 100', () => {
    expect(stepRun(withSleigh({ fuel: 90 }, { x: 0, y: 33, z: 0 }), NO_CONTROLS, TICK, EMPTY).sleigh.fuel).toBe(100);
  });
  it('it saves a stalled engine: warm again, and the run goes on', () => {
    const r = stepRun(withSleigh({ y: 10, heat: 0, fuel: 0 }, { x: 0, y: 13, z: 0 }), NO_CONTROLS, TICK, EMPTY);
    expect(r.sleigh.heat).toBe(1);
    expect(r.sleigh.fuel).toBe(30);
    expect(r.over).toBe(false);
  });
});

describe('best score', () => {
  it('the higher of the best so far and the final score; the first run sets it, even below 0', () => {
    expect(bestAfter(null, -5)).toBe(-5);
    expect(bestAfter(null, 0)).toBe(0);
    expect(bestAfter(30, 10)).toBe(30);
    expect(bestAfter(30, 45)).toBe(45);
    expect(bestAfter(-5, -12)).toBe(-5);
  });
  it('read back from the browser: a whole number, else no best yet', () => {
    expect(bestFrom('120')).toBe(120);
    expect(bestFrom('-7')).toBe(-7);
    expect(bestFrom(null)).toBe(null);
    expect(bestFrom('')).toBe(null);
    expect(bestFrom('abc')).toBe(null);
    expect(bestFrom('1.5')).toBe(null);
  });
});
