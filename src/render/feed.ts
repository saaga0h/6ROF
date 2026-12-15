// The score feed: one line per landing, down the right side of the screen like
// a stream's chat, so you see how a present did while already aiming the next.
// Misses get cheerful words too: missing is a little game of its own. After
// each points line, residents' or passers-by's comments trickle in
// (comments.ts); the feed holds them until their time comes.
import { MAX_STREAK } from '../sim/config';
import { commentsFor } from './comments';
import type { Scored } from '../sim/presents';
import type { CanisterNews } from '../sim/run';
import { CANISTER_FUEL } from '../sim/config';

export interface FeedEntry {
  kind: 'score' | 'comment' | 'lost' | 'fuel';
  name?: string; // who commented
  id: number; // the present's
  text: string;
  points: number;
  at: number; // game time it landed, s
}

const FEED_LIFE = 6; // seconds a line stays
const FEED_LINES = 8; // at most this many on screen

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

const FUEL_LINES: Record<CanisterNews, string> = { drop: 'FUEL DROP!', caught: `+${CANISTER_FUEL} FUEL`, lost: 'Fuel drop lost' };

// Drop lines older than FEED_LIFE; add each landing's points line and its
// coming comments, then a "streak lost" line if a streak of 2+ just broke,
// then a line if a fuel canister dropped, was caught or was lost.
export function updateFeed(feed: readonly FeedEntry[], scored: readonly Scored[], now: number, lostStreak = 0, canister: CanisterNews | null = null): FeedEntry[] {
  return [
    ...feed.filter((e) => now - e.at <= FEED_LIFE),
    ...scored.flatMap((s): FeedEntry[] => [
      { kind: 'score', id: s.id, text: feedLine(s), points: s.points, at: now },
      ...commentsFor(s, now).map((c): FeedEntry => ({ kind: 'comment', id: s.id, name: c.name, text: c.text, points: 0, at: c.at })),
    ]),
    ...(lostStreak >= 2 ? [{ kind: 'lost' as const, id: 0, text: `Streak of ${lostStreak} lost`, points: 0, at: now }] : []),
    ...(canister ? [{ kind: 'fuel' as const, id: 0, text: FUEL_LINES[canister], points: 0, at: now }] : []),
  ];
}

// What's on screen: the lines whose time has come, oldest first, the last FEED_LINES.
export function showFeed(feed: readonly FeedEntry[], now: number): FeedEntry[] {
  return feed.filter((e) => e.at <= now).sort((a, b) => a.at - b.at).slice(-FEED_LINES);
}

// The score line: "SCORE 135", plus " ×3" while a streak of 2+ is on (the
// multiplier, so at most ×MAX_STREAK).
export function scoreText(score: number, streak: number): string {
  return `SCORE ${signed(score).replace('+', '')}${streak >= 2 ? ` ×${Math.min(streak, MAX_STREAK)}` : ''}`;
}

// The best score (run.ts), the same way: "BEST n".
export function bestText(best: number): string {
  return `BEST ${signed(best).replace('+', '')}`;
}
