// The cold engine (Day 11): what ends a run now. Spec, as agreed with the user:
// - The sleigh's boost is a rocket engine. Its engine heat goes from 1 (warm)
//   down to 0 (cold). A new sleigh has a warm engine and a full tank of fuel (100).
// - Boost warms the engine and burns fuel, steadily: a full tank is about 40 s
//   of boost (35–45). Cruising burns none and cools the engine, steadily:
//   faster high up, slower low among the buildings (warm city, cold sky): at
//   70 m at least twice as fast as at 5 m. A stunned sleigh cools too, and
//   boost does nothing while stunned.
// - Heat 0.25 and up, it flies exactly like a warm engine. Below that it
//   sputters: climbing (↑ or nose-up) weakens and it drifts down, the colder
//   the more. Boost still works and warms it back.
// - Cold (0), the engine stalls: no climbing at all, it slows below cruise
//   speed and glides down, still steering; gently enough that gliding onto the
//   street doesn't crash, though a steep dive still does (the ground works as
//   before). Boost brings it back to life, while there's fuel.
// - An empty tank: boost does nothing, no speed and no warmth.
// - A stalled sleigh down on the street ends the run: tests/unit/run.test.ts.
// - Day 12, a crash leaks fuel: while stunned, fuel drips out steadily, 4 a
//   second, until the sleigh recovers; the stun is longer the harder the hit,
//   so a crash at full speed leaks about 12, at cruise about 7. Never below 0.
//   A bounce (a glancing hit) leaks none. leakAhead(sleigh) is how much a
//   stunned sleigh will still lose before it recovers (0 if not stunned).
import { describe, expect, it } from 'vitest';
import { NO_CONTROLS, step, type Controls, type Sleigh } from '../../src/sim/flight';
import { CRUISE_SPEED, FLOOR, MAX_PITCH } from '../../src/sim/config';
import { leakAhead } from '../../src/sim/engine';
import { BOOST, EMPTY, LEFT, UP, WALL, at, cityWith, crashesWithin, near } from './helpers';

const TICK = 1 / 60;
// Hold controls for `seconds`, one step per tick.
function fly(s: Sleigh, c: Controls, seconds: number): Sleigh {
  for (let i = 0; i < Math.round(seconds * 60); i++) s = step(s, c, TICK, EMPTY);
  return s;
}
const engine = (heat: number, over: Partial<Sleigh> = {}) => at({ y: 40, heat, ...over });
const rise = (s: Sleigh, c: Controls, seconds: number) => fly(s, c, seconds).y - s.y;
const cooled = (s: Sleigh, seconds: number) => s.heat - fly(s, NO_CONTROLS, seconds).heat;
const where = (s: Sleigh) => [s.x, s.y, s.z, s.speed, s.heading, s.pitch];

describe('engine heat', () => {
  it('a new sleigh: a warm engine and a full tank', () => {
    expect(at({}).heat).toBe(1);
    expect(at({}).fuel).toBe(100);
  });
  it('cruising cools it, steadily: 10 s twice as much as 5 s', () => {
    const five = cooled(engine(0.8), 5);
    expect(five).toBeGreaterThan(0);
    near(cooled(engine(0.8), 10), 2 * five, 1e-9, '10 s');
  });
  it('never below cold', () => {
    expect(fly(engine(0.01), NO_CONTROLS, 10).heat).toBe(0);
  });
  it('boost warms it: from cold it warms up, and never above warm', () => {
    expect(fly(engine(0), BOOST, 1).heat).toBeGreaterThan(0);
    expect(fly(engine(0.9), BOOST, 20).heat).toBe(1);
  });
  it('cold sky, warm city: at 70 m it cools at least twice as fast as at 5 m above the street', () => {
    const [high, low] = [cooled(engine(0.8, { y: 70 }), 5), cooled(engine(0.8, { y: 5 }), 5)];
    expect(low).toBeGreaterThan(0);
    expect(high).toBeGreaterThanOrEqual(2 * low);
  });
  it('a stunned sleigh keeps cooling, and boost does nothing then: no warmth, no fuel burnt (only the leak)', () => {
    const stunned = at({ y: 10, crashed: true, stunLeft: 2, heat: 0.8 });
    expect(fly(stunned, NO_CONTROLS, 1).heat).toBeLessThan(0.8);
    const boosted = fly(stunned, BOOST, 1);
    expect(boosted.heat).toBeLessThan(0.8);
    expect(boosted.fuel).toBe(fly(stunned, NO_CONTROLS, 1).fuel);
  });
});

