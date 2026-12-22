// Karjupukki (Day 16): the boss, a rival Yule figure on a boar-drawn sleigh
// (a nod to Pratchett's Hogfather). You don't shoot him down: you win him over
// with presents. Spec, as agreed with the user (round 2, after playing it):
// - He comes after some serious play: a run counts its deliveries in a row
//   (`row`: new homes, one after another; a miss, a crash or the streak
//   wearing out to nothing starts it over; a present on a home that already
//   has one neither counts nor breaks it), and every fifth one in a row is a
//   ×5 streak (`fives`): 15 in a row are three, 20 four, the same as with
//   breaks in between, so a long row isn't worth less. With 3 ×5 streaks
//   behind you and at least 3 minutes flown, the next one announces him (news
//   "coming"), and he arrives 5 s later (news "here"), so the player has time
//   to get ready. A new run has none, nothing in a row, no ×5 streaks and
//   hasn't won him over.
// - Where: 70 m ahead of the sleigh along its heading at that moment. He flies
//   a course of his own, not chasing the sleigh: straight on at 24 m/s (cruise
//   speed) along that heading, weaving 8 m to either side (a sine, every 6 s,
//   starting at 0 and swinging to his right first); buildings don't stop him.
// - His height: 10 m below the sleigh, so climbing away doesn't get out of his
//   reach, but never under 62 m above the ground (over every rooftop) nor
//   over 78 m (under the 80 m ceiling); he arrives there at once, then climbs
//   or sinks toward it at most 8 m/s.
// - A present that comes within 4 m of his sleigh is a gift: gone, counted,
//   not a landing (no points, no miss), news "gift". Five gifts within 60 s
//   win him over: +2000 points, a full tank and a warm engine, he leaves
//   (news "won"), and the run remembers it (the end screen says so). Then he
//   never comes back that run.
// - After 60 s without five he flies off (news "lost"), nothing else changes,
//   and he's back 90 s later (announced again, 5 s to get ready), until he's
//   won over.
// - His coal: every 2 s from his arrival he throws a lump of coal from his
//   sleigh at 30 m/s in a straight line, aimed where the sleigh will be when
//   it gets there (if it flies on as it is), give or take up to 4 m: not a
//   sure hit. A lump within 2 m of the sleigh hits: a crash (stunned 1.5 s,
//   leaking fuel as in any crash), the lump is gone, news "hit". A lump that
//   misses is gone after 4 s, or when it hits the ground or a building.
// - Round 3, per level (the level's rules, tests/unit/levels.test.ts; stepRun
//   takes them, easy's by default): he takes them when he's announced and
//   keeps them when he comes back: the gifts it takes to win him over (easy
//   5, hard 7, old school 9) and how far off his coal can be (4, 4 and 3 m).
//   The 5 gifts and 4 m above are easy's.
// - Round 4, he coals your homes (an incentive to win him over sooner):
//   - he steers toward the nearest home with your present within 300 m of
//     him, turning at most 0.6 rad/s, still weaving; none in reach: straight
//     on. Your homes are mostly behind you, so he tends to fly back along
//     your trail;
//   - passing over one (within 10 m across the ground) he coals it, at most
//     one every 2 s: its present is gone (no longer delivered), the home is
//     coaled (`coaled`, drawn sooty), and you lose what it scored (the run
//     remembers each home's points, `homePoints`); the run says so for that
//     step (`coaling`);
//   - reclaim one by delivering to it again: a new delivery as any other
//     (points, row, streak), no longer coaled.
// - Round 5, his team is solid (the user: you could fly through him): his
//   sleigh and the four boars ahead of it are one box, `body(boss)`, from 4 m
//   behind him to 20 m ahead, 6 m wide, from 2.5 m under him to 2 m over,
//   turned the way he's moving (`facing`: his course and his weave). The
//   sleigh meets it by the same rules as a building: a glancing touch bounces
//   off, a steep one is a crash. Presents aren't stopped by it (they're gifts).
// - Round 6, winning him over ends the run (the user: otherwise you can put
//   it off as long as you like; a high score needs a strategy): +2000 and 10
//   points per unit of fuel left (as the HUD rounds it up, `winBonus`), then
//   the run is over, won (`bossWon`): the end screen says so, with confetti.
//   (The old full tank and warm engine are gone: nothing to fly on for.)
// - The run keeps a record (`record`): new deliveries, misses, presents
//   landing again, and crashes (any: walls, his coal, him). A won run with no
//   crash at all, at least 20 deliveries and at least 95% of its landed
//   presents delivered (misses and agains count against it) is near-perfect:
//   the end screen adds the Korvatunturi line (tests/unit/hud.test.ts).
// - Easy's help (the same headlight helper): giftInSight(sleigh, boss, city)
//   says whether a present fired now would reach him: the same rules as a
//   real present and his course run ahead together; exact while the sleigh
//   holds its height (his follows it) and no home changes on the way.
import { describe, expect, it } from 'vitest';
import { body, giftInSight, summon, winBonus, type Boss, type Coal } from '../../src/sim/boss';
import { buildingContact } from '../../src/sim/collide';
import type { Building } from '../../src/sim/city';
import { NO_CONTROLS, velocity, type Controls } from '../../src/sim/flight';
import { rulesFor } from '../../src/sim/levels';
import { homeKey, newCannon, type Present } from '../../src/sim/presents';
import { newRun, stepRun, type Run } from '../../src/sim/run';
import { EMPTY, cityWith, near } from './helpers';

