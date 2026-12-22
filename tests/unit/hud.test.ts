// The HUD's text (Day 13, tidied out of main.ts; how it looked before stays):
// - SCORE n (a real minus sign), plus " ×N" while a streak of 2 or more is on
//   (N capped at 5, the multiplier). BEST n the same way, no streak.
// - FUEL n: the fuel rounded up, so 0 only when the tank is empty.
// - The flight line: ALT (height above the ground there), HDG (a compass: 0
//   north = −z, 90 east = +x) and SPD (0 while crashed), each rounded to 3
//   digits, two spaces apart: "ALT 012  HDG 090  SPD 024".
// - The keys line shows what the browser sent: the held game keys as symbols
//   in a fixed order (▲ ▼ ◀ ▶ A D S ⇧ ⇧ ␣), "·" if none, then the mouse: a
//   dot lit while it moves (● / ○), LOCK or STICK, and the sensitivity "×1.5".
// - The banner: "CRASHED! 2.3" (stun left, 1 decimal) while crashed, else none.
// - Karjupukki (Day 16): while he's coming, "KARJUPUKKI IN n" (seconds,
//   rounded up); while he's here, "KARJUPUKKI g/n · t s" (gifts so far, the
//   gifts it takes on this level, the seconds he has left, rounded up); else none. The end screen (round 2):
//   "KARJUPUKKI WON OVER!" when the run won him over, else nothing; round 6:
//   for a near-perfect win (no crash at all, at least 20 deliveries, at least
//   95% of landed presents delivered) also "Congrats, you are hired! Your new
//   address is Korvatunturi, 99999." (the line kept in IDEAS.md for this).
import { describe, expect, it } from 'vitest';
import { bannerText, bestText, bossText, flightText, fuelText, keysText, scoreText, wonText } from '../../src/render/hud';
import { summon } from '../../src/sim/boss';
import { EMPTY, at, cityWith } from './helpers';

describe('score, best and fuel', () => {
  it('the score: plain, with a real minus sign, and ×N while a streak of 2+ is on (at most ×5)', () => {
    expect(scoreText(0, 0)).toBe('SCORE 0');
    expect(scoreText(-7, 0)).toBe('SCORE −7');
    expect(scoreText(10, 1)).toBe('SCORE 10');
    expect(scoreText(30, 2)).toBe('SCORE 30 ×2');
    expect(scoreText(200, 7)).toBe('SCORE 200 ×5');
  });
  it('the best: plain, with a real minus sign', () => {
    expect(bestText(120)).toBe('BEST 120');
    expect(bestText(-7)).toBe('BEST −7');
  });
  it('fuel: rounded up, 0 only when empty', () => {
    expect(fuelText(100)).toBe('FUEL 100');
    expect(fuelText(99.2)).toBe('FUEL 100');
    expect(fuelText(0.01)).toBe('FUEL 1');
    expect(fuelText(0)).toBe('FUEL 0');
  });
});

describe('the flight line', () => {
  it('height, compass and speed, 3 digits each', () => {
    expect(flightText(at({ y: 12, heading: 0, speed: 24 }), EMPTY)).toBe('ALT 012  HDG 000  SPD 024');
  });
  it('the compass: 0 north, 90 east, 180 south, 270 west', () => {
    const hdg = (heading: number) => flightText(at({ heading }), EMPTY).split('  ')[1];
    expect(hdg(0)).toBe('HDG 000');
    expect(hdg(-Math.PI / 2)).toBe('HDG 090');
    expect(hdg(Math.PI)).toBe('HDG 180');
    expect(hdg(Math.PI / 2)).toBe('HDG 270');
  });
  it('the height above the ground there, not above sea level; rounded', () => {
    const hill = cityWith([], () => 30);
    expect(flightText(at({ y: 42, speed: 23.6 }), hill)).toBe('ALT 012  HDG 000  SPD 024');
  });
  it('crashed: speed 0', () => {
    expect(flightText(at({ y: 12, crashed: true, stunLeft: 1 }), EMPTY)).toBe('ALT 012  HDG 000  SPD 000');
  });
});

describe('the keys line', () => {
  it('held keys in a fixed order, then the mouse', () => {
    expect(keysText(new Set(['ShiftLeft', 'ArrowUp']), { live: true, mode: 'delta', sensitivity: 1.5 })).toBe('▲ ⇧  MOUSE ● LOCK ×1.5');
    expect(keysText(new Set(['Space', 'ArrowLeft', 'KeyD']), { live: false, mode: 'stick', sensitivity: 2 })).toBe('◀ D ␣  MOUSE ○ STICK ×2.0');
  });
  it('nothing held: a dot; keys that aren\'t the game\'s don\'t show', () => {
    expect(keysText(new Set(['KeyQ']), { live: false, mode: 'stick', sensitivity: 1 })).toBe('·  MOUSE ○ STICK ×1.0');
  });
  it('muted (M, Day 14): ♪ OFF at the end; with sound on, nothing more', () => {
    expect(keysText(new Set(), { live: false, mode: 'stick', sensitivity: 1 }, true)).toBe('·  MOUSE ○ STICK ×1.0  ♪ OFF');
    expect(keysText(new Set(), { live: false, mode: 'stick', sensitivity: 1 }, false)).toBe('·  MOUSE ○ STICK ×1.0');
  });
});

describe('the banner', () => {
  it('CRASHED! with the stun left while crashed; none otherwise', () => {
    expect(bannerText(at({ crashed: true, stunLeft: 2.34 }))).toBe('CRASHED! 2.3');
    expect(bannerText(at({}))).toBe(null);
  });
});

describe('Karjupukki', () => {
  it('coming: the seconds until he arrives; here: gifts and the seconds he has left; else nothing', () => {
    expect(bossText({ ...summon(), arrivesIn: 4.2 })).toBe('KARJUPUKKI IN 5');
    expect(bossText({ ...summon(), arrivesIn: 0, age: 16.5, gifts: 2 })).toBe('KARJUPUKKI 2/5 · 44 s');
    expect(bossText({ ...summon(), arrivesIn: 0, age: 0, gifts: 0 })).toBe('KARJUPUKKI 0/5 · 60 s');
    expect(bossText({ ...summon({ gifts: 9, spread: 3 }), arrivesIn: 0, age: 30, gifts: 4 })).toBe('KARJUPUKKI 4/9 · 30 s');
    expect(bossText(null)).toBe(null);
  });
  it('the end screen: a win line when the run won him over', () => {
    const clean = { deliveries: 95, misses: 4, again: 1, crashes: 0 };
    const HIRED = 'Congrats, you are hired! Your new address is Korvatunturi, 99999.';
    expect(wonText(false, clean)).toBe(null);
    expect(wonText(true, { ...clean, deliveries: 94, misses: 5 })).toEqual({ won: 'KARJUPUKKI WON OVER!', hired: null });
    expect(wonText(true, clean), '95 of 100: near-perfect').toEqual({ won: 'KARJUPUKKI WON OVER!', hired: HIRED });
    expect(wonText(true, { ...clean, crashes: 1 })!.hired, 'one crash').toBe(null);
    expect(wonText(true, { deliveries: 19, misses: 0, again: 0, crashes: 0 })!.hired, 'under 20 deliveries').toBe(null);
    expect(wonText(true, { deliveries: 20, misses: 0, again: 0, crashes: 0 })!.hired).toBe(HIRED);
  });
});
