// The score feed (Day 8): a live feed down the right side of the screen, like
// a stream's chat, so you see how a present did while already aiming the next.
// - One line per landing: the points (+25, +10, 0, −1, −3; a real minus sign)
//   and a word for how it went. Each kind of landing has its own words —
//   chimney, rooftop, again, miss, autofire miss — and misses get cheerful
//   ones too: missing is a little game of its own.
// - The word is picked by the present's id: the same present always gets the
//   same word, but a run of presents gets some variety.
// - Newest line at the bottom; a line stays 6 s.
// - Day 9: residents' (or passers-by's) comments follow each landing's points
//   line, trickling in over ~3 s (tests/unit/comments.test.ts). The feed keeps
//   them until their time comes; `showFeed` is what's on screen: lines whose
//   time has come, newest at the bottom, at most 8 (was 6, before comments).
// - Streak (round 2): a delivery at ×2 or more ends with " ×N". A broken
//   streak of 2 or more gets its own line, "Streak of N lost", after the miss.
// - The score reads "SCORE n" (real minus sign), plus " ×N" while a streak of
//   2 or more is on (N capped at 5, the multiplier).
// - Fuel canisters (Day 11): a line of their own when one drops ("FUEL
//   DROP!"), is caught ("+30 FUEL") or is lost ("Fuel drop lost"), after that
//   step's landings. No news, no line.
import { describe, expect, it } from 'vitest';
import { commentsFor } from '../../src/render/comments';
import { feedLine, scoreText, showFeed, updateFeed, type FeedEntry } from '../../src/render/feed';
import type { Scored } from '../../src/sim/presents';

const landing = (over: Partial<Scored>): Scored => ({ id: 1, outcome: 'rooftop', autofire: false, multiplier: 1, points: 10, x: 0, y: 10.3, z: 0, ...over });
const KINDS: [string, Partial<Scored>, string][] = [
  ['chimney', { outcome: 'chimney', points: 25 }, '+25 '],
  ['rooftop', { outcome: 'rooftop', points: 10 }, '+10 '],
  ['again', { outcome: 'again', points: 0 }, '0 '],
  ['miss', { outcome: 'miss', points: -1 }, '−1 '],
  ['autofire miss', { outcome: 'miss', autofire: true, points: -3 }, '−3 '],
];
const wordOf = (line: string) => line.slice(line.indexOf(' ') + 1);

describe('a feed line', () => {
  for (const [name, over, start] of KINDS) {
    it(`${name}: starts with "${start.trim()}", then a word`, () => {
      const line = feedLine(landing(over));
      expect(line.startsWith(start)).toBe(true);
      expect(wordOf(line).length).toBeGreaterThan(2);
    });
  }
  it('the same present always gets the same word', () => {
    expect(feedLine(landing({ id: 7 }))).toBe(feedLine(landing({ id: 7 })));
  });
  it('each kind has its own words, at least 3 of them over 30 presents', () => {
    const words = KINDS.map(([, over]) => new Set(Array.from({ length: 30 }, (_, i) => wordOf(feedLine(landing({ ...over, id: i + 1 }))))));
    for (const [i, set] of words.entries()) {
      expect(set.size, KINDS[i]![0]).toBeGreaterThanOrEqual(3);
      for (const [j, other] of words.entries()) {
        if (i !== j) expect([...set].filter((w) => other.has(w)), `${KINDS[i]![0]} vs ${KINDS[j]![0]}`).toEqual([]);
      }
    }
  });
});

const scoreLines = (feed: FeedEntry[]) => feed.filter((e) => e.kind === 'score');

