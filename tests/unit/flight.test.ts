// Flight rules, tested without a browser.
// Expected values come from the rules' own physics, solved on paper
// (closed-form solutions of the motion equations) — not from re-running the
// game's code. The game integrates step by step at 60 Hz, so small
// tolerances allow for that.
import { describe, expect, it } from 'vitest';
import { NO_CONTROLS, spawnSleigh, step } from '../../src/sim/flight';
import { wrapAngle } from '../../src/sim/math';
import { DOWN, EMPTY, LEFT, UP, WALL, at, cityWith, crashesWithin, hold, near } from './helpers';

describe('starting position', () => {
  it('spawns at the origin intersection, 30 m up, level, facing north at cruise speed, warm and fuelled', () => {
    expect(spawnSleigh()).toEqual({
      x: 0, y: 30, z: 0, heading: 0, pitch: 0, aimHeading: 0, aimPitch: 0,
      speed: 24, yawRate: 0, pitchRate: 0, lift: 0, slide: 0, crashed: false, stunLeft: 0,
      hitNx: 0, hitNy: 1, hitNz: 0, knockX: 0, knockY: 0, knockZ: 0, heat: 1, fuel: 100,
    });
  });
});

describe('lift thrusters (↑ ↓) build up and fade out', () => {
  // Lift approaches 12 m/s with a 0.5 s time constant:
  // climb(t) = 12·(t − 0.5·(1 − e^(−2t)))
  it('↑ for 0.5 s climbs 2.2 m (not the full 6 m: it takes time to build up)', () => {
    near(hold(spawnSleigh(), UP, 0.5).y, 32.207, 0.05);
  });
  it('↑ for 1 s climbs 6.8 m', () => {
    near(hold(spawnSleigh(), UP, 1).y, 36.812, 0.05);
  });
  it('↓ for 0.5 s drops 2.2 m', () => {
    near(hold(spawnSleigh(), DOWN, 0.5).y, 27.793, 0.05);
  });
  it('lift tops out at 12 m/s', () => {
    const a = hold(spawnSleigh(), UP, 3);
    const b = hold(a, UP, 0.5);
    near((b.y - a.y) / 0.5, 12, 0.05);
  });
  it('after letting go it keeps rising for a moment (inertia): +5.2 m in the next second', () => {
    const climbing = hold(spawnSleigh(), UP, 3); // 30 + 30.0 m
    near(climbing.y, 60.015, 0.05);
    near(hold(climbing, NO_CONTROLS, 1).y, 65.19, 0.05);
  });
  it('no keys: altitude holds steady', () => {
    expect(hold(spawnSleigh(), NO_CONTROLS, 2).y).toBeCloseTo(30);
  });
  it('↑ and ↓ together cancel out', () => {
    expect(hold(spawnSleigh(), { ...NO_CONTROLS, up: true, down: true }, 1).y).toBeCloseTo(30);
  });
});

describe('the sleigh always flies forward', () => {
  it('flies north (-z) at cruise speed, 24 m/s', () => {
    const s = hold(spawnSleigh(), NO_CONTROLS, 1);
    expect(s.x).toBeCloseTo(0);
    expect(s.z).toBeCloseTo(-24);
    expect(s.speed).toBe(24);
  });
  it('flies west (-x) when facing west', () => {
    const s = hold(at({ heading: Math.PI / 2, aimHeading: Math.PI / 2 }), NO_CONTROLS, 1);
    expect(s.x).toBeCloseTo(-24);
    expect(s.z).toBeCloseTo(0);
  });
  it('result does not depend on frame rate', () => {
    for (const hz of [30, 60, 144]) {
      const s = hold(spawnSleigh(), DOWN, 1, EMPTY, hz);
      near(s.z, -24, 0.05, `z @${hz} Hz`);
      near(s.y, 23.188, 0.1, `y @${hz} Hz`);
    }
  });
});

