import type { Building, City } from './city';
import { groundNormal } from './terrain';
import { CALM, gustPush, type Air, type Wind } from './wind';
import { boosting, enginePower, fuelAfter, heatAfter, leakAfter, poweredClimb } from './engine';
import { SUPERBLOCK } from './config';
import {
  AIM_LEAD, AIR_DRAG, BOUNCE, KNOCK_TIME, CEILING, CELL, CLIMB_RATE, CRASH_ANGLE, CRUISE_SPEED, FLOOR, FUEL_TANK, GLIDE_SPEED, GROUND_FOLLOW,
  LATERAL_ACCEL, MAX_PITCH, MAX_PITCH_RATE, MAX_SPEED, MAX_SUBSTEP, MAX_TURN_RATE, MOUSE_SENSITIVITY,
  RECOVER_SPEED, SCRAPE_LOSS, SLEIGH_RADIUS, SLIDE_TURN_ASSIST, SPAWN_ALTITUDE, STICK_DEADZONE,
  STICK_PITCH_RATE, STICK_YAW_RATE, STRAFE_SPEED, STUN_AT_MAX_SPEED, STUN_BASE, THRUSTER_TIME,
  TURN_ACCEL, TURN_GAIN, TURN_RATE,
} from './config';

export interface Sleigh {
  x: number;
  y: number; // altitude
  z: number;
  heading: number; // where the nose points, radians (-π, π]; 0 = north (-z), positive = left
  pitch: number; // nose up positive, within ±MAX_PITCH
  aimHeading: number; // where the player wants the nose; the nose turns toward it
  aimPitch: number;
  speed: number; // forward, m/s
  yawRate: number; // current turn speed, rad/s
  pitchRate: number;
  lift: number; // lift thruster velocity, m/s (up positive)
  slide: number; // side thruster velocity, m/s (right positive)
  crashed: boolean; // stunned after a crash
  stunLeft: number; // seconds of stun left
  hitNx: number; // outward normal of the surface last crashed into
  hitNy: number;
  hitNz: number;
  knockX: number; // push away from the last surface bounced off, m/s; fades out
  knockY: number;
  knockZ: number;
  heat: number; // engine heat, 1 (warm) to 0 (cold: stalled); engine.ts
  fuel: number; // FUEL_TANK (full) to 0 (empty); boost burns it
}

export interface Controls {
  up: boolean; // lift thruster
  down: boolean;
  left: boolean; // swing the aim
  right: boolean;
  slideLeft: boolean; // side thrusters
  slideRight: boolean;
  boost: boolean;
  fire: boolean; // gift cannon (presents.ts); the sleigh itself ignores it
}

export const NO_CONTROLS: Controls = {
  up: false, down: false, left: false, right: false, slideLeft: false, slideRight: false, boost: false, fire: false,
};

// Spawn above a street intersection, which is always free of buildings.
export function spawnSleigh(): Sleigh {
  return {
    x: 0, y: SPAWN_ALTITUDE, z: 0, heading: 0, pitch: 0, aimHeading: 0, aimPitch: 0,
    speed: CRUISE_SPEED, yawRate: 0, pitchRate: 0, lift: 0, slide: 0, crashed: false, stunLeft: 0,
    hitNx: 0, hitNy: 1, hitNz: 0, knockX: 0, knockY: 0, knockZ: 0, heat: 1, fuel: FUEL_TANK,
  };
}