const TICK = 1 / 60;
const FIRE: Controls = { ...NO_CONTROLS, fire: true };
const run = (r: Run, ticks: number, controls = NO_CONTROLS, city = EMPTY): Run[] => {
  const steps: Run[] = [];
  for (let i = 0; i < ticks; i++) steps.push((r = stepRun(r, controls, TICK, city)));
  return steps;
};
// Fly on straight, boosting whenever the engine gets cold, so a long wait doesn't end the run.
const runWarm = (r: Run, ticks: number, boss?: Parameters<typeof stepRun>[5]): Run[] => {
  const steps: Run[] = [];
  for (let i = 0; i < ticks; i++) steps.push((r = stepRun(r, { ...NO_CONTROLS, boost: r.sleigh.heat < 0.6 }, TICK, EMPTY, undefined, boss)));
  return steps;
};

describe('Karjupukki comes', () => {
  // Fired level from the spawn, a present lands on this home's rooftop (as in run.test.ts).
  const HOME: Building = { minX: -6, maxX: 6, minZ: -86, maxZ: -74, height: 10, shade: 0, kind: 'house', chimneys: [] };
  const WITH_HOME = cityWith([HOME]);
  // Fire once, then fly on until the present has landed: every step's run.
  const deliver = (from: Run): Run[] => {
    const fired = stepRun(from, FIRE, TICK, WITH_HOME);
    return [fired, ...run(fired, 5 * 60, NO_CONTROLS, WITH_HOME)];
  };
  // `row` deliveries in a row so far (the streak with them), about to deliver one more.
  const inRow = (row: number, over: Partial<Run> = {}): Run => ({ ...newRun(), cannon: { ...newCannon(), streak: Math.min(row, 5) }, row, ...over });

  it('a new run: none, nothing in a row, no ×5 streaks yet, not won over', () => {
    const r = newRun();
    expect([r.boss, r.row, r.fives, r.bossWon, r.bossNews]).toEqual([null, 0, 0, false, null]);
  });
  it('every fifth delivery in a row is a ×5 streak: the 5th, the 10th, the 15th…', () => {
    for (const [row, fives] of [[4, 1], [9, 1], [14, 1], [7, 0], [5, 0]] as const) {
      const after = deliver(inRow(row, { fives: 2 })).at(-1)!;
      expect(after.row, `${row} + 1 in a row`).toBe(row + 1);
      expect(after.fives - 2, `delivery number ${row + 1}`).toBe(fives);
    }
  });
  it('a miss starts the row over; a present on a home that already has one neither counts nor breaks it', () => {
    const onStreet = run(stepRun(inRow(7), FIRE, TICK, EMPTY), 8 * 60).at(-1)!; // nothing to land on but the street
    expect(onStreet.cannon.streak, 'precondition: it missed').toBe(0);
    expect(onStreet.row).toBe(0);
    const steps = deliver({ ...inRow(7), cannon: { ...inRow(7).cannon, delivered: [homeKey(HOME)] } });
    expect(steps.some((r) => r.cannon.scored.some((x) => x.outcome === 'again')), 'precondition: it landed again').toBe(true);
    expect(steps.at(-1)!.row).toBe(7);
    expect(steps.at(-1)!.cannon.streak).toBe(5);
  });
  it('a crash starts the row over (it breaks the streak)', () => {
    const r = inRow(7);
    const crashing = { ...r, sleigh: { ...r.sleigh, y: 1.6, pitch: -0.7, aimPitch: -0.7, speed: 40 } }; // nose down at the street
    const steps = run(crashing, 60);
    expect(steps.some((s) => s.sleigh.crashed), 'precondition: it crashed').toBe(true);
    expect(steps.at(-1)!.row).toBe(0);
  });
  it('with 3 ×5 streaks behind and 3 minutes flown, the next one announces him: here in 5 s', () => {
    const steps = deliver(inRow(19, { fives: 3, time: 200 }));
    const i = steps.findIndex((r) => r.row === 20);
    expect(i, 'precondition: the 20th in a row').toBeGreaterThan(0);
    expect(steps[i - 1]!.boss).toBe(null);
    expect(steps[i]!.bossNews).toBe('coming');
    near(steps[i]!.boss!.arrivesIn, 5, TICK, 'arrives in');
    expect(steps[i + 1]!.bossNews, 'the news is for that step only').toBe(null);
  });
  it('not on the third ×5 streak, nor before 3 minutes, nor once he\'s won over', () => {
    expect(deliver(inRow(14, { fives: 2, time: 200 })).every((r) => r.boss === null), 'the third').toBe(true);
    expect(deliver(inRow(19, { fives: 3, time: 170 })).every((r) => r.boss === null), 'at 2:50').toBe(true);
    expect(deliver(inRow(29, { fives: 5, time: 400, bossWon: true })).every((r) => r.boss === null), 'won over').toBe(true);
  });
  it('5 s later he is here: 70 m ahead along the sleigh\'s heading, 62 m up', () => {
    const steps = run({ ...newRun(), boss: summon() }, 6 * 60);
    const i = steps.findIndex((r) => r.bossNews === 'here');
    near(steps[i]!.time, 5, TICK, 'arrival');
    const { boss, sleigh } = steps[i]!;
    near(boss!.x, sleigh.x, 1e-6, 'x');
    near(boss!.z, sleigh.z - 70, 1e-6, 'z: north of it, the way it flies');
    near(boss!.y, 62, 1e-6, 'y');
    expect(steps.filter((r) => r.bossNews === 'here')).toHaveLength(1);
  });
});

