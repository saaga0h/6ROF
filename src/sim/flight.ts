import { groundAt, type City } from './city';
import { buildingContact, hitsBuilding } from './collide';
import { clamp, wrapAngle, type Vec } from './math';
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

// Advance the sleigh by `seconds`. Pure: returns a new Sleigh.
// Long steps are split into short ones so a big time jump can't skip a wall.
// Wind (old school): only a strong gust moves the sleigh, by gustPush().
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

// One short step: stunned, or flying on until the ceiling, the ground or a
// building stops it.
function substep(s: Sleigh, c: Controls, dt: number, city: City, push: Air): Sleigh {
  if (s.crashed) return stunned(s, dt, city);
  const next = onGround(underCeiling(fly(s, c, dt, city, push), s, city, dt), city);
  return next.crashed ? next : offBuildings(next, city);
}

// Stunned after a crash: only the stun counts down (to recovery). The engine
// keeps cooling and leaks fuel; the controls, boost included, do nothing.
function stunned(s: Sleigh, dt: number, city: City): Sleigh {
  const stunLeft = s.stunLeft - dt;
  const heat = heatAfter(s.heat, false, s.y - groundAt(city, s.x, s.z), dt);
  const fuel = leakAfter(s.fuel, dt);
  return stunLeft > 1e-9 ? { ...s, stunLeft, heat, fuel } : recover({ ...s, heat, fuel }, city); // epsilon: 105 × 1/60 isn't exactly 1.75
}

// Flying: the controls turn the nose and run the thrusters and the engine,
// and the sleigh moves on. Nothing solid yet: see the ceiling, ground and
// buildings below.
function fly(s: Sleigh, c: Controls, dt: number, city: City, push: Air): Sleigh {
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
  return {
    ...s,
    heading, pitch, yawRate, pitchRate, speed, slide, lift, heat, fuel,
    // forward = (-sin, -cos), right = (cos, -sin) in (x, z)
    x: s.x + (-sin * fwd + cos * side + (s.knockX + knock.x) / 2 + push.x) * dt,
    z: s.z + (-cos * fwd - sin * side + (s.knockZ + knock.z) / 2 + push.z) * dt,
    y: s.y + up * dt,
    knockX: knock.x, knockY: knock.y, knockZ: knock.z,
  };
}

// The ceiling (80 m above the ground where the sleigh now is) stops the
// climb: the lift may only keep up with the ceiling itself — 0 on flat
// ground, the hill's own rise when the ground climbs (noticeable at full
// boost: the e2e HUD test reads 079 without this). `s`: where it was.
function underCeiling(next: Sleigh, s: Sleigh, city: City, dt: number): Sleigh {
  const ceiling = ceilingAt(city, next.x, next.z);
  if (next.y <= ceiling) return next;
  const ceilingRise = (ceiling - ceilingAt(city, s.x, s.z)) / dt;
  return { ...next, y: ceiling, lift: Math.min(next.lift, Math.max(0, ceilingRise)) };
}

// The ground (flat street or hillside). The angle counts the flight path,
// not the gentle lift thruster: holding ↓ just skims. Under GROUND_FOLLOW
// the sleigh follows the ground; steeper, the usual bounce or crash — and
// ground bounces push straight up, so a slope across a street can't throw
// you sideways into the buildings.
function onGround(next: Sleigh, city: City): Sleigh {
  const floor = groundAt(city, next.x, next.z) + FLOOR;
  if (next.y >= floor) return next;
  const on = { ...next, y: floor };
  const n = city.ground ? groundNormal(city.ground, on.x, on.z) : { x: 0, y: 1, z: 0 };
  const v = velocity(on);
  const path = { x: v.x, y: v.y - on.lift, z: v.z };
  const into = -(path.x * n.x + path.y * n.y + path.z * n.z);
  const total = Math.hypot(path.x, path.y, path.z);
  if (total > 0 && into / total > Math.sin(GROUND_FOLLOW)) return impact(on, n, into / total, { x: on.x, y: on.y, z: on.z, floor }, true);
  return { ...on, lift: Math.max(on.lift, 0) };
}

// Buildings, their roofs and chimneys: pushed out of the first one touched,
// with a bounce or a crash. One contact per substep is plenty at these speeds.
function offBuildings(next: Sleigh, city: City): Sleigh {
  for (const b of city.buildingsNear(next.x, next.z)) {
    const contact = buildingContact(next, SLEIGH_RADIUS, b);
    if (!contact) continue;
    const { point: c, normal: n } = contact;
    const out = SLEIGH_RADIUS + 1e-3;
    const pushed = { x: c.x + n.x * out, y: c.y + n.y * out, z: c.z + n.z * out };
    const v = velocity(next);
    const into = -(v.x * n.x + v.y * n.y + v.z * n.z); // speed toward the surface
    const total = Math.hypot(v.x, v.y, v.z);
    return into > 0 && total > 0 ? impact(next, n, into / total, pushed) : { ...next, ...pushed };
  }
  return next;
}

// The ceiling: CEILING above the ground there.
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
