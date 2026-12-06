// Snowflake look (Day 3, retro): each flake is a small pixel-art asterisk.
// - 7×7 pixels: straight arms reach all four edges from the centre, diagonal
//   arms reach two pixels out; every other pixel is see-through.
//   . . . # . . .
//   . # . # . # .
//   . . # # # . .
//   # # # # # # #
//   . . # # # . .
//   . # . # . # .
//   . . . # . . .
// - Scaled up without smoothing, so it stays crisp and blocky.
// - Big enough to see the shape up close: at least 7 screen pixels across
//   at 5 m (screen 216 px tall, 70° view: size ÷ (2 · 5 · tan 35°) · 216).
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createSnowMaterial, snowflakePattern } from '../../src/render/snowflake';

const lit = (x: number, y: number) => snowflakePattern()[y]![x] === true;

describe('snowflake shape', () => {
  it('is 7×7 pixels', () => {
    const p = snowflakePattern();
    expect(p).toHaveLength(7);
    for (const row of p) expect(row).toHaveLength(7);
  });
  it('has a lit centre and straight arms reaching all four edges', () => {
    for (let i = 0; i < 7; i++) {
      expect(lit(3, i), `vertical arm at row ${i}`).toBe(true);
      expect(lit(i, 3), `horizontal arm at column ${i}`).toBe(true);
    }
  });
  it('has diagonal arms reaching two pixels out', () => {
    for (const [x, y] of [[1, 1], [2, 2], [4, 4], [5, 5], [5, 1], [4, 2], [2, 4], [1, 5]] as const) {
      expect(lit(x, y), `diagonal at ${x},${y}`).toBe(true);
    }
  });
  it('everything else is see-through: 21 lit pixels in total (1+3+3+7+3+3+1)', () => {
    expect(snowflakePattern().flat().filter(Boolean)).toHaveLength(21);
    for (const [x, y] of [[0, 0], [6, 6], [0, 6], [6, 0], [1, 0], [0, 1], [2, 1], [1, 2]] as const) {
      expect(lit(x, y), `gap at ${x},${y}`).toBe(false);
    }
  });
  it('looks the same turned a quarter turn or mirrored', () => {
    for (let y = 0; y < 7; y++) {
      for (let x = 0; x < 7; x++) {
        expect(lit(x, y)).toBe(lit(6 - y, x)); // quarter turn
        expect(lit(x, y)).toBe(lit(6 - x, y)); // mirror
      }
    }
  });
});

describe('snowflake on screen', () => {
  it('stays crisp: magnified without smoothing', () => {
    const m = createSnowMaterial();
    expect(m.map?.magFilter).toBe(THREE.NearestFilter);
  });
  it('the gaps between the arms show what is behind', () => {
    expect(createSnowMaterial().alphaTest).toBeGreaterThan(0);
  });
  it('a flake 5 m away is at least 7 screen pixels across, so the shape shows', () => {
    const m = createSnowMaterial();
    expect(m.sizeAttenuation).toBe(true);
    const pixels = (m.size / (2 * 5 * Math.tan((35 * Math.PI) / 180))) * 216;
    expect(pixels).toBeGreaterThanOrEqual(7);
  });
});
