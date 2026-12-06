// Day 4, round 1: building kinds, chimneys, districts (on the existing grid).
//
// Spec:
// - Kinds: house 8–14 m with 1 chimney (2.5 m tall); apartment 15–35 m with
//   2–4 chimneys (3 m tall) in an evenly spaced row along the long side;
//   office 35–60 m, no chimneys. Chimneys are 1.2 m square and stand at least
//   1 m in from the roof edge, on the roof.
// - Districts: superblocks of 4×4 blocks are either downtown (offices and
//   apartments) or residential (houses and apartments, on smaller lots, up
//   to 3×3 per block). They form neighbourhoods, not a checkerboard. The
//   spawn (around the origin) is downtown.
import { describe, expect, it } from 'vitest';
import { createCity, districtOf, type Building } from '../../src/sim/city';

const CELL = 56;
const SUPER = 4; // blocks per superblock side

// Every building in a square of blocks around the origin, with its block.
function survey(seed: number, half = 12) {
  const city = createCity(seed);
  const out: { b: Building; cx: number; cz: number }[] = [];
  for (let cz = -half; cz < half; cz++) for (let cx = -half; cx < half; cx++) {
    for (const b of city.buildingsInCell(cx, cz)) out.push({ b, cx, cz });
  }
  return out;
}
const all = survey(1225);
// Never vacuous: a rule about houses means nothing if there are no houses.
const ofKind = (k: string) => {
  const list = all.filter(({ b }) => b.kind === k).map(({ b }) => b);
  expect(list.length, `some ${k}s to check`).toBeGreaterThan(20);
  return list;
};

describe('building kinds', () => {
  it('there are houses, apartments, offices and (old-town) townhouses, and nothing else', () => {
    for (const k of ['house', 'apartment', 'office', 'townhouse']) expect(ofKind(k).length, k).toBeGreaterThan(20);
    expect(all.every(({ b }) => ['house', 'apartment', 'office', 'townhouse'].includes(b.kind!))).toBe(true);
  });
  it('houses are 8–14 m tall', () => {
    for (const b of ofKind('house')) { expect(b.height).toBeGreaterThanOrEqual(8); expect(b.height).toBeLessThanOrEqual(14); }
  });
  it('apartments are 15–35 m tall', () => {
    for (const b of ofKind('apartment')) { expect(b.height).toBeGreaterThanOrEqual(15); expect(b.height).toBeLessThanOrEqual(35); }
  });
  it('offices are 35–60 m tall', () => {
    for (const b of ofKind('office')) { expect(b.height).toBeGreaterThanOrEqual(35); expect(b.height).toBeLessThanOrEqual(60); }
  });
});

describe('chimneys', () => {
  it('a house has exactly one chimney, 2.5 m tall', () => {
    for (const b of ofKind('house')) {
      expect(b.chimneys).toHaveLength(1);
      expect(b.chimneys![0]!.top - b.chimneys![0]!.base).toBeCloseTo(2.5, 9);
    }
  });
  it('an apartment block has 2–4 chimneys, 3 m tall', () => {
    for (const b of ofKind('apartment')) {
      expect(b.chimneys!.length).toBeGreaterThanOrEqual(2);
      expect(b.chimneys!.length).toBeLessThanOrEqual(4);
      for (const c of b.chimneys!) expect(c.top - c.base).toBeCloseTo(3, 9);
    }
  });
  it('offices have no chimneys', () => {
    for (const b of ofKind('office')) expect(b.chimneys ?? []).toHaveLength(0);
  });
  it('every chimney stands on its own roof, 1.2 m square, at least 1 m in from the edge', () => {
    expect(all.reduce((n, { b }) => n + (b.chimneys?.length ?? 0), 0), 'some chimneys to check').toBeGreaterThan(50);
    for (const { b } of all) {
      for (const c of b.chimneys ?? []) {
        expect(c.base).toBe((b.base ?? 0) + b.height); // on the roof (raised by the hill), so it moves with its building
        expect(c.maxX - c.minX).toBeCloseTo(1.2, 9);
        expect(c.maxZ - c.minZ).toBeCloseTo(1.2, 9);
        expect(c.minX).toBeGreaterThanOrEqual(b.minX + 1 - 1e-9);
        expect(c.maxX).toBeLessThanOrEqual(b.maxX - 1 + 1e-9);
        expect(c.minZ).toBeGreaterThanOrEqual(b.minZ + 1 - 1e-9);
        expect(c.maxZ).toBeLessThanOrEqual(b.maxZ - 1 + 1e-9);
      }
    }
  });
  it('apartment chimneys stand in an evenly spaced row along the long side', () => {
    for (const b of ofKind('apartment')) {
      const cs = b.chimneys!;
      const alongX = b.maxX - b.minX >= b.maxZ - b.minZ;
      const centre = (c: (typeof cs)[number]) => (alongX ? (c.minX + c.maxX) / 2 : (c.minZ + c.maxZ) / 2);
      const across = (c: (typeof cs)[number]) => (alongX ? (c.minZ + c.maxZ) / 2 : (c.minX + c.maxX) / 2);
      for (const c of cs) expect(across(c)).toBeCloseTo(across(cs[0]!), 9); // one straight row
      const along = cs.map(centre).sort((p, q) => p - q);
      for (let i = 2; i < along.length; i++) expect(along[i]! - along[i - 1]!).toBeCloseTo(along[1]! - along[0]!, 9);
    }
  });
});

