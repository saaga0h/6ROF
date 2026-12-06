// Flying over hills (Day 4, round 2).
//
// Spec:
// - The floor follows the ground: never lower than 1.5 m above it.
// - The ceiling follows the ground too: 80 m above it.
// - Hitting the ground (counting the sleigh's flight path, not the gentle ↓
//   thruster) at under 8° just follows the ground: no bounce, no speed lost.
//   8–35° bounces, over 35° crashes — the usual rules.
// - Ground bounces push straight up, never sideways (so a bounce on a street
//   that slopes across it can't throw you into the buildings).
// - After a crash on a hillside you recover above the ground and fly on.
// - The recovery fallback goes 30 m above the ground at the intersection.
//
// Test hills are simple ramps rising to the north (−z) from z = −100.
import { describe, expect, it } from 'vitest';
import type { Ground } from '../../src/sim/terrain';
import { NO_CONTROLS, step, type Controls, type Sleigh } from '../../src/sim/flight';
import { DOWN, EMPTY, UP, WALL, at, cityWith, near } from './helpers';

const ramp = (grade: number): Ground => (_x, z) => Math.max(0, (-z - 100) * grade);
const hills = (g: Ground) => cityWith([], g);

function fly(start: Sleigh, c: Controls, seconds: number, city: ReturnType<typeof hills>, each?: (s: Sleigh) => void) {
  let s = start;
  for (let i = 0; i < seconds * 60; i++) {
    s = step(s, c, 1 / 60, city);
    each?.(s);
  }
  return s;
}
const knock = (s: Sleigh) => Math.hypot(s.knockX, s.knockY, s.knockZ);

describe('floor and ceiling follow the ground', () => {
  it('holding ↓ over a hill, you never go lower than 1.5 m above the ground', () => {
    const g = ramp(0.3);
    fly(at({ y: 10 }), DOWN, 20, hills(g), (s) => expect(s.y).toBeGreaterThanOrEqual(g(s.x, s.z) + 1.5 - 1e-9));
  });
  it('holding ↑ over a hill, the ceiling is 80 m above the ground', () => {
    const g = ramp(0.3);
    const end = fly(at({}), UP, 20, hills(g), (s) => expect(s.y).toBeLessThanOrEqual(g(s.x, s.z) + 80 + 1e-9));
    near(end.y, g(end.x, end.z) + 80, 0.5);
  });
});

describe('meeting a slope', () => {
  it('a gentle 10% slope (under 8°) at street level is simply followed: no bounce, no speed lost', () => {
    const g = ramp(0.1);
    const end = fly(at({ y: 1.5 }), NO_CONTROLS, 8, hills(g), (s) => {
      expect(knock(s)).toBe(0);
      expect(s.crashed).toBe(false);
    });
    near(end.y, g(end.x, end.z) + 1.5, 0.3);
    near(end.speed, 24, 1e-9);
  });
  it('a 30% slope (17°) bounces you up, costing some speed', () => {
    let bounced: Sleigh | undefined;
    fly(at({ y: 1.5 }), NO_CONTROLS, 6, hills(ramp(0.3)), (s) => { if (!bounced && knock(s) > 0) bounced = s; }); // 6 s: the ramp starts 100 m out
    expect(bounced).toBeDefined();
    expect(bounced!.crashed).toBe(false);
    expect(bounced!.knockY).toBeGreaterThan(0);
    expect(bounced!.speed).toBeLessThan(24);
  });
  it('a 100% slope (45°) is a crash', () => {
    let crashed = false;
    // Start 5 m up the ramp: right at its kink the measured slope is only half as steep.
    fly(at({ z: -105, y: 6.5 }), NO_CONTROLS, 6, hills(ramp(1)), (s) => { if (s.crashed) crashed = true; });
    expect(crashed).toBe(true);
  });
  it('on flat street, a dive under 8° settles onto the street without bouncing', () => {
    const dive = -5 * (Math.PI / 180);
    fly(at({ y: 3, pitch: dive, aimPitch: dive }), NO_CONTROLS, 2, EMPTY, (s) => {
      expect(knock(s)).toBe(0);
      expect(s.y).toBeGreaterThanOrEqual(1.5);
    });
  });
  it('ground bounces push straight up, never sideways — even on a slope across the street', () => {
    // Rising to the north and, steeply, to the east: the slope leans sideways.
    const g: Ground = (x, z) => Math.max(0, (-z - 100) * 0.3) + Math.max(0, x) * 0.3;
    let first: Sleigh | undefined;
    fly(at({ y: 1.5 }), NO_CONTROLS, 6, hills(g), (s) => { if (!first && knock(s) > 0) first = s; }); // 6 s: the ramp starts 100 m out
    expect(first).toBeDefined();
    expect(first!.knockX).toBe(0);
    expect(first!.knockZ).toBe(0);
  });
});

describe('crashing on hills', () => {
  it('after crashing into a steep hillside you recover above the ground and fly on', () => {
    const g = ramp(1);
    const city = hills(g);
    let s = at({ z: -105, y: 6.5 }); // 5 m up the ramp, past its kink
    for (let i = 0; i < 4 * 60 && !s.crashed; i++) s = step(s, NO_CONTROLS, 1 / 60, city);
    expect(s.crashed).toBe(true);
    s = step(s, NO_CONTROLS, s.respawnIn + 1 / 60, city);
    expect(s.crashed).toBe(false);
    expect(s.y).toBeGreaterThanOrEqual(g(s.x, s.z) + 1.5 - 1e-9);
    fly(s, NO_CONTROLS, 1, city, (f) => expect(f.crashed).toBe(false));
  });
  it('if the recovery spot is blocked, you reappear 30 m above the ground at the intersection', () => {
    const plateau: Ground = () => 20;
    const stuck = at({ x: 0, y: 10, z: -11, crashed: true, respawnIn: 0.01, hitNx: 0, hitNy: 0, hitNz: 1 });
    const s = step(stuck, NO_CONTROLS, 1 / 60, cityWith([WALL], plateau));
    expect(s.crashed).toBe(false);
    expect(s.y).toBe(50);
  });
});