describe('← → turn with inertia', () => {
  // Keys swing the aim at 90°/s; the nose follows it, building up turn speed.
  it('holding ← turns left, the nose lagging a little behind the aim', () => {
    const s = hold(spawnSleigh(), LEFT, 1);
    expect(s.aimHeading).toBeCloseTo(Math.PI / 2);
    expect(s.heading).toBeGreaterThan(1);
    expect(s.heading).toBeLessThan(s.aimHeading);
  });
  it('held long enough, it turns at the full 90° per second', () => {
    const a = hold(spawnSleigh(), LEFT, 2);
    const b = hold(a, LEFT, 0.5);
    near(wrapAngle(b.heading - a.heading) / 0.5, Math.PI / 2, 0.02); // wrap: it crosses ±180° here
  });
  it('let go and the nose settles on the aim without swinging past it', () => {
    let s = hold(spawnSleigh(), LEFT, 1);
    const target = s.aimHeading;
    let most = s.heading;
    for (let i = 0; i < 120; i++) most = Math.max(most, (s = step(s, NO_CONTROLS, 1 / 60, EMPTY)).heading);
    near(s.heading, target, 0.01);
    expect(most - target).toBeLessThan(0.05); // at most ~3° overshoot
  });
  it('turning does not change altitude', () => {
    expect(hold(spawnSleigh(), LEFT, 1).y).toBeCloseTo(30);
  });
  it('heading stays within (-180°, 180°]: 270° left ends facing east', () => {
    const s = hold(hold(spawnSleigh(), LEFT, 3), NO_CONTROLS, 2);
    near(s.heading, -Math.PI / 2, 0.01);
  });
});

describe('stays inside the flight envelope', () => {
  it('holding ↑ stops at the 80 m ceiling', () => {
    expect(hold(spawnSleigh(), UP, 10).y).toBe(80);
  });
  it('holding ↓ stops skimming the street at 1.5 m (the sleigh radius)', () => {
    expect(hold(spawnSleigh(), DOWN, 10).y).toBe(1.5);
  });
  it('hitting the ceiling kills the climb: diving again starts from zero', () => {
    const top = hold(spawnSleigh(), UP, 10);
    near(hold(top, DOWN, 0.5).y, 77.793, 0.05);
  });
  it('one huge time step cannot push it past the floor or ceiling', () => {
    // 10 s, not 100: the engine would cool and stall in 100 s (Day 11).
    expect(step(spawnSleigh(), UP, 10, EMPTY).y).toBe(80);
    expect(step(spawnSleigh(), DOWN, 10, EMPTY).y).toBe(1.5);
  });
});

describe('crashing into buildings', () => {
  const wall = cityWith([WALL]);
  const low = () => at({ y: 10 }); // below the 20 m roof

  it('flying at a wall crashes when the sleigh touches it', () => {
    // Front of the 1.5 m sphere reaches z = -10 after 8.5 m, i.e. ~0.354 s.
    expect(hold(low(), NO_CONTROLS, 0.3, wall).crashed).toBe(false);
    expect(hold(low(), NO_CONTROLS, 0.4, wall).crashed).toBe(true);
  });
  it('a crashed sleigh stops at the wall instead of passing through', () => {
    const s = hold(low(), NO_CONTROLS, 1, wall);
    expect(s.crashed).toBe(true);
    expect(s.z).toBeGreaterThan(-10);
  });
  it('one huge time step cannot tunnel through the wall', () => {
    const s = step(low(), NO_CONTROLS, 1, wall); // one 1 s step, shorter than the stun
    expect(s.crashed).toBe(true);
    expect(s.z).toBeGreaterThan(-10);
  });
  it('clears a 20 m roof at 22 m, clips it at 21 m', () => {
    expect(crashesWithin(at({ y: 22 }), NO_CONTROLS, 2, wall)).toBe(false);
    expect(crashesWithin(at({ y: 21 }), NO_CONTROLS, 2, wall)).toBe(true);
  });
  it('can fly past beside a building without touching it', () => {
    expect(crashesWithin(at({ x: 7, y: 10 }), NO_CONTROLS, 2, wall)).toBe(false);
  });
  it('controls do nothing while crashed', () => {
    const crashed = at({ x: 3, y: 10, z: -9, crashed: true, stunLeft: 1.5, hitNz: 1, hitNy: 0 });
    const s = hold(crashed, { ...UP, boost: true }, 0.5, wall);
    expect([s.x, s.y, s.z, s.speed]).toEqual([3, 10, -9, 24]);
  });
});
