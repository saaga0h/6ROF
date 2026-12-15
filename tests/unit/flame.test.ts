// The exhaust flame (Day 11): the engine heat shown in the world, not on a gauge.
// Spec, as agreed with the user:
// - Warm: a big orange flame. The colder, the smaller and bluer; blue more
//   than red by the time it gets near sputtering (0.3).
// - Boosting: bigger than cruising at the same heat.
// - Heat 0.25 and up the flame is steady. Below, the engine sputters and the
//   flame flickers, cutting out now and then.
// - Stalled (cold, not boosting): no flame at all.
// flameFor(heat, boosting, time) → { size, r, g, b }: size 0 = no flame, colour 0–1.
import { describe, expect, it } from 'vitest';
import { flameFor } from '../../src/render/flame';

const second = Array.from({ length: 61 }, (_, i) => i / 60); // one second of frames

describe('the exhaust flame', () => {
  it('warm, cruising: an orange flame (red over green over blue)', () => {
    const f = flameFor(1, false, 0);
    expect(f.size).toBeGreaterThan(0);
    expect(f.r).toBeGreaterThan(f.g);
    expect(f.g).toBeGreaterThan(f.b);
  });
  it('the colder, the smaller and bluer', () => {
    const flames = [1, 0.8, 0.6, 0.4, 0.3].map((h) => flameFor(h, false, 0));
    for (let i = 1; i < flames.length; i++) {
      expect(flames[i]!.size).toBeLessThan(flames[i - 1]!.size);
      expect(flames[i]!.b - flames[i]!.r).toBeGreaterThan(flames[i - 1]!.b - flames[i - 1]!.r);
    }
    const nearSputter = flameFor(0.3, false, 0);
    expect(nearSputter.b, 'near sputtering: blue').toBeGreaterThan(nearSputter.r);
  });
  it('boosting: bigger than cruising at the same heat', () => {
    for (const h of [1, 0.5]) expect(flameFor(h, true, 0).size).toBeGreaterThan(flameFor(h, false, 0).size);
  });
  it('heat 0.25 and up: steady, the same all the time', () => {
    for (const h of [1, 0.25]) {
      for (const t of second) expect(flameFor(h, false, t), `heat ${h}, ${t} s`).toEqual(flameFor(h, false, 0));
    }
  });
  it('sputtering (0.1): it flickers, cutting out at least once a second and back again', () => {
    const sizes = second.map((t) => flameFor(0.1, false, t).size);
    expect(sizes.some((s) => s === 0), 'cuts out').toBe(true);
    expect(sizes.some((s) => s > 0), 'and back').toBe(true);
  });
  it('stalled: no flame at all', () => {
    for (const t of second) expect(flameFor(0, false, t).size).toBe(0);
  });
});
