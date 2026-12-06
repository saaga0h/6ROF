// Snowfall spec (Day 3), visual only (the snow-weight mechanic is a later task):
// - Gentle, steady snow around the sleigh, wherever it flies.
// - Flakes fall at 1.5 m/s and drift sideways at most 0.5 m/s.
// - Flakes hang in the world: fly past them and they rush by.
// - They always fill a box around the camera: 60 m wide and deep, 40 m tall
//   (±30 m sideways, ±20 m up/down). A flake that leaves the box comes back on
//   the opposite side.
import { describe, expect, it } from 'vitest';
import { createSnow, stepSnow } from '../../src/render/snow';

const CAM = { x: 0, y: 30, z: 0 };
const inBox = (f: { x: number; y: number; z: number }, c: typeof CAM) =>
  Math.abs(f.x - c.x) <= 30 && Math.abs(f.y - c.y) <= 20 && Math.abs(f.z - c.z) <= 30;

describe('snowfall', () => {
  it('the same seed always gives the same snow', () => {
    expect(createSnow(3, 500, CAM)).toEqual(createSnow(3, 500, CAM));
  });
  it('starts with every flake in the box around the camera', () => {
    expect(createSnow(3, 500, CAM).every((f) => inBox(f, CAM))).toBe(true);
  });
  it('flakes fall 1.5 m per second and drift at most 0.5 m/s sideways', () => {
    const before = createSnow(3, 500, CAM);
    const after = stepSnow(before, 0.2, CAM);
    let fell = 0;
    after.forEach((f, i) => {
      const b = before[i]!;
      if (f.y > b.y || Math.abs(f.x - b.x) > 1 || Math.abs(f.z - b.z) > 1) return; // came back in on the opposite side (top or a side)
      fell++;
      expect(b.y - f.y).toBeCloseTo(0.3, 9);
      expect(Math.abs(f.x - b.x)).toBeLessThanOrEqual(0.1 + 1e-9);
      expect(Math.abs(f.z - b.z)).toBeLessThanOrEqual(0.1 + 1e-9);
    });
    expect(fell).toBeGreaterThan(450); // nearly all fell; only flakes at the bottom wrapped
  });
  it('flakes hang in the world: flying 10 m forward, they stay put (the sleigh rushes past)', () => {
    const before = createSnow(3, 500, CAM);
    const after = stepSnow(before, 0, { ...CAM, z: -10 });
    const stayed = after.filter((f, i) => f.z === before[i]!.z).length;
    expect(stayed).toBeGreaterThan(300); // all but the ones that wrapped to the front
  });
  it('wherever the sleigh flies, the snow surrounds it', () => {
    let flakes = createSnow(3, 500, CAM);
    let cam = CAM;
    for (let i = 0; i < 300; i++) {
      cam = { x: cam.x + 0.4, y: cam.y + 0.1, z: cam.z - 0.8 }; // fast and climbing
      flakes = stepSnow(flakes, 1 / 60, cam);
    }
    expect(flakes.every((f) => inBox(f, cam))).toBe(true);
  });
  it('a flake falling out of the bottom comes back in at the top', () => {
    const [low] = createSnow(3, 1, CAM).map((f) => ({ ...f, y: CAM.y - 19.9 }));
    const [after] = stepSnow([low!], 0.2, CAM);
    expect(after!.y).toBeGreaterThan(CAM.y + 19);
  });
});