describe('districts', () => {
  it('a superblock (4×4 blocks) is wholly downtown or wholly residential', () => {
    for (let sz = -3; sz < 3; sz++) for (let sx = -3; sx < 3; sx++) {
      const kinds = new Set<string>();
      for (let dz = 0; dz < SUPER; dz++) for (let dx = 0; dx < SUPER; dx++) kinds.add(districtOf(1225, sx * SUPER + dx, sz * SUPER + dz));
      expect(kinds.size).toBe(1);
    }
  });
  it('downtown has offices and apartments; residential has houses and apartments', () => {
    for (const { b, cx, cz } of all) {
      const d = districtOf(1225, cx, cz);
      if (d === 'downtown') expect(['office', 'apartment']).toContain(b.kind);
      else if (d === 'residential') expect(['house', 'apartment']).toContain(b.kind);
      // old towns: see oldtown.test.ts
    }
  });
  it('each district mixes its two kinds: neither is under 15% of its buildings', () => {
    const share = (district: string, kind: string) => {
      const here = all.filter(({ cx, cz }) => districtOf(1225, cx, cz) === district);
      return here.filter(({ b }) => b.kind === kind).length / here.length;
    };
    for (const [district, kinds] of [['downtown', ['office', 'apartment']], ['residential', ['house', 'apartment']]] as const) {
      for (const kind of kinds) expect(share(district, kind), `${kind}s ${district}`).toBeGreaterThanOrEqual(0.15);
    }
  });
  it('residential lots are smaller: up to 3×3 per block, houses at most 12 m across', () => {
    for (const b of ofKind('house')) {
      expect(b.maxX - b.minX).toBeLessThanOrEqual(12);
      expect(b.maxZ - b.minZ).toBeLessThanOrEqual(12);
    }
    const city = createCity(1225);
    for (let cz = -12; cz < 12; cz++) for (let cx = -12; cx < 12; cx++) {
      if (districtOf(1225, cx, cz) === 'residential') expect(city.buildingsInCell(cx, cz).length).toBeLessThanOrEqual(9);
    }
  });
  it('the spawn is downtown, for every seed (200 tried)', () => {
    for (let seed = 0; seed < 200; seed++) {
      for (const [cx, cz] of [[0, 0], [-1, 0], [0, -1], [-1, -1]] as const) {
        expect(districtOf(seed, cx, cz), `seed ${seed}, block ${cx},${cz}`).toBe('downtown');
      }
    }
  });
  it('both kinds of district are common (each 25–75% of superblocks)', () => {
    let downtown = 0;
    for (let sz = -10; sz < 10; sz++) for (let sx = -10; sx < 10; sx++) if (districtOf(1225, sx * SUPER, sz * SUPER) === 'downtown') downtown++;
    expect(downtown / 400).toBeGreaterThan(0.25);
    expect(downtown / 400).toBeLessThan(0.75);
  });
  it('districts form neighbourhoods: most superblocks match the one next to them', () => {
    let same = 0;
    let pairs = 0;
    for (let sz = -10; sz < 10; sz++) for (let sx = -10; sx < 9; sx++) {
      pairs++;
      if (districtOf(1225, sx * SUPER, sz * SUPER) === districtOf(1225, (sx + 1) * SUPER, sz * SUPER)) same++;
    }
    expect(same / pairs).toBeGreaterThan(0.6); // a checkerboard would be ~0.5 or less
  });
  it('the same seed always builds the same city', () => {
    expect(survey(7, 3)).toEqual(survey(7, 3));
  });
});

describe('streets stay clear', () => {
  it('no building or chimney pokes into a street (grid districts; old-town alleys: see oldtown.test.ts)', () => {
    for (const { b, cx, cz } of all.filter(({ cx, cz }) => districtOf(1225, cx, cz) !== 'oldtown')) {
      const boxes = [b, ...(b.chimneys ?? [])];
      for (const box of boxes) {
        expect(box.minX).toBeGreaterThanOrEqual(cx * CELL + 8);
        expect(box.maxX).toBeLessThanOrEqual((cx + 1) * CELL - 8);
        expect(box.minZ).toBeGreaterThanOrEqual(cz * CELL + 8);
        expect(box.maxZ).toBeLessThanOrEqual((cz + 1) * CELL - 8);
      }
    }
  });
});