export function wrapAngle(a: number): number {
  const twoPi = Math.PI * 2;
  const w = a - twoPi * Math.floor((a + Math.PI) / twoPi);
  return w === -Math.PI ? Math.PI : w;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const axis = (plus: boolean, minus: boolean) => Number(plus) - Number(minus);

// Move the aim by (dYaw, dPitch), keeping it within reach of the nose so a
// wild flick can't wind up a 720. The limit applies to the movement before
// any wrapping: two full turns of mouse must not wrap back to "no turn".
function nudgeAim(s: Sleigh, dYaw: number, dPitch: number): Sleigh {
  const lead = clamp(wrapAngle(s.aimHeading - s.heading) + dYaw, -AIM_LEAD, AIM_LEAD);
  return {
    ...s,
    aimHeading: wrapAngle(s.heading + lead),
    aimPitch: clamp(s.aimPitch + dPitch, -MAX_PITCH, MAX_PITCH),
  };
}

// Mouse look: dx/dy are pixels of mouse movement (screen y grows downwards).
// Moves the aim only; the nose turns toward it in step(). Works while crashed,
// so the player picks the direction they recover in.
export function aim(s: Sleigh, dx: number, dy: number): Sleigh {
  return nudgeAim(s, -dx * MOUSE_SENSITIVITY, -dy * MOUSE_SENSITIVITY);
}

// Joystick-style mouse: ox/oy are the cursor's offset from the view centre,
// -1..1 (right / down positive). Swings the aim at a rate for `seconds`.
export function stickAim(s: Sleigh, ox: number, oy: number, seconds: number): Sleigh {
  const shape = (o: number) => {
    const m = Math.min(1, Math.abs(o));
    return m <= STICK_DEADZONE ? 0 : (Math.sign(o) * (m - STICK_DEADZONE)) / (1 - STICK_DEADZONE);
  };
  const yaw = shape(ox);
  const pitch = shape(oy);
  if (!yaw && !pitch) return s;
  return nudgeAim(s, -yaw * STICK_YAW_RATE * seconds, -pitch * STICK_PITCH_RATE * seconds);
}

// Something solid, in its building's own frame (turned by `angle` about the
// building centre): a box (walls, chimney) or a pointed roof — a prism whose
// cross-section is a triangle, ridge along local x.
type Frame = { angle: number; pivotX: number; pivotZ: number };
type Solid = Frame & (
  | { shape: 'box'; minX: number; maxX: number; minZ: number; maxZ: number; bottom: number; top: number }
  | { shape: 'roof'; minX: number; maxX: number; minZ: number; maxZ: number; bottom: number; rise: number; ridgeAlongX: boolean }
);

function solidsOf(b: Building): Solid[] {
  const frame: Frame = { angle: b.angle ?? 0, pivotX: (b.minX + b.maxX) / 2, pivotZ: (b.minZ + b.maxZ) / 2 };
  const base = b.base ?? 0;
  const out: Solid[] = [
    { ...frame, shape: 'box', minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, bottom: base - 30, top: base + b.height },
    ...(b.chimneys ?? []).map((c): Solid => ({ ...frame, shape: 'box', minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ, bottom: c.base, top: c.top })),
  ];
  if (b.roof) out.push({ ...frame, shape: 'roof', minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, bottom: base + b.height, rise: b.roof.rise, ridgeAlongX: b.roof.ridgeAlongX });
  return out;
}

// World <-> the building's own frame (three.js rotation about +y by angle).
function toLocal(p: Vec, f: Frame): Vec {
  const dx = p.x - f.pivotX;
  const dz = p.z - f.pivotZ;
  const [c, s] = [Math.cos(f.angle), Math.sin(f.angle)];
  return { x: f.pivotX + dx * c - dz * s, y: p.y, z: f.pivotZ + dx * s + dz * c };
}
function toWorld(p: Vec, f: Frame): Vec {
  const dx = p.x - f.pivotX;
  const dz = p.z - f.pivotZ;
  const [c, s] = [Math.cos(f.angle), Math.sin(f.angle)];
  return { x: f.pivotX + dx * c + dz * s, y: p.y, z: f.pivotZ - dx * s + dz * c };
}

// Closest point to (u, v) on the triangle a–b–c in a plane.
function closestOnTriangle(p: [number, number], a: [number, number], b: [number, number], c: [number, number]): [number, number] {
  const sub = (q: [number, number], r: [number, number]): [number, number] => [q[0] - r[0], q[1] - r[1]];
  const dot = (q: [number, number], r: [number, number]) => q[0] * r[0] + q[1] * r[1];
  const ab = sub(b, a); const ac = sub(c, a); const ap = sub(p, a);
  const d1 = dot(ab, ap); const d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b); const d3 = dot(ab, bp); const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const t = d1 / (d1 - d3); return [a[0] + t * ab[0], a[1] + t * ab[1]]; }
  const cp = sub(p, c); const d5 = dot(ab, cp); const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const t = d2 / (d2 - d6); return [a[0] + t * ac[0], a[1] + t * ac[1]]; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const t = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return [b[0] + t * (c[0] - b[0]), b[1] + t * (c[1] - b[1])];
  }
  const denom = 1 / (va + vb + vc);
  const v = vb * denom; const w = vc * denom;
  return [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w];
}