// He has just arrived, ahead of a sleigh flying north from the spawn.
function arrived(over: Partial<Run> = {}, city = EMPTY): Run {
  let r: Run = { ...newRun(), boss: summon(), ...over };
  while (r.bossNews !== 'here') r = stepRun(r, NO_CONTROLS, TICK, city);
  return r;
}
const present = (p: Partial<Present>): Present => ({ id: 1, x: 0, y: 0, z: 0, vx: 0, vy: -4, vz: 0, age: 2, landed: false, restLeft: 0, autofire: false, ...p });
const withPresent = (r: Run, p: Present): Run => ({ ...r, cannon: { ...r.cannon, presents: [p], nextId: 2 } });
const with_ = (r: Run, boss: Partial<Boss>): Run => ({ ...r, boss: { ...r.boss!, ...boss } });
const NO_COAL = { nextCoal: 999 };

describe('his flight', () => {
  it('his own course: on at 24 m/s, weaving 8 m to either side every 6 s; buildings don\'t stop him', () => {
    const start = arrived();
    const { x: x0, z: z0 } = start.boss!;
    const OFFICE: Building = { minX: -20, maxX: 20, minZ: z0 - 120, maxZ: z0 - 60, height: 60, shade: 0, kind: 'office' };
    let biggest = 0;
    for (const r of run(with_(start, NO_COAL), 12 * 60, NO_CONTROLS, cityWith([OFFICE]))) {
      const t = r.boss!.age;
      near(z0 - r.boss!.z, 24 * t, 1e-6, `along, ${t.toFixed(2)} s`);
      near(r.boss!.x - x0, 8 * Math.sin((2 * Math.PI * t) / 6), 1e-6, `sideways (east, his right, first), ${t.toFixed(2)} s`);
      near(r.boss!.y, 62, 1e-6, 'height: the sleigh is low, so his lowest');
      biggest = Math.max(biggest, Math.abs(r.boss!.x - x0));
    }
    near(biggest, 8, 0.01, 'weave');
  });
  it('the sleigh turning doesn\'t turn him: his course is his own', () => {
    const r = with_(arrived(), NO_COAL);
    const straight = run(r, 120).at(-1)!.boss!;
    const turned = run(r, 120, { ...NO_CONTROLS, left: true }).at(-1)!.boss!;
    expect([turned.x, turned.z]).toEqual([straight.x, straight.z]);
  });
  it('he rises with the sleigh, 10 m below it, at most 8 m/s, up to 78 m', () => {
    const r = with_(arrived(), NO_COAL);
    const high = { ...r, sleigh: { ...r.sleigh, y: 80 } }; // at the ceiling
    const steps = run(high, 2 * 60);
    let y = r.boss!.y;
    for (const s of steps) {
      expect(s.boss!.y - y, 'at most 8 m/s').toBeLessThanOrEqual(8 * TICK + 1e-9);
      y = s.boss!.y;
    }
    near(steps.at(-1)!.boss!.y, 70, 1e-6, '10 m below the sleigh at 80');
    near(steps[59]!.boss!.y, 70, 1e-6, 'there in a second (8 m at 8 m/s)');
    near(steps[29]!.boss!.y, 66, 1e-6, 'halfway after half a second');
    const top = run({ ...with_(r, { y: 78 }), sleigh: { ...r.sleigh, y: 80 } }, 1).at(-1)!.boss!;
    expect(top.y, 'never over 78 m').toBeLessThanOrEqual(78 + 1e-9);
  });
});

