// Presents (Day 7): Space fires a present out of the gift cannon at the front.
// Spec, as agreed with the user:
// - Space fires. One press = one present on that tick; holding repeats every
//   0.5 s (ticks 1, 31, 61, …); release and press again fires at once.
//   At most 10 presents at a time: an 11th removes the oldest. No firing while
//   crashed. Presents never touch or change the sleigh.
// - Cannon: the present starts 2 m ahead of the nose, with the sleigh's whole
//   velocity (forward, slide, lift) plus 12 m/s along the nose.
// - Fall: gravity only (9.81 m/s², no drag) for 1.5 s, then the parachute
//   opens (was 0.5 s; the user: let it travel further, so the landing spot is
//   further ahead and stays on screen): it falls no faster than 4 m/s and its horizontal speed fades as
//   exp(−1.5·t).
// - A present is a 0.3 m sphere. It stops where it touches the ground, a wall,
//   a rooftop or a chimney, rests 2 s, then vanishes. Falling presents always
//   finish their fall; a resting one more than 150 m from the sleigh vanishes at once.
// - Delivery: coming to rest on an upward-facing surface (flat rooftop, pointed
//   roof, chimney top) of a home (house, townhouse, apartment). Walls, streets
//   and offices don't count. Each home counts once and stays delivered.
//
// Worked out on paper, fired level at cruise (24 + 12 = 36 m/s north) from
// (0, 30, 0), so it starts at (0, 30, −2):
// - at 1.5 s: z = −2 − 36·1.5 = −56, y = 30 − ½·9.81·1.5² = 18.96375,
//   falling 14.715 m/s.
// - then y falls 4 m/s and z = −56 − (36/1.5)·(1 − e^(−1.5·(t − 1.5))).
//   At 4 s: y ≈ 8.964, z = −56 − 24·(1 − e^(−3.75)) = −79.4356.
//   (y lands a few cm lower than paper: the first parachute step averages
//   the old and new fall speed.)
// - It rests on the street at y = 0.3 after 1.5 + (18.96375 − 0.3)/4 = 6.166 s,
//   at z = −56 − 24·(1 − e^(−7.0)) ≈ −80.0, and vanishes 2 s later (8.166 s).
import { describe, expect, it } from 'vitest';
import { createCity, type Building } from '../../src/sim/city';
import { NO_CONTROLS, step, type Sleigh } from '../../src/sim/flight';
import { GAME_KEYS, controlsFromKeys } from '../../src/sim/input';
import { homeKey, newCannon, predictLanding, stepPresents, type Cannon, type Present, type Scored } from '../../src/sim/presents';
import { CALM, type Wind } from '../../src/sim/wind';
import { EMPTY, WALL, at, cityWith, near } from './helpers';

const TICK = 1 / 60;
const LEVEL = at({ x: 0, y: 30, z: 0 }); // heading north at cruise, 24 m/s

// Fire on the first `fireTicks` ticks, then run until `ticks` ticks have passed.
// The sleigh stays where it is unless a test moves it: presents are what's tested.
function run(ticks: number, opts: { sleigh?: Sleigh; fireTicks?: number; city?: ReturnType<typeof cityWith>; from?: Cannon; wind?: Wind; each?: (c: Cannon, tick: number) => void } = {}): Cannon {
  const { sleigh = LEVEL, fireTicks = 1, city = EMPTY, each } = opts;
  let c = opts.from ?? newCannon();
  for (let i = 1; i <= ticks; i++) {
    c = stepPresents(c, sleigh, i <= fireTicks, TICK, city, opts.wind);
    each?.(c, i);
  }
  return c;
}
const only = (c: Cannon): Present => {
  expect(c.presents).toHaveLength(1);
  return c.presents[0]!;
};
const ticks = (seconds: number) => Math.round(seconds * 60);
// Ticks to run so a present fired on tick 1 is `seconds` old (it doesn't move on the tick it is fired).
const after = (seconds: number) => ticks(seconds) + 1;

describe('the fire key', () => {
  it('Space fires', () => {
    expect(GAME_KEYS.has('Space')).toBe(true);
    expect(controlsFromKeys(new Set(['Space']))).toEqual({ ...NO_CONTROLS, fire: true });
  });
  it('no other key fires', () => {
    expect(controlsFromKeys(new Set(['ArrowUp', 'KeyA', 'KeyD', 'KeyS', 'ShiftLeft', 'Enter'])).fire).toBe(false);
  });
  it('the fire control does not change how the sleigh flies', () => {
    expect(step(LEVEL, { ...NO_CONTROLS, fire: true }, 1, EMPTY)).toEqual(step(LEVEL, NO_CONTROLS, 1, EMPTY));
  });
});