// Closest point on a solid to p (world coordinates in, world out).
function closest(p: Vec, s: Solid): Vec {
  const l = toLocal(p, s);
  if (s.shape === 'box') {
    return toWorld({ x: clamp(l.x, s.minX, s.maxX), y: clamp(l.y, s.bottom, s.top), z: clamp(l.z, s.minZ, s.maxZ) }, s);
  }
  // Roof prism: straight along the ridge; across it, a triangle (eaves to ridge).
  if (s.ridgeAlongX) {
    const mid = (s.minZ + s.maxZ) / 2;
    const [z, y] = closestOnTriangle([l.z, l.y], [s.minZ, s.bottom], [s.maxZ, s.bottom], [mid, s.bottom + s.rise]);
    return toWorld({ x: clamp(l.x, s.minX, s.maxX), y, z }, s);
  }
  const mid = (s.minX + s.maxX) / 2;
  const [x, y] = closestOnTriangle([l.x, l.y], [s.minX, s.bottom], [s.maxX, s.bottom], [mid, s.bottom + s.rise]);
  return toWorld({ x, y, z: clamp(l.z, s.minZ, s.maxZ) }, s);
}

function touches(p: Pick<Sleigh, 'x' | 'y' | 'z'>, s: Solid): boolean {
  const c = closest(p, s);
  return (p.x - c.x) ** 2 + (p.y - c.y) ** 2 + (p.z - c.z) ** 2 < SLEIGH_RADIUS * SLEIGH_RADIUS;
}

// Where a sphere of radius r at p touches a building, its pointed roof or a
// chimney, if it does: the closest point on it, the outward normal there, and
// whether that was a chimney.
export function buildingContact(p: Vec, r: number, b: Building): { point: Vec; normal: Vec; chimney: boolean } | undefined {
  // Quick reject: everything of a building (turned or not) stays within the
  // circle around its centre through its corners.
  const reach = Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ) / 2 + r;
  if ((p.x - (b.minX + b.maxX) / 2) ** 2 + (p.z - (b.minZ + b.maxZ) / 2) ** 2 > reach * reach) return undefined;
  const chimneys = b.chimneys?.length ?? 0;
  for (const [i, solid] of solidsOf(b).entries()) {
    const c = closest(p, solid);
    const d = { x: p.x - c.x, y: p.y - c.y, z: p.z - c.z };
    const dist = Math.hypot(d.x, d.y, d.z);
    if (dist >= r) continue;
    const normal = dist > 1e-9 ? { x: d.x / dist, y: d.y / dist, z: d.z / dist } : { x: 0, y: 1, z: 0 };
    return { point: c, normal, chimney: i >= 1 && i <= chimneys }; // solidsOf: walls, chimneys, roof
  }
  return undefined;
}

// Sphere vs the building and its chimneys.
export function hitsBuilding(s: Pick<Sleigh, 'x' | 'y' | 'z'>, b: Building): boolean {
  return solidsOf(b).some((solid) => touches(s, solid));
}

// Advance the sleigh by `seconds`. Pure: returns a new Sleigh.
// Long steps are split into short ones so a big time jump can't skip a wall.
// Wind (old school): only a strong gust moves the sleigh, by gustPush().
// Snowfall: snow load per second piling on the sleigh (0: none).
export function step(sleigh: Sleigh, controls: Controls, seconds: number, city: City, wind: Wind = CALM): Sleigh {
  const push = gustPush(wind);
  let s = sleigh;
  let left = seconds;
  while (left > 1e-12) {
    const dt = Math.min(left, MAX_SUBSTEP);
    s = substep(s, controls, dt, city, push);
    left -= dt;
  }
  return s;
}

// Turn speed proportional to how far the nose is from the aim (capped), with
// the current rate moving toward it no faster than TURN_ACCEL allows.
// Tuned so the nose can always slow down in time: no overshoot (tested).
function chase(rate: number, error: number, maxRate: number, dt: number): number {
  const wanted = clamp(TURN_GAIN * error, -maxRate, maxRate);
  return rate + clamp(wanted - rate, -TURN_ACCEL * dt, TURN_ACCEL * dt);
}