describe('gifts', () => {
  it('a present within 4 m of his sleigh is a gift: gone, counted, not a landing', () => {
    const r = arrived();
    const b = r.boss!;
    const next = stepRun(withPresent(r, present({ x: b.x, y: b.y + 3, z: b.z - 1 })), NO_CONTROLS, TICK, EMPTY);
    expect(next.boss!.gifts).toBe(1);
    expect(next.bossNews).toBe('gift');
    expect(next.cannon.presents).toEqual([]);
    expect(next.cannon.scored).toEqual([]);
    expect(next.cannon.score).toBe(0);
  });
  it('one further than 4 m flies on', () => {
    const r = arrived();
    const b = r.boss!;
    const next = stepRun(withPresent(r, present({ x: b.x, y: b.y + 6, z: b.z - 20 })), NO_CONTROLS, TICK, EMPTY);
    expect(next.boss!.gifts).toBe(0);
    expect(next.cannon.presents).toHaveLength(1);
  });
  it('the fifth wins him over and ends the run: +2000 and 10 points per fuel left; nothing moves after', () => {
    const r = arrived();
    const b = r.boss!;
    const before = { ...with_(r, { gifts: 4 }), sleigh: { ...r.sleigh, fuel: 19.2, heat: 0.3 }, cannon: { ...r.cannon, score: 130 } };
    const next = stepRun(withPresent(before, present({ x: b.x, y: b.y + 3, z: b.z - 1 })), NO_CONTROLS, TICK, EMPTY);
    expect(next.bossNews).toBe('won');
    expect(next.boss).toBe(null);
    expect(next.bossWon).toBe(true);
    expect(next.over, 'the run is over: won').toBe(true);
    expect(next.cannon.score, '130 + 2000 + 10 × 20 (the HUD shows FUEL 20)').toBe(2330);
    expect(winBonus(19.2)).toBe(2200);
    expect(winBonus(0)).toBe(2000);
    expect(stepRun(next, NO_CONTROLS, TICK, EMPTY), 'nothing moves').toEqual(next);
  });
  it('60 s without five: he flies off, nothing else changes; 90 s later he\'s announced again', () => {
    const r = arrived();
    const steps = runWarm(with_(r, { gifts: 3 }), 160 * 60);
    const off = steps.findIndex((s) => s.boss === null);
    near(steps[off]!.time - r.time, 60, TICK, 'he stays 60 s');
    expect(steps[off]!.bossNews).toBe('lost');
    expect(steps[off]!.bossWon).toBe(false);
    expect(steps[off]!.cannon.score).toBe(0);
    const back = steps.findIndex((s) => s.bossNews === 'coming');
    near(steps[back]!.time - steps[off]!.time, 90, TICK, 'back 90 s later');
    expect(steps[back]!.boss!.gifts, 'starting over').toBe(0);
    const here = steps.findIndex((s, i) => i > back && s.bossNews === 'here');
    near(steps[here]!.time - steps[back]!.time, 5, TICK, '5 s to get ready');
  });
});

