// Day 14: sound. Short Christmas foley sound effects, generated in code. Which moments
// make a sound (sound cues) and what each sounds like are plain data, so they
// are tested here; playing them (Web Audio) is in src/audio.ts.
//
// Spec, cues (from one tick to the next):
// - a present landing on a new home (chimney or rooftop): a delivery jingle, its
//   step the streak multiplier it scored with (1–5); a miss: a "flump";
//   again (a home that already has its present): nothing;
// - a present's parachute opening (its age passing CHUTE_DELAY): a "fwump",
//   one at most per tick, however many open at once (autofire);
// - the sleigh crashing (not a bounce): a crash;
// - a fuel canister dropping: a whistle; caught: a "glug"; lost: nothing;
// - the engine stalling: it coughs to a stop (not when it sputters or the tank runs dry);
// - Karjupukki coaling a home of yours: a dull clunk (low noise and a low tone);
// - Karjupukki (Day 16): announced: a boar's grunt and a horn; a gift: a
//   bell's double ring; won over: a long jingle, more strikes than a ×5
//   delivery, reaching higher; his arrival, his leaving and his coal: nothing
//   of their own (a hit is a crash);
// - otherwise nothing.
// Spec, recipes (Day 14, round 2: Christmas foley, still generated in code;
// round 1's plain blips sounded like the 1970s). Each cue plays voices: a
// wave or filtered noise, its pitch sliding from `from` to `to` (noise: the
// filter's frequency), maybe an FM bell (a modulator at an off-key ratio) or a
// vibrato, all into one soft reverb, like a snowy night:
// - every sound is short (all over within 1.2 s, before the reverb's tail) and
//   never loud (each voice gain ≤ 0.25, all voices at any moment ≤ 0.5);
// - a delivery: sleigh bells jingle, each strike an FM bell at an off-key
//   ratio; ×1 two strikes, one more per streak step (×5: six), each step's
//   jingle reaching higher;
// - a miss: a soft snowy "flump": low noise (lowpass, under 600 Hz) or a tone
//   under 150 Hz, nothing bright, and no louder than a delivery;
// - a parachute: a "fwump", band-passed noise opening up (rising), within 0.4 s;
// - a crash: a low thump (a tone from 120 Hz or lower), a noise crunch and a
//   rattle of bells (2 or more);
// - a canister dropping: a cartoon falling whistle, a sine sliding down with a
//   vibrato, 0.6 s or longer; caught: a warm rising "glug", 3 or more bubbles,
//   each later and higher than the last;
// - the stall: the engine coughing to a stop, 3 or more putts, the gaps
//   between them growing, never rising in pitch;
// - the reverb: a 1.5–3 s tail, mixed in at 0.15–0.35.
import { describe, expect, it } from 'vitest';
import { CHUTE_DELAY } from '../../src/sim/config';
import type { Present, Scored } from '../../src/sim/presents';
import { newRun, type Run } from '../../src/sim/run';
import { REVERB, cuesOf, recipe, type Cue, type Voice } from '../../src/render/sound';
import { at } from './helpers';

const present = (id: number, age: number): Present => ({ id, x: 0, y: 20, z: 0, vx: 0, vy: 0, vz: 0, age, landed: false, restLeft: 0, autofire: false });
const landing = (outcome: Scored['outcome'], multiplier = 1): Scored => ({ id: 1, outcome, autofire: false, multiplier, points: 0, x: 0, y: 0, z: 0 });
const quiet = newRun();
const before = { sleigh: quiet.sleigh, presents: [] as Present[] };
const after = (over: Partial<Run> = {}, cannon: Partial<Run['cannon']> = {}): Run => ({ ...quiet, ...over, cannon: { ...quiet.cannon, ...cannon } });

