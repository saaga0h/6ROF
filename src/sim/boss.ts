// Karjupukki (Day 16): the boss, a rival Yule figure on a boar-drawn sleigh
// (a nod to Pratchett's Hogfather). When he comes is run.ts's (after some
// serious play); once announced, BOSS_WARNING seconds later he arrives ahead
// of the sleigh, over the rooftops. He flies a course of his own, weaving,
// toward the nearest home with your present (none in reach: straight on),
// coaling the ones he passes over; he holds himself BOSS_BELOW under the
// sleigh and throws lumps of coal where it will be, give or take. Presents
// reaching him are gifts: the level's number of them within BOSS_TIME win him
// over (run.ts pays out, and takes the points of the homes he coals).
// Pure, like the other rules.
import { groundAt, type Building, type City } from './city';
import { buildingContact } from './collide';
import {
  BOSS_AHEAD, BOSS_BELOW, BOSS_BODY, BOSS_BONUS, BOSS_CLIMB, FUEL_POINTS, BOSS_GIFTS, BOSS_HEIGHT, BOSS_RADIUS, BOSS_SEEK, BOSS_SPEED, BOSS_TIME, BOSS_TOP, BOSS_TURN,
  BOSS_WARNING, BOSS_WEAVE, BOSS_WEAVE_PERIOD, COAL_EVERY, COAL_HIT, COAL_LIFE, COAL_RADIUS, COAL_SPEED, COAL_SPREAD, COAL_STUN,
  MAX_SUBSTEP, SOOT_EVERY, SOOT_REACH,
} from './config';
import { velocity, type Sleigh } from './flight';
import { clamp, wrapAngle, type Vec } from './math';
import { fireFrom, fly, type Present } from './presents';
import { hash3, mulberry32 } from './rng';

export interface Coal {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number; // s since thrown
}

// What a level makes of him (levels.ts): the gifts it takes, how far off his coal can be.
export interface BossRules {
  gifts: number;
  spread: number; // m
}
const EASY: BossRules = { gifts: BOSS_GIFTS, spread: COAL_SPREAD };

export interface Boss {
  arrivesIn: number; // s until he's here; 0 once he is
  age: number; // s since he arrived
  needs: number; // gifts that win him over (the level's)
  spread: number; // m his coal can be off (the level's)
  course: { x: number; z: number; heading: number }; // the line he flies along (where it is now, which way); he weaves either side of it
  facing: number; // the way he's moving (his course and his weave), like a heading
  x: number; // where he is
  y: number;
  z: number;
  gifts: number; // presents that reached him
  coal: readonly Coal[]; // his lumps of coal in the air
  nextCoal: number; // s until he throws the next
  thrown: number; // lumps thrown so far (each one's aim is off in its own way)
  nextSoot: number; // s until he can coal another home
}

// What happened with him in a step: announced, arrived, a gift, won over,
// gone (time ran out), or a lump of coal hit the sleigh.
export type BossNews = 'coming' | 'here' | 'gift' | 'won' | 'lost' | 'hit';

// Winning him over ends the run (run.ts): BOSS_BONUS, and FUEL_POINTS per
// unit of fuel left, counted as the HUD shows it (rounded up).
export const winBonus = (fuel: number): number => BOSS_BONUS + FUEL_POINTS * Math.ceil(fuel - 1e-9);

// Announced: on his way, arriving in BOSS_WARNING seconds; as hard to win
// over as the level makes him (easy's by default).
export function summon(rules: BossRules = EASY): Boss {
  return {
    arrivesIn: BOSS_WARNING, age: 0, needs: rules.gifts, spread: rules.spread, course: { x: 0, z: 0, heading: 0 }, facing: 0,
    x: 0, y: 0, z: 0, gifts: 0, coal: [], nextCoal: COAL_EVERY, thrown: 0, nextSoot: 0,
  };
}

// Where he is `age` seconds after he arrived, across the ground: on his
// course line, weaving to either side of it (his right first).
function weaving(course: Boss['course'], age: number): { x: number; z: number } {
  const side = BOSS_WEAVE * Math.sin((2 * Math.PI * age) / BOSS_WEAVE_PERIOD);
  return { x: course.x + Math.cos(course.heading) * side, z: course.z - Math.sin(course.heading) * side };
}