describe('fuel', () => {
  it('boost burns it steadily: a full tank is about 40 s of boost (35–45)', () => {
    const one = 100 - fly(at({}), BOOST, 1).fuel;
    expect(100 / one).toBeGreaterThanOrEqual(35);
    expect(100 / one).toBeLessThanOrEqual(45);
    near(100 - fly(at({}), BOOST, 2).fuel, 2 * one, 1e-9, '2 s of boost');
  });
  it('cruising burns none, whatever else you do', () => {
    for (const c of [NO_CONTROLS, UP, LEFT, { ...NO_CONTROLS, slideLeft: true, fire: true }]) {
      expect(fly(at({}), c, 10).fuel).toBe(100);
    }
  });
  it('runs dry, never below 0', () => {
    expect(fly(at({ fuel: 1 }), BOOST, 5).fuel).toBe(0);
  });
  it('with fuel, boost speeds the sleigh up as before', () => {
    expect(fly(at({}), BOOST, 5).speed).toBeGreaterThan(CRUISE_SPEED + 10);
  });
  it('an empty tank: boost does nothing, exactly like not boosting (no speed, no warmth)', () => {
    const dry = engine(0.6, { fuel: 0 });
    expect(fly(dry, BOOST, 5)).toEqual(fly(dry, NO_CONTROLS, 5));
  });
});

describe('sputtering: a cold-ish engine', () => {
  const warm = engine(1);
  it('heat 0.25 and up flies exactly like a warm engine', () => {
    for (const heat of [0.35, 0.6]) {
      for (const c of [UP, NO_CONTROLS]) {
        const [a, b] = [fly(engine(heat), c, 2), fly(warm, c, 2)];
        expect(where(a), `heat ${heat}`).toEqual(where(b));
      }
    }
  });
  it('below that it sputters: ↑ climbs less than a warm engine, and level flight drifts down', () => {
    expect(rise(engine(0.1), UP, 2)).toBeLessThan(rise(warm, UP, 2) - 1);
    expect(rise(engine(0.1), NO_CONTROLS, 1)).toBeLessThan(0);
    expect(rise(warm, NO_CONTROLS, 1), 'a warm engine flies level').toBe(0);
  });
  it('the colder, the more it sinks', () => {
    const sinks = [0.2, 0.15, 0.1, 0.05].map((h) => rise(engine(h), NO_CONTROLS, 1));
    for (let i = 1; i < sinks.length; i++) expect(sinks[i]).toBeLessThan(sinks[i - 1]!);
  });
  it('boost still works and warms it back: from 0.1, 4 s of boost and it no longer sputters', () => {
    expect(fly(engine(0.1), BOOST, 4).heat).toBeGreaterThanOrEqual(0.25);
  });
});

describe('stalled: a cold engine', () => {
  it('no climbing at all, even ↑ nose-up: from the ceiling to the street within 30 s, never rising (checked every tick)', () => {
    let s = at({ y: 80, pitch: MAX_PITCH, aimPitch: MAX_PITCH, heat: 0 });
    let down = false;
    for (let i = 1; i <= 30 * 60 && !down; i++) {
      const next = step(s, UP, TICK, EMPTY);
      expect(next.y, `tick ${i}`).toBeLessThanOrEqual(s.y + 1e-9);
      s = next;
      down = s.y <= FLOOR + 1e-6;
    }
    expect(down, 'reached the street').toBe(true);
  });
  it('it glides: forward, slower than cruise, and it still steers', () => {
    const s = fly(engine(0, { y: 60 }), NO_CONTROLS, 3);
    expect(s.speed).toBeLessThan(CRUISE_SPEED);
    expect(s.speed).toBeGreaterThan(0);
    expect(fly(engine(0, { y: 60 }), LEFT, 1).heading, 'turned left').toBeGreaterThan(0.1);
    expect(fly(engine(0, { y: 60 }), NO_CONTROLS, 3).z, 'flown north').toBeLessThan(-20);
  });
  it('a gentle glide: from 30 m onto the street without a crash', () => {
    const start = engine(0, { y: 30 });
    expect(crashesWithin(start, NO_CONTROLS, 30, EMPTY)).toBe(false);
    expect(fly(start, NO_CONTROLS, 30).y).toBeLessThanOrEqual(FLOOR + 1e-6);
  });
  it('but a steep dive still crashes', () => {
    const diving = engine(0, { y: 30, pitch: -MAX_PITCH, aimPitch: -MAX_PITCH });
    expect(crashesWithin(diving, NO_CONTROLS, 10, EMPTY)).toBe(true);
  });
  it('boost brings it back to life while there is fuel: 4 s of boost from cold, then ↑ climbs', () => {
    const back = fly(engine(0), BOOST, 4);
    expect(back.heat).toBeGreaterThanOrEqual(0.25);
    expect(rise(back, UP, 1)).toBeGreaterThan(0);
  });
  it("with an empty tank it can't: still cold, still gliding down", () => {
    const s = fly(engine(0, { fuel: 0 }), BOOST, 4);
    expect(s.heat).toBe(0);
    expect(s.y).toBeLessThan(40);
  });
});

