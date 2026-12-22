// The bot (Day 15): a player made of code, to see how whole runs play out
// without waiting for people (npm run balance). Like a player it only picks
// controls (keys) each tick; the run steps by the game's own rules.
// How it plays:
// - it cruises high, above every rooftop, diagonally across the street grid
//   so its presents' landing spot crosses blocks, not just a street; when no
//   home has come in sight for a while, it turns 90° (left, then right);
// - it fires a single press when the exact landing prediction (easy's
//   headlight) says a present would deliver to a home that hasn't had one
//   and none of its presents is already heading for;
// - it goes for a fuel canister as soon as one drops: it steers and climbs or
//   sinks to where the canister will be when it gets there;
// - Karjupukki (Day 16): while he's here (and no canister is falling) it
//   chases him, 12 m above him, boosting while he's over 20 m ahead, and
//   fires whenever a present would reach him (giftInSight, exact like the
//   landing prediction while the sleigh holds its height, so it fires at him
//   only then, and holds its height until that present has arrived);
// - it boosts when the engine gets cold, until it's warm again;
// - it looks a second ahead, and climbs or turns away from what it would hit.
// Not shipped with the game: only the tests and the balance report use it.
import { giftInSight, stepBoss, withBody, type Boss } from '../sim/boss';
import { createCity, groundAt, type City } from '../sim/city';
import { CEILING, CHUTE_FALL_SPEED, MAX_PRESENTS, SIM_HZ } from '../sim/config';
import { NO_CONTROLS, step, type Controls, type Sleigh } from '../sim/flight';
import { rulesFor, type Level } from '../sim/levels';
import { wrapAngle } from '../sim/math';
import { predictLanding } from '../sim/presents';
import { newRun, stepRun, type Run } from '../sim/run';
import { CALM, windAt, type Wind } from '../sim/wind';

export const LIMIT = 15 * 60; // s of game time: a run that goes on longer is stopped

// One run the bot played.
export interface BotRun {
  seed: number;
  level: Level;
  score: number;
  shots: number; // presents that came down before the run stopped (one still in the air isn't counted)
  deliveries: number; // of those, onto a new home (chimney or rooftop)
  misses: number;
  drops: number; // fuel canisters dropped
  catches: number;
  crashes: number; // its own (coal hits apart)
  coalHits: number; // Karjupukki's coal hitting it
  boss: 'won' | 'lost' | 'unfinished' | null; // how it went with Karjupukki (unfinished: the run ended first); null: he never came
  seconds: number; // game time played
  ended: 'won' | 'stall' | 'limit'; // Karjupukki won over (that ends a run), the engine stalled and the sleigh came down, or the limit stopped it
}

const TICK = 1 / SIM_HZ;
const CRUISE = CEILING - 14; // m above the ground: over every rooftop and chimney
const SEEK = 6; // s without a home in sight: turn 90°
const COLD = 0.5; // engine heat: boost from here…
const WARM = 0.8; // …until here
const LOOK = SIM_HZ; // ticks looked ahead for something to hit
const REPLAN = 6; // ticks between looks ahead
const TARGET_LIFE = 30; // s: a home "taken" by a present in the air, at most this long
const SIGHT = 3; // ticks between landing predictions (the spot moves ~1 m in that time)
const ABOVE_BOSS = 12; // m: where it holds itself over Karjupukki…
const BEHIND_BOSS = 20; // m: …boosting while further than this from him

export function playRun(seed: number, level: Level, limit = LIMIT): BotRun {
  const city = createCity(seed);
  const windAtNow = (t: number) => (rulesFor(level).wind ? windAt(seed, t) : CALM);
  const bot = createBot(city);
  const tally = { shots: 0, deliveries: 0, misses: 0, catches: 0, crashes: 0, coalHits: 0 };
  let boss: BotRun['boss'] = null;
  let run = newRun();
  for (let i = 0, n = Math.round(limit * SIM_HZ); i < n && !run.over; i++) {
    const wind = windAtNow(run.time);
    const next = stepRun(run, bot.controls(run, wind), TICK, city, wind, rulesFor(level).boss);
    for (const s of next.cannon.scored) {
      tally.shots += 1;
      if (s.outcome === 'chimney' || s.outcome === 'rooftop') tally.deliveries += 1;
      if (s.outcome === 'miss') tally.misses += 1;
    }
    if (next.canisterNews === 'caught') tally.catches += 1;
    if (next.bossNews === 'hit') tally.coalHits += 1;
    else if (!run.sleigh.crashed && next.sleigh.crashed) tally.crashes += 1;
    if (next.bossNews === 'coming') boss = 'unfinished';
    if (next.bossNews === 'won' || next.bossNews === 'lost') boss = next.bossNews;
    run = next;
  }
  return { seed, level, score: run.cannon.score, ...tally, boss, drops: run.drops, seconds: run.time, ended: run.bossWon ? 'won' : run.over ? 'stall' : 'limit' };
}

interface Bot {
  controls(run: Run, wind: Wind): Controls;
}

