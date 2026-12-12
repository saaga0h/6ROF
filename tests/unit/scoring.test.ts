// Scoring (Day 8): every present scores once, when it lands. Spec, as agreed
// with the user:
// - A new home's rooftop: +10 ("rooftop"). A new home's chimney top: +25
//   ("chimney"); the present drops down the chimney and is gone at once.
//   Either way the home is delivered (it glows) and never scores again.
// - A home that already has its present: 0 ("again"), not a miss. A present
//   on any chimney top goes down it, again or not.
// - Anything else (street, wall, office) is a "miss": −1 for a present fired
//   by a fresh press, −3 for an autofire one (the 2nd, 3rd… of a held Space),
//   so careless carpet-bombing costs more than an aimed shot.
// - Resting on a rooftop for 2 s scores once, not every tick. Two presents on
//   one new home in the same tick: the older one delivers, the other is "again".
// - A present removed by the 10-present cap before it lands: no score either way.
// - A falling present that lands far from the sleigh still scores.
// - The score can go below zero. It is the same on every level.
// - `scored` lists only the landings of the latest step (for the feed).
// - Day 9: a landing on a home says which home (kind, height, storeys), so
//   the feed's comments can scale with its size; a miss has none.
// - Streak (Day 8, round 2): deliveries in a row multiply their points: the
//   1st ×1, the 2nd ×2 … the 5th and every one after ×5. The streak counts up
//   to 5 and stays there. A miss or a crash breaks it (the next delivery is ×1
//   again); "again" neither adds to it nor breaks it. Misses are never
//   multiplied. `lostStreak` is the streak broken in the latest step (0 if
//   none), for the feed's "streak lost" line.
// - Round 3: the streak wears down one step when 8 s pass without a new
//   delivery, and again every further 8 s. A new delivery restarts the 8 s;
//   "again" doesn't. Wearing down is not "lost" (no lostStreak).
//
// Paper values from tests/unit/presents.test.ts: fired level at cruise from
// (0, 30, 0), a present lands on a 10 m rooftop at z ≈ −79.07 after 3.67 s, on
// a 12.5 m chimney top (z −81..−77) at z ≈ −77.62 after 3.04 s, and on the
// street ~80 m ahead after 6.17 s.
import { describe, expect, it } from 'vitest';
import type { Building } from '../../src/sim/city';
import type { Sleigh } from '../../src/sim/flight';
import { homeKey, newCannon, stepPresents, type Cannon, type Scored } from '../../src/sim/presents';
import { EMPTY, WALL, at, cityWith, near } from './helpers';

const TICK = 1 / 60;
const LEVEL = at({ x: 0, y: 30, z: 0 }); // heading north at cruise
const ticks = (seconds: number) => Math.round(seconds * 60);
const HOME: Building = { minX: -6, maxX: 6, minZ: -86, maxZ: -74, height: 10, shade: 0, kind: 'house', chimneys: [] };
const CHIMNEY_HOME: Building = { ...HOME, chimneys: [{ minX: -1, maxX: 1, minZ: -81, maxZ: -77, base: 10, top: 12.5 }] };

// Hold Space for the first `fireTicks` ticks; collect every step's `scored`.
function play(n: number, opts: { sleigh?: Sleigh; fireTicks?: number; city?: ReturnType<typeof cityWith>; from?: Cannon; each?: (c: Cannon, tick: number) => void } = {}) {
  const { sleigh = LEVEL, fireTicks = 1, city = EMPTY } = opts;
  let c = opts.from ?? newCannon();
  const events: Scored[] = [];
  let lost = 0; // the streak broken during these steps, if any
  for (let i = 1; i <= n; i++) {
    c = stepPresents(c, sleigh, i <= fireTicks, TICK, city);
    events.push(...c.scored);
    lost = Math.max(lost, c.lostStreak);
    opts.each?.(c, i);
  }
  return { c, events, lost };
}
const outcomes = (events: Scored[]) => events.map((e) => [e.outcome, e.points]);