describe('a crash leaks fuel', () => {
  const wall = cityWith([WALL]);
  // Fly at the wall until the crash, then until it recovers: the fuel at the
  // crash and after it.
  function crash(s: Sleigh, c: Controls) {
    let t = 0;
    for (; !s.crashed && t < 5; t += TICK) s = step(s, c, TICK, wall);
    expect(s.crashed, 'precondition: crashed').toBe(true);
    const hit = s;
    for (; s.crashed && t < 10; t += TICK) s = step(s, NO_CONTROLS, TICK, wall);
    expect(s.crashed, 'precondition: recovered').toBe(false);
    return { hit, recovered: s, leaked: hit.fuel - s.fuel };
  }
  it('while stunned it drips out steadily, 4 a second', () => {
    const stunned = at({ y: 10, crashed: true, stunLeft: 3, fuel: 50 });
    near(fly(stunned, NO_CONTROLS, 1).fuel, 46, 1e-6, 'after 1 s');
    near(fly(stunned, NO_CONTROLS, 2).fuel, 42, 1e-6, 'after 2 s');
  });
  it('the harder the hit, the more it leaks: at full speed about 12 (11–13), at cruise about 7 (6–8)', () => {
    const cruise = crash(at({ y: 10 }), NO_CONTROLS).leaked;
    const full = crash(at({ y: 10, speed: 48 }), BOOST).leaked;
    expect(cruise).toBeGreaterThanOrEqual(6);
    expect(cruise).toBeLessThanOrEqual(8);
    expect(full).toBeGreaterThanOrEqual(11);
    expect(full).toBeLessThanOrEqual(13);
  });
  it('it stops when the sleigh recovers: cruising on, no more leaks', () => {
    const { recovered } = crash(at({ y: 10 }), NO_CONTROLS);
    expect(fly(recovered, NO_CONTROLS, 2).fuel).toBe(recovered.fuel);
  });
  it('never below 0: 3 fuel left and a long stun, the tank is empty, not less', () => {
    const s = fly(at({ y: 10, crashed: true, stunLeft: 3, fuel: 3 }), NO_CONTROLS, 2);
    expect(s.fuel).toBe(0);
  });
  it('a bounce (a glancing hit, 30° into a wall) leaks none', () => {
    const side = cityWith([{ minX: 5, maxX: 15, minZ: -300, maxZ: 300, height: 40, shade: 0 }]);
    const h = -30 * (Math.PI / 180); // 30° right, toward the wall
    let s = at({ y: 10, heading: h, aimHeading: h });
    for (let t = 0; t < 3; t += TICK) {
      s = step(s, NO_CONTROLS, TICK, side);
      expect(s.crashed, 'never crashes').toBe(false);
    }
    expect(s.aimHeading, 'precondition: it bounced off the wall').toBeGreaterThan(h);
    expect(s.fuel).toBe(100);
  });
  it('leakAhead: what a stunned sleigh will still lose before it recovers', () => {
    const { hit, leaked } = crash(at({ y: 10 }), NO_CONTROLS);
    near(leakAhead(hit), leaked, 0.1, 'leakAhead at the crash');
    expect(leakAhead(at({ crashed: true, stunLeft: 3, fuel: 5 })), 'no more than is left').toBe(5);
    expect(leakAhead(at({})), 'not stunned').toBe(0);
  });
});
