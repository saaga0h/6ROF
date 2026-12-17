// Descent-style controls with a bit of physics.
//
// Rules:
// - Forward speed: thrust vs. air drag, dv/dt = 0.01·(target² − v²), where
//   target is 24 m/s cruising or 48 m/s boosting. 48 m/s is also a hard cap.
//   No brakes: only drag slows you down.
// - Side thrusters (A/D) approach 16 m/s with a 0.5 s time constant.
// - Mouse moves an aim marker (0.0025 rad per px); the nose turns toward it.
//   The aim can lead the nose by at most 1 rad. Turn speed builds up at
//   5 rad/s² and tops out at min(2 rad/s, 40 m/s² ÷ speed): wider turns when fast.
// - Pitch: aim within ±0.7 rad; nose pitches at up to 1.2 rad/s.
//
// Expected numbers are the closed-form solutions of those equations.
import { describe, expect, it } from 'vitest';
import { NO_CONTROLS, aim, spawnSleigh, step, stickAim, type Controls, type Sleigh } from '../../src/sim/flight';
import { wrapAngle } from '../../src/sim/math';
import { controlsFromKeys } from '../../src/sim/input';
import { BOOST, EMPTY, HALF_PI, UP, at, hold, near } from './helpers';

const SLIDE_LEFT: Controls = { ...NO_CONTROLS, slideLeft: true };
const SLIDE_RIGHT: Controls = { ...NO_CONTROLS, slideRight: true };
const level = (over: Partial<Sleigh>) => at({ ...over, aimHeading: over.heading ?? 0, aimPitch: over.pitch ?? 0 });

describe('A / D side thrusters', () => {
  // slide(t) = 16·(t − 0.5·(1 − e^(−2t)))
  it('A slides left (west, when facing north): 2.9 m in 0.5 s, 9.1 m in 1 s', () => {
    near(hold(spawnSleigh(), SLIDE_LEFT, 0.5).x, -2.943, 0.05);
    near(hold(spawnSleigh(), SLIDE_LEFT, 1).x, -9.083, 0.05);
  });
  it('D slides right', () => {
    near(hold(spawnSleigh(), SLIDE_RIGHT, 1).x, 9.083, 0.05);
  });
  it('tops out at 16 m/s sideways', () => {
    const a = hold(spawnSleigh(), SLIDE_RIGHT, 3);
    near((hold(a, SLIDE_RIGHT, 0.5).x - a.x) / 0.5, 16, 0.05);
  });
  it('"left" is relative to the sleigh: facing west, A slides south', () => {
    const s = hold(level({ heading: HALF_PI }), SLIDE_LEFT, 1);
    near(s.x, -24, 0.05); // forward = west
    near(s.z, 9.083, 0.05); // left of west = south (+z)
  });
  it('sliding does not turn the sleigh or change altitude', () => {
    const s = hold(spawnSleigh(), SLIDE_LEFT, 1);
    expect(s.heading).toBe(0);
    expect(s.y).toBeCloseTo(30);
  });
  it('A and D together cancel out', () => {
    expect(hold(spawnSleigh(), { ...NO_CONTROLS, slideLeft: true, slideRight: true }, 1).x).toBeCloseTo(0);
  });
});

