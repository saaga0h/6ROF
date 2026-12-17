// Wind (Day 7, round 3): old school only. Spec, as agreed with the user:
// - The air moves at base wind + gust, horizontally. Pure function of the
//   city seed and the game time: the same seed and time give the same wind.
// - Base wind: 1–5 m/s, its direction wandering at most ±45° around one
//   prevailing direction; it changes slowly (≤ 0.3 m/s per second, ≤ 3° per
//   second), so it can be read and allowed for.
// - Gusts: one in every 12 s, lasting 2–4 s, peaking at 3–10 m/s, blowing
//   within 30° of the base wind. They swell and fade smoothly (no jumps), and
//   between gusts the gust part is calm.
// - Presents under the parachute drift with the air (tests/unit/presents.test.ts).
// - The sleigh ignores the base wind; only a strong gust pushes it: the part
//   of the gust above 6 m/s, in the gust's direction.
// - How the player sees it: snow and chimney smoke drift with it (checked by eye).
import { describe, expect, it } from 'vitest';
import { NO_CONTROLS, step } from '../../src/sim/flight';
import { hitsBuilding } from '../../src/sim/collide';
import { CALM, airOf, gustPush, windAt, type Wind } from '../../src/sim/wind';
import { EMPTY, WALL, at, cityWith, near } from './helpers';

const TICK = 1 / 60;
const TEN_MINUTES = 600 * 60; // ticks
const len = (a: { x: number; z: number }) => Math.hypot(a.x, a.z);
const angle = (a: { x: number; z: number }) => Math.atan2(a.x, a.z);
const turnBetween = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
const DEG = Math.PI / 180;

describe('the wind', () => {
  it('the same seed and time give the same wind; another seed gives another', () => {
    expect(windAt(1225, 37.25)).toEqual(windAt(1225, 37.25));
    expect(windAt(42, 37.25)).not.toEqual(windAt(1225, 37.25));
  });
  it('the air moves at base + gust', () => {
    expect(airOf({ base: { x: 1, z: -2 }, gust: { x: 3, z: 0.5 } })).toEqual({ x: 4, z: -1.5 });
    expect(airOf(CALM)).toEqual({ x: 0, z: 0 });
  });

  for (const seed of [1225, 42]) {
    describe(`seed ${seed}, every tick for 10 minutes`, () => {
      const winds: Wind[] = Array.from({ length: TEN_MINUTES }, (_, i) => windAt(seed, i * TICK));

      it('base wind 1–5 m/s', () => {
        winds.forEach((w, i) => {
          expect(len(w.base), `tick ${i}`).toBeGreaterThanOrEqual(1 - 1e-9);
          expect(len(w.base), `tick ${i}`).toBeLessThanOrEqual(5 + 1e-9);
        });
      });
      it('base direction stays within a 90° range (±45° around the prevailing wind)', () => {
        const first = angle(winds[0]!.base);
        let lo = 0;
        let hi = 0;
        for (const w of winds) {
          const d = Math.atan2(Math.sin(angle(w.base) - first), Math.cos(angle(w.base) - first));
          lo = Math.min(lo, d);
          hi = Math.max(hi, d);
        }
        expect(hi - lo).toBeLessThanOrEqual(90 * DEG + 1e-9);
      });
      it('base wind changes slowly: ≤ 0.3 m/s and ≤ 3° per second', () => {
        for (let i = 1; i < winds.length; i++) {
          const [a, b] = [winds[i - 1]!.base, winds[i]!.base];
          expect(Math.abs(len(b) - len(a)), `speed, tick ${i}`).toBeLessThanOrEqual(0.3 * TICK);
          expect(turnBetween(angle(a), angle(b)), `direction, tick ${i}`).toBeLessThanOrEqual(3 * DEG * TICK);
        }
      });
      it('no jumps: the air changes ≤ 0.3 m/s per tick, gusts included', () => {
        for (let i = 1; i < winds.length; i++) {
          const [a, b] = [airOf(winds[i - 1]!), airOf(winds[i]!)];
          expect(Math.hypot(b.x - a.x, b.z - a.z), `tick ${i}`).toBeLessThanOrEqual(0.3);
        }
      });
      it('one gust every 12 s: 2–4 s long, peaking at 3–10 m/s, calm the rest of the time', () => {
        for (let slot = 0; slot < 50; slot++) {
          const part = winds.slice(slot * 720, (slot + 1) * 720).map((w) => len(w.gust));
          const blowing = part.filter((g) => g > 1e-9).length;
          expect(blowing / 60, `slot ${slot}: gust length (s)`).toBeGreaterThanOrEqual(2 - 2 * TICK);
          expect(blowing / 60, `slot ${slot}: gust length (s)`).toBeLessThanOrEqual(4 + 2 * TICK);
          expect(Math.max(...part), `slot ${slot}: peak`).toBeGreaterThanOrEqual(2.95);
          expect(Math.max(...part), `slot ${slot}: peak`).toBeLessThanOrEqual(10 + 1e-9);
        }
      });
      it('gusts blow within 30° of the base wind', () => {
        winds.forEach((w, i) => {
          if (len(w.gust) > 0.01) expect(turnBetween(angle(w.base), angle(w.gust)), `tick ${i}`).toBeLessThanOrEqual(30 * DEG + 1e-9);
        });
      });
      it('strong gusts (over 6 m/s) do happen', () => {
        expect(winds.some((w) => len(w.gust) > 6)).toBe(true);
      });
    });
  }
});

