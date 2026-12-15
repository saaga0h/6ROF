// The exhaust flame (Day 11): the engine heat, shown in the world instead of
// a gauge. Big and orange while warm, smaller and bluer as it cools, bigger
// while boosting, flickering and cutting out when the engine sputters, gone
// when it stalls.
import { SPUTTER } from '../sim/config';

export interface Flame {
  size: number; // 0 = no flame; 1 = a warm engine cruising
  r: number; // colour, 0–1
  g: number;
  b: number;
}

const WARM = { r: 1, g: 0.55, b: 0.15 }; // orange
const MID = { r: 0.8, g: 0.3, b: 0.9 }; // violet: no grey on the way, like a gas flame
const COLD = { r: 0.3, g: 0.55, b: 1 }; // blue
const BOOST_SIZE = 1.6; // boosting: this much bigger
const FLICKERS = 12; // sputtering: chances a second to cut out

// time: seconds, for the flicker. boosting: boost held with fuel in the tank.
export function flameFor(heat: number, boosting: boolean, time: number): Flame {
  if (heat <= 0 && !boosting) return { size: 0, r: COLD.r, g: COLD.g, b: COLD.b };
  // Orange to violet to blue as it cools from warm down to where it sputters.
  const cold = Math.min(1, (1 - heat) / (1 - SPUTTER));
  const [from, to, k] = cold < 0.5 ? [WARM, MID, cold * 2] : [MID, COLD, cold * 2 - 1];
  const mix = (c: 'r' | 'g' | 'b') => from[c] + (to[c] - from[c]) * k;
  let size = (0.3 + 0.7 * heat) * (boosting ? BOOST_SIZE : 1);
  if (heat < SPUTTER) {
    // The colder, the more often it cuts out (a fixed pattern, not random).
    const slot = Math.floor(time * FLICKERS);
    const roll = Math.abs(Math.sin(slot * 12.9898) * 43758.5453) % 1;
    if (roll < 0.8 * (1 - heat / SPUTTER)) size = 0;
  }
  return { size, r: mix('r'), g: mix('g'), b: mix('b') };
}