describe('S boosts: acceleration, top speed and air drag', () => {
  it('speeds up gradually: 37.1 m/s after 1 s, 43.5 m/s after 2 s', () => {
    near(hold(spawnSleigh(), BOOST, 1).speed, 37.134, 0.1);
    near(hold(spawnSleigh(), BOOST, 2).speed, 43.527, 0.1);
  });
  it('covers 31.2 m in the first boosted second (not 48: it has to speed up first)', () => {
    near(hold(spawnSleigh(), BOOST, 1).z, -31.244, 0.2);
  });
  it('approaches 48 m/s and never goes over it', () => {
    let s = spawnSleigh();
    for (let i = 0; i < 600; i++) {
      s = step(s, BOOST, 1 / 60, EMPTY);
      expect(s.speed).toBeLessThanOrEqual(48);
    }
    near(s.speed, 48, 0.1);
  });
  it('48 m/s is a hard cap even with absurd time steps', () => {
    expect(step(spawnSleigh(), BOOST, 1000, EMPTY).speed).toBeLessThanOrEqual(48);
  });
  it('anything that pushes it past 48 m/s is capped at once', () => {
    expect(step(at({ speed: 60 }), BOOST, 1 / 60, EMPTY).speed).toBe(48);
  });
  it('let go and drag slows it down: 36.5 m/s after 1 s, 28.1 m/s after 3 s', () => {
    const fast = at({ speed: 48 });
    near(hold(fast, NO_CONTROLS, 1).speed, 36.473, 0.1);
    near(hold(fast, NO_CONTROLS, 3).speed, 28.116, 0.1);
  });
  it('no brakes: it takes about 4.4 s to drop from 48 to 26 m/s', () => {
    const fast = at({ speed: 48 });
    expect(hold(fast, NO_CONTROLS, 4).speed).toBeGreaterThan(26);
    expect(hold(fast, NO_CONTROLS, 5).speed).toBeLessThan(26);
  });
  it('no other key slows it down faster', () => {
    const allButBoost = { ...NO_CONTROLS, up: true, down: true, left: true, slideLeft: true, slideRight: true };
    near(hold(at({ speed: 48 }), allButBoost, 1).speed, 36.473, 0.1);
  });
  it('settles back at cruise speed, never below it', () => {
    let s = at({ speed: 48 });
    for (let i = 0; i < 60 * 30; i++) s = step(s, NO_CONTROLS, 1 / 60, EMPTY);
    expect(s.speed).toBeGreaterThanOrEqual(24);
    near(s.speed, 24, 0.1);
  });
  it('boost does not speed up the lift or side thrusters', () => {
    const s = hold(spawnSleigh(), { ...BOOST, up: true, slideRight: true }, 0.5);
    near(s.y, 32.207, 0.05);
    near(s.x, 2.943, 0.05);
  });
});

describe('mouse moves the aim; the nose follows', () => {
  it('100 px right moves the aim 0.25 rad right, but the nose has not turned yet', () => {
    const s = aim(spawnSleigh(), 100, 0);
    expect(s.aimHeading).toBeCloseTo(-0.25);
    expect(s.heading).toBe(0);
  });
  it('... and within a second the nose is on the aim', () => {
    near(hold(aim(spawnSleigh(), 100, 0), NO_CONTROLS, 1).heading, -0.25, 0.01);
  });
  it('turn speed builds up: after 0.1 s the nose has turned at most ~1°', () => {
    const s = hold(aim(spawnSleigh(), 400, 0), NO_CONTROLS, 0.1); // aim 1 rad right
    expect(s.heading).toBeLessThan(0);
    expect(s.heading).toBeGreaterThan(-0.03); // ½·5 rad/s²·(0.1 s)² = 0.025 rad
  });
  it('a huge flick cannot wind up a 720: the aim leads the nose by 1 rad at most', () => {
    const flicked = aim(spawnSleigh(), 5000, 0); // would be 12.5 rad
    expect(flicked.aimHeading).toBeCloseTo(-1);
    near(hold(flicked, NO_CONTROLS, 2).heading, -1, 0.01);
  });
  it('turning flat out (cruise + A, aim 1 rad left) settles on the aim without swinging past', () => {
    let s = aim(spawnSleigh(), -400, 0);
    let most = 0;
    for (let i = 0; i < 180; i++) {
      s = step(s, SLIDE_LEFT, 1 / 60, EMPTY);
      most = Math.max(most, s.heading);
    }
    near(s.heading, 1, 0.01);
    expect(most - 1).toBeLessThan(0.02);
  });
  it('mouse up/down moves the pitch aim, within ±0.7 rad', () => {
    expect(aim(spawnSleigh(), 0, -100).aimPitch).toBeCloseTo(0.25);
    expect(aim(spawnSleigh(), 0, 100).aimPitch).toBeCloseTo(-0.25);
    expect(aim(spawnSleigh(), 0, -10_000).aimPitch).toBe(0.7);
    expect(aim(spawnSleigh(), 0, 10_000).aimPitch).toBe(-0.7);
  });
  it('the nose follows the pitch aim', () => {
    near(hold(aim(spawnSleigh(), 0, -100), NO_CONTROLS, 1.5).pitch, 0.25, 0.01);
  });
  it('aiming never moves the sleigh', () => {
    const s = aim(spawnSleigh(), 300, -200);
    expect([s.x, s.y, s.z]).toEqual([0, 30, 0]);
  });
  it('still aims while crashed, so you choose your recovery direction', () => {
    const s = aim(at({ crashed: true, stunLeft: 1 }), 100, -100);
    expect(s.aimHeading).toBeCloseTo(-0.25);
    expect(s.aimPitch).toBeCloseTo(0.25);
  });
});

