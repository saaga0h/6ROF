// A run (Day 10): one game, from takeoff until the engine stalls and the
// sleigh is down (Day 11). Everything that starts over on FLY AGAIN lives here, so a new
// run is just newRun(): nothing can be left over from the last one.
import { groundAt, type City } from './city';
import { stepBoss, summon, winBonus, withBody, type Boss, type BossNews, type BossRules } from './boss';
import { caught, dropCanister, fall, type Canister } from './canister';
import { BOSS_AFTER, BOSS_BACK, BOSS_FIVES, CANISTER_FUEL, DROP_STREAK, FLOOR, FUEL_TANK, ROW_FIVE } from './config';
import { spawnSleigh, step, type Controls, type Sleigh } from './flight';
import { newCannon, stepPresents, type Cannon } from './presents';
import { CALM, type Wind } from './wind';

export interface Run {
  sleigh: Sleigh;
  cannon: Cannon; // presents in the air, homes delivered to, the score
  time: number; // seconds since takeoff: the wind's clock
  over: boolean; // the engine stalled and the sleigh is down: nothing moves any more
  canister: Canister | null; // a fuel canister in the air, if any (only one at a time)
  drops: number; // canisters dropped so far this run
  canisterNews: CanisterNews | null; // what happened to a canister in the latest step (for the feed)
  row: number; // new deliveries in a row (a miss, a crash or the streak wearing out starts it over)
  fives: number; // ×5 streaks this run: every ROW_FIVE-th delivery in a row
  boss: Boss | null; // Karjupukki, announced or here (boss.ts)
  bossBack: number | null; // s until he's announced again, after flying off without being won over
  bossWon: boolean; // the run won him over (he doesn't come again)
  bossNews: BossNews | null; // what happened with him in the latest step
  homePoints: Readonly<Record<string, number>>; // what each home with your present scored (homeKey → points)
  coaled: readonly string[]; // homes he coaled, until you deliver to them again
  coaling: { home: string; points: number } | null; // a home he coaled in the latest step, and the points it cost
  record: RunRecord; // how the run has gone so far (for the end screen's near-perfect line)
}

export interface RunRecord {
  deliveries: number; // new homes
  misses: number;
  again: number; // presents landing on a home that already had one
  crashes: number; // any: walls, the street, his coal, him
}

export type CanisterNews = 'drop' | 'caught' | 'lost';

export function newRun(): Run {
  return { sleigh: spawnSleigh(), cannon: newCannon(), time: 0, over: false, canister: null, drops: 0, canisterNews: null, row: 0, fives: 0, boss: null, bossBack: null, bossWon: false, bossNews: null, homePoints: {}, coaled: [], coaling: null, record: { deliveries: 0, misses: 0, again: 0, crashes: 0 } };
}