describe('the gift cannon', () => {
  it('a press fires one present, 2 m ahead of the nose, at the sleigh speed + 12 m/s', () => {
    const p = only(run(1));
    expect([p.x, p.y, p.z]).toEqual([0, 30, -2]);
    expect([p.vx, p.vy, p.vz]).toEqual([0, 0, -36]);
    expect(p.landed).toBe(false);
  });
  it('the present keeps all of the sleigh velocity: pitched up, boosting east and sliding right', () => {
    // Heading east (−π/2), pitch 0.3, 48 m/s, slide 10 m/s to the right (= +z when heading east).
    const sleigh = at({ x: 0, y: 30, z: 0, heading: -Math.PI / 2, pitch: 0.3, speed: 48, slide: 10 });
    const p = only(run(1, { sleigh }));
    near(p.x, 2 * Math.cos(0.3), 1e-9, 'x');
    near(p.y, 30 + 2 * Math.sin(0.3), 1e-9, 'y');
    near(p.z, 0, 1e-9, 'z');
    near(p.vx, 60 * Math.cos(0.3), 1e-9, 'vx'); // 57.320
    near(p.vy, 60 * Math.sin(0.3), 1e-9, 'vy'); // 17.731
    near(p.vz, 10, 1e-9, 'vz');
  });
  it('nothing fires while crashed', () => {
    expect(run(1, { sleigh: at({ y: 30, crashed: true, stunLeft: 1 }) }).presents).toHaveLength(0);
  });
  it('without the key, nothing fires', () => {
    expect(run(120, { fireTicks: 0 }).presents).toHaveLength(0);
  });
});