// Chase an aim that keeps running away (right by default); record the fastest turn.
function fastestTurn(start: Sleigh, controls: Controls, seconds: number, mousePx = 400): number {
  let s = start;
  let fastest = 0;
  for (let i = 0; i < seconds * 60; i++) {
    const before = s.heading;
    s = step(aim(s, mousePx, 0), controls, 1 / 60, EMPTY);
    fastest = Math.max(fastest, Math.abs(wrapAngle(s.heading - before)) * 60);
  }
  return fastest;
}

// Same chase, but the settled turn rate over the last half second.
function settledTurn(start: Sleigh, controls: Controls, seconds: number, mousePx: number): number {
  let s = start;
  let mark = s.heading;
  for (let i = 0; i < seconds * 60; i++) {
    if (i === seconds * 60 - 30) mark = s.heading;
    s = step(aim(s, mousePx, 0), controls, 1 / 60, EMPTY);
  }
  return Math.abs(wrapAngle(s.heading - mark)) / 0.5;
}

describe('turning is limited by speed', () => {
  it('at cruise speed (24 m/s) it turns at most 1.67 rad/s (~95°/s)', () => {
    near(fastestTurn(spawnSleigh(), NO_CONTROLS, 2), 40 / 24, 0.02);
  });
  it('at full boost (48 m/s) only 0.83 rad/s: the turn is twice as wide', () => {
    near(fastestTurn(at({ speed: 48 }), BOOST, 2), 40 / 48, 0.02);
  });
  it('so a quick 90° turn at full boost takes about 2 s, not an instant', () => {
    let s = aim(at({ speed: 48 }), 628, 0); // aim ~90° right (lead-limited to 1 rad, keep pushing)
    let t = 0;
    while (s.heading > -HALF_PI + 0.01 && t < 5) {
      s = step(aim(s, 50, 0), BOOST, 1 / 60, EMPTY);
      t += 1 / 60;
    }
    expect(t).toBeGreaterThan(1.8);
    expect(t).toBeLessThan(2.5);
  });
});

// Side thrusters push sideways with 24 m/s² of turning force: pushing toward the
// inside of a turn tightens it, pushing outward widens it. Limit becomes
// min(2 rad/s, (40 ± 24·thrust) ÷ speed), easing in with the thruster.
describe('side thrusters tighten (or widen) a turn', () => {
  const fullBoost = at({ speed: 48 });
  it('full boost, mouse left + A: turns at up to 1.33 rad/s instead of 0.83', () => {
    near(settledTurn(fullBoost, { ...BOOST, slideLeft: true }, 3, -400), (40 + 24) / 48, 0.02);
  });
  it('full boost, mouse right + D: the same, mirrored', () => {
    near(settledTurn(fullBoost, { ...BOOST, slideRight: true }, 3, 400), (40 + 24) / 48, 0.02);
  });
  it('full boost, mouse left + D (pushing outward): only 0.33 rad/s', () => {
    near(settledTurn(fullBoost, { ...BOOST, slideRight: true }, 3, -400), (40 - 24) / 48, 0.02);
  });
  it('at cruise the extra push still cannot beat the 2 rad/s limit', () => {
    near(settledTurn(spawnSleigh(), SLIDE_LEFT, 3, -400), 2, 0.02);
  });
  it('the effect eases in with the thruster instead of snapping', () => {
    // 0.1 s after pressing A the thruster is at 18% (1 − e^(−0.2)): limit ≈ (40 + 4.4) ÷ 48
    let s = hold(fullBoost, BOOST, 0); // no slide yet
    for (let i = 0; i < 120; i++) s = step(aim(s, -400, 0), BOOST, 1 / 60, EMPTY); // turning at the plain limit
    const before = s.heading;
    s = step(aim(s, -400, 0), { ...BOOST, slideLeft: true }, 0.1, EMPTY);
    expect(wrapAngle(s.heading - before) / 0.1).toBeLessThan(0.95);
  });
  it('sliding alone does not turn the nose', () => {
    expect(hold(fullBoost, { ...BOOST, slideLeft: true }, 2).heading).toBe(0);
  });
});