describe('his coal', () => {
  // Where a lump thrown from `from` at 30 m/s meets a sleigh at `s` flying on
  // with velocity v: the first t ≥ 0 with |s + v·t − from| = 30·t.
  function meeting(from: { x: number; y: number; z: number }, s: { x: number; y: number; z: number }, v: { x: number; y: number; z: number }) {
    const d = { x: s.x - from.x, y: s.y - from.y, z: s.z - from.z };
    const a = v.x ** 2 + v.y ** 2 + v.z ** 2 - 900;
    const b = 2 * (d.x * v.x + d.y * v.y + d.z * v.z);
    const c = d.x ** 2 + d.y ** 2 + d.z ** 2;
    const t = (-b - Math.sqrt(b * b - 4 * a * c)) / (2 * a);
    return { t, at: { x: s.x + v.x * t, y: s.y + v.y * t, z: s.z + v.z * t } };
  }
  const throwsIn = (r: Run, steps: Run[]) =>
    steps.map((s, i) => ({ s, before: i === 0 ? r : steps[i - 1]! })).filter(({ s, before }) => s.boss!.coal.some((c) => c.age === 0) && before.boss);

  it('every 2 s from his arrival, from his sleigh, at 30 m/s in a straight line', () => {
    const r = arrived();
    const steps = run(r, Math.round(4.5 * 60));
    const throws = throwsIn(r, steps);
    expect(throws.map(({ s }) => +(s.time - r.time).toFixed(2))).toEqual([2, 4]);
    for (const { s, before } of throws) {
      const lump = s.boss!.coal.find((c) => c.age === 0)!;
      expect(Math.hypot(lump.vx, lump.vy, lump.vz)).toBeCloseTo(30, 6);
      expect(Math.hypot(lump.x - before.boss!.x, lump.y - before.boss!.y, lump.z - before.boss!.z), 'from his sleigh').toBeLessThan(2);
    }
    const i = steps.indexOf(throws[0]!.s);
    const lump = steps[i]!.boss!.coal.find((c) => c.age === 0)!;
    const later = steps[i + 6]!.boss!.coal.find((c) => Math.abs(c.age - 6 * TICK) < 1e-9)!;
    near(later.x, lump.x + lump.vx * 6 * TICK, 1e-6, 'straight on: x');
    near(later.y, lump.y + lump.vy * 6 * TICK, 1e-6, 'y (no gravity)');
  });
  it('aimed where the sleigh will be when it gets there, give or take up to 4 m, not the same each time', () => {
    const r = arrived();
    const misses: number[] = [];
    for (const { s } of throwsIn(r, run(r, 40 * 60))) {
      const lump = s.boss!.coal.find((c) => c.age === 0)!;
      const { t, at } = meeting(lump, s.sleigh, velocity(s.sleigh));
      misses.push(Math.hypot(lump.x + lump.vx * t - at.x, lump.y + lump.vy * t - at.y, lump.z + lump.vz * t - at.z));
    }
    expect(misses.length, 'precondition: he threw').toBeGreaterThanOrEqual(15);
    for (const m of misses) expect(m).toBeLessThanOrEqual(4 + 1e-6);
    expect(Math.max(...misses) - Math.min(...misses), 'a spread').toBeGreaterThan(1);
  });
  it('flying on as you are: some lumps hit, some miss', () => {
    const r = arrived();
    let hits = 0;
    let thrown = 0;
    for (const s of run(r, 40 * 60)) {
      if (s.bossNews === 'hit') hits++;
      if (s.boss?.coal.some((c) => c.age === 0)) thrown++;
    }
    expect(hits).toBeGreaterThan(0);
    expect(hits).toBeLessThan(thrown);
  });
  it('a lump within 2 m of the sleigh hits: a crash (1.5 s stun, leaking fuel), the lump gone', () => {
    const r = arrived();
    const s = r.sleigh;
    const lump: Coal = { x: s.x, y: s.y + 2.2, z: s.z, vx: 0, vy: -30, vz: 0, age: 1 };
    const hit = stepRun(with_(r, { coal: [lump] }), NO_CONTROLS, TICK, EMPTY);
    expect(hit.bossNews).toBe('hit');
    expect(hit.sleigh.crashed).toBe(true);
    near(hit.sleigh.stunLeft, 1.5, TICK, 'stun');
    expect(hit.boss!.coal).toEqual([]);
    const after = run(with_(hit, NO_COAL), 60).at(-1)!;
    expect(after.sleigh.fuel, 'it leaks').toBeLessThan(hit.sleigh.fuel);
  });
  it('one that misses: gone after 4 s, or on the ground or a building', () => {
    const r = with_(arrived(), NO_COAL);
    const away: Coal = { x: 0, y: 70, z: -2000, vx: 0, vy: 0, vz: -30, age: 3.9 };
    expect(stepRun(with_(r, { coal: [away] }), NO_CONTROLS, TICK, EMPTY).boss!.coal).toHaveLength(1);
    expect(run(with_(r, { coal: [away] }), 7).at(-1)!.boss!.coal).toEqual([]);
    const down: Coal = { x: 0, y: 0.2, z: -2000, vx: 0, vy: -30, vz: 0, age: 0 };
    expect(stepRun(with_(r, { coal: [down] }), NO_CONTROLS, TICK, EMPTY).boss!.coal).toEqual([]);
    const WALL: Building = { minX: -10, maxX: 10, minZ: -2010, maxZ: -2001, height: 40, shade: 0 };
    const atWall: Coal = { x: 0, y: 20, z: -2000.6, vx: 0, vy: 0, vz: -30, age: 0 };
    expect(stepRun(with_(r, { coal: [atWall] }), NO_CONTROLS, TICK, cityWith([WALL])).boss!.coal).toEqual([]);
  });
});

