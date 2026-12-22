// The score feed: one line per landing, down the right side of the screen like
// a stream's chat, so you see how a present did while already aiming the next.
// Misses get cheerful words too: missing is a little game of its own. After
// each points line, residents' or passers-by's comments trickle in
// (comments.ts); the feed holds them until their time comes.
import { CANISTER_FUEL, SPUTTER } from '../sim/config';
import { leakAhead } from '../sim/engine';
import type { Sleigh } from '../sim/flight';
import type { Scored } from '../sim/presents';
import type { CanisterNews, Run } from '../sim/run';
import type { BossNews } from '../sim/boss';
import { winBonus } from '../sim/boss';
import { bossComments, commentsFor, engineComments, leakComments, type Comment, type EngineNews } from './comments';
import { signed } from './hud';

export interface FeedEntry {
  kind: 'score' | 'comment' | 'lost' | 'fuel' | 'leak' | 'boss' | 'coal';
  name?: string; // who commented
  about?: EngineNews; // a viewer's comment on the engine
  due?: number; // a queued comment's own time; it shows at `at`, no sooner
  id: number; // the present's
  text: string;
  points: number;
  at: number; // game time it landed, s
}

// What happened in a tick that the feed reports. All optional: nothing new
// by default.
export interface FeedNews {
  scored?: readonly Scored[]; // presents that landed
  lostStreak?: number; // a streak that just broke (2+ gets a line)
  canister?: CanisterNews | null; // a fuel canister dropped, caught or lost
  engine?: EngineNews | null; // the engine started to sputter, stalled or ran dry
  leak?: number; // the fuel a crash that just happened will leak
  boss?: { news: BossNews; gifts: number; needs: number; bonus?: number }; // Karjupukki's news, his gifts so far, what it takes (won: the bonus)
  coaled?: number; // he coaled a home of yours: the points it cost
}

const FEED_LIFE = 8; // seconds a line stays
const FEED_LINES = 16; // at most this many on screen
const DIM_AFTER = 5; // s: older lines are dimmed
const PACE = 0.5; // s: queued comments come at most this often
const MAX_WAITING = 20; // queued comments beyond this: the oldest waiting are skipped

const WORDS = {
  chimney: ['Down the chimney!', 'Ho-ho-hole in one!', 'Straight down the flue!', 'Bullseye, Santa style!'],
  rooftop: ['Special delivery', 'Right on the roof', 'Delivered with love', 'Rooftop drop'],
  again: ['Already has one', 'Twice as nice?', 'Spoiled rotten', 'Seconds, anyone?'],
  miss: ['Splat', 'A gift for the pavement', 'So close!', 'The street says thanks'],
  autofire: ['Street confetti', 'Snow angel', 'Carpet bombing!', 'Making it rain', 'Gift storm'],
};

export function feedLine(s: Scored): string {
  const words = s.outcome === 'miss' && s.autofire ? WORDS.autofire : WORDS[s.outcome];
  const streak = s.multiplier >= 2 ? ` ×${s.multiplier}` : '';
  return `${signed(s.points)} ${words[(s.id - 1) % words.length]}${streak}`;
}

const FUEL_LINES: Record<CanisterNews, string> = { drop: 'FUEL DROP!', caught: `+${CANISTER_FUEL} FUEL`, lost: 'Fuel drop lost' };

// Karjupukki's lines; none for his arrival or his coal hitting (the crash's leak line says it).
function bossLine({ news, gifts, needs, bonus = 0 }: NonNullable<FeedNews['boss']>): string | null {
  if (news === 'coming') return 'KARJUPUKKI IS COMING!';
  if (news === 'gift') return `Gift for Karjupukki! ${gifts}/${needs}`;
  if (news === 'won') return `${signed(bonus)} KARJUPUKKI IS PLEASED!`;
  if (news === 'lost') return 'Karjupukki flew off';
  return null;
}