describe('the feed', () => {
  it('adds the newest points line at the bottom', () => {
    let feed: FeedEntry[] = [];
    feed = updateFeed(feed, [landing({ id: 1 })], 1);
    feed = updateFeed(feed, [landing({ id: 2, outcome: 'miss', points: -1 })], 2);
    expect(scoreLines(feed).map((e) => [e.id, e.points, e.at])).toEqual([[1, 10, 1], [2, -1, 2]]);
    expect(scoreLines(feed)[1]!.text).toBe(feedLine(landing({ id: 2, outcome: 'miss', points: -1 })));
  });
  it('a line stays 6 s', () => {
    const feed = updateFeed([], [landing({ id: 1 })], 10);
    expect(scoreLines(updateFeed(feed, [], 16))).toHaveLength(1);
    expect(scoreLines(updateFeed(feed, [], 16.01))).toHaveLength(0);
  });
  it("the comments follow the points line, each shown when its time comes, and gone 6 s after it", () => {
    const hit = landing({ id: 5, home: { kind: 'apartment', height: 35 } });
    const comments = commentsFor(hit, 10);
    const feed = updateFeed([], [hit], 10);
    expect(feed.filter((e) => e.kind === 'comment').map((e) => [e.name, e.text, e.at])).toEqual(comments.map((c) => [c.name, c.text, c.at]));
    expect(showFeed(feed, 10).map((e) => e.kind)).toEqual(['score']); // none has come yet
    const first = comments[0]!.at;
    expect(showFeed(feed, first).map((e) => e.kind)).toEqual(['score', 'comment']);
    const last = comments[comments.length - 1]!.at;
    expect(updateFeed(feed, [], last + 6).filter((e) => e.kind === 'comment').length).toBeGreaterThan(0);
    expect(updateFeed(feed, [], last + 6.01)).toEqual([]);
  });
  it('on screen: at most 8 lines, the newest; the oldest go first', () => {
    const many = Array.from({ length: 10 }, (_, i) => landing({ id: i + 1, home: undefined, outcome: 'again', points: 0 }));
    const feed = updateFeed([], many, 0);
    expect(showFeed(feed, 0).map((e) => e.id)).toEqual([3, 4, 5, 6, 7, 8, 9, 10]); // points lines; comments not yet
    const later = showFeed(feed, 3);
    expect(later).toHaveLength(8);
    expect(later.every((e) => e.kind === 'comment')).toBe(true); // by 3 s the comments are the newest
  });
});

describe('streak in the feed and the score', () => {
  it('a delivery at ×2 or more ends with " ×N"; at ×1 nothing is added', () => {
    expect(feedLine(landing({ multiplier: 3, points: 30 }))).toMatch(/^\+30 .+ ×3$/);
    expect(feedLine(landing({ outcome: 'chimney', multiplier: 5, points: 125 }))).toMatch(/^\+125 .+ ×5$/);
    expect(feedLine(landing({ multiplier: 1 }))).not.toMatch(/×/);
  });
  it('a broken streak of 2 or more: its own line after the miss; a "streak" of 1 gets none', () => {
    const miss = landing({ id: 4, outcome: 'miss', points: -1 });
    expect(showFeed(updateFeed([], [miss], 0, 3), 0).map((e) => e.text)).toEqual([feedLine(miss), 'Streak of 3 lost']);
    expect(showFeed(updateFeed([], [miss], 0, 1), 0).map((e) => e.text)).toEqual([feedLine(miss)]);
    expect(showFeed(updateFeed([], [], 0, 2), 0).map((e) => e.text)).toEqual(['Streak of 2 lost']); // a crash
  });
  it('the score: plain, with a real minus sign, and ×N while a streak of 2+ is on (at most ×5)', () => {
    expect(scoreText(0, 0)).toBe('SCORE 0');
    expect(scoreText(-7, 0)).toBe('SCORE −7');
    expect(scoreText(10, 1)).toBe('SCORE 10');
    expect(scoreText(30, 2)).toBe('SCORE 30 ×2');
    expect(scoreText(200, 7)).toBe('SCORE 200 ×5');
  });
});

describe('fuel canisters in the feed', () => {
  it('a drop, a catch and a loss each get their own line, kind "fuel"', () => {
    for (const [news, text] of [['drop', 'FUEL DROP!'], ['caught', '+30 FUEL'], ['lost', 'Fuel drop lost']] as const) {
      const shown = showFeed(updateFeed([], [], 5, 0, news), 5);
      expect(shown.map((e) => [e.kind, e.text])).toEqual([['fuel', text]]);
    }
  });
  it('after the landings of that step', () => {
    const hit = landing({ id: 2 });
    const lines = showFeed(updateFeed([], [hit], 5, 0, 'drop'), 5).filter((e) => e.kind !== 'comment');
    expect(lines.map((e) => e.text)).toEqual([feedLine(hit), 'FUEL DROP!']);
  });
  it('no news, no line', () => {
    expect(updateFeed([], [], 5, 0, null)).toEqual([]);
  });
});