// One step of the run: the sleigh, its presents, a fuel canister, then
// Karjupukki, as hard as the level makes him (bossRules; easy's by default).
export function stepRun(run: Run, controls: Controls, seconds: number, city: City, wind: Wind = CALM, bossRules?: BossRules): Run {
  if (run.over) return run;
  let sleigh = step(run.sleigh, controls, seconds, withBody(city, run.boss), wind); // Karjupukki's team is solid
  let cannon = stepPresents(run.cannon, sleigh, controls.fire, seconds, city, wind);
  let { canister, drops } = run;
  let canisterNews: CanisterNews | null = null;
  if (canister) {
    // It falls; flying into it catches it (fuel and a warm engine), landing loses it.
    const fallen = fall(canister, seconds, city, wind);
    if (fallen && caught(sleigh, fallen)) {
      sleigh = { ...sleigh, fuel: Math.min(FUEL_TANK, sleigh.fuel + CANISTER_FUEL), heat: 1 };
      [canister, canisterNews] = [null, 'caught'];
    } else if (!fallen) [canister, canisterNews] = [null, 'lost'];
    else canister = fallen;
  } else if (run.cannon.streak < DROP_STREAK && cannon.streak >= DROP_STREAK) {
    // The streak just reached ×3, and none is in the air: drop one.
    drops += 1;
    [canister, canisterNews] = [dropCanister(sleigh, city, drops), 'drop'];
  }
  // Deliveries in a row: every ROW_FIVE-th is a ×5 streak. A miss, or the
  // streak gone (a crash, or worn out), starts the row over; "again" leaves it be.
  let { row, fives } = run;
  for (const landed of cannon.scored) {
    if (landed.outcome === 'chimney' || landed.outcome === 'rooftop') {
      row += 1;
      if (row % ROW_FIVE === 0) fives += 1;
    } else if (landed.outcome === 'miss') row = 0;
  }
  if (cannon.streak === 0) row = 0;

  // What each new delivery scored (its home: the newest delivered, in the
  // same order); delivering to a coaled home reclaims it.
  let { homePoints, coaled } = run;
  const newHomes = cannon.delivered.slice(run.cannon.delivered.length);
  if (newHomes.length) {
    const deliveries = cannon.scored.filter((x) => x.outcome === 'chimney' || x.outcome === 'rooftop');
    homePoints = { ...homePoints, ...Object.fromEntries(newHomes.map((home, i) => [home, deliveries[i]?.points ?? 0])) };
    coaled = coaled.filter((home) => !newHomes.includes(home));
  }
  let coaling: Run['coaling'] = null;

  // Karjupukki: with BOSS_FIVES ×5 streaks behind and BOSS_AFTER flown, the
  // next one announces him; once here, presents reaching him are gifts, and
  // enough of them win him over. Flown off without that, he's back later.
  let { boss, bossBack, bossWon } = run;
  let bossNews: BossNews | null = null;
  if (boss) {
    const next = stepBoss(boss, sleigh, cannon.presents, cannon.delivered, seconds, city);
    [boss, sleigh, bossNews] = [next.boss, next.sleigh, next.news];
    cannon = { ...cannon, presents: next.presents };
    if (next.coaled) {
      // A home of yours coaled: its present gone, and what it scored.
      const home = next.coaled;
      const points = homePoints[home] ?? 0;
      coaling = { home, points };
      cannon = { ...cannon, delivered: cannon.delivered.filter((h) => h !== home), score: cannon.score - points };
      homePoints = Object.fromEntries(Object.entries(homePoints).filter(([h]) => h !== home));
      coaled = [...coaled, home];
    }
    if (bossNews === 'won') {
      // Won over: his bonus, the fuel left as points, and the run ends here.
      cannon = { ...cannon, score: cannon.score + winBonus(sleigh.fuel) };
      bossWon = true;
    }
    if (bossNews === 'lost') bossBack = BOSS_BACK;
  } else if (bossBack !== null) {
    bossBack -= seconds;
    if (bossBack <= 1e-9) [boss, bossBack, bossNews] = [summon(bossRules), null, 'coming'];
  } else if (!bossWon && fives > run.fives && run.fives >= BOSS_FIVES && run.time >= BOSS_AFTER) {
    [boss, bossNews] = [summon(bossRules), 'coming'];
  }
  const record = {
    deliveries: run.record.deliveries + cannon.scored.filter((x) => x.outcome === 'chimney' || x.outcome === 'rooftop').length,
    misses: run.record.misses + cannon.scored.filter((x) => x.outcome === 'miss').length,
    again: run.record.again + cannon.scored.filter((x) => x.outcome === 'again').length,
    crashes: run.record.crashes + (!run.sleigh.crashed && sleigh.crashed ? 1 : 0),
  };
  return {
    sleigh, cannon, time: run.time + seconds, over: bossNews === 'won' || isDown(sleigh, city), canister, drops, canisterNews,
    row, fives, boss, bossBack, bossWon, bossNews, homePoints, coaled, coaling, record,
  };
}

// The end: a stalled engine, down on the street (or the ground), fuel left or
// not. On a rooftop it isn't over yet: the sleigh glides along and drops off.
function isDown(s: Sleigh, city: City): boolean {
  return s.heat <= 0 && s.y <= groundAt(city, s.x, s.z) + FLOOR + 1e-6;
}

// Best score: the higher of the best so far (null: none yet) and a run's final score.
export function bestAfter(best: number | null, score: number): number {
  return best === null ? score : Math.max(best, score);
}

// A best score as the browser keeps it (text): a whole number, else none.
export function bestFrom(stored: string | null): number | null {
  return stored !== null && /^-?\d+$/.test(stored) ? Number(stored) : null;
}