function substep(s: Sleigh, c: Controls, dt: number, city: City, push: Air): Sleigh {
  if (s.crashed) {
    // A stunned sleigh's engine keeps cooling and leaks fuel; boost does nothing.
    const stunLeft = s.stunLeft - dt;
    const heat = heatAfter(s.heat, false, s.y - groundAt(city, s.x, s.z), dt);
    const fuel = leakAfter(s.fuel, dt);
    return stunLeft > 1e-9 ? { ...s, stunLeft, heat, fuel } : recover({ ...s, heat, fuel }, city); // epsilon: 105 × 1/60 isn't exactly 1.75
  }

  // Keys swing the aim; the nose chases the aim with limited turn speed.
  s = nudgeAim(s, axis(c.left, c.right) * TURN_RATE * dt, 0);
  // Turn limit: sideways force ÷ speed, so faster = wider turns. Side thrusters
  // pushing toward the inside of the turn add force; pushing outward removes it.
  const yawError = wrapAngle(s.aimHeading - s.heading);
  const inwardPush = (-s.slide / STRAFE_SPEED) * Math.sign(yawError); // +1 = full push inward
  const sideForce = LATERAL_ACCEL + SLIDE_TURN_ASSIST * inwardPush;
  const maxYaw = clamp(sideForce / s.speed, 0, MAX_TURN_RATE);
  const yawRate = chase(s.yawRate, yawError, maxYaw, dt);
  const pitchRate = chase(s.pitchRate, s.aimPitch - s.pitch, MAX_PITCH_RATE, dt);
  const heading = wrapAngle(s.heading + yawRate * dt);
  const pitch = clamp(s.pitch + pitchRate * dt, -MAX_PITCH, MAX_PITCH);

  // Forward speed: thrust against air drag, capped at MAX_SPEED. Boost needs
  // fuel; a stalled engine has no thrust and the sleigh slows to a glide.
  const boost = boosting(c.boost, s.fuel);
  const target = boost ? MAX_SPEED : s.heat > 0 ? CRUISE_SPEED : GLIDE_SPEED;
  const speed = clamp(s.speed + AIR_DRAG * (target * target - s.speed * s.speed) * dt, 0, MAX_SPEED);

  // Thrusters ease toward their target speed (exact exponential easing).
  const ease = Math.exp(-dt / THRUSTER_TIME);
  const lift = axis(c.up, c.down) * CLIMB_RATE * (1 - ease) + s.lift * ease;
  const slide = axis(c.slideRight, c.slideLeft) * STRAFE_SPEED * (1 - ease) + s.slide * ease;

  // A bounce's push away from the surface fades out.
  const fade = Math.exp(-dt / KNOCK_TIME);
  const knock = { x: s.knockX * fade, y: s.knockY * fade, z: s.knockZ * fade };

  // Boost warms the engine and burns fuel; cruising cools it, faster high up.
  const heat = heatAfter(s.heat, boost, s.y - groundAt(city, s.x, s.z), dt);
  const fuel = fuelAfter(s.fuel, boost, dt);

  // Move with the average of old and new velocities (trapezoid rule). A
  // sputtering engine climbs weakly and sinks; a stalled one only glides down.
  const fwd = ((s.speed + speed) / 2) * Math.cos((s.pitch + pitch) / 2);
  const climb = ((s.speed + speed) / 2) * Math.sin((s.pitch + pitch) / 2) + (s.lift + lift) / 2 + (s.knockY + knock.y) / 2;
  const up = poweredClimb(climb, enginePower(s.heat));
  const side = (s.slide + slide) / 2;
  const h = (s.heading + heading) / 2 + (Math.abs(heading - s.heading) > Math.PI ? Math.PI : 0);
  const [sin, cos] = [Math.sin(h), Math.cos(h)];
  const rawY = s.y + up * dt;
  let next: Sleigh = {
    ...s,
    heading, pitch, yawRate, pitchRate, speed, slide, lift, heat, fuel,
    // forward = (-sin, -cos), right = (cos, -sin) in (x, z)
    x: s.x + (-sin * fwd + cos * side + (s.knockX + knock.x) / 2 + push.x) * dt,
    z: s.z + (-cos * fwd - sin * side + (s.knockZ + knock.z) / 2 + push.z) * dt,
    y: rawY,
    knockX: knock.x, knockY: knock.y, knockZ: knock.z,
  };
  // The ceiling (80 m above the ground where the sleigh now is) stops the
  // climb: the lift may only keep up with the ceiling itself — 0 on flat
  // ground, the hill's own rise when the ground climbs (noticeable at full
  // boost: the e2e HUD test reads 079 without this).
  const ceiling = ceilingAt(city, next.x, next.z);
  if (rawY > ceiling) {
    next.y = ceiling;
    const ceilingRise = (ceiling - ceilingAt(city, s.x, s.z)) / dt;
    next.lift = Math.min(next.lift, Math.max(0, ceilingRise));
  }

  // The ground (flat street or hillside). The angle counts the flight path,
  // not the gentle lift thruster: holding ↓ just skims. Under GROUND_FOLLOW
  // the sleigh follows the ground; steeper, the usual bounce or crash — and
  // ground bounces push straight up, so a slope across a street can't throw
  // you sideways into the buildings.
  const floor = groundAt(city, next.x, next.z) + FLOOR;
  if (rawY < floor) {
    next.y = floor;
    const n = city.ground ? groundNormal(city.ground, next.x, next.z) : { x: 0, y: 1, z: 0 };
    const v = velocity(next);
    const path = { x: v.x, y: v.y - next.lift, z: v.z };
    const into = -(path.x * n.x + path.y * n.y + path.z * n.z);
    const total = Math.hypot(path.x, path.y, path.z);
    if (total > 0 && into / total > Math.sin(GROUND_FOLLOW)) {
      next = impact(next, n, into / total, { x: next.x, y: next.y, z: next.z, floor }, true);
    } else {
      next.lift = Math.max(next.lift, 0);
    }
    if (next.crashed) return next;
  }

  // Buildings and their chimneys: one contact per substep is plenty at these speeds.
  for (const b of city.buildingsNear(next.x, next.z).flatMap(solidsOf)) {
    if (!touches(next, b)) continue;
    const c = closest(next, b);
    const d = { x: next.x - c.x, y: next.y - c.y, z: next.z - c.z };
    const dist = Math.hypot(d.x, d.y, d.z);
    const n = dist > 1e-9 ? { x: d.x / dist, y: d.y / dist, z: d.z / dist } : { x: 0, y: 1, z: 0 };
    const out = SLEIGH_RADIUS + 1e-3;
    const pushed = { x: c.x + n.x * out, y: c.y + n.y * out, z: c.z + n.z * out };
    const v = velocity(next);
    const into = -(v.x * n.x + v.y * n.y + v.z * n.z); // speed toward the surface
    const total = Math.hypot(v.x, v.y, v.z);
    next = into > 0 && total > 0 ? impact(next, n, into / total, pushed) : { ...next, ...pushed };
    break;
  }
  return next;
}