describe('flying where the nose points', () => {
  it('nose 30° up: climbs 12 m/s and covers 20.8 m of ground per second', () => {
    const s = hold(level({ pitch: Math.PI / 6 }), NO_CONTROLS, 1);
    near(s.y, 42, 0.01);
    near(s.z, -20.785, 0.01);
  });
  it('nose down dives', () => {
    near(hold(level({ pitch: -Math.PI / 6 }), NO_CONTROLS, 1).y, 18, 0.01);
  });
  it('pitched up for a long time still stops at the 80 m ceiling', () => {
    expect(hold(level({ pitch: 0.7 }), BOOST, 10).y).toBe(80);
  });
  it('pitched down for a long time never goes below street level', () => {
    let s = level({ pitch: -0.7 });
    for (let i = 0; i < 600; i++) {
      s = step(s, NO_CONTROLS, 1 / 60, EMPTY);
      expect(s.y).toBeGreaterThanOrEqual(1.5);
    }
  });
});

// Joystick-style mouse, used when the browser won't lock the pointer:
// cursor offset from the centre (-1..1 each way) moves the aim at a rate.
// 10% dead zone, full rate at the edge: 2.4 rad/s yaw, 1.6 rad/s pitch.
describe('mouse as a joystick (no pointer lock)', () => {
  it('cursor in the centre or inside the dead zone does nothing', () => {
    expect(stickAim(spawnSleigh(), 0, 0, 1)).toEqual(spawnSleigh());
    expect(stickAim(spawnSleigh(), 0.09, -0.09, 1)).toEqual(spawnSleigh());
  });
  it('cursor at the right edge swings the aim right at 2.4 rad/s', () => {
    expect(stickAim(spawnSleigh(), 1, 0, 0.25).aimHeading).toBeCloseTo(-0.6);
  });
  it('halfway out of the dead zone swings at half rate', () => {
    expect(stickAim(spawnSleigh(), -0.55, 0, 0.5).aimHeading).toBeCloseTo(0.6);
  });
  it('the aim still leads the nose by 1 rad at most', () => {
    expect(stickAim(spawnSleigh(), 1, 0, 5).aimHeading).toBeCloseTo(-1);
  });
  it('cursor near the top raises the pitch aim at 1.6 rad/s, up to 0.7', () => {
    expect(stickAim(spawnSleigh(), 0, -1, 0.25).aimPitch).toBeCloseTo(0.4);
    expect(stickAim(spawnSleigh(), 0, -1, 5).aimPitch).toBe(0.7);
  });
  it('cursor past the edge counts as the edge', () => {
    expect(stickAim(spawnSleigh(), 3, 0, 0.25).aimHeading).toBeCloseTo(-0.6);
  });
});

describe('keyboard mapping (physical keys, so any layout works)', () => {
  it('A, D, S are slide left, slide right, boost', () => {
    expect(controlsFromKeys(new Set(['KeyA']))).toEqual({ ...NO_CONTROLS, slideLeft: true });
    expect(controlsFromKeys(new Set(['KeyD']))).toEqual({ ...NO_CONTROLS, slideRight: true });
    expect(controlsFromKeys(new Set(['KeyS']))).toEqual({ ...NO_CONTROLS, boost: true });
  });
  it('Shift also boosts', () => {
    expect(controlsFromKeys(new Set(['ShiftLeft']))).toEqual({ ...NO_CONTROLS, boost: true });
    expect(controlsFromKeys(new Set(['ShiftRight']))).toEqual({ ...NO_CONTROLS, boost: true });
  });
  it('W and other keys do nothing (Space fires: presents.test.ts)', () => {
    expect(controlsFromKeys(new Set(['KeyW', 'KeyQ', 'Enter']))).toEqual(NO_CONTROLS);
  });
});

describe('everything at once', () => {
  it('boost + slide right + lift + turn left all apply together', () => {
    const s = hold(spawnSleigh(), { ...NO_CONTROLS, boost: true, slideRight: true, up: true, left: true }, 0.5);
    expect(s.heading).toBeGreaterThan(0); // turning left
    expect(s.speed).toBeGreaterThan(24); // speeding up
    near(s.y, 32.207, 0.05); // lifting
    expect(s.crashed).toBe(false);
  });
  it('one big step equals many small ones', () => {
    const c = { ...BOOST, slideLeft: true, up: true };
    const many = hold(aim(spawnSleigh(), 100, -40), c, 1);
    const one = step(aim(spawnSleigh(), 100, -40), c, 1, EMPTY);
    for (const k of ['x', 'y', 'z', 'heading', 'pitch', 'speed'] as const) near(one[k], many[k], 1e-9, k);
  });
});
