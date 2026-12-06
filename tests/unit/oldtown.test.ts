// Day 4, round 3: old towns and pointed roofs.
//
// Spec:
// - Three districts per superblock (4×4 blocks): downtown ~35%, residential
//   grid ~25%, old town ~40% (each within ±10 points), still neighbourhoods.
// - Old towns have no grid: an irregular network of 10 m alleys, meeting at
//   odd angles and running out to the straight avenues on the superblock edges.
// - Old-town buildings are townhouses only: 2–4 storeys of 4 m (8, 12 or 16 m
//   walls), 2 storeys most common and 4 least; 6–9 m wide, 8–14 m long; at
//   least 20 per old-town superblock. Each faces its nearest alley.
// - Buildings stay clear of the streets: at least 5 m from any alley's centre
//   line, at least 8 m from the avenue centre lines.
// - Townhouses have pointed roofs: 30° pitch, ridge along the long side.
//   Every other building keeps a flat roof.
// - One chimney per townhouse, standing on the walls' top and rising at least
//   1 m above the roof surface where it stands.
import { describe, expect, it } from 'vitest';
import { alleysOf, createCity, districtOf, type Building } from '../../src/sim/city';
import { distanceToSegment, near, worldCorners } from './helpers';

const CELL = 56;
const SUPER = 4;
const SPAN = SUPER * CELL; // 224 m
const SEED = 1225;

// Old-town superblocks near the origin, and their buildings.
const city = createCity(SEED);
const oldTowns: { sx: number; sz: number; buildings: Building[] }[] = [];
for (let sz = -6; sz < 6; sz++) for (let sx = -6; sx < 6; sx++) {
  if (districtOf(SEED, sx * SUPER, sz * SUPER) !== 'oldtown') continue;
  const buildings: Building[] = [];
  for (let dz = 0; dz < SUPER; dz++) for (let dx = 0; dx < SUPER; dx++) buildings.push(...city.buildingsInCell(sx * SUPER + dx, sz * SUPER + dz));
  oldTowns.push({ sx, sz, buildings });
}
// Never vacuous: rules about old towns mean nothing if there are none to check.
const towns = () => {
  expect(oldTowns.length, 'old towns to check').toBeGreaterThanOrEqual(5);
  return oldTowns;
};
const houses = () => {
  const list = towns().flatMap((o) => o.buildings);
  expect(list.length, 'townhouses to check').toBeGreaterThan(100);
  return list;
};

describe('districts', () => {
  it('about 35% downtown, 25% residential grid, 40% old town (±10 points)', () => {
    const count = { downtown: 0, residential: 0, oldtown: 0 };
    for (let sz = -10; sz < 10; sz++) for (let sx = -10; sx < 10; sx++) count[districtOf(SEED, sx * SUPER, sz * SUPER)]++;
    near(count.downtown / 400, 0.35, 0.1, 'downtown');
    near(count.residential / 400, 0.25, 0.1, 'residential');
    near(count.oldtown / 400, 0.4, 0.1, 'old town');
  });
  it('there are old towns near the start to check (at least 5 superblocks within 1.3 km)', () => {
    expect(towns().length).toBeGreaterThanOrEqual(5);
  });
});

describe('old-town buildings', () => {
  it('are townhouses only, and townhouses appear nowhere else', () => {
    for (const b of houses()) expect(b.kind).toBe('townhouse');
    for (let cz = -24; cz < 24; cz++) for (let cx = -24; cx < 24; cx++) {
      if (districtOf(SEED, cx, cz) === 'oldtown') continue;
      for (const b of city.buildingsInCell(cx, cz)) expect(b.kind).not.toBe('townhouse');
    }
  });
  it('have 2–4 storeys of 4 m: walls 8, 12 or 16 m', () => {
    for (const b of houses()) {
      expect([2, 3, 4]).toContain(b.storeys);
      expect(b.height).toBe(b.storeys! * 4);
    }
  });
  it('2 storeys most common, 4 least', () => {
    const share = (n: number) => houses().filter((b) => b.storeys === n).length / houses().length;
    expect(share(2)).toBeGreaterThan(share(3));
    expect(share(3)).toBeGreaterThan(share(4));
    expect(share(4)).toBeGreaterThan(0);
  });
  it('are 6–9 m wide and 8–14 m long', () => {
    for (const b of houses()) {
      const [w, d] = [b.maxX - b.minX, b.maxZ - b.minZ];
      expect(Math.min(w, d)).toBeGreaterThanOrEqual(6 - 1e-9);
      expect(Math.min(w, d)).toBeLessThanOrEqual(9 + 1e-9);
      expect(Math.max(w, d)).toBeGreaterThanOrEqual(8 - 1e-9);
      expect(Math.max(w, d)).toBeLessThanOrEqual(14 + 1e-9);
    }
  });
  it('fill the old town: at least 20 in every old-town superblock', () => {
    for (const o of towns()) expect(o.buildings.length, `superblock ${o.sx},${o.sz}`).toBeGreaterThanOrEqual(20);
  });
});

