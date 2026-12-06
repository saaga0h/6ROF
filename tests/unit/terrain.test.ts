// Day 4, round 2: hills (San Francisco style), now always on.
//
// Spec:
// - Flat ground (0 m) within 250 m of the spawn, for every seed.
// - Beyond that, hills nearly everywhere: ground above 8 m on at least 85% of
//   the city further than 500 m out; never below 0 or above 75 m.
// - Steep but never cliffs: no grade steeper than 50%.
// - The same seed always gives the same hills.
// - Buildings stand on the hills: their base is the lowest ground under them
//   (no gap under any corner), and roofs and chimneys move up with them.
import { describe, expect, it } from 'vitest';
import { createCity, type Building } from '../../src/sim/city';
import { groundNormal } from '../../src/sim/terrain';
import { near, worldCorners } from './helpers';

const groundOf = (seed: number) => {
  const g = createCity(seed).ground;
  expect(g, 'every city has a ground').toBeTypeOf('function');
  return g!;
};

describe('terrain', () => {
  it('is flat within 250 m of the spawn, for every seed (50 tried)', () => {
    for (let seed = 0; seed < 50; seed++) {
      const g = groundOf(seed);
      for (let x = -250; x <= 250; x += 25) for (let z = -250; z <= 250; z += 25) {
        if (Math.hypot(x, z) <= 250) expect(g(x, z), `seed ${seed} at ${x},${z}`).toBe(0);
      }
    }
  });
  it('has hills nearly everywhere beyond 500 m: above 8 m on at least 85% of the city', () => {
    const g = groundOf(1225);
    let hilly = 0;
    let n = 0;
    for (let x = -4000; x < 4000; x += 40) for (let z = -4000; z < 4000; z += 40) {
      if (Math.hypot(x, z) < 500) continue;
      n++;
      if (g(x, z) > 8) hilly++;
    }
    expect(hilly / n).toBeGreaterThanOrEqual(0.85);
  });
  it('stays between 0 and 75 m', () => {
    const g = groundOf(1225);
    for (let x = -4000; x < 4000; x += 50) for (let z = -4000; z < 4000; z += 50) {
      expect(g(x, z)).toBeGreaterThanOrEqual(0);
      expect(g(x, z)).toBeLessThanOrEqual(75);
    }
  });
  it('is steep but never a cliff: no grade over 50%', () => {
    const g = groundOf(1225);
    for (let x = -3000; x < 3000; x += 20) for (let z = -3000; z < 3000; z += 20) {
      expect(Math.abs(g(x + 1, z) - g(x - 1, z)) / 2, `east-west at ${x},${z}`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(g(x, z + 1) - g(x, z - 1)) / 2, `north-south at ${x},${z}`).toBeLessThanOrEqual(0.5);
    }
  });
  it('the same seed always gives the same hills; another seed gives others', () => {
    const a = groundOf(7);
    const b = groundOf(7);
    const c = groundOf(8);
    let differs = false;
    for (let i = 0; i < 50; i++) {
      const [x, z] = [600 + i * 37, -900 - i * 53];
      expect(a(x, z)).toBe(b(x, z));
      if (a(x, z) !== c(x, z)) differs = true;
    }
    expect(differs).toBe(true);
  });
});

describe('slope direction (the surface normal)', () => {
  it('on flat ground points straight up', () => {
    const n = groundNormal(() => 0, 10, 20);
    near(n.x, 0, 1e-9, 'x');
    near(n.y, 1, 1e-9, 'y');
    near(n.z, 0, 1e-9, 'z');
  });
  it('on a 30% slope rising to the east it leans west: (−0.3, 1, 0) normalised', () => {
    const n = groundNormal((x) => 0.3 * x, 10, 20);
    near(n.x, -0.3 / Math.hypot(0.3, 1), 1e-6, 'x');
    near(n.y, 1 / Math.hypot(0.3, 1), 1e-6, 'y');
    near(n.z, 0, 1e-9, 'z');
  });
});

describe('buildings stand on the hills', () => {
  const city = createCity(1225);
  const g = city.ground!;
  const out: Building[] = [];
  for (let cz = -30; cz < -15; cz++) for (let cx = -8; cx < 8; cx++) out.push(...city.buildingsInCell(cx, cz));
  // World corners (old-town houses are turned) and the middle.
  const corners = (b: Building) => [...worldCorners(b), [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2] as [number, number]];

  it('there are plenty of buildings on raised ground to check', () => {
    expect(out.filter((b) => (b.base ?? 0) > 5).length).toBeGreaterThan(50);
  });
  it('no gap underneath: the base is at or below the ground at every corner and the middle', () => {
    for (const b of out) for (const [x, z] of corners(b)) expect(b.base ?? 0).toBeLessThanOrEqual(g(x, z) + 1e-9);
  });
  it('not sunk deeper than needed: the base is the lowest of those points', () => {
    for (const b of out) near(b.base ?? 0, Math.min(...corners(b).map(([x, z]) => g(x, z))), 1e-9);
  });
  it('chimneys stand on the raised roof: base + height', () => {
    for (const b of out) for (const c of b.chimneys ?? []) near(c.base, (b.base ?? 0) + b.height, 1e-9);
  });
});
