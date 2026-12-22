// Presents: the gift cannon at the front of the sleigh (Space). A present
// leaves with the sleigh's velocity plus a gentle MUZZLE_SPEED along the nose,
// flies a plain arc for CHUTE_DELAY, then floats down under its parachute.
// It stops on whatever it touches, rests PRESENT_REST, then vanishes. Resting
// on a home's rooftop (or a chimney top) delivers to that home, for good.
// Pure, like flight.ts: returns a new Cannon, never touches the sleigh.
import { cellOf, groundAt, type Building, type City } from './city';
import {
  CHUTE_DELAY, CHUTE_DRAG, CHUTE_FALL_SPEED, FIRE_INTERVAL, GRAVITY, MAX_PRESENTS, MUZZLE_OFFSET, MUZZLE_SPEED,
  MAX_SUBSTEP, PRESENT_RADIUS, PRESENT_RANGE, PRESENT_REST,
  AUTOFIRE_MISS_POINTS, CHIMNEY_POINTS, MAX_STREAK, MISS_POINTS, ROOFTOP_POINTS, STREAK_WEAR,
} from './config';
import { velocity, type Sleigh } from './flight';
import { buildingContact } from './collide';
import type { Vec } from './math';
import { groundNormal } from './terrain';
import { CALM, airOf, type Air, type Wind } from './wind';

export interface Present {
  id: number; // 1, 2, 3, … in firing order
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number; // seconds since fired; the parachute is open from CHUTE_DELAY on
  landed: boolean;
  restLeft: number; // once landed: seconds until it vanishes
  autofire: boolean; // fired by holding Space (not the press that started it)
}

// How a landing went: a new home's chimney top or rooftop, a home that
// already has its present, or anything else.
export type Outcome = 'chimney' | 'rooftop' | 'again' | 'miss';
// The home a present landed on (for the feed's comments, which scale with its size).
export interface Home {
  kind: 'house' | 'townhouse' | 'apartment';
  height: number;
  storeys?: number; // townhouses
}

export interface Scored {
  id: number; // the present's
  outcome: Outcome;
  autofire: boolean;
  multiplier: number; // streak bonus it scored with: 1–MAX_STREAK for a delivery, 1 otherwise
  home?: Home; // the home it landed on (delivery or again); none for a miss
  points: number;
  x: number; // where it landed
  y: number;
  z: number;
}

export interface Cannon {
  presents: readonly Present[]; // oldest first
  cooldown: number; // seconds until a held Space fires again
  nextId: number;
  delivered: readonly string[]; // homeKey of every home that got a present
  firing: boolean; // Space was held on the last step
  score: number;
  scored: readonly Scored[]; // landings of the latest step only
  streak: number; // new deliveries in a row, at most MAX_STREAK (a miss or a crash breaks it)
  streakClock: number; // seconds since the last new delivery or wear step
  lostStreak: number; // the streak broken in the latest step, 0 if none
}

export function newCannon(): Cannon {
  return { presents: [], cooldown: 0, nextId: 1, delivered: [], firing: false, score: 0, scored: [], streak: 0, streakClock: 0, lostStreak: 0 };
}

// A home is told apart by where it stands, not by which object the city
// generator returned, so a delivery stays with the house (also on a fixed map).
export function homeKey(b: Building): string {
  return `${b.minX},${b.minZ},${b.maxX},${b.maxZ}`;
}

const isHome = (b: Building) => b.kind === 'house' || b.kind === 'townhouse' || b.kind === 'apartment';
const homeOf = (b: Building): Home => ({ kind: b.kind as Home['kind'], height: b.height, ...(b.storeys ? { storeys: b.storeys } : {}) });
const UPWARD = 0.5; // a surface facing up more than this (normal.y) is a rooftop, not a wall
const MAX_MOVE = 0.25; // metres per substep, less than PRESENT_RADIUS: nothing is skipped

