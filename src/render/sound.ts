// Sound, as data: which moments of a tick make a sound (sound cues), and what
// each sounds like (a recipe of voices: Christmas foley made of waves,
// filtered noise and FM bells, all into one soft reverb, like a snowy night).
// Playing them is src/audio.ts (Web Audio); the game wires the two in main.ts.
import { CHUTE_DELAY } from '../sim/config';
import type { Sleigh } from '../sim/flight';
import type { Present } from '../sim/presents';
import type { Run } from '../sim/run';
import { engineNews } from './feed';

export type Cue =
  | { kind: 'deliver'; step: number } // step: the streak multiplier, 1–5
  | { kind: 'miss' | 'chute' | 'crash' | 'drop' | 'catch' | 'stall' | 'boss' | 'gift' | 'won' | 'coaled' };

// One voice of a sound: a wave (or noise) starting `at` seconds in, its pitch
// sliding from `from` to `to` Hz (noise: its filter's frequency), fading in
// over `attack` and out by the end of `length`.
export interface Voice {
  at: number;
  length: number;
  wave: 'sine' | 'square' | 'triangle' | 'sawtooth' | 'noise';
  from: number;
  to?: number;
  gain: number; // how loud at its peak, 0–1
  attack?: number; // s, default 0.005
  fm?: { ratio: number; depth: number }; // a bell: a modulator at from × ratio swinging the pitch by depth × its own frequency
  vibrato?: { rate: number; depth: number }; // Hz, and how far the pitch wobbles (0.02: ±2 %)
  filter?: 'lowpass' | 'bandpass' | 'highpass'; // noise only: lowpass if not said
  q?: number; // how narrow the filter is, default 1
}

// The one reverb everything plays into: how long its tail, how much of it is heard.
export const REVERB = { seconds: 2.2, wet: 0.25 };

const MAX_STEP = 5;

// The sound cues from one tick to the next: landings first, then a parachute
// opening (one "pff" however many), a crash, a fuel canister, Karjupukki
// (announced, a gift, won over, a home of yours coaled), a stall.
export function cuesOf(before: { sleigh: Sleigh; presents: readonly Present[] }, run: Run): Cue[] {
  const cues: Cue[] = [];
  for (const s of run.cannon.scored) {
    if (s.outcome === 'chimney' || s.outcome === 'rooftop') cues.push({ kind: 'deliver', step: Math.min(MAX_STEP, Math.max(1, s.multiplier)) });
    else if (s.outcome === 'miss') cues.push({ kind: 'miss' });
  }
  const wasClosed = new Set(before.presents.filter((p) => p.age < CHUTE_DELAY).map((p) => p.id));
  if (run.cannon.presents.some((p) => wasClosed.has(p.id) && p.age >= CHUTE_DELAY)) cues.push({ kind: 'chute' });
  if (!before.sleigh.crashed && run.sleigh.crashed) cues.push({ kind: 'crash' });
  if (run.canisterNews === 'drop') cues.push({ kind: 'drop' });
  if (run.canisterNews === 'caught') cues.push({ kind: 'catch' });
  if (run.bossNews === 'coming') cues.push({ kind: 'boss' });
  if (run.bossNews === 'gift') cues.push({ kind: 'gift' });
  if (run.bossNews === 'won') cues.push({ kind: 'won' });
  if (run.coaling) cues.push({ kind: 'coaled' });
  if (engineNews(before.sleigh, run.sleigh) === 'stall') cues.push({ kind: 'stall' });
  return cues;
}

// Sleigh bell pitches, low to high (G6 A6 C7 D7 E7 G7): strike i of a
// delivery's jingle rings at BELLS[i], so a longer jingle reaches higher.
const BELLS = [1568, 1760, 2093, 2349, 2637, 3136];
const BELL_RATIO = 3.5; // off-key: what makes it a bell, not a beep