describe('hits', () => {
  it("a new home's rooftop: +10, once, though it rests there 2 s", () => {
    const { c, events } = play(ticks(5.5), { city: cityWith([HOME]) });
    expect(outcomes(events)).toEqual([['rooftop', 10]]);
    expect(events[0]!.autofire).toBe(false);
    near(events[0]!.y, 10.3, 1e-6, 'y');
    near(events[0]!.z, -79.07, 0.05, 'z');
    expect(c.score).toBe(10);
    expect(c.delivered).toEqual([homeKey(HOME)]);
  });
  it("a new home's chimney top: +25, and the present is gone down the chimney at once", () => {
    let landedOn = -1;
    const { c, events } = play(ticks(4), {
      city: cityWith([CHIMNEY_HOME]),
      each: (c, i) => { if (c.scored.length && landedOn < 0) { landedOn = i; expect(c.presents, 'gone on the tick it lands').toHaveLength(0); } },
    });
    expect(outcomes(events)).toEqual([['chimney', 25]]);
    near(events[0]!.y, 12.8, 1e-6, 'y');
    near(events[0]!.z, -77.62, 0.05, 'z');
    near(landedOn / 60, 3.04, 0.05, 'lands after (s)');
    expect(c.score).toBe(25);
    expect(c.delivered).toEqual([homeKey(CHIMNEY_HOME)]);
  });
});

describe('one home scores once', () => {
  it('a second present on the same rooftop: 0, "again" — not a miss, even from autofire', () => {
    const { c, events } = play(ticks(6), { city: cityWith([HOME]), fireTicks: 31 }); // ticks 1 and 31
    expect(outcomes(events)).toEqual([['rooftop', 10], ['again', 0]]);
    expect(events.map((e) => e.autofire)).toEqual([false, true]);
    expect(c.score).toBe(10);
  });
  it('a second present down the same chimney: 0, and it is gone at once too', () => {
    const { c, events } = play(ticks(6), { city: cityWith([CHIMNEY_HOME]), fireTicks: 31 });
    expect(outcomes(events)).toEqual([['chimney', 25], ['again', 0]]);
    expect(c.presents).toHaveLength(0);
    expect(c.score).toBe(25);
  });
  it('two presents landing on one new home in the same tick: the older delivers, the other is "again"', () => {
    const fired = play(1).c; // one present, just fired
    const twin = { ...fired, presents: [fired.presents[0]!, { ...fired.presents[0]!, id: 2 }], nextId: 3 };
    const { c, events } = play(ticks(4.5), { from: twin, fireTicks: 0, city: cityWith([HOME]) });
    expect(events.map((e) => [e.id, e.outcome, e.points])).toEqual([[1, 'rooftop', 10], [2, 'again', 0]]);
    expect(c.score).toBe(10);
  });
});

describe('misses', () => {
  it('the street: −1 for a fresh press', () => {
    const { c, events } = play(ticks(7));
    expect(outcomes(events)).toEqual([['miss', -1]]);
    expect(c.score).toBe(-1);
  });
  it("an office rooftop: −1 (offices aren't homes)", () => {
    const { c, events } = play(ticks(5), { city: cityWith([{ ...HOME, kind: 'office' }]) });
    expect(outcomes(events)).toEqual([['miss', -1]]);
    expect(c.score).toBe(-1);
  });
  it("a home's wall: −1 (a wall is no rooftop)", () => {
    const { c, events } = play(ticks(1.5), { sleigh: at({ y: 10 }), city: cityWith([{ ...WALL, kind: 'house', chimneys: [] }]) });
    expect(outcomes(events)).toEqual([['miss', -1]]);
    expect(c.score).toBe(-1);
  });
  it('holding Space over the street: the first is a press (−1), the rest autofire (−3 each); below zero is fine', () => {
    const { c, events } = play(ticks(9), { fireTicks: 61 }); // fired on ticks 1, 31, 61
    expect(events.map((e) => [e.id, e.outcome, e.autofire, e.points])).toEqual([
      [1, 'miss', false, -1], [2, 'miss', true, -3], [3, 'miss', true, -3],
    ]);
    expect(c.score).toBe(-7);
  });
  it('release and press again: a fresh press, not autofire', () => {
    const held = play(61, { sleigh: at({ y: 70 }), fireTicks: 61 }).c;
    const released = play(1, { from: held, sleigh: at({ y: 70 }), fireTicks: 0 }).c;
    const again = play(1, { from: released, sleigh: at({ y: 70 }), fireTicks: 1 }).c;
    expect(again.presents.map((p) => p.autofire)).toEqual([false, true, true, false]);
  });
});

