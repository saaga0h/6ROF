// Hills, San Francisco style: nearly everywhere, steep but never cliffs,
// with flat downtown ground around the spawn.
import { hash3 } from './rng';

// Tuning knobs for the experiment.
const HILL_HEIGHT = 75; // m, tallest hills
const HILL_SCALE = 260; // m between main hill tops
const DETAIL_SCALE = 110; // m, smaller bumps on the hills
const REGION_SCALE = 900; // m, size of hilly vs flat regions
const FLAT_AROUND_SPAWN = 250; // m: flat downtown around the start, then hills may begin

// Value noise 0..1: random heights on a lattice, smoothly blended (smoothstep).
function valueNoise(seed: number, x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const at = (i: number, j: number) => hash3(seed, i, j) / 4294967296;
  const ease = (t: number) => t * t * (3 - 2 * t);
  const tx = ease(x - ix);
  const tz = ease(z - iz);
  const top = at(ix, iz) + (at(ix + 1, iz) - at(ix, iz)) * tx;
  const bottom = at(ix, iz + 1) + (at(ix + 1, iz + 1) - at(ix, iz + 1)) * tx;
  return top + (bottom - top) * tz;
}

const smoothstep = (lo: number, hi: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

export type Ground = (x: number, z: number) => number;

export function hillyGround(seed: number): Ground {
  return (x, z) => {
    // Where hills are allowed: some regions flat, others hilly; flat around the spawn.
    // Hills nearly everywhere; now and then a flatter stretch.
    const hilliness = 0.25 + 0.75 * smoothstep(0.15, 0.45, valueNoise(seed ^ 0x4111, x / REGION_SCALE, z / REGION_SCALE));
    const nearSpawn = smoothstep(FLAT_AROUND_SPAWN, FLAT_AROUND_SPAWN + 200, Math.hypot(x, z));
    const hills =
      0.75 * valueNoise(seed ^ 0x4122, x / HILL_SCALE, z / HILL_SCALE) +
      0.25 * valueNoise(seed ^ 0x4133, x / DETAIL_SCALE, z / DETAIL_SCALE);
    return HILL_HEIGHT * hills * hilliness * nearSpawn;
  };
}

// Outward surface normal of the ground at (x, z).
export function groundNormal(ground: Ground, x: number, z: number): { x: number; y: number; z: number } {
  const e = 0.5;
  const dx = (ground(x + e, z) - ground(x - e, z)) / (2 * e);
  const dz = (ground(x, z + e) - ground(x, z - e)) / (2 * e);
  const len = Math.hypot(dx, 1, dz);
  return { x: -dx / len, y: 1 / len, z: -dz / len };
}
