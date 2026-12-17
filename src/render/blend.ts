// Drawing between ticks: the sim moves in 1/60 s ticks, but a 120/144 Hz
// screen draws in between, so the view blends the last two states (t = 0 the
// tick before, 1 the latest). Looks only: the sim never sees a blend.
import { wrapAngle } from '../sim/math';
import type { Sleigh } from '../sim/flight';
import type { Present } from '../sim/presents';

const JUMP = 20; // m (|dx| + |dz|) in one tick: a respawn, not flying

// The sleigh part of the way: position, pitch, and the heading the short way
// round. Not across a crash, a recovery or a jump: then where it is now.
export function blendSleigh(a: Sleigh, b: Sleigh, t: number): Sleigh {
  const jumped = a.crashed !== b.crashed || Math.abs(a.x - b.x) + Math.abs(a.z - b.z) > JUMP;
  if (jumped || t >= 1) return b;
  const mix = (p: number, q: number) => p + (q - p) * t;
  return {
    ...b,
    x: mix(a.x, b.x), y: mix(a.y, b.y), z: mix(a.z, b.z),
    heading: wrapAngle(a.heading + wrapAngle(b.heading - a.heading) * t),
    pitch: mix(a.pitch, b.pitch),
  };
}

// Presents too, matched by id (a new one appears where it was fired).
export function blendPresents(a: readonly Present[], b: readonly Present[], t: number): Present[] {
  if (t >= 1) return [...b];
  const before = new Map(a.map((p) => [p.id, p]));
  return b.map((p) => {
    const q = before.get(p.id);
    return q ? { ...p, x: q.x + (p.x - q.x) * t, y: q.y + (p.y - q.y) * t, z: q.z + (p.z - q.z) * t } : p;
  });
}
