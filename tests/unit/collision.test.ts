// Collision rules:
// - Hit a wall, roof or the ground at more than 35° (between the flight path
//   and the surface) and you crash. Shallower and you bounce.
// - Crash: stunned for 0.5 s + 2.5 s × (speed ÷ 48 m/s), i.e. 1.75 s at
//   cruise, 3 s at full boost. Then you recover where you are: pushed clear,
//   turned away from the surface if you were facing into it, at 12 m/s.
// - Bounce: a push away from the surface ((1 + 0.4) × the speed you hit it
//   with, fading over 0.3 s), the aim swings to the reflected direction, and
//   the nose turns there at its normal turn rate: nothing jumps. You lose
//   speed: × (1 − 0.5 × sin(hit angle)).
// - Ground: only a nose-down dive counts as a hit; the ↓ thruster just skims.
//
// Expected numbers come from reflection geometry worked out separately.
import { describe, expect, it } from 'vitest';
import type { Building } from '../../src/sim/city';
import { NO_CONTROLS, aim, step, type Sleigh } from '../../src/sim/flight';
import { BOOST, DOWN, EMPTY, WALL, at, cityWith, crashesWithin, near } from './helpers';

const deg = (d: number) => (d * Math.PI) / 180;
// A long wall east of the sleigh: its west face at x = 5.
const EAST_WALL: Building = { minX: 5, maxX: 15, minZ: -1000, maxZ: 1000, height: 50, shade: 0 };
const eastWall = cityWith([EAST_WALL]);
const wall = cityWith([WALL]); // south face at z = -10, 20 m tall

// Fly until the first contact (crash or bounce), one frame at a time.
function untilContact(s: Sleigh, c = NO_CONTROLS, city = eastWall, maxSeconds = 5): Sleigh {
  for (let i = 0; i < maxSeconds * 60; i++) {
    const next = step(s, c, 1 / 60, city);
    const bounced = Math.hypot(next.knockX, next.knockY, next.knockZ) > Math.hypot(s.knockX, s.knockY, s.knockZ);
    if (next.crashed || bounced) return next;
    s = next;
  }
  throw new Error('no contact');
}
// Heading -θ means turned θ to the right (toward the east wall).
const towardWall = (angle: number, over: Partial<Sleigh> = {}) =>
  at({ y: 10, heading: -angle, aimHeading: -angle, ...over });

describe('head-on hits crash, and the faster the longer you are stunned', () => {
  it('straight into a wall at cruise speed: crash, stunned 1.75 s', () => {
    const s = untilContact(at({ y: 10 }), NO_CONTROLS, wall);
    expect(s.crashed).toBe(true);
    near(s.respawnIn, 1.75, 0.01);
  });
  it('straight into a wall at full boost: stunned 3 s', () => {
    const s = untilContact(at({ y: 10, speed: 48 }), BOOST, wall);
    expect(s.crashed).toBe(true);
    near(s.respawnIn, 3, 0.02);
  });
  it('45° into a wall is still a crash', () => {
    expect(untilContact(towardWall(deg(45))).crashed).toBe(true);
  });
  it('36° crashes, 34° bounces: the line is at 35°', () => {
    expect(untilContact(towardWall(deg(36))).crashed).toBe(true);
    expect(untilContact(towardWall(deg(34))).crashed).toBe(false);
  });
});

