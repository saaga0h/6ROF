// Gentle snowfall, visual only. Flakes hang in the world (so you rush past
// them), fall slowly with a little drift (plus the wind, on old school), and always fill a box around the
// camera: a flake that leaves the box comes back in on the opposite side.
import { mulberry32 } from '../sim/rng';

export const SNOW_COUNT = 500;
export const FALL_SPEED = 1.5; // m/s
const MAX_DRIFT = 0.35; // m/s per axis (≤ 0.5 m/s overall)
const HALF_WIDTH = 30; // box ±30 m sideways and front/back
const HALF_HEIGHT = 20; // box ±20 m up/down

export interface Flake {
  x: number;
  y: number;
  z: number;
  driftX: number;
  driftZ: number;
}
type Point = { x: number; y: number; z: number };

export function createSnow(seed: number, count: number, around: Point): Flake[] {
  const rand = mulberry32(seed);
  const spread = (half: number) => (rand() * 2 - 1) * half;
  return Array.from({ length: count }, () => ({
    x: around.x + spread(HALF_WIDTH),
    y: around.y + spread(HALF_HEIGHT),
    z: around.z + spread(HALF_WIDTH),
    driftX: spread(MAX_DRIFT),
    driftZ: spread(MAX_DRIFT),
  }));
}

// Move v back into [centre − half, centre + half] by whole box widths.
// Untouched when already inside (so a falling flake moves exactly).
function wrap(v: number, centre: number, half: number): number {
  const size = half * 2;
  while (v < centre - half) v += size;
  while (v > centre + half) v -= size;
  return v;
}

// air: how the air moves (wind, old school); the flakes blow with it.
export function stepSnow(flakes: Flake[], dt: number, camera: Point, air = { x: 0, z: 0 }): Flake[] {
  return flakes.map((f) => ({
    ...f,
    x: wrap(f.x + (f.driftX + air.x) * dt, camera.x, HALF_WIDTH),
    y: wrap(f.y - FALL_SPEED * dt, camera.y, HALF_HEIGHT),
    z: wrap(f.z + (f.driftZ + air.z) * dt, camera.z, HALF_WIDTH),
  }));
}
