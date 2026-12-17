// Fuel canisters (Day 11, step 2): a reward for a streak. Spec, as agreed with
// the user:
// - Every time the streak reaches ×3 a canister drops (when: run.test.ts). It
//   drops ahead of the sleigh and off to one side: 30–90° off the nose, left
//   or right, 60–150 m away over the ground, 60 m above the ground there (so
//   never above the ceiling: the sleigh can always get to it).
// - Where it drops is the same for the same sleigh, city and drop number (the
//   n-th drop of the run), and differs from one drop to the next.
// - It falls under a parachute at a steady 4 m/s, drifting with the wind (old
//   school) like a present, until it lands on the street, the ground or a
//   rooftop: then it's lost. In the real city it falls for at least 10 s
//   before it lands (it never drops over a spot where it would land sooner).
// - Reachable: a sleigh flying at it the plain way (← → toward it, ↑ ↓ to its
//   height, boost while far) catches it before it lands, whatever its height
//   and heading when it dropped.
// - Catching it, and what that gives: run.test.ts.
// dropCanister(sleigh, city, n) is where the n-th drop of a run appears;
// fall(canister, seconds, city, wind) moves it, null once it has landed.
import { describe, expect, it } from 'vitest';
import { NO_CONTROLS, type Controls, type Sleigh } from '../../src/sim/flight';
import { createCity, groundAt } from '../../src/sim/city';
import { wrapAngle } from '../../src/sim/math';
import { dropCanister, fall, type Canister } from '../../src/sim/canister';
import { newRun, stepRun, type Run } from '../../src/sim/run';
import { CALM, type Wind } from '../../src/sim/wind';
import { EMPTY, at, cityWith, near } from './helpers';

const TICK = 1 / 60;
const DEG = Math.PI / 180;
const turned = (h: number, over: Partial<Sleigh> = {}) => at({ heading: h, aimHeading: h, ...over });
const SLEIGHS = [at({}), turned(1, { x: 300, z: -500 }), turned(-2.5, { x: -80, y: 10, z: 200 }), turned(Math.PI, { y: 75 })];
const DROPS = Array.from({ length: 50 }, (_, i) => i + 1);

// Where a canister is from the sleigh: distance over the ground, and the angle
// off the nose (positive = to the left, like heading).
function fromNose(s: Sleigh, c: Canister) {
  const [dx, dz] = [c.x - s.x, c.z - s.z];
  return { dist: Math.hypot(dx, dz), off: wrapAngle(Math.atan2(-dx, -dz) - s.heading) };
}
// Let it fall in `seconds`-long ticks until it lands: how long that took.
function fallTime(c: Canister, city = EMPTY, wind: Wind = CALM, limit = 60): number {
  let t = 0;
  for (let next: Canister | null = c; next && t < limit; t += TICK) next = fall(next, TICK, city, wind);
  return t;
}

describe('where a canister drops', () => {
  it('ahead and off to one side: 30–90° off the nose, 60–150 m away, 60 m above the (flat) ground', () => {
    for (const s of SLEIGHS) {
      for (const n of DROPS) {
        const c = dropCanister(s, EMPTY, n);
        const { dist, off } = fromNose(s, c);
        expect(dist, `drop ${n}`).toBeGreaterThanOrEqual(60 - 1e-9);
        expect(dist, `drop ${n}`).toBeLessThanOrEqual(150 + 1e-9);
        expect(Math.abs(off), `drop ${n}`).toBeGreaterThanOrEqual(30 * DEG - 1e-9);
        expect(Math.abs(off), `drop ${n}`).toBeLessThanOrEqual(90 * DEG + 1e-9);
        near(c.y, 60, 1e-9, `drop ${n} height`);
      }
    }
  });
  it('both sides, near and far: left and right, under 90 m and over 120 m all happen', () => {
    const spots = DROPS.map((n) => fromNose(SLEIGHS[0]!, dropCanister(SLEIGHS[0]!, EMPTY, n)));
    expect(spots.some((p) => p.off > 0), 'left').toBe(true);
    expect(spots.some((p) => p.off < 0), 'right').toBe(true);
    expect(spots.some((p) => p.dist < 90), 'near').toBe(true);
    expect(spots.some((p) => p.dist > 120), 'far').toBe(true);
  });
  it('the same sleigh, city and drop number: the same spot; the next drop: another', () => {
    expect(dropCanister(SLEIGHS[1]!, EMPTY, 3)).toEqual(dropCanister(SLEIGHS[1]!, EMPTY, 3));
    expect(dropCanister(SLEIGHS[1]!, EMPTY, 4)).not.toEqual(dropCanister(SLEIGHS[1]!, EMPTY, 3));
  });
  it('the real city, hills and tall buildings: 60 m above the ground, and at least 10 s of falling before it lands', () => {
    const city = createCity(1225);
    for (let x = -1000; x <= 1000; x += 250) {
      for (let z = -1000; z <= 1000; z += 250) {
        const s = turned((x + z) / 300, { x, y: groundAt(city, x, z) + 40, z });
        for (const n of [1, 2, 3]) {
          const c = dropCanister(s, city, n);
          near(c.y - groundAt(city, c.x, c.z), 60, 1e-6, `(${x}, ${z}) drop ${n} height`);
          expect(fallTime(c, city), `(${x}, ${z}) drop ${n}`).toBeGreaterThanOrEqual(10);
        }
      }
    }
  });
});