export type Vec = { x: number; y: number; z: number };

// Ground height at (x, z) (0 for a flat test city); the ceiling is CEILING above it.
export function groundAt(city: City, x: number, z: number): number {
  return city.ground ? city.ground(x, z) : 0;
}
function ceilingAt(city: City, x: number, z: number): number {
  return groundAt(city, x, z) + CEILING;
}

export function velocity(s: Sleigh): Vec {
  const fwd = s.speed * Math.cos(s.pitch);
  const [sin, cos] = [Math.sin(s.heading), Math.cos(s.heading)];
  return {
    x: -sin * fwd + cos * s.slide + s.knockX,
    y: s.speed * Math.sin(s.pitch) + s.lift + s.knockY,
    z: -cos * fwd - sin * s.slide + s.knockZ,
  };
}

// Hit a surface with outward normal n at an angle whose sine is sinAngle.
// Steep: crash (stunned, longer when faster). Shallow: bounce — a fading push
// away from the surface, the aim swung to the reflected direction and the nose
// turning there at its normal limits, so nothing jumps. Bounces cost speed.
function impact(s: Sleigh, n: Vec, sinAngle: number, at: Vec & { floor?: number }, groundHit = false): Sleigh {
  const placed = { ...s, x: at.x, y: Math.max(at.y, at.floor ?? FLOOR), z: at.z };
  const v = velocity(s);
  const impactSpeed = Math.hypot(v.x, v.y, v.z);
  if (sinAngle > Math.sin(CRASH_ANGLE)) {
    return {
      ...placed,
      crashed: true,
      stunLeft: STUN_BASE + (STUN_AT_MAX_SPEED * impactSpeed) / MAX_SPEED,
      yawRate: 0, pitchRate: 0, knockX: 0, knockY: 0, knockZ: 0,
      hitNx: n.x, hitNy: n.y, hitNz: n.z,
    };
  }

  const push = (1 + BOUNCE) * sinAngle * impactSpeed; // reverses the speed into the surface, springily
  let bounced: Sleigh = {
    ...placed,
    speed: s.speed * (1 - SCRAPE_LOSS * sinAngle),
    // The ground pushes straight up; walls and roofs push along their normal.
    knockX: groundHit ? s.knockX : s.knockX + n.x * push,
    knockY: s.knockY + (groundHit ? push : n.y * push),
    knockZ: groundHit ? s.knockZ : s.knockZ + n.z * push,
  };
  if (Math.abs(n.y) < 0.7) {
    // A wall: swing the aim to the reflected heading; the nose follows at its
    // normal turn limits (the push keeps it clear meanwhile — tested).
    const len = Math.hypot(n.x, n.z);
    const nh = { x: n.x / len, z: n.z / len };
    const f = { x: -Math.sin(s.heading), z: -Math.cos(s.heading) };
    const fn = f.x * nh.x + f.z * nh.z;
    if (fn < 0) {
      const h = Math.atan2(-(f.x - (1 + BOUNCE) * fn * nh.x), -(f.z - (1 + BOUNCE) * fn * nh.z));
      const turned = wrapAngle(h - s.heading);
      bounced = nudgeAim(bounced, turned, 0);
    }
    const rightIntoWall = Math.cos(s.heading) * nh.x - Math.sin(s.heading) * nh.z;
    if (s.slide * rightIntoWall < 0) bounced.slide = 0; // the push handles it; thruster restarts
  } else {
    // A roof or the street: swing the aim from a dive into a climb.
    if (s.pitch < 0) {
      bounced = nudgeAim(bounced, 0, -BOUNCE * s.pitch - s.pitch);
    }
    if (s.lift < 0) bounced.lift = 0;
  }
  return bounced;
}