describe('glancing hits bounce', () => {
  it('30° into a wall: pushed away from it at once, then settles heading 13° left', () => {
    const hit = untilContact(towardWall(deg(30)));
    expect(hit.crashed).toBe(false);
    const next = step(hit, NO_CONTROLS, 1 / 60, eastWall);
    expect(next.x).toBeLessThan(hit.x); // moving away from the wall straight away
    near(hit.aimHeading, 0.227, 0.005); // aim swung to the reflected direction
    near(step(hit, NO_CONTROLS, 1, eastWall).heading, 0.227, 0.01); // nose follows
  });
  it('loses a quarter of its speed at 30° (× (1 − 0.5·sin 30°))', () => {
    near(untilContact(towardWall(deg(30))).speed, 18, 0.05);
  });
  it("the aim swings by the bounce angle, keeping the player's own offset", () => {
    // Start just short of the wall so the nose hasn't chased the aim before contact.
    const s = untilContact(towardWall(deg(30), { x: 3.3, aimHeading: -deg(30) + 0.1 }));
    near(s.aimHeading, -deg(30) + 0.1 + 0.7506, 0.02); // reflection turns 0.7506 rad
  });
  it('after bouncing it flies clear instead of scraping back in', () => {
    const s = untilContact(towardWall(deg(30)));
    expect(crashesWithin(s, NO_CONTROLS, 1, eastWall)).toBe(false);
    expect(step(s, NO_CONTROLS, 1, eastWall).x).toBeLessThan(s.x);
  });
  it('sliding sideways into a wall (D, flying alongside it) bounces you back', () => {
    const alongside = at({ x: 2, y: 10 }); // facing north, wall 3 m to the right
    let s = alongside;
    let pushedBack = false;
    for (let i = 0; i < 120; i++) {
      s = step(s, { ...NO_CONTROLS, slideRight: true }, 1 / 60, eastWall);
      expect(s.crashed).toBe(false);
      if (s.knockX < 0) pushedBack = true; // pushed back west by the bounce
    }
    expect(pushedBack).toBe(true);
    expect(s.x).toBeLessThan(3.5); // never inside the wall
  });
  it('brushing a wall while flying exactly alongside it nudges you clear', () => {
    const touching = at({ x: 3.6, y: 10 }); // 1.4 m from the face, sleigh radius 1.5
    const s = step(touching, NO_CONTROLS, 1 / 60, eastWall);
    expect(s.crashed).toBe(false);
    expect(s.x).toBeLessThanOrEqual(3.5);
  });
  it('the sleigh never ends up inside a wall', () => {
    let s = towardWall(deg(30));
    for (let i = 0; i < 300; i++) {
      s = step(aim(s, 40, 0), NO_CONTROLS, 1 / 60, eastWall); // keep steering into it
      expect(s.x).toBeLessThanOrEqual(3.5 + 1e-6);
    }
  });
});

describe('bounces are smooth: nothing jumps', () => {
  // Watch every frame from approach, through the hit, to flying clear.
  function watch(start: Sleigh, city = eastWall, seconds = 2) {
    let s = start;
    let turn = 0;
    let tilt = 0;
    let move = 0;
    for (let i = 0; i < seconds * 60; i++) {
      const next = step(s, NO_CONTROLS, 1 / 60, city);
      turn = Math.max(turn, Math.abs(next.heading - s.heading) * 60);
      tilt = Math.max(tilt, Math.abs(next.pitch - s.pitch) * 60);
      move = Math.max(move, Math.hypot(next.x - s.x, next.y - s.y, next.z - s.z));
      s = next;
    }
    return { turn, tilt, move };
  }
  it('during a wall bounce the nose never turns faster than 2 rad/s', () => {
    expect(watch(towardWall(deg(30))).turn).toBeLessThanOrEqual(2 + 1e-9);
  });
  it('even at full boost', () => {
    expect(watch(towardWall(deg(30), { speed: 48 })).turn).toBeLessThanOrEqual(2 + 1e-9);
  });
  it('during a ground bounce the nose never pitches faster than 1.2 rad/s', () => {
    expect(watch(at({ y: 10, pitch: -deg(20), aimPitch: -deg(20) }), EMPTY).tilt).toBeLessThanOrEqual(1.2 + 1e-9);
  });
  // Count contacts: a bounce must not turn into a chain of scrapes along the wall.
  const contacts = (start: Sleigh, c = NO_CONTROLS, city = eastWall) => {
    let s = start;
    let n = 0;
    for (let i = 0; i < 300; i++) {
      const next = step(s, c, 1 / 60, city);
      if (Math.hypot(next.knockX, next.knockY, next.knockZ) > Math.hypot(s.knockX, s.knockY, s.knockZ) + 1e-9) n++;
      s = next;
    }
    return n;
  };
  it.each([15, 25, 34])('one clean bounce off a wall at %i°, at cruise and at full boost', (angle) => {
    expect(contacts(towardWall(deg(angle)))).toBe(1);
    expect(contacts(towardWall(deg(angle), { speed: 48 }), BOOST)).toBe(1);
  });
  it.each([10, 20, 30])('one clean bounce off the street diving at %i°', (angle) => {
    const dive = at({ y: 10, pitch: -deg(angle), aimPitch: -deg(angle) });
    expect(contacts(dive, NO_CONTROLS, EMPTY)).toBe(1);
    expect(contacts({ ...dive, speed: 48 }, BOOST, EMPTY)).toBe(1);
  });
  it('the sleigh never jumps: under a metre per frame', () => {
    expect(watch(towardWall(deg(30), { speed: 48 })).move).toBeLessThan(1);
  });
  it('the push away fades: about a third left after 0.3 s, almost nothing after 1.5 s', () => {
    const hit = untilContact(towardWall(deg(30)));
    const k0 = Math.hypot(hit.knockX, hit.knockZ);
    const k1 = step(hit, NO_CONTROLS, 0.3, eastWall);
    near(Math.hypot(k1.knockX, k1.knockZ) / k0, Math.exp(-1), 0.01);
    expect(Math.hypot(step(hit, NO_CONTROLS, 1.5, eastWall).knockX)).toBeLessThan(0.01 * k0);
  });
  it('the push is (1 + 0.4) × the speed toward the wall: 1.4 × 12 m/s at 30°', () => {
    const hit = untilContact(towardWall(deg(30)));
    near(-hit.knockX, 1.4 * 12, 0.3);
  });
});

