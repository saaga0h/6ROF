// Shared test helpers: a hand-made city and "hold the controls for N seconds".
import type { Building, City } from '../../src/sim/city';
import type { Ground } from '../../src/sim/terrain';
import { NO_CONTROLS, spawnSleigh, step, type Controls, type Sleigh } from '../../src/sim/flight';

export const UP: Controls = { ...NO_CONTROLS, up: true };
export const DOWN: Controls = { ...NO_CONTROLS, down: true };
export const LEFT: Controls = { ...NO_CONTROLS, left: true };
export const RIGHT: Controls = { ...NO_CONTROLS, right: true };
export const HALF_PI = Math.PI / 2;
export const BOOST: Controls = { ...NO_CONTROLS, boost: true };

// A city with exactly the buildings a test puts in it.
// A city with exactly the buildings a test puts in it; flat unless given a ground.
export function cityWith(buildings: Building[] = [], ground?: Ground): City {
  return { seed: 0, buildingsInCell: () => buildings, buildingsNear: () => buildings, ...(ground ? { ground } : {}) };
}
export const EMPTY = cityWith();
// 10 m deep, 20 m tall block straddling the flight path, its south face at z = -10.
export const WALL: Building = { minX: -5, maxX: 5, minZ: -20, maxZ: -10, height: 20, shade: 0 };

// Hold controls for `seconds`, one step() per tick at `hz` ticks per second (60, like the game loop).
export function hold(s: Sleigh, c: Controls, seconds: number, city = EMPTY, hz = 60): Sleigh {
  const ticks = Math.round(seconds * hz);
  for (let i = 0; i < ticks; i++) s = step(s, c, 1 / hz, city);
  return s;
}
// Did it crash at any moment? (Checking only the end state would miss a
// crash followed by a recovery.)
export function crashesWithin(s: Sleigh, c: Controls, seconds: number, city: City): boolean {
  for (let i = 0; i < Math.round(seconds * 60); i++) if ((s = step(s, c, 1 / 60, city)).crashed) return true;
  return false;
}
// Assert |actual - expected| <= tolerance, with a readable message.
export function near(actual: number, expected: number, tolerance: number, label = 'value') {
  if (!(Math.abs(actual - expected) <= tolerance)) {
    throw new Error(`${label}: expected ${expected} ± ${tolerance}, got ${actual}`);
  }
}
export const at = (over: Partial<Sleigh>): Sleigh => ({ ...spawnSleigh(), ...over });

// World corners of a building footprint. A building's box is given in its own
// frame and turned by `angle` (radians, counter-clockwise seen from above, like
// heading) about its centre. Written here independently of the game code.
export function worldCorners(b: Pick<Building, 'minX' | 'maxX' | 'minZ' | 'maxZ' | 'angle'>): [number, number][] {
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  const a = b.angle ?? 0;
  // Rotation about +y by a: (x, z) -> (x cos a + z sin a, -x sin a + z cos a), as three.js does.
  const turn = (x: number, z: number): [number, number] => {
    const dx = x - cx;
    const dz = z - cz;
    return [cx + dx * Math.cos(a) + dz * Math.sin(a), cz - dx * Math.sin(a) + dz * Math.cos(a)];
  };
  return [turn(b.minX, b.minZ), turn(b.maxX, b.minZ), turn(b.maxX, b.maxZ), turn(b.minX, b.maxZ)];
}

// Shortest distance from point p to the segment a–b.
export function distanceToSegment(p: [number, number], a: [number, number], b: [number, number]): number {
  const [vx, vz] = [b[0] - a[0], b[1] - a[1]];
  const len2 = vx * vx + vz * vz;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vz) / len2));
  return Math.hypot(p[0] - (a[0] + t * vx), p[1] - (a[1] + t * vz));
}