// A home with your present, and its middle (from its name, homeKey: "minX,minZ,maxX,maxZ").
type Gifted = { home: string; x: number; z: number };
function giftedHomes(delivered: readonly string[]): Gifted[] {
  return delivered.map((home) => {
    const [minX, minZ, maxX, maxZ] = home.split(',').map(Number) as [number, number, number, number];
    return { home, x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
  });
}

type Flight = Pick<Boss, 'age' | 'course' | 'facing' | 'x' | 'y' | 'z' | 'nextSoot'>;

// One step of his flight: his course turns toward the nearest home with your
// present within BOSS_SEEK (at most BOSS_TURN), moves on, and he weaves about
// it, his height following the sleigh's; passing over a home with your
// present he coals it (at most one every SOOT_EVERY). The same for the real
// step and for giftInSight's look ahead.
function move(f: Flight, sleighY: number, homes: readonly Gifted[], dt: number, city: City): { flight: Flight; coaled: string | null } {
  // The nearest home with your present within `reach` of (x, z), if any.
  const nearest = (x: number, z: number, reach: number) => {
    let best: Gifted | null = null;
    let bestD = reach;
    for (const h of homes) {
      const d = Math.hypot(h.x - x, h.z - z);
      if (d <= bestD) [best, bestD] = [h, d];
    }
    return best;
  };
  let { heading } = f.course;
  const target = nearest(f.x, f.z, BOSS_SEEK);
  if (target) {
    const turn = wrapAngle(Math.atan2(-(target.x - f.x), -(target.z - f.z)) - heading);
    heading = wrapAngle(heading + clamp(turn, -BOSS_TURN * dt, BOSS_TURN * dt));
  }
  const course = { x: f.course.x - Math.sin(heading) * BOSS_SPEED * dt, z: f.course.z - Math.cos(heading) * BOSS_SPEED * dt, heading };
  const age = f.age + dt;
  const { x, z } = weaving(course, age);
  const y = heightAt(f.y, sleighY, x, z, city, dt);
  let nextSoot = Math.max(0, f.nextSoot - dt);
  let coaled: string | null = null;
  const under = nextSoot <= 1e-9 ? nearest(x, z, SOOT_REACH) : null;
  if (under) [coaled, nextSoot] = [under.home, SOOT_EVERY];
  const facing = Math.atan2(-(x - f.x), -(z - f.z));
  return { flight: { age, course, facing, x, y, z, nextSoot }, coaled };
}

// His team as something solid (BOSS_BODY): a floating box from behind his
// sleigh to his front boars, turned the way he faces; none until he's here.
export function body(boss: Boss): Building | null {
  if (boss.arrivesIn > 0) return null;
  const { behind, ahead, halfWidth, under, over } = BOSS_BODY;
  const mid = (ahead - behind) / 2; // the box's middle, ahead of him
  const x = boss.x - Math.sin(boss.facing) * mid;
  const z = boss.z - Math.cos(boss.facing) * mid;
  const half = (ahead + behind) / 2;
  return {
    minX: x - halfWidth, maxX: x + halfWidth, minZ: z - half, maxZ: z + half, angle: boss.facing,
    base: boss.y - under, height: under + over, depth: 0, shade: 0,
  };
}

// The city with his team in it, for the sleigh's collisions (presents go
// through him: reaching him is a gift).
export function withBody(city: City, boss: Boss | null): City {
  const solid = boss && body(boss);
  if (!solid) return city;
  return { ...city, buildingsNear: (x, z) => [...city.buildingsNear(x, z), solid] };
}

// His height at (x, z): toward BOSS_BELOW under the sleigh (at sleighY) at
// most BOSS_CLIMB × dt from `y` (Infinity: at once), never under BOSS_HEIGHT
// nor over BOSS_TOP above the ground there.
function heightAt(y: number, sleighY: number, x: number, z: number, city: City, dt: number): number {
  const ground = groundAt(city, x, z);
  const lo = ground + BOSS_HEIGHT;
  const hi = ground + BOSS_TOP;
  const want = clamp(sleighY - BOSS_BELOW, lo, hi);
  return clamp(clamp(want, y - BOSS_CLIMB * dt, y + BOSS_CLIMB * dt), lo, hi);
}

export interface BossStep {
  boss: Boss | null; // null: he left (won over, or time ran out)
  presents: readonly Present[]; // the presents still flying (gifts are gone)
  sleigh: Sleigh; // crashed if a lump of coal hit it
  news: BossNews | null;
  coaled: string | null; // a home of yours he coaled (run.ts takes its present and points)
}

// One step of him, after the sleigh and its presents have stepped (delivered:
// the homes with your presents).
export function stepBoss(boss: Boss, sleigh: Sleigh, presents: readonly Present[], delivered: readonly string[], seconds: number, city: City): BossStep {
  if (boss.arrivesIn > 0) {
    const arrivesIn = boss.arrivesIn - seconds;
    if (arrivesIn > 1e-9) return { boss: { ...boss, arrivesIn }, presents, sleigh, news: null, coaled: null };
    // Here: his course starts BOSS_AHEAD in front of the sleigh, along its heading.
    const course = { x: sleigh.x - Math.sin(sleigh.heading) * BOSS_AHEAD, z: sleigh.z - Math.cos(sleigh.heading) * BOSS_AHEAD, heading: sleigh.heading };
    const { x, z } = weaving(course, 0);
    const y = heightAt(0, sleigh.y, x, z, city, Infinity);
    // Facing the way he's moving: on along his course, swinging right into his weave.
    const swing = (BOSS_WEAVE * 2 * Math.PI) / BOSS_WEAVE_PERIOD;
    const facing = wrapAngle(course.heading - Math.atan2(swing, BOSS_SPEED));
    return { boss: { ...boss, arrivesIn: 0, age: 0, course, facing, x, y, z, nextCoal: COAL_EVERY, nextSoot: 0 }, presents, sleigh, news: 'here', coaled: null };
  }

  const { flight, coaled } = move(boss, sleigh.y, giftedHomes(delivered), seconds, city);
  const { age } = flight;
  const at = { x: flight.x, y: flight.y, z: flight.z };
  const reaches = (p: Present) => !p.landed && (p.x - at.x) ** 2 + (p.y - at.y) ** 2 + (p.z - at.z) ** 2 <= BOSS_RADIUS ** 2;
  const gifted = presents.filter(reaches).length;
  const flying = gifted ? presents.filter((p) => !reaches(p)) : presents;
  const gifts = boss.gifts + gifted;
  if (gifts >= boss.needs) return { boss: null, presents: flying, sleigh, news: 'won', coaled: null };
  if (age >= BOSS_TIME - 1e-9) return { boss: null, presents: flying, sleigh, news: 'lost', coaled: null };
  let news: BossNews | null = gifted ? 'gift' : null;

  // His coal: on in a straight line; a hit crashes the sleigh, a miss is gone
  // after COAL_LIFE or on the ground or a building.
  const coal: Coal[] = [];
  for (const c of boss.coal) {
    const next = { ...c, x: c.x + c.vx * seconds, y: c.y + c.vy * seconds, z: c.z + c.vz * seconds, age: c.age + seconds };
    const off = { x: sleigh.x - next.x, y: sleigh.y - next.y, z: sleigh.z - next.z };
    const far = Math.hypot(off.x, off.y, off.z);
    if (!sleigh.crashed && far <= COAL_HIT) {
      sleigh = { ...sleigh, crashed: true, stunLeft: COAL_STUN, hitNx: off.x / far, hitNy: off.y / far, hitNz: off.z / far };
      news = 'hit';
      continue;
    }
    if (next.age >= COAL_LIFE - 1e-9 || next.y - COAL_RADIUS <= groundAt(city, next.x, next.z)) continue;
    if (city.buildingsNear(next.x, next.z).some((b) => buildingContact(next, COAL_RADIUS, b))) continue;
    coal.push(next);
  }

  // A new lump every COAL_EVERY, from his sleigh at where the sleigh will be.
  let nextCoal = boss.nextCoal - seconds;
  let thrown = boss.thrown;
  if (nextCoal <= 1e-9) {
    coal.push(throwAt(at, sleigh, boss.spread, city.seed, thrown++));
    nextCoal += COAL_EVERY;
  }
  return { boss: { ...boss, ...flight, gifts, coal, nextCoal, thrown }, presents: flying, sleigh, news, coaled };
}

// A lump thrown from `from` at COAL_SPEED, aimed where the sleigh will be
// when it gets there if it flies on as it is (the first t with |s + v·t −
// from| = COAL_SPEED·t), but off by up to `spread` across the line of
// fire, picked by the city and the throw: not a sure hit.
function throwAt(from: Vec, s: Sleigh, spread: number, seed: number, n: number): Coal {
  const v = velocity(s);
  const d = { x: s.x - from.x, y: s.y - from.y, z: s.z - from.z };
  const a = v.x ** 2 + v.y ** 2 + v.z ** 2 - COAL_SPEED ** 2;
  const b = 2 * (d.x * v.x + d.y * v.y + d.z * v.z);
  const c = d.x ** 2 + d.y ** 2 + d.z ** 2;
  const disc = b * b - 4 * a * c;
  const t = a < 0 && disc >= 0 ? (-b - Math.sqrt(disc)) / (2 * a) : Math.sqrt(c) / COAL_SPEED; // faster than coal: where it is
  const aim = { x: s.x + v.x * t - from.x, y: s.y + v.y * t - from.y, z: s.z + v.z * t - from.z };
  const len = Math.hypot(aim.x, aim.y, aim.z) || 1;
  const f = { x: aim.x / len, y: aim.y / len, z: aim.z / len };
  // Two directions across the line of fire, and a spot in a disc of `spread` on them.
  const side0 = Math.hypot(f.z, f.x) > 1e-6 ? { x: -f.z, y: 0, z: f.x } : { x: 1, y: 0, z: 0 };
  const sl = Math.hypot(side0.x, side0.z);
  const side = { x: side0.x / sl, y: 0, z: side0.z / sl };
  const up = { x: f.y * side.z - f.z * side.y, y: f.z * side.x - f.x * side.z, z: f.x * side.y - f.y * side.x };
  const rand = mulberry32(hash3(seed, n, 0x636f616c)); // 'coal'
  const r = spread * Math.sqrt(rand());
  const turn = 2 * Math.PI * rand();
  const [u, w] = [r * Math.cos(turn), r * Math.sin(turn)];
  const to = { x: aim.x + side.x * u + up.x * w, y: aim.y + side.y * u + up.y * w, z: aim.z + side.z * u + up.z * w };
  const k = COAL_SPEED / (Math.hypot(to.x, to.y, to.z) || 1);
  return { ...from, vx: to.x * k, vy: to.y * k, vz: to.z * k, age: 0 };
}

// Easy's help: would a present fired now from the sleigh reach him? The very
// same rules as a real one and his course, run ahead together in the same
// 1/60 s steps, so it is exact (in calm air) while the sleigh holds its
// height (his follows it) and no home changes but by his coal on the way.
export function giftInSight(sleigh: Sleigh, boss: Boss, city: City, delivered: readonly string[] = []): boolean {
  if (boss.arrivesIn > 0 || sleigh.crashed) return false;
  let p = fireFrom(sleigh, 0);
  let f: Flight = boss;
  let homes = giftedHomes(delivered); // read once: the look ahead is up to thousands of steps
  const scratch: string[] = [];
  while (f.age + MAX_SUBSTEP < BOSS_TIME - 1e-9) {
    const flown = fly(p, MAX_SUBSTEP, city, scratch);
    if (flown.touched) return false;
    p = flown.present;
    const next = move(f, sleigh.y, homes, MAX_SUBSTEP, city);
    f = next.flight;
    if (next.coaled) homes = homes.filter((h) => h.home !== next.coaled);
    if ((p.x - f.x) ** 2 + (p.y - f.y) ** 2 + (p.z - f.z) ** 2 <= BOSS_RADIUS ** 2) return true;
  }
  return false;
}
