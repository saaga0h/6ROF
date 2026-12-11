// The score feed: one line per landing, down the right side of the screen like
// a stream's chat, so you see how a present did while already aiming the next.
// Misses get cheerful words too: missing is a little game of its own.
import { MAX_STREAK } from '../sim/config';
import type { Scored } from '../sim/presents';

export interface FeedEntry {
  id: number; // the present's
  text: string;
  points: number;
  at: number; // game time it landed, s
}

const FEED_LIFE = 6; // seconds a line stays
const FEED_LINES = 6; // at most this many at once

const WORDS = {
  chimney: ['Down the chimney!', 'Ho-ho-hole in one!', 'Straight down the flue!', 'Bullseye, Santa style!'],
  rooftop: ['Special delivery', 'Right on the roof', 'Delivered with love', 'Rooftop drop'],
  again: ['Already has one', 'Twice as nice?', 'Spoiled rotten', 'Seconds, anyone?'],
  miss: ['Splat', 'A gift for the pavement', 'So close!', 'The street says thanks'],
  autofire: ['Street confetti', 'Snow angel', 'Carpet bombing!', 'Making it rain', 'Gift storm'],
};

const signed = (points: number) => (points > 0 ? `+${points}` : points < 0 ? `−${-points}` : '0');

export function feedLine(s: Scored): string {
  const words = s.outcome === 'miss' && s.autofire ? WORDS.autofire : WORDS[s.outcome];
  const streak = s.multiplier >= 2 ? ` ×${s.multiplier}` : '';
  return `${signed(s.points)} ${words[(s.id - 1) % words.length]}${streak}`;
}

// Drop lines older than FEED_LIFE, add the new ones at the bottom (then a
// "streak lost" line if a streak of 2+ just broke), keep the last FEED_LINES.
export function updateFeed(feed: readonly FeedEntry[], scored: readonly Scored[], now: number, lostStreak = 0): FeedEntry[] {
  return [
    ...feed.filter((e) => now - e.at <= FEED_LIFE),
    ...scored.map((s) => ({ id: s.id, text: feedLine(s), points: s.points, at: now })),
    ...(lostStreak >= 2 ? [{ id: 0, text: `Streak of ${lostStreak} lost`, points: 0, at: now }] : []),
  ].slice(-FEED_LINES);
}

// The score line: "SCORE 135", plus " ×3" while a streak of 2+ is on (the
// multiplier, so at most ×MAX_STREAK).
export function scoreText(score: number, streak: number): string {
  return `SCORE ${signed(score).replace('+', '')}${streak >= 2 ? ` ×${Math.min(streak, MAX_STREAK)}` : ''}`;
}
