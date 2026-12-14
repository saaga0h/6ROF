// Heavy snow (Day 10): what ends a run. Spec, as agreed with the user:
// - It snows harder and harder as the run goes on (the snowfall, in snow load
//   per second; tests/unit/run.test.ts). Snow piles on the sleigh: its snow
//   load, from 0 (none) to 1 (full), never outside that.
// - The load sinks the sleigh: climbing (↑ or nose-up) weakens and it drifts
//   down. A light load is barely felt; at a full load it can't climb at all
//   and comes down. It doesn't slow the sleigh or turn it.
// - A skilled Santa shakes snow off: boost (S/Shift) shakes it off steadily
//   while held, and the side thrusters (A/D) flick off a chunk whenever they
//   change speed: a push from rest, letting go, and most of all switching
//   left↔right (about twice a push). Holding A steady, or flying straight,
//   shakes nothing off.
// - A crash doesn't shake snow off.
// step() takes the snowfall as its last argument (0 by default: no snow).
import { describe, expect, it } from 'vitest';
import { NO_CONTROLS, step, type Controls, type Sleigh } from '../../src/sim/flight';
import { CALM } from '../../src/sim/wind';
import { FLOOR, MAX_PITCH, STRAFE_SPEED } from '../../src/sim/config';
import { BOOST, EMPTY, UP, WALL, at, cityWith, hold, near } from './helpers';

const TICK = 1 / 60;
const A: Controls = { ...NO_CONTROLS, slideLeft: true };
const D: Controls = { ...NO_CONTROLS, slideRight: true };
// Hold controls for `seconds` in a constant snowfall (0: the load only changes by shaking).
function fly(s: Sleigh, c: Controls, seconds: number, snowfall = 0, city = EMPTY): Sleigh {
  for (let i = 0; i < Math.round(seconds * 60); i++) s = step(s, c, TICK, city, CALM, snowfall);
  return s;
}
const loaded = (snowLoad: number, over: Partial<Sleigh> = {}) => at({ y: 40, snowLoad, ...over });
const shaken = (from: Sleigh, c: Controls, seconds: number) => from.snowLoad - fly(from, c, seconds).snowLoad;

describe('the snow load', () => {
  it('a new sleigh has none, and no snowfall means no load: flight exactly as before', () => {
    expect(at({}).snowLoad).toBe(0);
    expect(fly(at({}), UP, 2, 0)).toEqual(hold(at({}), UP, 2));
    expect(step(at({}), UP, 2, EMPTY, CALM, 0)).toEqual(step(at({}), UP, 2, EMPTY));
  });
  it('builds up at the snowfall: 0.01 a second for 10 s flying straight is 0.1', () => {
    near(fly(at({}), NO_CONTROLS, 10, 0.01).snowLoad, 0.1, 1e-9, 'load');
  });
  it('never above full, never below none', () => {
    expect(fly(loaded(0.99), NO_CONTROLS, 1, 0.1).snowLoad).toBe(1);
    expect(fly(loaded(0.001), BOOST, 1).snowLoad).toBe(0);
  });
  it('keeps building while stunned after a crash, and the crash shakes none off', () => {
    let s = at({ x: 0, y: 10, z: 0, snowLoad: 0.5 }); // straight into WALL (south face at z = −10)
    let crashed = false;
    for (let i = 0; i < 5 * 60; i++) {
      s = step(s, NO_CONTROLS, TICK, cityWith([WALL]), CALM, 0);
      crashed ||= s.crashed;
    }
    expect(crashed, 'precondition: it crashed').toBe(true);
    near(s.snowLoad, 0.5, 1e-9, 'load after crash and recovery');
    const stunned = at({ y: 10, crashed: true, stunLeft: 2, snowLoad: 0.5 });
    near(fly(stunned, NO_CONTROLS, 1, 0.01).snowLoad, 0.51, 1e-9, 'load while stunned');
  });
});