describe('per level', () => {
  const HOME: Building = { minX: -6, maxX: 6, minZ: -86, maxZ: -74, height: 10, shade: 0, kind: 'house', chimneys: [] };
  const WITH_HOME = cityWith([HOME]);
  const twentieth = (level: 'easy' | 'hard' | 'oldschool') => {
    let r: Run = { ...newRun(), cannon: { ...newCannon(), streak: 5 }, row: 19, fives: 3, time: 200 };
    r = stepRun(r, FIRE, TICK, WITH_HOME, undefined, rulesFor(level).boss);
    for (let i = 0; i < 5 * 60 && !r.boss; i++) r = stepRun(r, NO_CONTROLS, TICK, WITH_HOME, undefined, rulesFor(level).boss);
    return r.boss!;
  };
  it('announced, he takes the level\'s: easy 5 gifts and 4 m, hard 7 and 4 m, old school 9 and 3 m', () => {
    expect([twentieth('easy').needs, twentieth('easy').spread]).toEqual([5, 4]);
    expect([twentieth('hard').needs, twentieth('hard').spread]).toEqual([7, 4]);
    expect([twentieth('oldschool').needs, twentieth('oldschool').spread]).toEqual([9, 3]);
    expect(summon().needs, 'easy\'s by default').toBe(5);
  });
  it('on hard the 5th gift isn\'t enough; the 7th wins him over', () => {
    const r = arrived({ boss: summon(rulesFor('hard').boss) });
    const b = r.boss!;
    const gift = (gifts: number) => stepRun(withPresent(with_(r, { gifts }), present({ x: b.x, y: b.y + 3, z: b.z - 1 })), NO_CONTROLS, TICK, EMPTY);
    expect(gift(4).bossNews).toBe('gift');
    expect(gift(4).boss!.gifts).toBe(5);
    expect(gift(6).bossNews).toBe('won');
  });
  it('coming back, the level\'s again', () => {
    const r = arrived({ boss: summon(rulesFor('oldschool').boss) });
    const steps = runWarm(with_(r, { age: 60 - TICK / 2, ...NO_COAL }), 96 * 60, rulesFor('oldschool').boss); // flies off now, back 90 s later
    const back = steps.find((x) => x.bossNews === 'coming')!;
    expect([back.boss!.needs, back.boss!.spread]).toEqual([9, 3]);
  });
  it('old school\'s coal: off by up to 3 m', () => {
    const r = arrived({ boss: summon(rulesFor('oldschool').boss) });
    const misses: number[] = [];
    for (const s of run(r, 40 * 60)) {
      const lump = s.boss?.coal.find((c) => c.age === 0);
      if (!lump) continue;
      const v = velocity(s.sleigh);
      const d = { x: s.sleigh.x - lump.x, y: s.sleigh.y - lump.y, z: s.sleigh.z - lump.z };
      const a = v.x ** 2 + v.y ** 2 + v.z ** 2 - 900;
      const bb = 2 * (d.x * v.x + d.y * v.y + d.z * v.z);
      const t = (-bb - Math.sqrt(bb * bb - 4 * a * (d.x ** 2 + d.y ** 2 + d.z ** 2))) / (2 * a);
      const at = { x: s.sleigh.x + v.x * t, y: s.sleigh.y + v.y * t, z: s.sleigh.z + v.z * t };
      misses.push(Math.hypot(lump.x + lump.vx * t - at.x, lump.y + lump.vy * t - at.y, lump.z + lump.vz * t - at.z));
    }
    expect(misses.length, 'precondition: he threw').toBeGreaterThanOrEqual(15);
    for (const m of misses) expect(m).toBeLessThanOrEqual(3 + 1e-6);
    expect(Math.max(...misses), 'a spread still').toBeGreaterThan(1);
  });
});

