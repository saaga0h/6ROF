// The cold engine (Day 11): what ends a run. Boost warms the engine and burns
// fuel; cruising cools it, faster high up than low among the buildings. A
// cold-ish engine sputters (weaker climbing, drifting down); a cold one
// stalls and the sleigh glides down. Boost brings it back while there's fuel.
// A crash leaks fuel while the sleigh is stunned (Day 12).
import { BOOST_HEAT, CEILING, COOL_HIGH, COOL_LOW, FUEL_BURN, GLIDE_SINK, LEAK_RATE, SPUTTER } from './config';
import type { Sleigh } from './flight';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

// Boost only works with fuel in the tank.
export const boosting = (boost: boolean, fuel: number) => boost && fuel > 0;

// Heat after dt: boosting warms it, else it cools by the height above the ground.
export function heatAfter(heat: number, boost: boolean, height: number, dt: number): number {
  const cool = COOL_LOW + (COOL_HIGH - COOL_LOW) * clamp(height / CEILING, 0, 1);
  return clamp(heat + (boost ? BOOST_HEAT : -cool) * dt, 0, 1);
}

export function fuelAfter(fuel: number, boost: boolean, dt: number): number {
  return boost ? Math.max(0, fuel - FUEL_BURN * dt) : fuel;
}

// Fuel after dt stunned: it drips out at LEAK_RATE.
export const leakAfter = (fuel: number, dt: number) => Math.max(0, fuel - LEAK_RATE * dt);

// What a stunned sleigh will still lose before it recovers (0 if not stunned).
export const leakAhead = (s: Sleigh) => (s.crashed ? Math.min(s.fuel, s.stunLeft * LEAK_RATE) : 0);

// How much of the engine's power is left: 1 from SPUTTER up, down to 0 when cold.
export const enginePower = (heat: number) => clamp(heat / SPUTTER, 0, 1);

// Vertical speed with that power: climbing weakens and the sleigh sinks, by
// up to GLIDE_SINK when stalled. Diving is untouched.
export function poweredClimb(climb: number, power: number): number {
  return (climb > 0 ? climb * power : climb) - GLIDE_SINK * (1 - power);
}
