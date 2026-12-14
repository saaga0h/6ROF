// Heavy snow (Day 10): what ends a run. It snows harder and harder (the
// snowfall grows with the run's clock), and the snow piles on the sleigh as
// its snow load, 0 (none) to 1 (full). The load sinks the sleigh (flight.ts,
// through loadedClimb); boost and the side thrusters shake it off. The growth
// never stops, so in the end the snow always wins.
import { BOOST_SHAKE, SLIDE_SHAKE, SNOWFALL_GROWTH, SNOWFALL_START, SNOW_SINK } from './config';

// Snow load per second, `t` seconds into the run.
export function snowfallAt(t: number): number {
  return SNOWFALL_START + SNOWFALL_GROWTH * t;
}

// The load after `dt` seconds: snow piles on at the snowfall; boost shakes it
// off steadily, the side thrusters by how much their speed changed (slide
// before → after, m/s), so a left↔right switch shakes twice a push from rest.
export function loadAfter(load: number, snowfall: number, dt: number, boost: boolean, slideBefore: number, slideAfter: number): number {
  const shake = (boost ? BOOST_SHAKE * dt : 0) + SLIDE_SHAKE * Math.abs(slideAfter - slideBefore);
  return Math.min(1, Math.max(0, load + snowfall * dt - shake));
}

// Vertical speed with a load: climbing weakens and the sleigh sinks, both by
// load², so a light load is barely felt and a full one can't climb at all.
export function loadedClimb(climb: number, load: number): number {
  const heavy = load * load;
  return (climb > 0 ? climb * (1 - heavy) : climb) - SNOW_SINK * heavy;
}
