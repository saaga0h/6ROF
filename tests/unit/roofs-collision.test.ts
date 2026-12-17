// Turned buildings and pointed roofs are solid, by the usual bounce/crash rules.
// Test house: 8 m wide (x), 12 m long (z), 8 m walls; ridge along z, 30° pitch:
// rise = 4 m × tan 30° = 2.309 m, so the ridge is at 10.309 m.
import { describe, expect, it } from 'vitest';
import type { Building } from '../../src/sim/city';
import { NO_CONTROLS, step, type Sleigh } from '../../src/sim/flight';
import { hitsBuilding } from '../../src/sim/collide';
import { at, cityWith } from './helpers';

const RISE = 4 * Math.tan(Math.PI / 6);
const HOUSE: Building = {
  minX: -4, maxX: 4, minZ: -40, maxZ: -28, height: 8, shade: 0, kind: 'townhouse', storeys: 2,
  roof: { rise: RISE, ridgeAlongX: false }, chimneys: [],
};
const knock = (s: Sleigh) => Math.hypot(s.knockX, s.knockY, s.knockZ);
function firstContact(start: Sleigh, b: Building, seconds = 3): Sleigh | undefined {
  const city = cityWith([b]);
  let s = start;
  for (let i = 0; i < seconds * 60; i++) {
    const next = step(s, NO_CONTROLS, 1 / 60, city);
    if (next.crashed || knock(next) > knock(s)) return next;
    s = next;
  }
  return undefined;
}
const EAST = -Math.PI / 2; // heading east (+x)

describe('pointed roofs', () => {
  it('flying across just above the walls, you meet the 30° roof slope and bounce off', () => {
    const hit = firstContact(at({ x: -20, z: -34, y: 9.6, heading: EAST, aimHeading: EAST }), HOUSE);
    expect(hit).toBeDefined();
    expect(hit!.crashed).toBe(false);
  });
  it('the roof is solid up to the ridge: along the ridge just below its height, you hit it', () => {
    expect(firstContact(at({ x: 0, z: 0, y: 10.309 + 1.2 }), HOUSE)).toBeDefined();
  });
  it('and clear above it: along the ridge 1.6 m above it, nothing happens', () => {
    expect(firstContact(at({ x: 0, z: 0, y: 10.309 + 1.6 }), HOUSE)).toBeUndefined();
  });
  it('over the eaves the roof is low: beside the ridge, 1.9 m above the roof surface, nothing happens', () => {
    // 3 m from the ridge the roof is at 8 + 2.309 − 3 tan30° = 8.577 m. The
    // sleigh's 1.5 m radius reaches the slope at right angles to it, so it
    // clears the roof only beyond 1.5 / cos30° = 1.732 m straight up.
    expect(firstContact(at({ x: 3, z: 0, y: 8.577 + 1.9 }), HOUSE)).toBeUndefined();
  });
  it('flat-roofed buildings have no roof solid: just above a flat roof, nothing happens', () => {
    const flat: Building = { ...HOUSE, kind: 'house', roof: undefined };
    expect(firstContact(at({ x: 0, z: 0, y: 8 + 1.6 }), flat)).toBeUndefined();
  });
});

describe('turned buildings', () => {
  // A long, narrow building — 4 m wide (x), 24 m long (z), 8 m walls — turned
  // 45° about its centre (0, −34). (With a stubbier house every point of the
  // unturned box is within the sleigh's 1.5 m radius of the turned one, so a
  // test couldn't tell them apart.)
  const LONG: Building = { minX: -2, maxX: 2, minZ: -46, maxZ: -22, height: 8, shade: 0, angle: Math.PI / 4 };
  const rel = (dx: number, dz: number, y = 4) => ({ x: dx, y, z: -34 + dz });
  // Local (x', z') -> world offset for a 45° turn, as in the helpers: (x cos a + z sin a, −x sin a + z cos a).
  const world = (lx: number, lz: number) => {
    const a = Math.PI / 4;
    return [lx * Math.cos(a) + lz * Math.sin(a), -lx * Math.sin(a) + lz * Math.cos(a)] as const;
  };
  it('its middle is solid', () => {
    expect(hitsBuilding(rel(0, 0), LONG)).toBe(true);
  });
  it('near its far end — far outside the unturned box — it is solid', () => {
    const [x, z] = world(0, 11); // (7.8, 7.8): 5.8 m outside the unturned box
    expect(hitsBuilding(rel(x, z), LONG)).toBe(true);
  });
  it('inside the unturned box but far from the turned building, there is nothing', () => {
    expect(hitsBuilding(rel(1.9, 11.9), LONG)).toBe(false); // 5 m outside the turned walls
  });
  it('1 m outside its long wall you touch it (sleigh radius 1.5 m); 2 m outside you do not', () => {
    const [x1, z1] = world(2 + 1, 0);
    const [x2, z2] = world(2 + 2, 0);
    expect(hitsBuilding(rel(x1, z1), LONG)).toBe(true);
    expect(hitsBuilding(rel(x2, z2), LONG)).toBe(false);
  });
  it('its chimney turns with it', () => {
    const withChimney: Building = { ...LONG, chimneys: [{ minX: 0.4, maxX: 1.6, minZ: -42.6, maxZ: -41.4, base: 8, top: 11 }] };
    const [x, z] = world(1, -8); // chimney centre, local → world
    expect(hitsBuilding(rel(x, z, 10), withChimney)).toBe(true);
    expect(hitsBuilding(rel(1, -8, 10), withChimney)).toBe(false); // where it would be unturned
  });
});

describe('recovery fallback', () => {
  it('a blocked recovery spot sends you to the nearest avenue intersection (every 224 m), 30 m up', () => {
    const block: Building = { minX: 290, maxX: 310, minZ: -340, maxZ: -320, height: 20, shade: 0 };
    const stuck = at({ x: 300, y: 10, z: -330, crashed: true, stunLeft: 0.01, hitNx: 0, hitNy: 0, hitNz: 1 });
    const s = step(stuck, NO_CONTROLS, 1 / 60, cityWith([block]));
    expect([s.x, s.y, s.z, s.crashed]).toEqual([224, 30, -224, false]);
  });
});
