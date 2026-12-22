// Mouse sensitivity and the wheel (Day 16, round 2 of the wheel): the wheel
// sets how far the aim moves per pixel of mouse (×0.3 to ×4, to begin
// with ×0.5: the user finds ×0.4–0.6 right on a trackpad; it was ×1.5).
// Spec, as agreed with the user:
// - By how far you scroll, not by how many wheel events come: every 100 px of
//   scroll (one mouse wheel notch) changes it by 10%, scrolling up raises it,
//   down lowers it. A trackpad swipe, dozens of small events, changes it as
//   much as the same distance on a wheel: gradual, not ×0.3 to ×4 at once
//   (the bug: every event was 10%).
// - Firefox counts a wheel notch in lines (3 lines = one notch) and some mice
//   in pages (1 page = one notch).
// - Never under ×0.3 nor over ×4.
// - The keys too (Day 16, for when scrolling feels odd or happens by
//   accident): - lowers it and + raises it, one notch (10%) a press. By the
//   character the key types (KeyboardEvent.key), not its position: on a
//   Finnish keyboard + sits where US layouts have -. = raises it too (+
//   unshifted on US layouts); the numpad types - and + as well. Other keys
//   don't touch it.
// (Remembered per browser; once reset to the default, as the old setting
// could be stuck at an end: tests/e2e/flight.spec.ts.)
import { describe, expect, it } from 'vitest';
import { DEFAULT_SENSITIVITY, sensitivityAfter, sensitivityAfterKey } from '../../src/sim/input';
import { near } from './helpers';

const PIXELS = 0;
const LINES = 1;
const PAGES = 2;
const scroll = (s: number, deltas: number[], mode = PIXELS) => deltas.reduce((acc, d) => sensitivityAfter(acc, d, mode), s);

describe('the wheel and the mouse sensitivity', () => {
  it('×0.5 to begin with', () => {
    expect(DEFAULT_SENSITIVITY).toBe(0.5);
  });
  it('one notch (100 px): 10% up when scrolling up, 10% down when down', () => {
    near(sensitivityAfter(1.5, -100, PIXELS), 1.65, 1e-9, 'up');
    near(sensitivityAfter(1.5, 100, PIXELS), 1.5 / 1.1, 1e-9, 'down');
  });
  it('a trackpad swipe of many small events changes it by the distance: 60 × 5 px = three notches', () => {
    near(scroll(1.5, Array(60).fill(-5)), 1.5 * 1.1 ** 3, 1e-9, 'up');
    near(scroll(1.5, Array(60).fill(5)), 1.5 / 1.1 ** 3, 1e-9, 'down');
    near(sensitivityAfter(1.5, -1, PIXELS), 1.5 * 1.1 ** 0.01, 1e-9, 'a 1 px nudge: next to nothing');
  });
  it('Firefox\'s lines: 3 lines are one notch; pages: one page is one notch', () => {
    near(sensitivityAfter(1.5, -3, LINES), 1.65, 1e-9, 'lines');
    near(sensitivityAfter(1.5, -1, PAGES), 1.65, 1e-9, 'pages');
  });
  it('never under ×0.3 nor over ×4', () => {
    expect(scroll(1.5, Array(100).fill(-100))).toBe(4);
    expect(scroll(1.5, Array(100).fill(100))).toBe(0.3);
  });
});

describe('the - and + keys and the mouse sensitivity', () => {
  it('- lowers it one notch (10%), + raises it one notch', () => {
    near(sensitivityAfterKey(1.5, '-')!, 1.5 / 1.1, 1e-9, '-');
    near(sensitivityAfterKey(1.5, '+')!, 1.65, 1e-9, '+');
  });
  it('= raises it too: + without Shift on US layouts', () => {
    near(sensitivityAfterKey(1.5, '=')!, 1.65, 1e-9, '=');
  });
  it('never under ×0.3 nor over ×4', () => {
    expect(sensitivityAfterKey(0.3, '-')).toBe(0.3);
    expect(sensitivityAfterKey(4, '+')).toBe(4);
  });
  it('other keys leave it alone', () => {
    for (const key of ['a', 'm', ' ', '0', '´', '_']) expect(sensitivityAfterKey(1.5, key)).toBeUndefined();
  });
});