// One bell strike: a sine, its pitch swung by a modulator at an off-key ratio.
const bell = (at: number, pitch: number, gain: number, length = 0.3): Voice =>
  ({ at, length, wave: 'sine', from: pitch, gain, attack: 0.002, fm: { ratio: BELL_RATIO, depth: 2 } });

// What a cue sounds like.
export function recipe(cue: Cue): Voice[] {
  switch (cue.kind) {
    case 'deliver': // sleigh bells: a shake, then step + 1 strikes, 0.07 s apart
      return [
        { at: 0, length: 0.12, wave: 'noise', filter: 'highpass', from: 6000, gain: 0.05 },
        ...BELLS.slice(0, cue.step + 1).map((pitch, i) => bell(i * 0.07, pitch, 0.1)),
      ];
    case 'miss': // a snowy flump: soft low noise and a deep thud
      return [
        { at: 0, length: 0.25, wave: 'noise', filter: 'lowpass', from: 500, to: 150, gain: 0.1, attack: 0.01 },
        { at: 0, length: 0.18, wave: 'sine', from: 110, to: 60, gain: 0.08 },
      ];
    case 'chute': // fwump: a puff of air opening up
      return [{ at: 0, length: 0.25, wave: 'noise', filter: 'bandpass', q: 1.5, from: 300, to: 1500, gain: 0.25, attack: 0.03 }];
    case 'crash': // a thump, a crunch, and the bells rattling
      return [
        { at: 0, length: 0.35, wave: 'sine', from: 110, to: 40, gain: 0.2 },
        { at: 0, length: 0.4, wave: 'noise', filter: 'lowpass', from: 2500, to: 300, gain: 0.15 },
        bell(0.05, BELLS[3]!, 0.04), bell(0.11, BELLS[1]!, 0.04), bell(0.18, BELLS[2]!, 0.04),
      ];
    case 'drop': // a cartoon bomb's falling whistle
      return [{ at: 0, length: 0.9, wave: 'sine', from: 1800, to: 400, gain: 0.08, attack: 0.05, vibrato: { rate: 7, depth: 0.02 } }];
    case 'catch': // glug: warm bubbles, each higher
      return [260, 340, 440, 580].map((pitch, i) => ({ at: i * 0.08, length: 0.12, wave: 'sine', from: pitch, to: pitch * 1.5, gain: 0.12, attack: 0.01 }));
    case 'boss': // Karjupukki announced: a boar's grunt, and a low horn
      return [
        { at: 0, length: 0.3, wave: 'noise', filter: 'lowpass', q: 6, from: 450, to: 180, gain: 0.2, attack: 0.02 },
        { at: 0.3, length: 0.8, wave: 'sawtooth', from: 98, to: 92, gain: 0.08, attack: 0.08 },
        { at: 0.3, length: 0.8, wave: 'sine', from: 147, to: 138, gain: 0.06, attack: 0.08 },
      ];
    case 'coaled': // a home of yours coaled: a dull, sooty clunk
      return [
        { at: 0, length: 0.2, wave: 'noise', filter: 'lowpass', q: 2, from: 400, to: 120, gain: 0.18, attack: 0.005 },
        { at: 0, length: 0.25, wave: 'sine', from: 90, to: 55, gain: 0.15 },
      ];
    case 'gift': // a gift for him: a bell rung twice
      return [bell(0, BELLS[4]!, 0.1), bell(0.12, BELLS[5]!, 0.1)];
    case 'won': // won over: a long jingle, climbing past the ×5 delivery's
      return [...BELLS, 3520, 4186].map((pitch, i) => bell(i * 0.08, pitch, 0.09));
    case 'stall': // the engine coughing to a stop: putts, slower and lower
      return [0, 0.12, 0.27, 0.45, 0.68].map((at, i) => ({ at, length: 0.08, wave: 'noise', filter: 'lowpass', q: 4, from: 900 - i * 100, to: (900 - i * 100) * 0.4, gain: 0.25 }));
  }
}
