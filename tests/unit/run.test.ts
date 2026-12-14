// A run (Day 10): from takeoff until the heavy snow brings the sleigh down.
// Spec, as agreed with the user:
// - A new run: the sleigh at its spawn with no snow load, score 0, no
//   presents in the air, no homes delivered, its clock at 0.
// - Each tick the run's clock moves on, the snowfall is snowfallAt(clock),
//   and the sleigh and its presents step as before.
// - It snows harder and harder: the snowfall starts light and grows all the
//   time, so in the end nobody can shake snow off fast enough (the Tetris effect).
// - The end: the snow load is full and the sleigh is down on the street (or
//   the ground). Full but still in the air is not the end yet: it's coming
//   down, and shaking might still save it. After the end nothing moves.
// - Fly again = a new run (score 0, no presents), no reload.
// - Pacing: doing nothing, the run ends in about 2 minutes; steady shaking
//   (boost 1 s in every 3, A/D switched every 2 s) makes it last about 4
//   (3.5–5); frantic shaking lasts longer still, but under 10 minutes.
// - Best score: the highest final score of a run, kept per level in the
//   browser (as text; anything unreadable counts as no best yet). A negative
//   score is a best too, while it is the only one.
import { describe, expect, it } from 'vitest';
import { NO_CONTROLS, spawnSleigh, type Controls } from '../../src/sim/flight';
import { FLOOR } from '../../src/sim/config';
import { snowfallAt } from '../../src/sim/snowfall';
import { bestAfter, bestFrom, newRun, stepRun, type Run } from '../../src/sim/run';
import { EMPTY, at, near } from './helpers';

const TICK = 1 / 60;
const FIRE: Controls = { ...NO_CONTROLS, fire: true };
const withSleigh = (over: Parameters<typeof at>[0]): Run => ({ ...newRun(), sleigh: at(over) });
// Play with controls picked by the run's clock until the run ends (or `limit` seconds).
function playUntilOver(controlsAt: (t: number) => Controls, limit = 900): Run {
  let r = newRun();
  while (!r.over && r.time < limit) r = stepRun(r, controlsAt(r.time), TICK, EMPTY);
  return r;
}

describe('a new run', () => {
  it('the sleigh at its spawn, no snow load, score 0, no presents, nothing delivered, clock at 0', () => {
    const r = newRun();
    expect(r.sleigh).toEqual(spawnSleigh());
    expect(r.sleigh.snowLoad).toBe(0);
    expect(r.cannon.score).toBe(0);
    expect(r.cannon.presents).toEqual([]);
    expect(r.cannon.delivered).toEqual([]);
    expect(r.cannon.streak).toBe(0);
    expect(r.time).toBe(0);
    expect(r.over).toBe(false);
  });
  it('fly again: after 20 s of firing at the street (presents in the air, score below 0), a new run starts clean', () => {
    // A press every 2 s: a held Space would hit the 10-present cap, and a
    // present removed by the cap never lands, so never scores.
    let r = newRun();
    for (let i = 0; i < 20 * 60; i++) r = stepRun(r, i % 120 === 0 ? FIRE : NO_CONTROLS, TICK, EMPTY);
    expect(r.cannon.presents.length, 'precondition: presents in the air').toBeGreaterThan(0);
    expect(r.cannon.score, 'precondition: misses scored').toBeLessThan(0);
    const again = newRun();
    expect(again.cannon.score).toBe(0);
    expect(again.cannon.presents).toEqual([]);
    expect(again.sleigh).toEqual(spawnSleigh());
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
  it('snow piles on at the snowfall of the run clock: flying straight for 30 s, the load is its sum', () => {
    let r = newRun();
    for (let i = 0; i < 30 * 60; i++) r = stepRun(r, NO_CONTROLS, TICK, EMPTY);
    let sum = 0; // midpoint rule, 1 ms steps
    for (let t = 0.0005; t < 30; t += 0.001) sum += snowfallAt(t) * 0.001;
    near(r.sleigh.snowLoad, sum, 0.01 * sum, 'load');
  });
});

describe('the snowfall', () => {
  it('starts light and grows all the time, for as long as anyone can fly', () => {
    expect(snowfallAt(0)).toBeGreaterThan(0);
    for (let t = 1; t <= 1800; t++) expect(snowfallAt(t), `${t} s`).toBeGreaterThan(snowfallAt(t - 1));
  });
});

describe('the end', () => {
  it('a full load down on the street: the run is over', () => {
    expect(stepRun(withSleigh({ y: FLOOR, snowLoad: 1 }), NO_CONTROLS, TICK, EMPTY).over).toBe(true);
  });
  it('a full load still in the air: not over yet, over once it is down (within 10 s from 30 m)', () => {
    let r = withSleigh({ y: 30, snowLoad: 1 });
    r = stepRun(r, NO_CONTROLS, TICK, EMPTY);
    expect(r.over).toBe(false);
    while (!r.over && r.time < 10) r = stepRun(r, NO_CONTROLS, TICK, EMPTY);
    expect(r.over).toBe(true);
    expect(r.sleigh.y).toBeLessThanOrEqual(FLOOR + 0.01);
  });
  it('on the street but not full (0.9): not over, you can still fight', () => {
    expect(stepRun(withSleigh({ y: FLOOR, snowLoad: 0.9 }), NO_CONTROLS, TICK, EMPTY).over).toBe(false);
  });
  it('after the end nothing moves: not the sleigh, the presents, the score or the clock', () => {
    const over = stepRun(withSleigh({ y: FLOOR, snowLoad: 1 }), FIRE, TICK, EMPTY);
    expect(over.over).toBe(true);
    const later = stepRun(over, FIRE, 1, EMPTY);
    expect(later).toEqual(over);
  });
});

describe('pacing: how long a run lasts', () => {
  const idle = playUntilOver(() => NO_CONTROLS);
  const steady = playUntilOver((t) => ({ ...NO_CONTROLS, boost: t % 3 < 1, slideLeft: Math.floor(t / 2) % 2 === 0, slideRight: Math.floor(t / 2) % 2 === 1 }));
  const frantic = playUntilOver((t) => ({ ...NO_CONTROLS, boost: true, slideLeft: Math.floor(t / 0.5) % 2 === 0, slideRight: Math.floor(t / 0.5) % 2 === 1 }));

  it('doing nothing: over in about 2 minutes (110–135 s)', () => {
    expect(idle.over).toBe(true);
    expect(idle.time).toBeGreaterThanOrEqual(110);
    expect(idle.time).toBeLessThanOrEqual(135);
  });
  it('steady shaking: about 4 minutes (3.5–5)', () => {
    expect(steady.over).toBe(true);
    expect(steady.time).toBeGreaterThanOrEqual(210);
    expect(steady.time).toBeLessThanOrEqual(300);
  });
  it('frantic shaking: longer still, but the snow wins within 10 minutes', () => {
    expect(frantic.over).toBe(true);
    expect(frantic.time).toBeGreaterThan(steady.time);
    expect(frantic.time).toBeLessThan(600);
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