describe('which home', () => {
  it('a rooftop or chimney landing names the home: kind and size', () => {
    expect(play(ticks(5.5), { city: cityWith([HOME]) }).events[0]!.home).toEqual({ kind: 'house', height: 10 });
    const block = { ...CHIMNEY_HOME, kind: 'apartment' as const, height: 10 };
    expect(play(ticks(4), { city: cityWith([block]) }).events[0]!.home).toEqual({ kind: 'apartment', height: 10 });
  });
  it('a townhouse says its storeys too; "again" names the home as well', () => {
    const townhouse: Building = { ...HOME, kind: 'townhouse', storeys: 3, height: 10 };
    const { events } = play(ticks(6), { city: cityWith([townhouse]), fireTicks: 31 });
    expect(events.map((e) => [e.outcome, e.home])).toEqual([
      ['rooftop', { kind: 'townhouse', height: 10, storeys: 3 }], ['again', { kind: 'townhouse', height: 10, storeys: 3 }],
    ]);
  });
  it('a miss names no home', () => {
    expect(play(ticks(7)).events[0]!.home).toBeUndefined();
    expect(play(ticks(5), { city: cityWith([{ ...HOME, kind: 'office' }]) }).events[0]!.home).toBeUndefined();
  });
});

describe('what never scores', () => {
  it('a present still falling: nothing yet', () => {
    const { c, events } = play(ticks(6)); // lands at 6.17 s
    expect(events).toEqual([]);
    expect(c.score).toBe(0);
  });
  it('a present removed by the 10-present cap before landing: no points, no penalty', () => {
    const { c, events } = play(ticks(6), { sleigh: at({ y: 70 }), fireTicks: ticks(6) }); // 12 fired, the 2 oldest removed
    expect(c.presents).toHaveLength(10);
    expect(events).toEqual([]);
    expect(c.score).toBe(0);
  });
  it('scored lists only the latest step: empty again on the next tick', () => {
    const landed = play(ticks(6.25)).c; // landed at ~6.17 s, now resting
    expect(stepPresents(landed, LEVEL, false, TICK, EMPTY).scored).toEqual([]);
  });
});

describe('far away', () => {
  it('a present landing far from the sleigh still scores', () => {
    const far = at({ x: 0, y: 30, z: -400 });
    let c = play(1, { city: cityWith([HOME]) }).c;
    let score = 0;
    for (let i = 0; i < ticks(4.5); i++) {
      c = stepPresents(c, far, false, TICK, cityWith([HOME]));
      score = c.score;
    }
    expect(score).toBe(10);
  });
});

