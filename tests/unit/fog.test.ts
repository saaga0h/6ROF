// Ground fog spec (Day 3):
// - Mist lies on the streets and thins out upward: thick at street level,
//   gone at rooftop height (40 m). Above it the sky is clean.
// - It affects play: low down you can't see far, high up you can.
// - Everything fades out toward the edge of the drawn city (200–280 m), at
//   any height, so the edge never pops.
//
// Rule: hidden = 1 − e^(−distance × density), density = (ln 2 ÷ 60 m) at
// street level, falling linearly to 0 at 40 m height. So at street level half
// of what's 60 m away is hidden. Expected numbers worked out from that rule.
import { describe, expect, it } from 'vitest';
import { fogAmount } from '../../src/render/fog';
import { near } from './helpers';

describe('ground mist', () => {
  it('right next to you nothing is hidden', () => {
    expect(fogAmount(0, 0)).toBe(0);
  });
  it('at street level, something 60 m away is half hidden', () => {
    near(fogAmount(60, 0), 0.5, 1e-9);
  });
  it('flying low you cannot see far: a street-level wall 150 m away is 82% hidden', () => {
    near(fogAmount(150, 0), 0.8232, 1e-4);
  });
  it('it thins upward: at 20 m height, 60 m away is only 29% hidden', () => {
    near(fogAmount(60, 20), 0.2929, 1e-4);
  });
  it('at rooftop height (40 m) and above there is no mist', () => {
    expect(fogAmount(100, 40)).toBe(0);
    expect(fogAmount(150, 70)).toBe(0);
  });
  it('more distance never means less fog; more height never means more', () => {
    for (let d = 0; d <= 300; d += 10) {
      for (let h = 0; h <= 80; h += 5) {
        expect(fogAmount(d + 10, h)).toBeGreaterThanOrEqual(fogAmount(d, h));
        expect(fogAmount(d, h + 5)).toBeLessThanOrEqual(fogAmount(d, h));
      }
    }
  });
});

describe('edge of the city', () => {
  it('from 200 m out things fade, so the city edge never pops into view', () => {
    expect(fogAmount(200, 60)).toBe(0);
    near(fogAmount(240, 60), 0.5, 1e-9);
    expect(fogAmount(280, 60)).toBe(1);
  });
  it('beyond 280 m everything is hidden, at any height', () => {
    for (const h of [0, 20, 40, 80]) expect(fogAmount(300, h)).toBe(1);
  });
});