// Advance every present by `seconds`, then fire if Space is held.
// Wind (old school): under the parachute, presents drift with the air.
export function stepPresents(cannon: Cannon, sleigh: Sleigh, fire: boolean, seconds: number, city: City, wind: Wind = CALM): Cannon {
  const air = airOf(wind);
  const delivered = [...cannon.delivered];
  const presents: Present[] = [];
  const scored: Scored[] = [];
  // Streak: a crash breaks it at once; presents landing during the stun start a new one.
  let streak = cannon.streak;
  let lostStreak = 0;
  if (sleigh.crashed && streak > 0) [lostStreak, streak] = [streak, 0];
  // It wears down one step every STREAK_WEAR seconds without a new delivery.
  let streakClock = streak > 0 ? cannon.streakClock + seconds : 0;
  if (streakClock >= STREAK_WEAR - 1e-9) [streak, streakClock] = [streak - 1, streakClock - STREAK_WEAR];
  for (const p of cannon.presents) {
    let next: Present;
    if (p.landed) next = { ...p, restLeft: p.restLeft - seconds };
    else {
      const flown = fly(p, seconds, city, delivered, air);
      next = flown.present;
      if (flown.touched) {
        // Scores once, here, when it lands (oldest first, so the older of two
        // presents landing on one home together is the one that delivers).
        const { outcome, chimney, home } = flown.touched;
        // A new delivery adds to the streak, a miss breaks it, "again" leaves it be.
        if (outcome === 'chimney' || outcome === 'rooftop') [streak, streakClock] = [Math.min(streak + 1, MAX_STREAK), 0];
        else if (outcome === 'miss' && streak > 0) [lostStreak, streak] = [streak, 0];
        const multiplier = outcome === 'chimney' || outcome === 'rooftop' ? Math.min(streak, MAX_STREAK) : 1;
        scored.push({ id: p.id, outcome, autofire: p.autofire, multiplier, points: pointsFor(outcome, p.autofire) * multiplier, x: next.x, y: next.y, z: next.z, ...(home ? { home } : {}) });
        if (chimney) continue; // down the chimney: gone at once
      }
    }
    const far = Math.hypot(next.x - sleigh.x, next.z - sleigh.z) > PRESENT_RANGE;
    if (next.landed && (next.restLeft <= 1e-9 || far)) continue;
    presents.push(next);
  }

  let cooldown = fire ? Math.max(0, cannon.cooldown - seconds) : 0; // a new press fires at once
  let nextId = cannon.nextId;
  if (fire && cooldown <= 1e-9 && !sleigh.crashed) {
    presents.push(fireFrom(sleigh, nextId++, cannon.firing)); // Space already held last step: autofire
    cooldown = FIRE_INTERVAL;
  }
  const score = scored.reduce((sum, s) => sum + s.points, cannon.score);
  return { presents: presents.slice(-MAX_PRESENTS), cooldown, nextId, delivered, firing: fire, score, scored, streak, streakClock, lostStreak };
}

function pointsFor(outcome: Outcome, autofire: boolean): number {
  if (outcome === 'chimney') return CHIMNEY_POINTS;
  if (outcome === 'rooftop') return ROOFTOP_POINTS;
  if (outcome === 'again') return 0;
  return autofire ? AUTOFIRE_MISS_POINTS : MISS_POINTS;
}

// A present fired now from the sleigh's nose (exported for the boss's
// giftInSight, which flies one ahead like predictLanding does).
export function fireFrom(s: Sleigh, id: number, autofire = false): Present {
  const cp = Math.cos(s.pitch);
  const nose = { x: -Math.sin(s.heading) * cp, y: Math.sin(s.pitch), z: -Math.cos(s.heading) * cp };
  const v = velocity(s);
  return {
    id,
    x: s.x + nose.x * MUZZLE_OFFSET, y: s.y + nose.y * MUZZLE_OFFSET, z: s.z + nose.z * MUZZLE_OFFSET,
    vx: v.x + nose.x * MUZZLE_SPEED, vy: v.y + nose.y * MUZZLE_SPEED, vz: v.z + nose.z * MUZZLE_SPEED,
    age: 0, landed: false, restLeft: 0, autofire,
  };
}

// Short substeps, each moved exactly (constant gravity; exponential drag), then
// checked against the ground and the buildings around. Under the parachute the
// horizontal speed fades toward the air's speed (0 in calm air), so the present
// drifts with the wind; the arc before it isn't pushed.
export type Touch = { normal: Vec; outcome: Outcome; chimney: boolean; home?: Home }; // chimney: on a chimney top