describe('the ground', () => {
  const diving = (angle: number) => at({ y: 10, pitch: -angle, aimPitch: -angle });

  it('nose 20° down into the street: pushed up at once, then levels out 8° nose-up', () => {
    const hit = untilContact(diving(deg(20)), NO_CONTROLS, EMPTY);
    expect(hit.crashed).toBe(false);
    expect(step(hit, NO_CONTROLS, 1 / 60, EMPTY).y).toBeGreaterThan(hit.y); // rising already
    near(hit.aimPitch, 0.1396, 0.005);
    near(step(hit, NO_CONTROLS, 1, EMPTY).pitch, 0.1396, 0.01);
  });
  it('... losing 17% of its speed (× (1 − 0.5·sin 20°))', () => {
    near(untilContact(diving(deg(20)), NO_CONTROLS, EMPTY).speed, 19.896, 0.05);
  });
  it('nose 40° down: crash, stunned 1.75 s at cruise', () => {
    const s = untilContact(diving(0.7), NO_CONTROLS, EMPTY);
    expect(s.crashed).toBe(true);
    near(s.respawnIn, 1.75, 0.01);
  });
  it('holding ↓ just skims the street: no bounce, no crash', () => {
    let s = at({ y: 10 });
    for (let i = 0; i < 300; i++) {
      s = step(s, DOWN, 1 / 60, EMPTY);
      expect(s.crashed).toBe(false);
    }
    expect(s.y).toBe(1.5);
    expect(s.pitch).toBe(0);
  });
});

describe('recovering from a crash', () => {
  it('stays stunned for the whole time, controls dead', () => {
    const crashed = untilContact(at({ y: 10 }), NO_CONTROLS, wall);
    const s = step(crashed, { ...BOOST, up: true }, 1.7, wall);
    expect(s.crashed).toBe(true);
    expect([s.x, s.y, s.z]).toEqual([crashed.x, crashed.y, crashed.z]);
  });
  it('recovers on the spot, clear of the wall, turned away from it, at 12 m/s', () => {
    const crashed = untilContact(at({ y: 10 }), NO_CONTROLS, wall);
    const s = step(crashed, NO_CONTROLS, 1.75, wall);
    expect(s.crashed).toBe(false);
    expect(s.z).toBeGreaterThan(-10 + 1.5); // in front of the wall's face
    expect(s.z).toBeLessThan(-6); // ... right where it crashed, not teleported
    near(Math.abs(s.heading), Math.PI, 0.01); // facing south, away from the wall
    expect(s.speed).toBe(12);
  });
  it('then flies off without crashing again', () => {
    const crashed = untilContact(at({ y: 10 }), NO_CONTROLS, wall);
    expect(crashesWithin(step(crashed, NO_CONTROLS, 1.75, wall), NO_CONTROLS, 1, wall)).toBe(false);
  });
  it('aim set during the stun is used, mirrored off the wall if it still points into it', () => {
    const crashed = untilContact(at({ y: 10 }), NO_CONTROLS, wall);
    const aimedLeft = aim(crashed, -400, 0); // 1 rad left: still into the wall
    near(step(aimedLeft, NO_CONTROLS, 1.75, wall).heading, 2.1416, 0.01);
  });
  it('if the recovery spot is blocked, it goes to the nearest intersection, 30 m up', () => {
    // A stun that ended inside a building (e.g. squeezed into a neighbour in a tight gap).
    const stuck = at({ x: 0, y: 10, z: -11, crashed: true, respawnIn: 0.01, hitNx: 0, hitNy: 0, hitNz: 1 });
    const s = step(stuck, NO_CONTROLS, 1 / 60, wall);
    expect(s.crashed).toBe(false);
    expect(s.x).toBeCloseTo(0); // (rounding gives -0 here; same place)
    expect(s.z).toBeCloseTo(0);
    expect(s.y).toBe(30);
  });
  it('after a ground crash it recovers level, just above the street', () => {
    const crashed = untilContact(at({ y: 10, pitch: -0.7, aimPitch: -0.7 }), NO_CONTROLS, EMPTY);
    const s = step(crashed, NO_CONTROLS, 1.75, EMPTY);
    expect(s.crashed).toBe(false);
    expect(s.pitch).toBeGreaterThanOrEqual(0);
    expect(s.y).toBeGreaterThanOrEqual(1.5);
  });
});