describe('a falling canister', () => {
  it('falls at a steady 4 m/s, straight down in calm air', () => {
    let c: Canister | null = { x: 10, y: 60, z: 5 };
    for (let i = 0; i < 120; i++) c = fall(c!, TICK, EMPTY, CALM);
    near(c!.y, 52, 1e-9, 'y after 2 s');
    expect([c!.x, c!.z]).toEqual([10, 5]);
  });
  it('drifts with the wind: 3 m/s east for 2 s is 6 m east', () => {
    const wind: Wind = { base: { x: 3, z: 0 }, gust: { x: 0, z: 0 } };
    let c: Canister | null = { x: 10, y: 60, z: 5 };
    for (let i = 0; i < 120; i++) c = fall(c!, TICK, EMPTY, wind);
    near(c!.x, 16, 1e-9, 'x');
    near(c!.z, 5, 1e-9, 'z');
  });
  it('lands on the street and is gone: from 5 m up, gone within 2 s, still there after 0.5 s', () => {
    const t = fallTime({ x: 0, y: 5, z: 0 });
    expect(t).toBeGreaterThan(0.5);
    expect(t).toBeLessThan(2);
  });
  it('lands on a rooftop too: 4 m above a 10 m roof, gone within 1.5 s, still there after 0.5 s', () => {
    const roof = cityWith([{ minX: -10, maxX: 10, minZ: -10, maxZ: 10, height: 10, shade: 0 }]);
    const t = fallTime({ x: 0, y: 14, z: 0 }, roof);
    expect(t).toBeGreaterThan(0.5);
    expect(t).toBeLessThan(1.5);
  });
});

describe('reachable', () => {
  // Fly at it the plain way: ← → toward it, ↑ ↓ to its height, boost while
  // far and facing it. Like a careful pilot: let go of ↑ ↓ a little early
  // (the lift thruster keeps going ~0.5 s), and when it's close but behind,
  // fly out of the turning circle before turning back.
  function chase(s: Sleigh, c: Canister): Controls {
    const { dist, off } = fromNose(s, c);
    const flyOut = dist < 25 && Math.abs(off) > 1.2;
    const dy = c.y - s.y - s.lift * 0.5;
    return {
      ...NO_CONTROLS,
      left: !flyOut && off > 0.02, right: !flyOut && off < -0.02,
      up: dy > 0.3, down: dy < -0.3,
      boost: dist > 40 && Math.abs(off) < 0.3,
    };
  }
  it('a sleigh flying at it catches it before it lands: low, middle and high, any heading', () => {
    for (const [i, y] of [10, 30, 70].entries()) {
      for (const n of Array.from({ length: 30 }, (_, k) => k + 1)) {
        const sleigh = turned(n * 0.7 + i, { y });
        let r: Run = { ...newRun(), sleigh, canister: dropCanister(sleigh, EMPTY, n), drops: n };
        while (r.canister && r.time < 30) r = stepRun(r, chase(r.sleigh, r.canister), TICK, EMPTY);
        expect(r.canisterNews, `from ${y} m, drop ${n}`).toBe('caught');
      }
    }
  });
});