describe('streak', () => {
  // A row of new homes 20 m apart, under where presents fired from x = 0, 20,
  // 40, … land (the sleigh is moved between shots); x = −40 is open street.
  const homeAt = (x: number, chimney = false): Building => ({
    ...HOME, minX: x - 6, maxX: x + 6,
    chimneys: chimney ? [{ minX: x - 1, maxX: x + 1, minZ: -81, maxZ: -77, base: 10, top: 12.5 }] : [],
  });
  const ROW = cityWith([0, 20, 40, 60, 80, 100].map((x) => homeAt(x)));
  // One fresh press from x, then wait `seconds` (by default until it has landed
  // and the rooftop rest is over). From 30 m a rooftop landing comes after
  // 3.67 s; from 20 m the street is reached after the same 3.67 s (paper values
  // in presents.test.ts), so landings in a row of shots are 6.5 s apart.
  const shoot = (c: Cannon, x: number, city = ROW, seconds = 6.5, y = 30) =>
    play(ticks(seconds), { from: c, sleigh: at({ x, y, z: 0 }), city });
  const idle = (c: Cannon, seconds: number) => play(ticks(seconds), { from: c, fireTicks: 0, city: ROW });
  // Shots from x (from 30 m), or [x, y].
  function shots(xs: (number | [number, number])[], city = ROW) {
    let c = newCannon();
    const events: Scored[] = [];
    const lost: number[] = [];
    for (const shot of xs) {
      const [x, y] = typeof shot === 'number' ? [shot, 30] : shot;
      const r = shoot(c, x, city, 6.5, y);
      c = r.c;
      events.push(...r.events);
      lost.push(r.lost);
    }
    return { c, events, lost };
  }

  it('deliveries in a row: ×1, ×2, ×3, ×4, ×5, then ×5 stays', () => {
    const { c, events } = shots([0, 20, 40, 60, 80, 100]);
    expect(events.map((e) => [e.outcome, e.multiplier, e.points])).toEqual([
      ['rooftop', 1, 10], ['rooftop', 2, 20], ['rooftop', 3, 30], ['rooftop', 4, 40], ['rooftop', 5, 50], ['rooftop', 5, 50],
    ]);
    expect(c.score).toBe(200);
    expect(c.streak).toBe(5); // counts up to 5
  });
  it('a chimney in a streak: 25 × the multiplier', () => {
    const city = cityWith([homeAt(0), homeAt(20), homeAt(40, true)]);
    const { c, events } = shots([0, 20, 40], city);
    expect(events.map((e) => [e.outcome, e.points])).toEqual([['rooftop', 10], ['rooftop', 20], ['chimney', 75]]);
    expect(c.score).toBe(105);
  });
  it('a miss breaks it: −1 as usual, and the next delivery is ×1 again', () => {
    const { c, events, lost } = shots([0, 20, [-40, 20], 40]); // the street, 6.5 s after the last delivery
    expect(events.map((e) => [e.outcome, e.multiplier, e.points])).toEqual([
      ['rooftop', 1, 10], ['rooftop', 2, 20], ['miss', 1, -1], ['rooftop', 1, 10],
    ]);
    expect(lost).toEqual([0, 0, 2, 0]);
    expect(c.score).toBe(39);
  });
  it('an autofire miss breaks it too, and is still −3', () => {
    const two = shots([0, 20]).c;
    const { c, events, lost } = play(ticks(9), { from: two, sleigh: at({ x: -40, y: 20, z: 0 }), fireTicks: 31, city: ROW });
    expect(events.map((e) => [e.outcome, e.autofire, e.points])).toEqual([['miss', false, -1], ['miss', true, -3]]);
    expect(lost).toBe(2);
    expect(c.streak).toBe(0);
  });
  it('"again" neither adds to it nor breaks it', () => {
    // Fired at 0, 4 and 6 s: lands at 3.67 (new), 7.67 (again), 9.67 s (new: 6 s after the first).
    const a = shoot(newCannon(), 0, ROW, 4);
    const b = shoot(a.c, 0, ROW, 2);
    const c = shoot(b.c, 20);
    expect([...a.events, ...b.events, ...c.events].map((e) => [e.outcome, e.points])).toEqual([['rooftop', 10], ['again', 0], ['rooftop', 20]]);
    expect(c.c.streak).toBe(2);
  });
  it('a crash breaks it, once: lostStreak on that step only; the next delivery is ×1', () => {
    const two = shots([0, 20]).c;
    const crashed = at({ y: 30, crashed: true, stunLeft: 1 });
    const first = stepPresents(two, crashed, false, TICK, ROW);
    expect([first.streak, first.lostStreak]).toEqual([0, 2]);
    const second = stepPresents(first, crashed, false, TICK, ROW);
    expect([second.streak, second.lostStreak]).toEqual([0, 0]);
    const { events } = shoot(second, 40);
    expect(events.map((e) => [e.outcome, e.multiplier, e.points])).toEqual([['rooftop', 1, 10]]);
  });

  it('wears down one step after 8 s without a new delivery, then every 8 s; never "lost"', () => {
    let c: Cannon = { ...newCannon(), streak: 3 };
    const seen = new Map<number, number>();
    for (let i = 1; i <= ticks(30); i++) {
      c = stepPresents(c, LEVEL, false, TICK, EMPTY);
      expect(c.lostStreak, `tick ${i}`).toBe(0);
      seen.set(i, c.streak);
    }
    expect([479, 480, 959, 960, 1439, 1440, 1800].map((i) => seen.get(i))).toEqual([3, 2, 2, 1, 1, 0, 0]);
  });
  it('a new delivery restarts the 8 s: 7.5 s later it is ×4, 8.5 s later only ×3', () => {
    const three = shots([0, 20, 40]).c; // last landing 2.83 s before the end
    const soon = shoot(idle(three, 1).c, 60); // lands 2.83 + 1 + 3.67 = 7.5 s after the last
    expect(soon.events.map((e) => [e.multiplier, e.points])).toEqual([[4, 40]]);
    const late = shoot(idle(three, 2).c, 60); // 8.5 s: worn to 2 first
    expect(late.events.map((e) => [e.multiplier, e.points])).toEqual([[3, 30]]);
  });
  it('"again" does not restart the 8 s', () => {
    // Fired at 0, 4 and 9 s: lands at 3.67 (new), 7.67 (again), 12.67 s (new,
    // 9 s after the first: the streak of 1 wore off at 11.67 s, so ×1).
    const a = shoot(newCannon(), 0, ROW, 4);
    const b = shoot(a.c, 0, ROW, 5);
    const c = shoot(b.c, 20);
    expect(c.events.map((e) => [e.outcome, e.multiplier, e.points])).toEqual([['rooftop', 1, 10]]);
  });
});