describe('holding and pressing again', () => {
  const high = at({ y: 70 }); // high up, so nothing lands during these tests
  it('holding fires every 0.5 s: ticks 1 and 31 in 60 ticks, tick 61 too in 61', () => {
    expect(run(60, { sleigh: high, fireTicks: 60 }).presents).toHaveLength(2);
    expect(run(61, { sleigh: high, fireTicks: 61 }).presents).toHaveLength(3);
  });
  it('release and press again fires at once, even within 0.5 s', () => {
    const first = run(2, { sleigh: high, fireTicks: 1 }); // pressed 1 tick, released 1 tick
    expect(first.presents).toHaveLength(1);
    expect(run(1, { sleigh: high, fireTicks: 1, from: first }).presents).toHaveLength(2);
  });
  it('at most 10 presents: holding 6 s fires 12, the 2 oldest are gone', () => {
    const c = run(360, { sleigh: high, fireTicks: 360 });
    expect(c.presents).toHaveLength(10);
    expect(c.presents.map((p) => p.id)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });
});

describe('the fall: an arc, then the parachute', () => {
  it('first 1.5 s: gravity only, no drag', () => {
    const p = only(run(after(1.5)));
    near(p.z, -56, 1e-6, 'z');
    near(p.y, 18.96375, 1e-6, 'y');
    near(p.vy, -14.715, 1e-6, 'vy');
  });
  it('after 1.5 s it never falls faster than 4 m/s (checked every tick)', () => {
    run(ticks(6), {
      each: (c, i) => {
        if (i > ticks(1.5) + 1) expect(only(c).vy, `tick ${i}`).toBeGreaterThanOrEqual(-4 - 1e-9);
      },
    });
  });
  it('at 4 s: falling 4 m/s, horizontal speed fading', () => {
    const p = only(run(after(4)));
    near(p.y, 8.964, 0.05, 'y');
    near(p.z, -79.4356, 0.01, 'z');
    near(p.vy, -4, 1e-9, 'vy');
    near(p.vz, -36 * Math.exp(-1.5 * 2.5), 1e-6, 'vz');
  });
  it('lands on the street ~6.17 s after firing, ~80 m ahead, and stays put', () => {
    expect(only(run(ticks(6))).landed).toBe(false);
    const p = only(run(ticks(6.25)));
    expect(p.landed).toBe(true);
    near(p.y, 0.3, 1e-6, 'y');
    near(p.z, -80, 0.05, 'z');
    const later = only(run(ticks(8)));
    expect([later.x, later.y, later.z]).toEqual([p.x, p.y, p.z]);
  });
  it('never goes below the street (checked every tick)', () => {
    run(ticks(8), { each: (c, i) => expect(only(c).y, `tick ${i}`).toBeGreaterThanOrEqual(0.3 - 1e-9) });
  });
  it('rests 2 s after landing, then vanishes', () => {
    expect(run(ticks(8)).presents).toHaveLength(1);
    expect(run(ticks(8.25)).presents).toHaveLength(0);
  });
});

describe('what a present hits', () => {
  // A home 12 × 12 m, 10 m tall, under the landing spot of a present fired
  // level at cruise from (0, 30, 0): it clears the near edge (z = −74) at
  // ~15 m and rests on the rooftop (y = 10 + 0.3) 3.666 s after firing, at
  // z = −56 − 24·(1 − e^(−1.5·(18.96375 − 10.3)/4)) ≈ −79.07.
  const HOME: Building = { minX: -6, maxX: 6, minZ: -86, maxZ: -74, height: 10, shade: 0, kind: 'house', chimneys: [] };

  it('it stops at a wall and never goes through (checked every tick); a wall is no delivery, even on a home', () => {
    const home = { ...WALL, kind: 'house' as const, chimneys: [] };
    const c = run(ticks(1.5), {
      sleigh: at({ y: 10 }),
      city: cityWith([home]),
      each: (c, i) => expect(only(c).z, `tick ${i}`).toBeGreaterThanOrEqual(-9.7 - 0.01),
    });
    const p = only(c);
    expect(p.landed).toBe(true);
    near(p.z, -9.7, 0.01, 'z');
    expect(c.delivered).toEqual([]);
  });
  it('resting on a home rooftop is a delivery', () => {
    const c = run(ticks(4.5), { city: cityWith([HOME]) });
    const p = only(c);
    expect(p.landed).toBe(true);
    near(p.y, 10.3, 1e-6, 'y');
    near(p.z, -79.07, 0.05, 'z');
    expect(c.delivered).toEqual([homeKey(HOME)]);
  });
  it('an apartment rooftop and a pointed townhouse roof count too', () => {
    const apartment = { ...HOME, kind: 'apartment' as const };
    expect(run(ticks(4.5), { city: cityWith([apartment]) }).delivered).toEqual([homeKey(apartment)]);
    // 8 m walls, ridge along z at x = 0, 30° pitch: at x = 2 the slope is at 8 + 2·tan 30° = 9.155 m.
    const townhouse: Building = {
      minX: -4, maxX: 4, minZ: -86, maxZ: -74, height: 8, shade: 0, kind: 'townhouse', storeys: 2,
      roof: { rise: 4 * Math.tan(Math.PI / 6), ridgeAlongX: false }, chimneys: [],
    };
    const c = run(ticks(5), { sleigh: at({ x: 2, y: 30, z: 0 }), city: cityWith([townhouse]) });
    const p = only(c);
    expect(p.landed).toBe(true);
    expect(p.y).toBeGreaterThan(9.155);
    expect(p.y).toBeLessThan(9.155 + 0.3 / Math.cos(Math.PI / 6) + 0.05);
    expect(c.delivered).toEqual([homeKey(townhouse)]);
  });
  it('a chimney top counts as the rooftop, and the present goes down it', () => {
    // Chimney 2 × 4 m, top at 12.5 m: the present is over it (z −81..−77) when it
    // gets down to 12.8 m, at z = −56 − 24·(1 − e^(−1.5·(18.96375 − 12.8)/4)) ≈ −77.62.
    // (Reaching the chimney's near side, z = −76.7, it is still at 13.7 m: above it.)
    const withChimney = { ...HOME, chimneys: [{ minX: -1, maxX: 1, minZ: -81, maxZ: -77, base: 10, top: 12.5 }] };
    // Day 8: a present on a chimney top goes down the chimney (gone at once);
    // where it landed is in `scored` (tests/unit/scoring.test.ts).
    let landed: Scored | undefined;
    const c = run(ticks(4.5), { city: cityWith([withChimney]), each: (c) => { landed ??= c.scored[0]; } });
    expect(c.presents).toHaveLength(0);
    near(landed!.y, 12.8, 1e-6, 'y');
    near(landed!.z, -77.62, 0.05, 'z');
    expect(c.delivered).toEqual([homeKey(withChimney)]);
  });
  it('an office rooftop and the street are no delivery', () => {
    const office = { ...HOME, kind: 'office' as const };
    const onOffice = run(ticks(4.5), { city: cityWith([office]) });
    expect(only(onOffice).landed).toBe(true);
    expect(onOffice.delivered).toEqual([]);
    const onStreet = run(ticks(7)); // lands ~6.17 s after firing, gone 2 s later
    expect(only(onStreet).landed).toBe(true);
    expect(onStreet.delivered).toEqual([]);
  });
  it('each home counts once, and stays delivered after its presents vanish', () => {
    const c = run(ticks(8), { city: cityWith([HOME]), fireTicks: 31 }); // two presents, same spot, gone by 6.2 s
    expect(c.presents).toHaveLength(0);
    expect(c.delivered).toEqual([homeKey(HOME)]);
  });
  it('homes are told apart by where they stand', () => {
    expect(homeKey(HOME)).not.toEqual(homeKey({ ...HOME, minX: 20, maxX: 32 }));
    expect(homeKey(HOME)).toEqual(homeKey({ ...HOME, base: 3 }));
  });
  it('the same home gets the same key in a freshly made city: the marker belongs to the house, not to one generated object', () => {
    const keys = (city: ReturnType<typeof createCity>) => city.buildingsInCell(2, -3).map(homeKey);
    const first = keys(createCity(1225));
    expect(first.length, 'some buildings to check').toBeGreaterThan(0);
    expect(keys(createCity(1225))).toEqual(first);
    expect(new Set(first).size, 'no two buildings share a key').toBe(first.length);
  });
});

describe('out of range', () => {
  const far = at({ x: 0, y: 30, z: -400 });
  it('a falling present finishes its fall even when the sleigh is far away', () => {
    let c = run(1); // fired from (0, 30, 0)
    for (let i = 0; i < ticks(5.5); i++) c = stepPresents(c, far, false, TICK, EMPTY); // lands at 6.17 s
    expect(only(c).landed).toBe(false);
  });
  it('a resting present more than 150 m from the sleigh vanishes at once', () => {
    let c = run(1);
    let landedAt = -1;
    for (let i = 1; i <= ticks(8) && landedAt < 0; i++) {
      const next = stepPresents(c, far, false, TICK, EMPTY);
      if (next.presents.length === 0) landedAt = i;
      c = next;
    }
    near(landedAt / 60, 6.166, 0.05, 'gone at landing (s)');
  });
  it('a far-away delivery still counts', () => {
    const HOME: Building = { minX: -6, maxX: 6, minZ: -86, maxZ: -74, height: 10, shade: 0, kind: 'house', chimneys: [] };
    let c = run(1, { city: cityWith([HOME]) });
    for (let i = 0; i < ticks(4.5); i++) c = stepPresents(c, far, false, TICK, cityWith([HOME]));
    expect(c.presents).toHaveLength(0);
    expect(c.delivered).toEqual([homeKey(HOME)]);
  });
});

// Landing marker (easy level): where a present fired now would come to rest,
// and whether that would be a new delivery. Same rules as a real present.
describe('landing marker', () => {
  const HOME: Building = { minX: -6, maxX: 6, minZ: -86, maxZ: -74, height: 10, shade: 0, kind: 'house', chimneys: [] };

  it('level at cruise from 30 m over the street: ~80 m ahead, on the street, a miss (paper values above)', () => {
    const m = predictLanding(LEVEL, EMPTY, [])!;
    near(m.x, 0, 1e-9, 'x');
    near(m.y, 0.3, 1e-6, 'y');
    near(m.z, -80, 0.05, 'z');
    expect(m.normal).toEqual({ x: 0, y: 1, z: 0 });
    expect(m.delivers).toBe(false);
  });
  it('over a home: on its rooftop, a delivery', () => {
    const m = predictLanding(LEVEL, cityWith([HOME]), [])!;
    near(m.y, 10.3, 1e-6, 'y');
    near(m.z, -79.07, 0.05, 'z');
    expect(m.delivers).toBe(true);
  });
  it('a home that already has its present, an office, or a wall: a miss', () => {
    expect(predictLanding(LEVEL, cityWith([HOME]), [homeKey(HOME)])!.delivers).toBe(false);
    expect(predictLanding(LEVEL, cityWith([{ ...HOME, kind: 'office' }]), [])!.delivers).toBe(false);
    const wall = predictLanding(at({ y: 10 }), cityWith([{ ...WALL, kind: 'house', chimneys: [] }]), [])!;
    near(wall.z, -9.7, 0.01, 'z');
    near(wall.normal.z, 1, 1e-9, 'wall faces south');
    expect(wall.delivers).toBe(false);
  });
  it('names the home it would deliver to (Day 14: it glows); none on a miss', () => {
    expect(predictLanding(LEVEL, cityWith([HOME]), [])!.home).toBe(homeKey(HOME));
    expect(predictLanding(LEVEL, EMPTY, [])!.home).toBeUndefined();
    expect(predictLanding(LEVEL, cityWith([HOME]), [homeKey(HOME)])!.home).toBeUndefined();
    expect(predictLanding(LEVEL, cityWith([{ ...HOME, kind: 'office' }]), [])!.home).toBeUndefined();
  });
  it('no marker while crashed: nothing can be fired', () => {
    expect(predictLanding(at({ y: 30, crashed: true, stunLeft: 1 }), EMPTY, [])).toBeUndefined();
  });
  it('the marker is exactly where a real present fired now comes to rest', () => {
    const real = createCity(1225);
    const cases: [string, Sleigh, ReturnType<typeof cityWith>][] = [
      ['level, empty', LEVEL, EMPTY],
      ['pitched up, boosting, sliding, over a home', at({ x: 1, y: 22, z: 5, pitch: 0.25, speed: 40, slide: -6, aimPitch: 0.25 }), cityWith([HOME])],
      ['diving at 40°', at({ y: 30, pitch: -0.7, aimPitch: -0.7 }), cityWith([HOME])],
      ['the real hilly city, after 3 s of flying and turning', step(at({ y: 30, aimHeading: 0.6 }), NO_CONTROLS, 3, real), real],
    ];
    for (const [label, sleigh, city] of cases) {
      const m = predictLanding(sleigh, city, [])!;
      let c = stepPresents(newCannon(), sleigh, true, TICK, city);
      for (let i = 0; i < 60 * 30 && !c.presents[0]?.landed && c.presents.length; i++) c = stepPresents(c, sleigh, false, TICK, city);
      const p = only(c);
      expect(p.landed, label).toBe(true);
      expect([m.x, m.y, m.z], label).toEqual([p.x, p.y, p.z]);
      expect(m.delivers, label).toBe(c.delivered.length === 1);
      expect(m.home, label).toBe(c.delivered[0]);
    }
  });
});

// Wind (old school; spec in tests/unit/wind.test.ts): under the parachute the
// horizontal speed fades toward the air's speed instead of toward 0, so the
// present drifts with the air. The arc before the parachute isn't pushed, so a
// dive that lands within it beats the wind (on purpose: the old school skill).
// On paper, fired level at cruise from (0, 30, 0) in a steady 3 m/s east wind:
// x = 3·τ − (3/1.5)·(1 − e^(−1.5·τ)), τ = time under the parachute. It lands
// after τ = 4.666 s (the fall is unchanged), at x = 14.0 − 2.0 = 12.0, z ≈ −80.
describe('presents in the wind', () => {
  const EAST3: Wind = { base: { x: 3, z: 0 }, gust: { x: 0, z: 0 } };
  it('the arc is not pushed: at 1.5 s, exactly as in calm air', () => {
    expect(only(run(after(1.5), { wind: EAST3 }))).toEqual(only(run(after(1.5))));
  });
  it('a steady 3 m/s east wind: lands ~12 m east, as far ahead and as soon as in calm air', () => {
    const p = only(run(ticks(6.25), { wind: EAST3 }));
    expect(p.landed).toBe(true);
    near(p.x, 12.0, 0.05, 'x');
    near(p.z, -80, 0.05, 'z');
    near(p.y, 0.3, 1e-6, 'y');
    expect(only(run(ticks(6), { wind: EAST3 })).landed).toBe(false);
  });
  it('base and gust add up: 1 + 2 m/s is the same as a steady 3 m/s', () => {
    const split: Wind = { base: { x: 1, z: 0 }, gust: { x: 2, z: 0 } };
    expect(run(ticks(6.25), { wind: split })).toEqual(run(ticks(6.25), { wind: EAST3 }));
  });
  it('calm air is the same as no wind at all', () => {
    expect(run(ticks(6.25), { wind: CALM })).toEqual(run(ticks(6.25)));
  });
  it('a landed present stays put in the wind', () => {
    const landed = run(ticks(6.25), { wind: EAST3 });
    const later = run(ticks(1), { from: landed, fireTicks: 0, wind: { base: { x: 5, z: 0 }, gust: { x: 10, z: 0 } } });
    expect([only(later).x, only(later).z]).toEqual([only(landed).x, only(landed).z]);
  });
});
