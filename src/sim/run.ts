// A run (Day 10): one game, from takeoff until the engine stalls and the
// sleigh is down (Day 11). Everything that starts over on FLY AGAIN lives here, so a new
// run is just newRun(): nothing can be left over from the last one.
import type { City } from './city';
import { FLOOR } from './config';
import { groundAt, spawnSleigh, step, type Controls, type Sleigh } from './flight';
import { newCannon, stepPresents, type Cannon } from './presents';
import { CALM, type Wind } from './wind';

export interface Run {
  sleigh: Sleigh;
  cannon: Cannon; // presents in the air, homes delivered to, the score
  time: number; // seconds since takeoff: the wind's clock
  over: boolean; // the engine stalled and the sleigh is down: nothing moves any more
}

export function newRun(): Run {
  return { sleigh: spawnSleigh(), cannon: newCannon(), time: 0, over: false };
}

// One step of the run: the sleigh, then its presents.
export function stepRun(run: Run, controls: Controls, seconds: number, city: City, wind: Wind = CALM): Run {
  if (run.over) return run;
  const sleigh = step(run.sleigh, controls, seconds, city, wind);
  const cannon = stepPresents(run.cannon, sleigh, controls.fire, seconds, city, wind);
  return { sleigh, cannon, time: run.time + seconds, over: isDown(sleigh, city) };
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
