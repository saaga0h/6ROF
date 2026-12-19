// Day 14: on easy the home a present fired now would deliver to glows gold
// with a slow pulse (the home in sight), so it reads apart from the delivered
// homes' steady amber glow.
//
// Spec: how much gold light it adds goes smoothly up and down every 1.6 s,
// between 0.12 and 0.3: a highlight, not a glare (Day 14, round 2: 0.35–0.85
// was blinding), never gone, so it is always seen.
import { describe, expect, it } from 'vitest';
import { PULSE, glowAt } from '../../src/render/homeInSight';

const samples = Array.from({ length: 161 }, (_, i) => (i / 160) * PULSE); // one pulse, 0.01 s apart

describe('the home in sight', () => {
  it('pulses every 1.6 s', () => {
    expect(PULSE).toBe(1.6);
    for (const t of samples) expect(glowAt(t + PULSE)).toBeCloseTo(glowAt(t), 9);
  });
  it('between 0.12 and 0.3: a highlight, never gone', () => {
    const glows = samples.map(glowAt);
    expect(Math.min(...glows)).toBeCloseTo(0.12, 2);
    expect(Math.max(...glows)).toBeCloseTo(0.3, 2);
  });
  it('smoothly: no jumps between frames', () => {
    for (const t of samples) expect(Math.abs(glowAt(t + 1 / 60) - glowAt(t))).toBeLessThan(0.02);
  });
});
