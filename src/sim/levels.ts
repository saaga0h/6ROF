// Difficulty levels: each level is a set of helpers, and old school also adds
// wind (a rule, see Rules below), and Karjupukki gets harder level by level.
// Otherwise what changes is only what the player is shown.
// Future helpers (sonar, gift/cat radar, cockpit view — see IDEAS.md) get a
// flag here, on for easy, off for old school.
import type { BossRules } from './boss';
import { BOSS_GIFTS, BOSS_GIFTS_HARD, BOSS_GIFTS_OLDSCHOOL, COAL_SPREAD, COAL_SPREAD_OLDSCHOOL } from './config';

export type Level = 'easy' | 'hard' | 'oldschool';
export const LEVELS: readonly Level[] = ['easy', 'hard', 'oldschool'];

export interface Helpers {
  landingMarker: boolean; // where a present fired now would land, gold if it would deliver
  deliveredGlow: boolean; // homes that got a present glow
}

const HELPERS: Record<Level, Helpers> = {
  easy: { landingMarker: true, deliveredGlow: true },
  hard: { landingMarker: false, deliveredGlow: true },
  oldschool: { landingMarker: false, deliveredGlow: true }, // the glow stays: a delivery shows on the house
};

export function helpersFor(level: Level): Helpers {
  return HELPERS[level];
}

// Rules a level changes: old school is meant to be harder than hard, not just
// hard without helpers. Easy and hard play by the same rules, but for how
// hard Karjupukki is to win over.
export interface Rules {
  wind: boolean; // base wind and gusts (src/sim/wind.ts)
  boss: BossRules; // Karjupukki (Day 16): the gifts it takes to win him over, how far off his coal can be
}

const RULES: Record<Level, Rules> = {
  easy: { wind: false, boss: { gifts: BOSS_GIFTS, spread: COAL_SPREAD } },
  hard: { wind: false, boss: { gifts: BOSS_GIFTS_HARD, spread: COAL_SPREAD } },
  oldschool: { wind: true, boss: { gifts: BOSS_GIFTS_OLDSCHOOL, spread: COAL_SPREAD_OLDSCHOOL } },
};

export function rulesFor(level: Level): Rules {
  return RULES[level];
}

const isLevel = (s: string | null): s is Level => (LEVELS as readonly string[]).includes(s ?? '');

// ?level= in the URL wins, then the remembered choice, then hard.
export function levelFrom(urlParam: string | null, stored: string | null): Level {
  if (isLevel(urlParam)) return urlParam;
  if (isLevel(stored)) return stored;
  return 'hard';
}