describe('the load sinks the sleigh', () => {
  const rise = (s: Sleigh, c: Controls, seconds: number) => fly(s, c, seconds).y - s.y;
  const unloaded = rise(loaded(0), UP, 2); // the ↑ climb without snow, ~18 m in 2 s

  it('a light load (0.1) is barely felt: ↑ climbs at least 95% as high, level flight sinks under 0.2 m a second', () => {
    expect(rise(loaded(0.1), UP, 2)).toBeGreaterThanOrEqual(0.95 * unloaded);
    expect(rise(loaded(0.1), NO_CONTROLS, 1)).toBeGreaterThan(-0.2);
    expect(rise(loaded(0.1), NO_CONTROLS, 1), 'but it does sink').toBeLessThan(0);
  });
  it('half a load: ↑ still climbs, but at most 80% as high; level flight sinks at least 1 m a second', () => {
    const r = rise(loaded(0.5), UP, 2);
    expect(r).toBeGreaterThan(0);
    expect(r).toBeLessThanOrEqual(0.8 * unloaded);
    expect(rise(loaded(0.5), NO_CONTROLS, 1)).toBeLessThanOrEqual(-1);
  });
  it('more load, more sinking', () => {
    const sinks = [0, 0.25, 0.5, 0.75, 1].map((l) => rise(loaded(l), NO_CONTROLS, 1));
    for (let i = 1; i < sinks.length; i++) expect(sinks[i]).toBeLessThan(sinks[i - 1]!);
  });
  it('a full load: no climbing at all, even holding ↑ nose-up; from the ceiling to the street within 15 s (checked every tick)', () => {
    let s = at({ y: 80, pitch: MAX_PITCH, aimPitch: MAX_PITCH, snowLoad: 1 });
    let down = false;
    for (let i = 1; i <= 15 * 60 && !down; i++) {
      const next = step(s, UP, TICK, EMPTY, CALM, 0);
      expect(next.y, `tick ${i}`).toBeLessThanOrEqual(s.y + 1e-9);
      s = next;
      down = s.y <= FLOOR + 1e-6;
    }
    expect(down, 'reached the street').toBe(true);
  });
  it("doesn't slow or turn it: same speed and path over the ground", () => {
    for (const c of [NO_CONTROLS, BOOST]) {
      const [light, heavy] = [fly(loaded(0), c, 3), fly(loaded(0.8), c, 3)];
      near(heavy.speed, light.speed, 1e-9, 'speed');
      near(heavy.x, light.x, 1e-9, 'x');
      near(heavy.z, light.z, 1e-9, 'z');
      near(heavy.heading, light.heading, 1e-9, 'heading');
    }
  });
});

describe('shaking snow off', () => {
  const HALF = loaded(0.5);
  it('flying straight, or holding A steady, shakes nothing off', () => {
    near(shaken(HALF, NO_CONTROLS, 5), 0, 1e-9, 'straight');
    near(shaken(loaded(0.5, { slide: -STRAFE_SPEED }), A, 5), 0, 1e-9, 'A held, thruster already at full');
  });
  it('boost shakes it off steadily while held: 2 s twice as much as 1 s', () => {
    const one = shaken(HALF, BOOST, 1);
    expect(one).toBeGreaterThan(0);
    near(shaken(HALF, BOOST, 2), 2 * one, 1e-9, '2 s of boost');
  });
  it('an A push from rest flicks off a chunk, once: holding on longer adds (almost) nothing', () => {
    const push = shaken(HALF, A, 3);
    expect(push).toBeGreaterThan(0);
    near(shaken(HALF, A, 6), push, 0.02 * push, 'held twice as long');
    near(shaken(HALF, D, 3), push, 1e-9, 'D is the same');
  });
  it('letting go flicks off about as much as the push', () => {
    const push = shaken(HALF, A, 3);
    near(shaken(loaded(0.5, { slide: -STRAFE_SPEED }), NO_CONTROLS, 3), push, 0.02 * push, 'release');
  });
  it('switching left↔right flicks off about twice a push from rest', () => {
    const push = shaken(HALF, A, 3);
    const flip = shaken(loaded(0.5, { slide: -STRAFE_SPEED }), D, 3);
    expect(flip / push).toBeGreaterThanOrEqual(1.8);
    expect(flip / push).toBeLessThanOrEqual(2.2);
  });
});