describe('sound cues', () => {
  it('a quiet tick: none', () => {
    expect(cuesOf(before, after())).toEqual([]);
  });
  it('a delivery jingles, its step the streak multiplier; a miss flumps; again: nothing', () => {
    expect(cuesOf(before, after({}, { scored: [landing('rooftop', 1)] }))).toEqual([{ kind: 'deliver', step: 1 }]);
    expect(cuesOf(before, after({}, { scored: [landing('chimney', 3)] }))).toEqual([{ kind: 'deliver', step: 3 }]);
    expect(cuesOf(before, after({}, { scored: [landing('miss')] }))).toEqual([{ kind: 'miss' }]);
    expect(cuesOf(before, after({}, { scored: [landing('again')] }))).toEqual([]);
  });
  it('a parachute opening: "fwump", once per tick however many open', () => {
    const was = [present(1, CHUTE_DELAY - 0.01), present(2, CHUTE_DELAY - 0.01), present(3, 0.2)];
    const now = [present(1, CHUTE_DELAY + 0.006), present(2, CHUTE_DELAY + 0.006), present(3, 0.216)];
    expect(cuesOf({ ...before, presents: was }, after({}, { presents: now }))).toEqual([{ kind: 'chute' }]);
    const later = now.map((p) => ({ ...p, age: p.age + 1 / 60 }));
    expect(cuesOf({ ...before, presents: now }, after({}, { presents: later })), 'already open').toEqual([]);
  });
  it('a crash (once, as it happens)', () => {
    const crashed = at({ crashed: true, stunLeft: 2 });
    expect(cuesOf(before, after({ sleigh: crashed }))).toEqual([{ kind: 'crash' }]);
    expect(cuesOf({ ...before, sleigh: crashed }, after({ sleigh: crashed })), 'still stunned').toEqual([]);
  });
  it('a fuel canister: dropping whistles, caught glugs, lost: nothing', () => {
    expect(cuesOf(before, after({ canisterNews: 'drop' }))).toEqual([{ kind: 'drop' }]);
    expect(cuesOf(before, after({ canisterNews: 'caught' }))).toEqual([{ kind: 'catch' }]);
    expect(cuesOf(before, after({ canisterNews: 'lost' }))).toEqual([]);
  });
  it('the engine stalling coughs to a stop; sputtering or an empty tank: nothing', () => {
    expect(cuesOf({ ...before, sleigh: at({ heat: 0.01 }) }, after({ sleigh: at({ heat: 0 }) }))).toEqual([{ kind: 'stall' }]);
    expect(cuesOf({ ...before, sleigh: at({ heat: 0.3 }) }, after({ sleigh: at({ heat: 0.2 }) })), 'sputter').toEqual([]);
    expect(cuesOf({ ...before, sleigh: at({ fuel: 0.01 }) }, after({ sleigh: at({ fuel: 0 }) })), 'empty').toEqual([]);
  });
  it('Karjupukki: announced, a gift, won over; his arrival, leaving and coal hitting: nothing of their own', () => {
    expect(cuesOf(before, after({ bossNews: 'coming' }))).toEqual([{ kind: 'boss' }]);
    expect(cuesOf(before, after({ bossNews: 'gift' }))).toEqual([{ kind: 'gift' }]);
    expect(cuesOf(before, after({ bossNews: 'won' }))).toEqual([{ kind: 'won' }]);
    for (const news of ['here', 'lost', 'hit'] as const) expect(cuesOf(before, after({ bossNews: news })), news).toEqual([]);
  });
  it('Karjupukki coaling a home: a clunk', () => {
    expect(cuesOf(before, after({ coaling: { home: 'x', points: 10 } }))).toEqual([{ kind: 'coaled' }]);
  });
  it('several in one tick: all of them, landings first', () => {
    const cues = cuesOf(before, after({ canisterNews: 'caught' }, { scored: [landing('rooftop', 2), landing('miss')] }));
    expect(cues).toEqual([{ kind: 'deliver', step: 2 }, { kind: 'miss' }, { kind: 'catch' }]);
  });
});

const ALL: Cue[] = [
  ...[1, 2, 3, 4, 5].map((step) => ({ kind: 'deliver', step }) as Cue),
  { kind: 'miss' }, { kind: 'chute' }, { kind: 'crash' }, { kind: 'drop' }, { kind: 'catch' }, { kind: 'stall' },
  { kind: 'boss' }, { kind: 'gift' }, { kind: 'won' }, { kind: 'coaled' },
];
const label = (c: Cue) => ('step' in c ? `${c.kind} ×${c.step}` : c.kind);
const deliver = (step: number) => recipe({ kind: 'deliver', step });
const bells = (voices: Voice[]) => voices.filter((v) => v.fm && v.wave !== 'noise');
const offKey = (v: Voice) => Math.abs(v.fm!.ratio - Math.round(v.fm!.ratio)) > 0.05;
const tones = (voices: Voice[]) => voices.filter((v) => v.wave !== 'noise');
const loudest = (voices: Voice[]) => Math.max(...voices.map((v) => v.gain));

