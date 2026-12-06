// Chimneys are obstacles: the normal bounce-or-crash rules apply to them.
// A house 10 m tall with one chimney (2.5 m) straight ahead of the sleigh.
import { describe, expect, it } from 'vitest';
import type { Building } from '../../src/sim/city';
import { NO_CONTROLS, step, type Sleigh } from '../../src/sim/flight';
import { at, cityWith } from './helpers';

const HOUSE: Building = {
  minX: -6, maxX: 6, minZ: -40, maxZ: -30, height: 10, shade: 0, kind: 'house',
  chimneys: [{ minX: -0.6, maxX: 0.6, minZ: -30.6 - 1.2, maxZ: -30.6, base: 10, top: 12.5 }],
};
const city = cityWith([HOUSE]);

function contact(start: Sleigh, seconds = 3): Sleigh | undefined {
  let s = start;
  for (let i = 0; i < seconds * 60; i++) {
    const next = step(s, NO_CONTROLS, 1 / 60, city);
    const bumped = Math.hypot(next.knockX, next.knockY, next.knockZ) > Math.hypot(s.knockX, s.knockY, s.knockZ);
    if (next.crashed || bumped) return next;
    s = next;
  }
  return undefined;
}

describe('chimneys are obstacles', () => {
  it('flying above the roof but below the chimney top, you hit the chimney', () => {
    // Sleigh radius 1.5: at 12 m it clears the 10 m roof but not the 12.5 m chimney.
    const hit = contact(at({ y: 12 }));
    expect(hit).toBeDefined();
    expect(hit!.z).toBeGreaterThan(-31.8); // stopped at the chimney, not past it
  });
  it('head-on into a chimney is a crash', () => {
    expect(contact(at({ y: 12 }))!.crashed).toBe(true);
  });
  it('flying clear above the chimney top, nothing happens', () => {
    expect(contact(at({ y: 14.5 }))).toBeUndefined();
  });
  it('flying past beside the chimney, above the roof, nothing happens', () => {
    expect(contact(at({ x: 3, y: 12 }))).toBeUndefined();
  });
});