function createBot(city: City): Bot {
  const taken = new Map<string, number>(); // home → when a present was fired at it
  let forBoss: number[] = []; // presents (ids) on their way to Karjupukki
  let cruise = Math.PI / 4; // the diagonal it cruises along
  let turn = 1; // which way the next 90° turn goes
  let lastSight = 0; // run time a home was last in sight
  let fired = false; // Space was down last tick: let go before the next press
  let boosting = false;
  let dodge: Controls | null = null; // what it does instead, while something is ahead
  let dodgeLeft = 0;

  return {
    controls(run, wind) {
      const s = run.sleigh;
      for (const [home, at] of taken) if (run.cannon.delivered.includes(home) || run.time - at > TARGET_LIFE) taken.delete(home);
      forBoss = forBoss.filter((id) => run.cannon.presents.some((p) => p.id === id && !p.landed));

      boosting = s.fuel > 0 && (s.heat < COLD || (boosting && s.heat < WARM));
      let c: Controls = { ...NO_CONTROLS, boost: boosting };
      const boss = run.boss && run.boss.arrivesIn <= 0 ? run.boss : null;
      if (run.canister) c = chase(c, s, run.canister);
      else if (boss) c = chaseBoss(c, s, boss);
      else {
        if (run.time - lastSight > SEEK) {
          cruise = wrapAngle(cruise + (turn * Math.PI) / 2);
          turn = -turn;
          lastSight = run.time;
        }
        c = steer(c, s, cruise, groundAt(city, s.x, s.z) + CRUISE);
      }

      // Look ahead; if that way hits something, climb or turn away for a while.
      if (dodgeLeft > 0) dodgeLeft -= 1;
      else dodge = null;
      const solid = withBody(city, run.boss); // Karjupukki's team is in the way too
      if (!dodge && Math.round(run.time * SIM_HZ) % REPLAN === 0 && hits(s, c, solid, wind)) {
        const ways: Controls[] = [{ ...c, up: true, down: false }, { ...c, up: true, left: true, right: false }, { ...c, up: true, right: true, left: false }];
        dodge = ways.find((w) => !hits(s, w, solid, wind)) ?? ways[0]!;
        dodgeLeft = 2 * REPLAN;
      }
      if (dodge) c = { ...dodge, boost: c.boost };
      // A present on its way to Karjupukki: hold the height, or his (which
      // follows the sleigh) changes and the present misses him.
      if (forBoss.length > 0 && !dodge) c = { ...c, up: false, down: false };

      // Fire: a fresh press, when the present would deliver to a home not yet taken.
      if (fired || run.cannon.presents.length >= MAX_PRESENTS || Math.round(run.time * SIM_HZ) % SIGHT !== 0) fired = false;
      else {
        const next = step(s, c, TICK, city, wind);
        // Karjupukki as he'll be when the present leaves; no more presents than he still needs.
        const wanted = boss !== null && boss.gifts + forBoss.length < boss.needs && Math.abs(s.lift) < 0.01 && !c.up && !c.down;
        const landing = wanted && giftInSight(next, stepped(boss, next, run.cannon.delivered, city), city, run.cannon.delivered) ? null : predictLanding(next, city, run.cannon.delivered);
        if (landing === null) {
          fired = true;
          forBoss.push(run.cannon.nextId);
        } else if (landing?.home !== undefined) {
          lastSight = run.time;
          if (!taken.has(landing.home)) {
            taken.set(landing.home, run.time);
            fired = true;
          }
        }
      }
      return { ...c, fire: fired };
    },
  };
}

// Keys toward a heading (the aim swings, the nose follows) and an altitude
// (the lift thruster, allowing for how fast it already moves).
function steer(c: Controls, s: Sleigh, heading: number, y: number): Controls {
  const turn = wrapAngle(heading - s.aimHeading);
  const rise = y - (s.y + s.lift * 0.4);
  return { ...c, left: turn > 0.02, right: turn < -0.02, up: rise > 0.5, down: rise < -0.5 };
}

// Toward a falling fuel canister: where it will be by the time the sleigh gets
// there, sliding sideways to line up once close.
function chase(c: Controls, s: Sleigh, canister: { x: number; y: number; z: number }): Controls {
  const dx = canister.x - s.x;
  const dz = canister.z - s.z;
  const far = Math.hypot(dx, dz);
  const heading = Math.atan2(-dx, -dz); // heading 0 is north (−z), positive is left
  const steered = steer(c, s, heading, canister.y - CHUTE_FALL_SPEED * (far / Math.max(1, s.speed)));
  if (far > 25) return steered;
  const side = dx * Math.cos(s.heading) - dz * Math.sin(s.heading); // + : to the right
  return { ...steered, slideRight: side > 0.5, slideLeft: side < -0.5 };
}

// Karjupukki as he'll be when a present fired now leaves (his own next step).
function stepped(boss: Boss, sleigh: Sleigh, delivered: readonly string[], city: City): Boss {
  return stepBoss(boss, sleigh, [], delivered, TICK, city).boss ?? boss;
}

// After Karjupukki: steer at him, hold ABOVE_BOSS over him, boost while he's
// further than BEHIND_BOSS ahead (not once past him: that only burns fuel).
function chaseBoss(c: Controls, s: Sleigh, boss: Boss): Controls {
  const steered = steer(c, s, Math.atan2(-(boss.x - s.x), -(boss.z - s.z)), boss.y + ABOVE_BOSS);
  const ahead = -(boss.x - s.x) * Math.sin(s.heading) - (boss.z - s.z) * Math.cos(s.heading);
  return { ...steered, boost: steered.boost || (s.fuel > 0 && ahead > BEHIND_BOSS) };
}

// Would holding these controls crash within the look ahead?
function hits(s: Sleigh, c: Controls, city: City, wind: Wind): boolean {
  for (let i = 0; i < LOOK; i++) if ((s = step(s, c, TICK, city, wind)).crashed) return true;
  return false;
}