describe('alleys', () => {
  it('old towns have alleys; other districts have none', () => {
    for (const o of towns()) expect(alleysOf(SEED, o.sx, o.sz).length).toBeGreaterThan(10);
    for (let sz = -6; sz < 6; sz++) for (let sx = -6; sx < 6; sx++) {
      if (districtOf(SEED, sx * SUPER, sz * SUPER) !== 'oldtown') expect(alleysOf(SEED, sx, sz)).toEqual([]);
    }
  });
  it('form a network: every alley end meets another alley or runs out to an avenue', () => {
    for (const o of towns()) {
      const alleys = alleysOf(SEED, o.sx, o.sz);
      const [x0, z0] = [o.sx * SPAN, o.sz * SPAN];
      const onAvenue = ([x, z]: [number, number]) =>
        Math.abs(x - x0) < 1e-6 || Math.abs(x - (x0 + SPAN)) < 1e-6 || Math.abs(z - z0) < 1e-6 || Math.abs(z - (z0 + SPAN)) < 1e-6;
      const ends = alleys.flatMap((a) => [a.from, a.to]);
      for (const p of ends) {
        const shared = ends.filter((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-6).length;
        expect(shared >= 2 || onAvenue(p), `loose alley end at ${p}`).toBe(true);
      }
    }
  });
  it('meet at odd angles, not a grid: under half the alleys run north–south or east–west', () => {
    let straight = 0;
    let all = 0;
    for (const o of towns()) for (const a of alleysOf(SEED, o.sx, o.sz)) {
      all++;
      const angle = Math.abs(Math.atan2(a.to[1] - a.from[1], a.to[0] - a.from[0])) % (Math.PI / 2);
      if (angle < 0.05 || angle > Math.PI / 2 - 0.05) straight++;
    }
    expect(straight / all).toBeLessThan(0.5);
  });
  it('every townhouse stays 5 m clear of every alley centre line (10 m alleys)', () => {
    for (const o of towns()) {
      const alleys = alleysOf(SEED, o.sx, o.sz);
      for (const b of o.buildings) for (const c of worldCorners(b)) for (const a of alleys) {
        expect(distanceToSegment(c, a.from, a.to)).toBeGreaterThanOrEqual(5 - 1e-6);
      }
    }
  });
  it('and 8 m clear of the avenues on the superblock edges', () => {
    for (const o of towns()) {
      const [x0, z0] = [o.sx * SPAN, o.sz * SPAN];
      for (const b of o.buildings) for (const [x, z] of worldCorners(b)) {
        expect(x).toBeGreaterThanOrEqual(x0 + 8 - 1e-6);
        expect(x).toBeLessThanOrEqual(x0 + SPAN - 8 + 1e-6);
        expect(z).toBeGreaterThanOrEqual(z0 + 8 - 1e-6);
        expect(z).toBeLessThanOrEqual(z0 + SPAN - 8 + 1e-6);
      }
    }
  });
  it('each townhouse faces its nearest alley: long side parallel to it', () => {
    for (const o of towns()) {
      const alleys = alleysOf(SEED, o.sx, o.sz);
      for (const b of o.buildings) {
        const [cx, cz] = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2];
        const nearest = alleys.reduce((best, a) => (distanceToSegment([cx, cz], a.from, a.to) < distanceToSegment([cx, cz], best.from, best.to) ? a : best));
        const corners = worldCorners(b);
        const long = b.maxX - b.minX >= b.maxZ - b.minZ ? [corners[0]!, corners[1]!] : [corners[1]!, corners[2]!];
        const side = Math.atan2(long[1]![1] - long[0]![1], long[1]![0] - long[0]![0]);
        const alley = Math.atan2(nearest.to[1] - nearest.from[1], nearest.to[0] - nearest.from[0]);
        let diff = Math.abs(side - alley) % Math.PI;
        diff = Math.min(diff, Math.PI - diff);
        expect(diff).toBeLessThan((1 * Math.PI) / 180);
      }
    }
  });
});

describe('roofs and chimneys', () => {
  it('townhouses have pointed roofs: 30° pitch, ridge along the long side', () => {
    for (const b of houses()) {
      const short = Math.min(b.maxX - b.minX, b.maxZ - b.minZ);
      expect(b.roof).toBeDefined();
      near(b.roof!.rise, (short / 2) * Math.tan(Math.PI / 6), 1e-9, 'roof rise');
      expect(b.roof!.ridgeAlongX).toBe(b.maxX - b.minX >= b.maxZ - b.minZ);
    }
  });
  it('every other building keeps a flat roof', () => {
    for (let cz = -12; cz < 12; cz++) for (let cx = -12; cx < 12; cx++) {
      for (const b of city.buildingsInCell(cx, cz)) if (b.kind !== 'townhouse') expect(b.roof).toBeUndefined();
    }
  });
  it('each townhouse has one chimney, standing on its walls and rising 1 m+ above the roof there', () => {
    for (const b of houses()) {
      expect(b.chimneys).toHaveLength(1);
      const c = b.chimneys![0]!;
      near(c.base, (b.base ?? 0) + b.height, 1e-9, 'chimney base');
      // Roof surface over the chimney's centre: rise minus 30° slope × distance from the ridge.
      const [ccx, ccz] = [(c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2];
      const [bx, bz] = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2];
      const fromRidge = b.roof!.ridgeAlongX ? Math.abs(ccz - bz) : Math.abs(ccx - bx);
      const roofThere = (b.base ?? 0) + b.height + b.roof!.rise - fromRidge * Math.tan(Math.PI / 6);
      expect(c.top - roofThere).toBeGreaterThanOrEqual(1 - 1e-9);
    }
  });
});