// The feed after a tick's news. Lines older than FEED_LIFE (counted from
// when they showed) go. News shows at once: each landing's points line, a
// "streak lost" line if a streak of 2+ just broke, a line if a fuel canister
// dropped, was caught or was lost, viewers on the engine news (not again
// while they're still in the feed), a crash's fuel leak, Karjupukki's news
// with the viewers' comments on it, and a home he coaled. Residents',
// passers-by's and the street's comments on a leak queue (see queue()).
export function updateFeed(feed: readonly FeedEntry[], now: number, news: FeedNews = {}): FeedEntry[] {
  const { scored = [], lostStreak = 0, canister = null, engine = null, leak = 0, boss, coaled } = news;
  const bossSays = boss ? bossLine(boss) : null;
  const bossChat = boss && (boss.news === 'coming' || boss.news === 'won' || boss.news === 'lost') ? bossComments(boss.news, now) : [];
  const kept = feed.filter((e) => now - e.at <= FEED_LIFE);
  const sayEngine = engine !== null && !kept.some((e) => e.about === engine);
  const queued = (id: number) => (c: Comment): FeedEntry =>
    ({ kind: 'comment', id, name: c.name, text: c.text, points: 0, at: c.at, due: c.at });
  const fresh = [
    ...scored.flatMap((s) => commentsFor(s, now).map(queued(s.id))),
    ...(leak > 0 ? leakComments(now).map(queued(0)) : []),
  ];
  const isWaiting = (e: FeedEntry) => e.due !== undefined && e.at > now;
  return [
    ...kept.filter((e) => !isWaiting(e)),
    ...scored.map((s): FeedEntry => ({ kind: 'score', id: s.id, text: feedLine(s), points: s.points, at: now })),
    ...(lostStreak >= 2 ? [{ kind: 'lost' as const, id: 0, text: `Streak of ${lostStreak} lost`, points: 0, at: now }] : []),
    ...(canister ? [{ kind: 'fuel' as const, id: 0, text: FUEL_LINES[canister], points: 0, at: now }] : []),
    ...(leak > 0 ? [{ kind: 'leak' as const, id: 0, text: `Fuel leak −${Math.ceil(leak)}`, points: 0, at: now }] : []),
    ...(bossSays ? [{ kind: 'boss' as const, id: 0, text: bossSays, points: 0, at: now }] : []),
    ...(coaled !== undefined ? [{ kind: 'coal' as const, id: 0, text: `Coal! ${signed(-coaled)}`, points: -coaled, at: now }] : []),
    ...bossChat.map((c): FeedEntry => ({ kind: 'comment', id: 0, name: c.name, text: c.text, points: 0, at: c.at })),
    ...(sayEngine ? engineComments(engine, now).map((c): FeedEntry => ({ kind: 'comment', id: 0, about: engine, name: c.name, text: c.text, points: 0, at: c.at })) : []),
    ...queue(kept, [...kept.filter(isWaiting), ...fresh], now),
  ];
}

// The comment queue: first come, first shown, each when its time is due but
// no sooner than PACE after the one before; at most MAX_WAITING wait (the
// oldest waiting are skipped). Recomputed every update, it gives the same
// times again until something new joins.
function queue(kept: readonly FeedEntry[], waiting: FeedEntry[], now: number): FeedEntry[] {
  let last = Math.max(-Infinity, ...kept.filter((e) => e.due !== undefined && e.at <= now).map((e) => e.at));
  return waiting.slice(-MAX_WAITING).map((e) => {
    last = Math.max(e.due!, last + PACE);
    return { ...e, at: last };
  });
}

// A tick's news, read off the run after it (before: the sleigh a tick ago).
export function newsOf(before: Sleigh, run: Run): FeedNews {
  return {
    scored: run.cannon.scored,
    lostStreak: run.cannon.lostStreak,
    canister: run.canisterNews,
    engine: engineNews(before, run.sleigh),
    leak: crashLeak(before, run.sleigh),
    ...(run.bossNews && {
      boss: { news: run.bossNews, gifts: run.boss?.gifts ?? 0, needs: run.boss?.needs ?? 0, ...(run.bossNews === 'won' && { bonus: winBonus(run.sleigh.fuel) }) },
    }),
    ...(run.coaling && { coaled: run.coaling.points }),
  };
}

// What happened to the engine between two sleigh states, if anything worth
// a comment: it stalled, the tank ran empty, or it started to sputter (the
// most serious if several at once).
export function engineNews(before: Sleigh, after: Sleigh): EngineNews | null {
  if (before.heat > 0 && after.heat <= 0) return 'stall';
  if (before.fuel > 0 && after.fuel <= 0) return 'empty';
  if (before.heat >= SPUTTER && after.heat < SPUTTER) return 'sputter';
  return null;
}

// The fuel a crash that just happened will leak (between two sleigh states), else 0.
export function crashLeak(before: Sleigh, after: Sleigh): number {
  return !before.crashed && after.crashed ? leakAhead(after) : 0;
}

// What's on screen: the lines whose time has come, oldest first, the last FEED_LINES.
export function showFeed(feed: readonly FeedEntry[], now: number): FeedEntry[] {
  return feed.filter((e) => e.at <= now).sort((a, b) => a.at - b.at).slice(-FEED_LINES);
}

// The list on screen, as HTML: one <li> per line showing, classed by kind
// (index.html styles them), dimmed after DIM_AFTER. All text comes from the
// game's own fixed lists, so it goes in as it is.
export function feedHtml(feed: readonly FeedEntry[], now: number): string {
  return showFeed(feed, now)
    .map((e) => {
      const old = now - e.at > DIM_AFTER ? ' old' : '';
      if (e.kind === 'comment') return `<li class="comment${old}"><span class="who">${e.name}</span> ${e.text}</li>`;
      const kind = e.kind !== 'score' ? e.kind : `score ${e.points > 0 ? 'hit' : e.points < 0 ? 'miss' : 'again'}`;
      return `<li class="${kind}${old}">${e.text}</li>`;
    })
    .join('');
}