describe('what pushes the sleigh: only the part of a gust above 6 m/s', () => {
  it('a steady wind alone: no push, however strong', () => {
    expect(gustPush({ base: { x: 5, z: 0 }, gust: { x: 0, z: 0 } })).toEqual({ x: 0, z: 0 });
  });
  it('a 6 m/s gust: no push', () => {
    const p = gustPush({ base: { x: 3, z: 0 }, gust: { x: 6, z: 0 } });
    near(len(p), 0, 1e-9, 'push');
  });
  it('an 8 m/s gust: 2 m/s along the gust', () => {
    const p = gustPush({ base: { x: 3, z: 0 }, gust: { x: 8 * Math.cos(0.5), z: 8 * Math.sin(0.5) } });
    near(p.x, 2 * Math.cos(0.5), 1e-9, 'x');
    near(p.z, 2 * Math.sin(0.5), 1e-9, 'z');
  });
});

describe('the sleigh in the wind', () => {
  const LEVEL = at({ x: 0, y: 30, z: 0 }); // heading north at cruise
  const STEADY: Wind = { base: { x: 5, z: 0 }, gust: { x: 0, z: 0 } };
  const STRONG: Wind = { base: { x: 3, z: 0 }, gust: { x: 8, z: 0 } }; // pushes 2 m/s east

  it('no wind argument: flies exactly as before', () => {
    expect(step(LEVEL, NO_CONTROLS, 1, EMPTY, CALM)).toEqual(step(LEVEL, NO_CONTROLS, 1, EMPTY));
  });
  it('a steady wind does not move it', () => {
    expect(step(LEVEL, NO_CONTROLS, 1, EMPTY, STEADY)).toEqual(step(LEVEL, NO_CONTROLS, 1, EMPTY));
  });
  it('a strong gust pushes it: 1 s of 8 m/s east moves it 2 m east, nothing else changes', () => {
    const calm = step(LEVEL, NO_CONTROLS, 1, EMPTY);
    const pushed = step(LEVEL, NO_CONTROLS, 1, EMPTY, STRONG);
    near(pushed.x - calm.x, 2, 1e-9, 'x');
    expect({ ...pushed, x: calm.x }).toEqual(calm);
  });
  it('no push while crashed', () => {
    const crashed = at({ y: 30, crashed: true, stunLeft: 1 });
    expect(step(crashed, NO_CONTROLS, 0.5, EMPTY, STRONG)).toEqual(step(crashed, NO_CONTROLS, 0.5, EMPTY));
  });
  it('a gust never pushes it into a wall (checked every tick)', () => {
    // Flying north just west of the wall's west face (x = −5), shoved east hard.
    const hurricane: Wind = { base: { x: 5, z: 0 }, gust: { x: 30, z: 0 } };
    let s = at({ x: -7, y: 10, z: -8 });
    const city = cityWith([WALL]);
    for (let i = 1; i <= 60; i++) {
      s = step(s, NO_CONTROLS, TICK, city, hurricane);
      expect(hitsBuilding(s, WALL), `tick ${i}`).toBe(false);
    }
  });
});
