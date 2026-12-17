// Fuel canisters (Day 11): every time the streak reaches ×3 one drops by
// parachute, ahead of the sleigh and off to one side. Fly into it in mid-air
// for fuel and a warm engine (run.ts); if it lands, it's lost.
import { groundAt, type City } from './city';
import {
  CANISTER_RADIUS, CATCH_RADIUS, CHUTE_FALL_SPEED, DROP_ANGLE, DROP_DISTANCE, DROP_HEIGHT, MIN_FALL,
} from './config';
import type { Sleigh } from './flight';
import { buildingContact } from './collide';
import { wrapAngle } from './math';
import { hash3, mulberry32 } from './rng';
import { CALM, airOf, type Wind } from './wind';

export interface Canister {
  x: number;
  y: number;
  z: number;
}

const TRIES = 20; // spots tried for a drop that falls long enough
const LOOK_STEP = 0.1; // s: how finely a try's fall is checked

// The n-th drop of a run (1, 2, …): DROP_ANGLE off the nose, DROP_DISTANCE
// away, DROP_HEIGHT above the ground there; never where it would land within
// MIN_FALL (over a tall building) — then another spot is tried.
export function dropCanister(sleigh: Sleigh, city: City, n: number): Canister {
  const rng = mulberry32(hash3(city.seed, n, 0xf0e1));
  let spot: Canister = { x: sleigh.x, y: 0, z: sleigh.z };
  for (let i = 0; i < TRIES; i++) {
    const side = rng() < 0.5 ? 1 : -1;
    const off = side * (DROP_ANGLE[0] + rng() * (DROP_ANGLE[1] - DROP_ANGLE[0]));
    const dist = DROP_DISTANCE[0] + rng() * (DROP_DISTANCE[1] - DROP_DISTANCE[0]);
    const h = wrapAngle(sleigh.heading + off);
    const x = sleigh.x - Math.sin(h) * dist;
    const z = sleigh.z - Math.cos(h) * dist;
    spot = { x, y: groundAt(city, x, z) + DROP_HEIGHT, z };
    if (fallsFor(spot, city) >= MIN_FALL) break;
  }
  return spot;
}

// How long it falls in calm air before it lands (checked up to MIN_FALL).
function fallsFor(c: Canister, city: City): number {
  let t = 0;
  for (let next: Canister | null = c; next && t < MIN_FALL; t += LOOK_STEP) next = fall(next, LOOK_STEP, city);
  return t;
}

// Fall for `seconds` under the parachute, drifting with the air. null: it
// landed (on the ground or anything built) and is lost.
export function fall(c: Canister, seconds: number, city: City, wind: Wind = CALM): Canister | null {
  const air = airOf(wind);
  const next = { x: c.x + air.x * seconds, y: c.y - CHUTE_FALL_SPEED * seconds, z: c.z + air.z * seconds };
  if (next.y - CANISTER_RADIUS <= groundAt(city, next.x, next.z)) return null;
  for (const b of city.buildingsNear(next.x, next.z)) if (buildingContact(next, CANISTER_RADIUS, b)) return null;
  return next;
}

// Close enough to the sleigh to catch?
export function caught(s: Sleigh, c: Canister): boolean {
  return (s.x - c.x) ** 2 + (s.y - c.y) ** 2 + (s.z - c.z) ** 2 <= CATCH_RADIUS * CATCH_RADIUS;
}