export function fly(start: Present, seconds: number, city: City, delivered: string[], air: Air = CALM.base): { present: Present; normal?: Vec; touched?: Touch } {
  const p = { ...start };
  const n = Math.max(1, Math.ceil((Math.hypot(p.vx, p.vy, p.vz) * seconds) / MAX_MOVE));
  const dt = seconds / n;
  for (let i = 0; i < n; i++) {
    if (p.age < CHUTE_DELAY - 1e-9) {
      p.x += p.vx * dt;
      p.y += p.vy * dt - 0.5 * GRAVITY * dt * dt;
      p.z += p.vz * dt;
      p.vy -= GRAVITY * dt;
    } else {
      const fade = Math.exp(-CHUTE_DRAG * dt);
      p.x += air.x * dt + ((p.vx - air.x) * (1 - fade)) / CHUTE_DRAG;
      p.z += air.z * dt + ((p.vz - air.z) * (1 - fade)) / CHUTE_DRAG;
      p.vx = air.x + (p.vx - air.x) * fade;
      p.vz = air.z + (p.vz - air.z) * fade;
      const vy = Math.max(p.vy - GRAVITY * dt, -CHUTE_FALL_SPEED);
      p.y += ((p.vy + vy) / 2) * dt;
      p.vy = vy;
    }
    p.age += dt;
    const touched = touchDown(p, city, delivered);
    if (touched) return { present: { ...p, vx: 0, vy: 0, vz: 0, landed: true, restLeft: PRESENT_REST }, normal: touched.normal, touched };
  }
  return { present: p };
}

// Has it touched something? If so, put it just clear of the surface and say
// what it was: a home's rooftop or chimney top delivers (recorded in
// `delivered`) unless that home already has its present; anything else misses.
function touchDown(p: Present, city: City, delivered: string[]): Touch | undefined {
  const floor = groundAt(city, p.x, p.z) + PRESENT_RADIUS;
  if (p.y < floor) {
    p.y = floor;
    return { normal: city.ground ? groundNormal(city.ground, p.x, p.z) : { x: 0, y: 1, z: 0 }, outcome: 'miss', chimney: false };
  }
  for (const b of city.buildingsNear(p.x, p.z)) {
    const hit = buildingContact(p, PRESENT_RADIUS, b);
    if (!hit) continue;
    p.x = hit.point.x + hit.normal.x * PRESENT_RADIUS;
    p.y = hit.point.y + hit.normal.y * PRESENT_RADIUS;
    p.z = hit.point.z + hit.normal.z * PRESENT_RADIUS;
    const onTop = hit.normal.y > UPWARD;
    const chimney = onTop && hit.chimney;
    if (!onTop || !isHome(b)) return { normal: hit.normal, outcome: 'miss', chimney };
    const key = homeKey(b);
    const home = homeOf(b);
    if (delivered.includes(key)) return { normal: hit.normal, outcome: 'again', chimney, home };
    delivered.push(key);
    return { normal: hit.normal, outcome: chimney ? 'chimney' : 'rooftop', chimney, home };
  }
  return undefined;
}

export interface Landing {
  x: number; // where the present would come to rest (its centre)
  y: number;
  z: number;
  normal: Vec; // of the surface it rests on
  delivers: boolean; // a home's rooftop that hasn't had its present yet
  home?: string; // that home (its homeKey), when it delivers
}

// The landing marker: where a present fired now would come to rest. The very
// same rules as a real one, run ahead in the same 1/60 s steps, so it is exact.
export function predictLanding(sleigh: Sleigh, city: City, delivered: readonly string[]): Landing | undefined {
  if (sleigh.crashed) return undefined;
  // The buildings around only change from block to block: look them up once per block.
  const near = new Map<string, Building[]>();
  const cached: City = {
    ...city,
    buildingsNear(x, z) {
      const key = `${cellOf(x)},${cellOf(z)}`;
      let list = near.get(key);
      if (!list) near.set(key, (list = city.buildingsNear(x, z)));
      return list;
    },
  };
  let p = fireFrom(sleigh, 0);
  const after = [...delivered];
  for (let t = 0; t < 60; t += MAX_SUBSTEP) {
    const { present, normal } = fly(p, MAX_SUBSTEP, cached, after);
    if (normal) {
      const home = after.length > delivered.length ? after[after.length - 1] : undefined;
      return { x: present.x, y: present.y, z: present.z, normal, delivers: home !== undefined, ...(home !== undefined && { home }) };
    }
    p = present;
  }
  return undefined; // still falling after a minute: nowhere to show
}
