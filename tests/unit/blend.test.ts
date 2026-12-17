// Drawing between ticks (Day 13, tidied out of main.ts; the rules as before):
// the sim moves in 1/60 s ticks, but a 120/144 Hz screen draws in between, so
// the view blends the last two states: t = 0 is the tick before, 1 the latest.
// - The sleigh: position and pitch go part of the way; the heading too, the
//   short way round (from 3.0 to −3.0 passes ±π, not 0). Everything else is
//   the latest state's. From t = 1 on: exactly the latest state.
// - No blend across a jump: if the sleigh crashed or recovered in between, or
//   moved more than 20 m (|dx| + |dz|, a respawn), it's drawn where it is now.
// - Presents, matched by id: each part of the way; a new one (fired this tick)
//   where it is now; one gone this tick isn't drawn.
import { describe, expect, it } from 'vitest';
import { blendPresents, blendSleigh } from '../../src/render/blend';
import type { Present } from '../../src/sim/presents';
import { at, near } from './helpers';

const present = (id: number, x: number, y = 20, z = 0): Present =>
  ({ id, x, y, z, vx: 0, vy: 0, vz: 0, age: 0, landed: false, restLeft: 0, autofire: false });

describe('the sleigh between two ticks', () => {
  const a = at({ x: 0, y: 10, z: 0, pitch: 0, heading: 0, speed: 24 });
  const b = at({ x: 2, y: 12, z: -4, pitch: 0.2, heading: 0.4, speed: 30, fuel: 90 });
  it('halfway: position, pitch and heading halfway; the rest is the latest', () => {
    const s = blendSleigh(a, b, 0.5);
    near(s.x, 1, 1e-12, 'x');
    near(s.y, 11, 1e-12, 'y');
    near(s.z, -2, 1e-12, 'z');
    near(s.pitch, 0.1, 1e-12, 'pitch');
    near(s.heading, 0.2, 1e-12, 'heading');
    expect([s.speed, s.fuel]).toEqual([30, 90]);
  });
  it('t = 0: where it was', () => {
    const s = blendSleigh(a, b, 0);
    expect([s.x, s.y, s.z, s.pitch, s.heading]).toEqual([0, 10, 0, 0, 0]);
  });
  it('t = 1 and on: exactly the latest', () => {
    expect(blendSleigh(a, b, 1)).toEqual(b);
    expect(blendSleigh(a, b, 1.5)).toEqual(b);
  });
  it('the heading turns the short way: from 3.0 to −3.0 halfway is ±π, not 0', () => {
    const s = blendSleigh(at({ heading: 3 }), at({ heading: -3 }), 0.5);
    near(Math.abs(s.heading), Math.PI, 1e-9, '|heading|');
  });
  it('no blend across a crash, a recovery or a jump of more than 20 m', () => {
    expect(blendSleigh(a, { ...b, crashed: true, stunLeft: 1 }, 0.5)).toEqual({ ...b, crashed: true, stunLeft: 1 });
    expect(blendSleigh({ ...a, crashed: true, stunLeft: 0.01 }, b, 0.5)).toEqual(b);
    const far = at({ x: 21, y: 10, z: 0 });
    expect(blendSleigh(a, far, 0.5)).toEqual(far);
    near(blendSleigh(a, at({ x: 10, y: 10, z: -9 }), 0.5).x, 5, 1e-12, '19 m: still blended');
  });
});

describe('presents between two ticks', () => {
  it('matched by id, each halfway; a new one where it is; a gone one not drawn', () => {
    const shown = blendPresents([present(1, 0), present(3, 50)], [present(1, 2, 18, -4), present(2, 5)], 0.5);
    expect(shown.map((p) => p.id)).toEqual([1, 2]);
    expect([shown[0]!.x, shown[0]!.y, shown[0]!.z]).toEqual([1, 19, -2]);
    expect(shown[1]).toEqual(present(2, 5));
  });
  it('t = 1: exactly the latest', () => {
    const latest = [present(1, 2), present(2, 5)];
    expect(blendPresents([present(1, 0)], latest, 1)).toEqual(latest);
  });
});
