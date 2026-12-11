// Wind (old school): the air moves at a base wind plus gusts, horizontally.
// A pure function of the city seed and the game time, so a replay gets the
// same wind. Base wind: WIND_MIN–WIND_MAX m/s, wandering up to ±WIND_SWING
// around one prevailing direction, slowly (sums of slow sines). Gusts: one in
// every GUST_EVERY seconds, swelling and fading as sin², near the base wind.
// Presents under the parachute drift with the air (presents.ts); the sleigh
// only feels the part of a gust above STRONG_GUST (flight.ts).
import {
  GUST_EVERY, GUST_LENGTH, GUST_PEAK, GUST_SPREAD, STRONG_GUST, WIND_MAX, WIND_MIN, WIND_SWING,
} from './config';
import { hash3, mulberry32 } from './rng';

export interface Air { x: number; z: number } // horizontal, m/s
export interface Wind { base: Air; gust: Air } // the air moves at base + gust

export const CALM: Wind = { base: { x: 0, z: 0 }, gust: { x: 0, z: 0 } };

const TAU = Math.PI * 2;
// A direction of 0 blows toward +z; x = sin, z = cos.
const along = (speed: number, dir: number): Air => ({ x: speed * Math.sin(dir), z: speed * Math.cos(dir) });

export function windAt(seed: number, t: number): Wind {
  const r = mulberry32(hash3(seed, 0x77696e64, 0)); // 'wind'
  const [prevailing, p1, p2, p3, p4] = [r() * TAU, r() * TAU, r() * TAU, r() * TAU, r() * TAU];
  // Speed and direction: two slow sines each (periods 70 s and 31 s; 180 s and 67 s).
  const mid = (WIND_MIN + WIND_MAX) / 2;
  const half = (WIND_MAX - WIND_MIN) / 2;
  const speed = mid + half * (0.6 * Math.sin((TAU * t) / 70 + p1) + 0.4 * Math.sin((TAU * t) / 31 + p2));
  const dir = prevailing + WIND_SWING * (0.7 * Math.sin((TAU * t) / 180 + p3) + 0.3 * Math.sin((TAU * t) / 67 + p4));
  return { base: along(speed, dir), gust: gustAt(seed, t, dir) };
}

// The gust of the GUST_EVERY-second slot that t falls in (0 outside it).
function gustAt(seed: number, t: number, baseDir: number): Air {
  const slot = Math.floor(t / GUST_EVERY);
  const r = mulberry32(hash3(seed, slot, 0x67757374)); // 'gust'
  const length = GUST_LENGTH[0] + r() * (GUST_LENGTH[1] - GUST_LENGTH[0]);
  const start = r() * (GUST_EVERY - length);
  const peak = GUST_PEAK[0] + r() * (GUST_PEAK[1] - GUST_PEAK[0]);
  const turn = (r() * 2 - 1) * GUST_SPREAD;
  const u = (t - slot * GUST_EVERY - start) / length;
  if (u <= 0 || u >= 1) return { x: 0, z: 0 };
  return along(peak * Math.sin(Math.PI * u) ** 2, baseDir + turn);
}

export function airOf(w: Wind): Air {
  return { x: w.base.x + w.gust.x, z: w.base.z + w.gust.z };
}

// What pushes the sleigh: only the part of a gust above STRONG_GUST.
export function gustPush(w: Wind): Air {
  const g = Math.hypot(w.gust.x, w.gust.z);
  if (g <= STRONG_GUST) return { x: 0, z: 0 };
  const k = (g - STRONG_GUST) / g;
  return { x: w.gust.x * k, z: w.gust.z * k };
}
