// Difficulty levels (Day 7, rounds 2–3): a level is a set of helpers, plus the
// one rule a level changes (wind, old school only).
// - easy: every helper on (landing marker, delivered homes glow).
// - hard (the default): no landing marker; delivered homes still glow.
// - old school: every helper off except the delivered-home glow, which stays on
//   every level for now (the user: a delivery should show on the house). The
//   same helpers as hard until more helpers arrive.
// Old school also has wind (a rule, not a helper: the user wants old school
// to be harder than hard). See tests/unit/wind.test.ts.
// Day 16, Karjupukki (tests/unit/boss.test.ts) is harder to win over level by
// level: easy 5 gifts (his coal off by up to 4 m), hard 7 (4 m), old school 9
// and a better aim (3 m).
// The level comes from ?level= in the URL if valid, else the remembered
// choice if valid, else hard.
import { describe, expect, it } from 'vitest';
import { LEVELS, helpersFor, levelFrom, rulesFor } from '../../src/sim/levels';

describe('what each level turns on', () => {
  it('easy: everything', () => {
    expect(helpersFor('easy')).toEqual({ landingMarker: true, deliveredGlow: true });
  });
  it('hard: the glow, no marker', () => {
    expect(helpersFor('hard')).toEqual({ landingMarker: false, deliveredGlow: true });
  });
  it('old school: for now the same as hard; the glow stays', () => {
    expect(helpersFor('oldschool')).toEqual({ landingMarker: false, deliveredGlow: true });
  });
  it('three levels, easiest first', () => {
    expect(LEVELS).toEqual(['easy', 'hard', 'oldschool']);
  });
});

describe('the rules each level changes', () => {
  it('wind only on old school; Karjupukki: 5, 7 and 9 gifts, his coal off by up to 4, 4 and 3 m', () => {
    expect(rulesFor('easy')).toEqual({ wind: false, boss: { gifts: 5, spread: 4 } });
    expect(rulesFor('hard')).toEqual({ wind: false, boss: { gifts: 7, spread: 4 } });
    expect(rulesFor('oldschool')).toEqual({ wind: true, boss: { gifts: 9, spread: 3 } });
  });
});

describe('which level is on', () => {
  it('nothing chosen: hard', () => {
    expect(levelFrom(null, null)).toBe('hard');
  });
  it('the remembered choice', () => {
    expect(levelFrom(null, 'easy')).toBe('easy');
    expect(levelFrom(null, 'oldschool')).toBe('oldschool');
  });
  it('the URL wins over the remembered choice', () => {
    expect(levelFrom('oldschool', 'easy')).toBe('oldschool');
  });
  it('nonsense is ignored', () => {
    expect(levelFrom('impossible', 'easy')).toBe('easy');
    expect(levelFrom('', 'nightmare')).toBe('hard');
    expect(levelFrom('EASY', null)).toBe('hard'); // exact names only
  });
});
