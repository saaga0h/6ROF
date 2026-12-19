// The home in sight (easy): the home a present fired now would deliver to
// gets a gold highlight with a slow pulse, so it reads apart from the
// delivered homes' steady amber glow. A tint over its own colour, not a glare;
// never gone, so it is always seen.

export const PULSE = 1.6; // s: one breath
const LOW = 0.12;
const HIGH = 0.3;

// How much gold light it adds `time` seconds in (0: none, 1: full gold).
export function glowAt(time: number): number {
  return LOW + ((HIGH - LOW) / 2) * (1 - Math.cos((2 * Math.PI * time) / PULSE));
}