describe('what each cue sounds like', () => {
  it('every cue has a sound: short (over within 1.2 s) and never loud (a voice ≤ 0.25, all at once ≤ 0.5)', () => {
    for (const c of ALL) {
      const voices = recipe(c);
      expect(voices.length, label(c)).toBeGreaterThan(0);
      for (const v of voices) {
        expect(v.at, label(c)).toBeGreaterThanOrEqual(0);
        expect(v.length, label(c)).toBeGreaterThan(0);
        expect(v.at + v.length, label(c)).toBeLessThanOrEqual(1.2);
        expect(v.gain, label(c)).toBeGreaterThan(0);
        expect(v.gain, label(c)).toBeLessThanOrEqual(0.25);
        const together = voices.filter((w) => w.at <= v.at && v.at < w.at + w.length); // sounding as v starts
        expect(together.reduce((sum, w) => sum + w.gain, 0), label(c)).toBeLessThanOrEqual(0.5);
      }
    }
  });
  it('a delivery: sleigh bells, two strikes at ×1 and one more per step, each step reaching higher', () => {
    for (let step = 1; step <= 5; step++) {
      const strikes = bells(deliver(step));
      expect(strikes.length, `×${step}`).toBe(step + 1);
      for (const b of strikes) expect(offKey(b), `×${step}: an off-key FM ratio, a bell`).toBe(true);
      if (step > 1) expect(Math.max(...strikes.map((b) => b.from)), `×${step}`).toBeGreaterThan(Math.max(...bells(deliver(step - 1)).map((b) => b.from)));
    }
  });
  it('a miss: a soft snowy flump, nothing bright, no louder than a delivery', () => {
    const miss = recipe({ kind: 'miss' });
    for (const v of miss) {
      if (v.wave === 'noise') { expect(v.filter).toBe('lowpass'); expect(Math.max(v.from, v.to ?? 0)).toBeLessThanOrEqual(600); }
      else expect(Math.max(v.from, v.to ?? 0)).toBeLessThanOrEqual(150);
    }
    expect(loudest(miss)).toBeLessThanOrEqual(loudest(deliver(1)));
  });
  it('a parachute: a fwump, band-passed noise opening up, within 0.4 s', () => {
    const chute = recipe({ kind: 'chute' });
    expect(chute.some((v) => v.wave === 'noise' && v.filter === 'bandpass' && (v.to ?? 0) > v.from)).toBe(true);
    for (const v of chute) expect(v.at + v.length).toBeLessThanOrEqual(0.4);
  });
  it('a crash: a low thump, a noise crunch and a rattle of bells', () => {
    const crash = recipe({ kind: 'crash' });
    expect(tones(crash).some((v) => v.from <= 120), 'thump').toBe(true);
    expect(crash.some((v) => v.wave === 'noise'), 'crunch').toBe(true);
    expect(bells(crash).length, 'rattle').toBeGreaterThanOrEqual(2);
  });
  it('a canister dropping: a falling whistle with a vibrato, 0.6 s or longer', () => {
    const drop = recipe({ kind: 'drop' });
    expect(drop.some((v) => v.wave === 'sine' && (v.to ?? Infinity) < v.from && v.vibrato && v.length >= 0.6)).toBe(true);
  });
  it('a canister caught: a rising glug, 3 or more bubbles, each later and higher', () => {
    const bubbles = tones(recipe({ kind: 'catch' }));
    expect(bubbles.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < bubbles.length; i++) {
      expect(bubbles[i]!.at).toBeGreaterThan(bubbles[i - 1]!.at);
      expect(bubbles[i]!.from).toBeGreaterThan(bubbles[i - 1]!.from);
    }
  });
  it('the stall: coughing to a stop, 3 or more putts, slower and slower, never rising', () => {
    const putts = recipe({ kind: 'stall' });
    expect(putts.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < putts.length; i++) {
      expect(putts[i]!.from, 'never rising').toBeLessThanOrEqual(putts[i - 1]!.from);
      if (i > 1) expect(putts[i]!.at - putts[i - 1]!.at, 'gaps growing').toBeGreaterThan(putts[i - 1]!.at - putts[i - 2]!.at);
    }
    for (const p of putts) expect((p.to ?? p.from) <= p.from, 'never rising').toBe(true);
  });
  it('Karjupukki announced: a low grunt (noise under 600 Hz) and a horn (a tone under 150 Hz)', () => {
    const boss = recipe({ kind: 'boss' });
    expect(boss.some((v) => v.wave === 'noise' && v.filter === 'lowpass' && Math.max(v.from, v.to ?? 0) <= 600), 'grunt').toBe(true);
    expect(tones(boss).some((v) => v.from <= 150), 'horn').toBe(true);
  });
  it('a home coaled: a dull clunk, low noise (under 500 Hz) and a low tone (under 120 Hz)', () => {
    const clunk = recipe({ kind: 'coaled' });
    expect(clunk.some((v) => v.wave === 'noise' && Math.max(v.from, v.to ?? 0) <= 500)).toBe(true);
    expect(tones(clunk).some((v) => v.from <= 120)).toBe(true);
    expect(bells(clunk), 'nothing bright').toEqual([]);
  });
  it('a gift for him: a bell ringing twice', () => {
    expect(bells(recipe({ kind: 'gift' })).length).toBe(2);
  });
  it('won over: a long jingle, more strikes than a ×5 delivery, reaching higher', () => {
    const won = bells(recipe({ kind: 'won' }));
    expect(won.length).toBeGreaterThan(bells(deliver(5)).length);
    expect(Math.max(...won.map((b) => b.from))).toBeGreaterThan(Math.max(...bells(deliver(5)).map((b) => b.from)));
    for (const b of won) expect(offKey(b)).toBe(true);
  });
  it('one soft reverb, like a snowy night: a 1.5–3 s tail, mixed in at 0.15–0.35', () => {
    expect(REVERB.seconds).toBeGreaterThanOrEqual(1.5);
    expect(REVERB.seconds).toBeLessThanOrEqual(3);
    expect(REVERB.wet).toBeGreaterThanOrEqual(0.15);
    expect(REVERB.wet).toBeLessThanOrEqual(0.35);
  });
});