// End of the stun: carry on from where you crashed (the crash already left the
// sleigh just clear of the surface), facing where the player aims — mirrored off the surface if that points into it.
function recover(s: Sleigh, city: City): Sleigh {
  const n = { x: s.hitNx, y: s.hitNy, z: s.hitNz };
  let heading = s.aimHeading;
  let pitch = s.aimPitch;
  // Facing into a wall or up a steep hillside: turn to face away from it.
  const len = Math.hypot(n.x, n.z);
  if (len > 0.05) {
    const nh = { x: n.x / len, z: n.z / len };
    const f = { x: -Math.sin(heading), z: -Math.cos(heading) };
    const fn = f.x * nh.x + f.z * nh.z;
    if (fn < 0) heading = wrapAngle(Math.atan2(-(f.x - 2 * fn * nh.x), -(f.z - 2 * fn * nh.z)));
  }
  if (Math.abs(n.y) >= 0.7) pitch = Math.max(pitch, 0); // off the ground or a roof: never nose-down
  const back: Sleigh = {
    ...s,
    heading, pitch, aimHeading: heading, aimPitch: pitch,
    speed: RECOVER_SPEED, yawRate: 0, pitchRate: 0, lift: 0, slide: 0,
    crashed: false, stunLeft: 0, knockX: 0, knockY: 0, knockZ: 0,
  };
  // Safety net: if that spot is somehow blocked, go to the nearest intersection.
  return city.buildingsNear(back.x, back.z).some((b) => hitsBuilding(back, b)) ? respawnNear(s, city) : back;
}

// Back in the air above the nearest avenue intersection (avenues run along
// every superblock edge and are always clear, old town or not).
function respawnNear(s: Sleigh, city: City): Sleigh {
  const span = CELL * SUPERBLOCK;
  const x = Math.round(s.x / span) * span;
  const z = Math.round(s.z / span) * span;
  return {
    ...s,
    x,
    z,
    y: groundAt(city, x, z) + SPAWN_ALTITUDE,
    heading: s.aimHeading,
    pitch: s.aimPitch,
    aimHeading: s.aimHeading,
    aimPitch: s.aimPitch,
    speed: CRUISE_SPEED,
    yawRate: 0,
    pitchRate: 0,
    lift: 0,
    slide: 0,
    crashed: false,
    stunLeft: 0,
    knockX: 0, knockY: 0, knockZ: 0,
  };
}