describe('he coals your homes', () => {
  // A home with your present, 10 × 10 m, centred at (x, z), as the cannon names it.
  const homeAt = (x: number, z: number) => homeKey({ minX: x - 5, maxX: x + 5, minZ: z - 5, maxZ: z + 5, height: 10, shade: 0, kind: 'house' });
  const withHomes = (r: Run, homes: string[], points = 10): Run => ({
    ...r, cannon: { ...r.cannon, delivered: homes, score: 200 }, homePoints: Object.fromEntries(homes.map((h) => [h, points])),
  });

  it('he steers toward the nearest home with your present within 300 m, at most 0.6 rad/s', () => {
    const r = with_(arrived(), NO_COAL);
    const b = r.boss!;
    const steps = run(withHomes(r, [homeAt(b.x + 100, b.z), homeAt(b.x - 200, b.z)]), 3 * 60);
    let h = b.course.heading;
    for (const s of steps) {
      const turn = Math.atan2(Math.sin(s.boss!.course.heading - h), Math.cos(s.boss!.course.heading - h));
      expect(Math.abs(turn), 'at most 0.6 rad/s').toBeLessThanOrEqual(0.6 * TICK + 1e-9);
      h = s.boss!.course.heading;
    }
    expect(steps[59]!.boss!.course.heading, 'toward the nearer one, east: to his right').toBeLessThan(-0.5);
  });
  it('none within 300 m: straight on', () => {
    const r = with_(arrived(), NO_COAL);
    const b = r.boss!;
    const steps = run(withHomes(r, [homeAt(b.x + 400, b.z)]), 5 * 60);
    expect(steps.every((s) => s.boss!.course.heading === b.course.heading)).toBe(true);
  });
  it('a home behind him: he turns back and coals it', () => {
    const r = with_(arrived(), NO_COAL);
    const b = r.boss!;
    const home = homeAt(b.x, b.z + 150);
    const steps = run(withHomes(r, [home]), 20 * 60);
    expect(steps.some((s) => s.coaling?.home === home)).toBe(true);
  });
  it('passing over one, he coals it: its present gone, the home coaled, you lose what it scored', () => {
    const r = with_(arrived(), NO_COAL);
    const b = r.boss!;
    const home = homeAt(b.x, b.z - 0.4); // right under where he'll be next
    const next = stepRun(withHomes(r, [home], 50), NO_CONTROLS, TICK, EMPTY);
    expect(next.coaling).toEqual({ home, points: 50 });
    expect(next.cannon.delivered).toEqual([]);
    expect(next.coaled).toEqual([home]);
    expect(next.cannon.score).toBe(150);
    expect(next.homePoints).not.toHaveProperty(home);
    expect(stepRun(next, NO_CONTROLS, TICK, EMPTY).coaling, 'the news is for that step only').toBe(null);
  });
  it('at most one every 2 s', () => {
    const r = with_(arrived(), NO_COAL);
    const b = r.boss!;
    const homes = Array.from({ length: 40 }, (_, k) => homeAt(b.x, b.z - 0.4 - 6 * k)); // all along his way
    const steps = run(withHomes(r, homes), 10 * 60);
    const times = steps.filter((s) => s.coaling).map((s) => s.time);
    expect(times.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeGreaterThanOrEqual(2 - 1e-6);
  });
});

describe('what each home scored, and reclaiming a coaled one', () => {
  const HOME: Building = { minX: -6, maxX: 6, minZ: -86, maxZ: -74, height: 10, shade: 0, kind: 'house', chimneys: [] };
  const WITH_HOME = cityWith([HOME]);
  const deliver = (from: Run): Run => run(stepRun(from, FIRE, TICK, WITH_HOME), 5 * 60, NO_CONTROLS, WITH_HOME).at(-1)!;
  const landed = (r: Run) => r.cannon.score; // the run starts at 0: what the delivery scored

  it('the run remembers what each home scored (its points, streak and all)', () => {
    const r = deliver({ ...newRun(), cannon: { ...newCannon(), streak: 2 } });
    expect(r.homePoints[homeKey(HOME)]).toBe(landed(r));
    expect(landed(r), 'precondition: ×3').toBeGreaterThanOrEqual(30);
  });
  it('delivering to a coaled home again reclaims it: a new delivery, no longer coaled', () => {
    const key = homeKey(HOME);
    const r = deliver({ ...newRun(), coaled: [key], row: 2, cannon: { ...newCannon(), streak: 2 } });
    expect(r.cannon.delivered).toEqual([key]);
    expect(r.coaled).toEqual([]);
    expect(r.row).toBe(3);
    expect(r.homePoints[key]).toBe(landed(r));
  });
  it('a new run: nothing scored, nothing coaled', () => {
    const r = newRun();
    expect([r.homePoints, r.coaled, r.coaling]).toEqual([{}, [], null]);
  });
});

describe('his team is solid', () => {
  // A point `ahead` along the way he faces, `side` to his right, `up` above him.
  const from = (b: Boss, ahead: number, side: number, up: number) => ({
    x: b.x - Math.sin(b.facing) * ahead + Math.cos(b.facing) * side,
    y: b.y + up,
    z: b.z - Math.cos(b.facing) * ahead - Math.sin(b.facing) * side,
  });
  const inside = (b: Boss, ahead: number, side: number, up: number) => buildingContact(from(b, ahead, side, up), 0.01, body(b)!) !== undefined;

  it('he faces the way he moves: his course and his weave', () => {
    const steps = run(with_(arrived(), NO_COAL), 3 * 60);
    for (let i = 1; i < steps.length; i++) {
      const [a, b] = [steps[i - 1]!.boss!, steps[i]!.boss!];
      near(b.facing, Math.atan2(-(b.x - a.x), -(b.z - a.z)), 1e-6, `facing, step ${i}`);
    }
    expect(Math.abs(steps[0]!.boss!.facing - steps[0]!.boss!.course.heading), 'the weave turns him').toBeGreaterThan(0.2);
  });
  it('his body: from 4 m behind him to 20 m ahead, 6 m wide, 2.5 m under to 2 m over him', () => {
    const b = run(with_(arrived(), NO_COAL), 30).at(-1)!.boss!;
    expect(inside(b, 0, 0, 0), 'his sleigh').toBe(true);
    expect(inside(b, 19.5, 0, 0), 'the front boars').toBe(true);
    expect(inside(b, 20.5, 0, 0)).toBe(false);
    expect(inside(b, -3.5, 0, 0), 'the back of his sleigh').toBe(true);
    expect(inside(b, -4.5, 0, 0)).toBe(false);
    for (const side of [2.5, -2.5]) expect(inside(b, 8, side, 0), `side ${side}`).toBe(true);
    for (const side of [3.5, -3.5]) expect(inside(b, 8, side, 0), `side ${side}`).toBe(false);
    expect([inside(b, 0, 0, 1.8), inside(b, 0, 0, 2.3), inside(b, 0, 0, -2.3), inside(b, 0, 0, -2.8)]).toEqual([true, false, true, false]);
    expect(body(summon()), 'not here yet: nothing').toBe(null);
  });
  it('flying into his back: a crash, and never through him', () => {
    const r = with_(arrived(), NO_COAL);
    const b = r.boss!;
    const p = from(b, -8, 0, 0); // 4 m behind his back, at his height, closing at 16 m/s
    const steps = run({ ...r, sleigh: { ...r.sleigh, ...p, heading: b.facing, aimHeading: b.facing, speed: 40 } }, 60);
    expect(steps.some((s) => s.sleigh.crashed)).toBe(true);
    for (const s of steps) expect(buildingContact(s.sleigh, 0.01, body(s.boss!)!), `t ${s.time.toFixed(2)}`).toBeUndefined();
  });
  it('sliding into his side alongside him: a glancing touch, a bounce, not a crash', () => {
    const r = with_(run(with_(arrived(), NO_COAL), 90).at(-1)!, NO_COAL); // 1.5 s in: at the end of a weave, facing his course
    const b = r.boss!;
    const p = from(b, 8, -5, 0); // beside his boars, 2 m clear of his left side, flying with him
    const steps = run({ ...r, sleigh: { ...r.sleigh, ...p, heading: b.facing, aimHeading: b.facing, speed: 24 } }, 60, { ...NO_CONTROLS, slideRight: true });
    expect(steps.some((s) => Math.hypot(s.sleigh.knockX, s.sleigh.knockY, s.sleigh.knockZ) > 0), 'it touched him and bounced').toBe(true);
    expect(steps.every((s) => !s.sleigh.crashed)).toBe(true);
  });
  it('presents aren\'t stopped by it: they\'re gifts', () => {
    const r = arrived();
    const b = r.boss!;
    const next = stepRun(withPresent(r, present({ ...from(b, 15, 0, 1) })), NO_CONTROLS, TICK, EMPTY); // over the front boars, 15 m from him
    expect(next.cannon.scored, 'not a landing').toEqual([]);
    expect(next.cannon.presents).toHaveLength(1);
  });
});

describe('the run\'s record', () => {
  const HOME: Building = { minX: -6, maxX: 6, minZ: -86, maxZ: -74, height: 10, shade: 0, kind: 'house', chimneys: [] };
  const WITH_HOME = cityWith([HOME]);
  const land = (from: Run, city = WITH_HOME): Run => run(stepRun(from, FIRE, TICK, city), 8 * 60, NO_CONTROLS, city).at(-1)!;

  it('a new run: nothing yet', () => {
    expect(newRun().record).toEqual({ deliveries: 0, misses: 0, again: 0, crashes: 0 });
  });
  it('counts new deliveries, misses and presents landing again', () => {
    expect(land(newRun()).record).toEqual({ deliveries: 1, misses: 0, again: 0, crashes: 0 });
    expect(land(newRun(), EMPTY).record, 'on the street').toEqual({ deliveries: 0, misses: 1, again: 0, crashes: 0 });
    const twice = land({ ...newRun(), cannon: { ...newCannon(), delivered: [homeKey(HOME)] } });
    expect(twice.record).toEqual({ deliveries: 0, misses: 0, again: 1, crashes: 0 });
  });
  it('counts every crash: a wall, his coal, him', () => {
    const r = newRun();
    const intoTheStreet = { ...r, sleigh: { ...r.sleigh, y: 1.6, pitch: -0.7, aimPitch: -0.7, speed: 40 } };
    expect(run(intoTheStreet, 60).at(-1)!.record.crashes, 'nose down into the street').toBe(1);
    const a = arrived();
    const s = a.sleigh;
    const lump: Coal = { x: s.x, y: s.y + 2.2, z: s.z, vx: 0, vy: -30, vz: 0, age: 1 };
    expect(stepRun(with_(a, { coal: [lump] }), NO_CONTROLS, TICK, EMPTY).record.crashes, 'his coal').toBe(1);
  });
});

describe('easy: is he in sight?', () => {
  it('exact while the sleigh holds its height: a present fired now reaches him exactly when giftInSight says so', () => {
    const r = with_(arrived(), NO_COAL);
    let yes = 0;
    let no = 0;
    // Behind him, above him, and off to one side: he weaves (and holds 10 m
    // under the sleigh), so a present has to meet him where he'll be.
    for (let behind = 0; behind <= 60; behind += 2) {
      for (const [above, aside] of [6, 12, 18].flatMap((up) => [-8, -4, 0, 4, 8].map((side) => [up, side] as const))) {
        const b = r.boss!;
        const placed: Run = { ...r, sleigh: { ...r.sleigh, x: b.x + aside, y: b.y + above, z: b.z + behind } };
        const fired = stepRun(placed, FIRE, TICK, EMPTY);
        const predicted = giftInSight(fired.sleigh, fired.boss!, EMPTY);
        const gifted = run(fired, 10 * 60).some((s) => s.bossNews === 'gift' || s.bossNews === 'won');
        expect(gifted, `${behind} m behind, ${above} m above, ${aside} m aside`).toBe(predicted);
        if (predicted) yes++;
        else no++;
      }
    }
    expect(yes, 'some spots line up').toBeGreaterThan(0);
    expect(no, 'and most don\'t').toBeGreaterThan(yes);
  });
});
