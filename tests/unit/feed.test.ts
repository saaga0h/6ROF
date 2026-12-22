// The score feed (Day 8): a live feed down the right side of the screen, like
// a stream's chat, so you see how a present did while already aiming the next.
// - One line per landing: the points (+25, +10, 0, −1, −3; a real minus sign)
//   and a word for how it went. Each kind of landing has its own words —
//   chimney, rooftop, again, miss, autofire miss — and misses get cheerful
//   ones too: missing is a little game of its own.
// - The word is picked by the present's id: the same present always gets the
//   same word, but a run of presents gets some variety.
// - Newest line at the bottom; a line stays 8 s (was 6, Day 11: easier to read).
// - Day 9: residents' (or passers-by's) comments follow each landing's points
//   line, trickling in over ~3 s (tests/unit/comments.test.ts). The feed keeps
//   them until their time comes; `showFeed` is what's on screen: lines whose
//   time has come, newest at the bottom, at most 16 (was 6 before comments,
//   8 until Day 11, then 12).
// - The queue (Day 11): news shows at once: points lines, "streak lost", the
//   fuel canister lines, and the viewers' engine warnings. Residents' and
//   passers-by's comments queue instead: each comes when its time comes, but
//   no sooner than 0.5 s after the comment before it, in order, so a big
//   apartment block can't flood the feed and push the news away. At most 20
//   wait: beyond that the oldest waiting ones are skipped, so the chat never
//   lags far behind. A line stays 8 s from when it shows.
// - Streak (round 2): a delivery at ×2 or more ends with " ×N". A broken
//   streak of 2 or more gets its own line, "Streak of N lost", after the miss.
// - Fuel canisters (Day 11): a line of their own when one drops ("FUEL
//   DROP!"), is caught ("+30 FUEL") or is lost ("Fuel drop lost"), after that
//   step's landings. No news, no line.
// - The engine in the chat (Day 11): when the engine starts to sputter, when
//   it stalls and when the tank runs empty, two viewers comment (from the
//   lists in comments.ts), reminding what boost is for. engineNews(before,
//   after) tells from two sleigh states: the heat dropping below 0.25 is
//   "sputter", reaching 0 "stall", the fuel reaching 0 "empty" (the most
//   serious if several happen at once). The same warning doesn't come again
//   while its comments are still in the feed; another one does.
// - Day 12, a crash leaks fuel (tests/unit/engine.test.ts): a quiet news line,
//   "Fuel leak −n" (n: what the crash will leak, rounded up; kind "leak",
//   grey like a lost streak), after that step's other news, and 1–2 people on
//   the street comment (comments.ts), queued like residents' comments.
//   crashLeak(before, after) tells from two sleigh states: the fuel a crash
//   that just happened will leak (leakAhead), else 0. Nothing to leak (an
//   empty tank), no line and no comments.
// - Day 13, tidied: updateFeed(feed, now, news) takes what happened in a tick
//   as one named object ({ scored, lostStreak, canister, engine, leak }, all
//   optional: nothing new by default). newsOf(before, run) reads it off a run
//   after a tick (before: the sleigh a tick ago). feedHtml(feed, now) is the
//   list on screen: one <li> per line showing, classed by kind (a comment
//   "comment" with its name in <span class="who">, "lost", "fuel", "leak",
//   points "score hit" / "score miss" / "score again"), plus " old" once a
//   line has shown for more than 5 s.
// - Karjupukki in the feed (Day 16; the boss's rules: tests/unit/boss.test.ts):
//   news lines of kind "boss": "KARJUPUKKI IS COMING!" when he's announced,
//   "Gift for Karjupukki! g/n" for each gift (n: the gifts it takes on the
//   level), "+b KARJUPUKKI IS PLEASED!" when he's won over (b: his win bonus,
//   fuel left included; round 6), "Karjupukki flew off" when time ran out;
//   nothing for his arrival or a lump of coal hitting (the crash's leak line
//   says it). Coming back after flying off is announced the same way. Viewers chime in from their own lists: two when he's coming,
//   two when he's won over, one when he flew off. Round 4: a home he coals
//   gets a grey line of its own, "Coal! −n" (kind "coal", n: what it had
//   scored), newsOf passing it on as { coaled: n }. newsOf passes his news, his
//   gift count and what it takes (and, won over, the bonus) on as { boss: {
//   news, gifts, needs, bonus? } }, only when there is news.
import { describe, expect, it } from 'vitest';
import { bossComments, commentsFor, leakComments } from '../../src/render/comments';
import { crashLeak, engineNews, feedHtml, feedLine, newsOf, showFeed, updateFeed, type FeedEntry } from '../../src/render/feed';
import { newRun } from '../../src/sim/run';
import { summon } from '../../src/sim/boss';
import { POOLS } from '../../src/render/comments';
import { at, near } from './helpers';
import { leakAhead } from '../../src/sim/engine';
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
    feed = updateFeed(feed, 1, { scored: [landing({ id: 1 })] });
    feed = updateFeed(feed, 2, { scored: [landing({ id: 2, outcome: 'miss', points: -1 })] });
    expect(scoreLines(feed).map((e) => [e.id, e.points, e.at])).toEqual([[1, 10, 1], [2, -1, 2]]);
    expect(scoreLines(feed)[1]!.text).toBe(feedLine(landing({ id: 2, outcome: 'miss', points: -1 })));
  });
  it('a line stays 8 s', () => {
    const feed = updateFeed([], 10, { scored: [landing({ id: 1 })] });
    expect(scoreLines(updateFeed(feed, 18))).toHaveLength(1);
    expect(scoreLines(updateFeed(feed, 18.01))).toHaveLength(0);
  });
  it("the comments follow the points line, in order, each shown when its time comes, and gone 8 s after it shows", () => {
    const hit = landing({ id: 5, home: { kind: 'house', height: 14 } }); // a few comments, under the pace
    const comments = commentsFor(hit, 10);
    const feed = updateFeed([], 10, { scored: [hit] });
    const queued = feed.filter((e) => e.kind === 'comment');
    expect(queued.map((e) => [e.name, e.text])).toEqual(comments.map((c) => [c.name, c.text]));
    queued.forEach((e, i) => expect(e.at, `comment ${i}`).toBeGreaterThanOrEqual(comments[i]!.at)); // not before its time
    expect(showFeed(feed, 10).map((e) => e.kind)).toEqual(['score']); // none has come yet
    const first = queued[0]!.at;
    expect(showFeed(feed, first).map((e) => e.kind)).toEqual(['score', 'comment']);
    const last = queued[queued.length - 1]!.at;
    expect(updateFeed(feed, last + 8).filter((e) => e.kind === 'comment').length).toBeGreaterThan(0);
    expect(updateFeed(feed, last + 8.01)).toEqual([]);
  });
  it('on screen: at most 16 lines, the newest; the oldest go first', () => {
    const many = Array.from({ length: 18 }, (_, i) => landing({ id: i + 1, home: undefined, outcome: 'again', points: 0 }));
    const feed = updateFeed([], 0, { scored: many });
    expect(showFeed(feed, 0).map((e) => e.id)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]); // points lines; comments not yet
    let later = feed;
    for (let t = 0.5; t <= 10; t += 0.5) later = updateFeed(later, t);
    const shown = showFeed(later, 10);
    expect(shown).toHaveLength(16);
    expect(shown.every((e) => e.kind === 'comment')).toBe(true); // by 10 s the comments are the newest
  });
});

describe('streak in the feed', () => {
  it('a delivery at ×2 or more ends with " ×N"; at ×1 nothing is added', () => {
    expect(feedLine(landing({ multiplier: 3, points: 30 }))).toMatch(/^\+30 .+ ×3$/);
    expect(feedLine(landing({ outcome: 'chimney', multiplier: 5, points: 125 }))).toMatch(/^\+125 .+ ×5$/);
    expect(feedLine(landing({ multiplier: 1 }))).not.toMatch(/×/);
  });
  it('a broken streak of 2 or more: its own line after the miss; a "streak" of 1 gets none', () => {
    const miss = landing({ id: 4, outcome: 'miss', points: -1 });
    expect(showFeed(updateFeed([], 0, { scored: [miss], lostStreak: 3 }), 0).map((e) => e.text)).toEqual([feedLine(miss), 'Streak of 3 lost']);
    expect(showFeed(updateFeed([], 0, { scored: [miss], lostStreak: 1 }), 0).map((e) => e.text)).toEqual([feedLine(miss)]);
    expect(showFeed(updateFeed([], 0, { lostStreak: 2 }), 0).map((e) => e.text)).toEqual(['Streak of 2 lost']); // a crash
  });
});

describe('fuel canisters in the feed', () => {
  it('a drop, a catch and a loss each get their own line, kind "fuel"', () => {
    for (const [news, text] of [['drop', 'FUEL DROP!'], ['caught', '+30 FUEL'], ['lost', 'Fuel drop lost']] as const) {
      const shown = showFeed(updateFeed([], 5, { canister: news }), 5);
      expect(shown.map((e) => [e.kind, e.text])).toEqual([['fuel', text]]);
    }
  });
  it('after the landings of that step', () => {
    const hit = landing({ id: 2 });
    const lines = showFeed(updateFeed([], 5, { scored: [hit], canister: 'drop' }), 5).filter((e) => e.kind !== 'comment');
    expect(lines.map((e) => e.text)).toEqual([feedLine(hit), 'FUEL DROP!']);
  });
  it('no news, no line', () => {
    expect(updateFeed([], 5, { canister: null })).toEqual([]);
  });
});

describe('Karjupukki in the feed', () => {
  const lines = (news: Parameters<typeof updateFeed>[2]) => showFeed(updateFeed([], 5, news), 5).filter((e) => e.kind !== 'comment');
  it('coming, a gift, won over, flew off: a line each, kind "boss"', () => {
    expect(lines({ boss: { news: 'coming', gifts: 0, needs: 5 } }).map((e) => [e.kind, e.text])).toEqual([['boss', 'KARJUPUKKI IS COMING!']]);
    expect(lines({ boss: { news: 'gift', gifts: 2, needs: 5 } }).map((e) => [e.kind, e.text])).toEqual([['boss', 'Gift for Karjupukki! 2/5']]);
    expect(lines({ boss: { news: 'gift', gifts: 6, needs: 9 } }).map((e) => [e.kind, e.text])).toEqual([['boss', 'Gift for Karjupukki! 6/9']]);
    expect(lines({ boss: { news: 'won', gifts: 7, needs: 7, bonus: 2200 } }).map((e) => [e.kind, e.text])).toEqual([['boss', '+2200 KARJUPUKKI IS PLEASED!']]);
    expect(lines({ boss: { news: 'lost', gifts: 3, needs: 5 } }).map((e) => [e.kind, e.text])).toEqual([['boss', 'Karjupukki flew off']]);
  });
  it('his arrival and his coal hitting: no line of his own', () => {
    expect(updateFeed([], 5, { boss: { news: 'here', gifts: 0, needs: 5 } })).toEqual([]);
    expect(updateFeed([], 5, { boss: { news: 'hit', gifts: 0, needs: 5 } })).toEqual([]);
  });
  it('viewers chime in: two when he\'s coming, two when he\'s won over, one when he flew off', () => {
    for (const [news, pool, n] of [['coming', POOLS.boss, 2], ['won', POOLS.bossWon, 2], ['lost', POOLS.bossLost, 1]] as const) {
      const comments = showFeed(updateFeed([], 5, { boss: { news, gifts: 0, needs: 5 } }), 8).filter((e) => e.kind === 'comment');
      expect(comments.map((c) => c.text), news).toHaveLength(n);
      for (const c of comments) expect(pool, news).toContain(c.text);
      expect(bossComments(news, 5).length, news).toBe(n);
    }
  });
  it('a home he coals: "Coal! −n", kind "coal"; newsOf passes it on', () => {
    expect(lines({ coaled: 50 }).map((e) => [e.kind, e.text])).toEqual([['coal', 'Coal! −50']]);
    const run = { ...newRun(), coaling: { home: 'x', points: 25 } };
    expect(newsOf(run.sleigh, run).coaled).toBe(25);
    expect(newsOf(run.sleigh, newRun())).not.toHaveProperty('coaled');
  });
  it('newsOf: won over, the bonus with the fuel left', () => {
    const run = { ...newRun(), sleigh: { ...newRun().sleigh, fuel: 19.2 }, bossNews: 'won' as const };
    expect(newsOf(run.sleigh, run).boss).toEqual({ news: 'won', gifts: 0, needs: 0, bonus: 2200 });
  });
  it('newsOf: his news and gift count, only when there is news', () => {
    const run = { ...newRun(), boss: { ...summon({ gifts: 7, spread: 4 }), gifts: 3 }, bossNews: 'gift' as const };
    expect(newsOf(run.sleigh, run).boss).toEqual({ news: 'gift', gifts: 3, needs: 7 });
    expect(newsOf(run.sleigh, { ...run, bossNews: null })).not.toHaveProperty('boss');
  });
});

describe('the engine in the chat', () => {
  it('engineNews: the heat dropping below 0.25 is "sputter", reaching 0 "stall", the fuel reaching 0 "empty"', () => {
    expect(engineNews(at({ heat: 0.26 }), at({ heat: 0.24 }))).toBe('sputter');
    expect(engineNews(at({ heat: 0.01 }), at({ heat: 0 }))).toBe('stall');
    expect(engineNews(at({ fuel: 0.02 }), at({ fuel: 0 }))).toBe('empty');
  });
  it('engineNews: nothing new, nothing to say (cooling on, already cold, warming up, refuelled)', () => {
    expect(engineNews(at({ heat: 0.8 }), at({ heat: 0.79 }))).toBe(null);
    expect(engineNews(at({ heat: 0.2 }), at({ heat: 0.19 }))).toBe(null);
    expect(engineNews(at({ heat: 0 }), at({ heat: 0 }))).toBe(null);
    expect(engineNews(at({ heat: 0.2 }), at({ heat: 0.3 }))).toBe(null);
    expect(engineNews(at({ fuel: 0 }), at({ fuel: 0 }))).toBe(null);
    expect(engineNews(at({ fuel: 0 }), at({ fuel: 30 }))).toBe(null);
  });
  it('engineNews: several at once, the most serious: stall, then empty, then sputter', () => {
    expect(engineNews(at({ heat: 0.3, fuel: 1 }), at({ heat: 0, fuel: 0 }))).toBe('stall');
    expect(engineNews(at({ heat: 0.3, fuel: 1 }), at({ heat: 0.2, fuel: 0 }))).toBe('empty');
  });
  for (const [news, pool] of [['sputter', POOLS.sputter], ['stall', POOLS.stall], ['empty', POOLS.empty]] as const) {
    it(`"${news}": two viewers comment from its own list, trickling in within 3 s`, () => {
      const feed = updateFeed([], 10, { engine: news });
      expect(feed).toHaveLength(2);
      for (const e of feed) {
        expect(e.kind).toBe('comment');
        expect(pool).toContain(e.text);
        expect(e.at).toBeGreaterThan(10);
        expect(e.at).toBeLessThanOrEqual(13);
      }
      expect(feed[0]!.name).not.toBe(feed[1]!.name);
    });
  }
  it("the same warning doesn't come again while its comments are in the feed; after they're gone, or another warning, it does", () => {
    const feed = updateFeed([], 10, { engine: 'sputter' });
    expect(updateFeed(feed, 15, { engine: 'sputter' })).toHaveLength(2); // the first two, nothing new
    expect(updateFeed(feed, 15, { engine: 'stall' })).toHaveLength(4);
    const gone = Math.max(...feed.map((e) => e.at)) + 8.01;
    expect(updateFeed(feed, gone, { engine: 'sputter' })).toHaveLength(2); // the old ones gone, two new
    expect(updateFeed(feed, gone, { engine: 'sputter' }).every((e) => e.at > gone)).toBe(true);
  });
});

describe('the queue: news at once, comments one at a time', () => {
  const BIG = { kind: 'apartment' as const, height: 35 }; // ~20 residents comment
  const queuedOf = (feed: FeedEntry[]) => feed.filter((e) => e.kind === 'comment').sort((a, b) => a.at - b.at);
  it('a big block: its comments come one at a time, at least 0.5 s apart, in order, none before its time', () => {
    const hit = landing({ id: 5, home: BIG });
    const natural = commentsFor(hit, 10);
    expect(natural.length, 'precondition: a big block').toBeGreaterThanOrEqual(15);
    const queued = queuedOf(updateFeed([], 10, { scored: [hit] }));
    expect(queued.map((e) => e.text)).toEqual(natural.map((c) => c.text));
    queued.forEach((e, i) => {
      expect(e.at, `comment ${i}`).toBeGreaterThanOrEqual(natural[i]!.at);
      if (i > 0) expect(e.at - queued[i - 1]!.at, `comment ${i}`).toBeGreaterThanOrEqual(0.5 - 1e-9);
    });
  });
  it('news shows at once, ahead of the queue: points, FUEL DROP, a lost streak', () => {
    let feed = updateFeed([], 10, { scored: [landing({ id: 5, home: BIG })] });
    const miss = landing({ id: 6, outcome: 'miss', points: -1, home: undefined });
    feed = updateFeed(feed, 11, { scored: [miss], lostStreak: 3, canister: 'drop' });
    for (const text of [feedLine(miss), 'Streak of 3 lost', 'FUEL DROP!']) {
      expect(feed.find((e) => e.text === text)?.at, text).toBe(11);
    }
    expect(showFeed(feed, 11).slice(-3).map((e) => e.text)).toEqual([feedLine(miss), 'Streak of 3 lost', 'FUEL DROP!']);
  });
  it("a later landing's comments wait behind the earlier ones", () => {
    let feed = updateFeed([], 10, { scored: [landing({ id: 5, home: BIG })] });
    const firstLast = Math.max(...queuedOf(feed).map((e) => e.at));
    feed = updateFeed(feed, 11, { scored: [landing({ id: 6, home: { kind: 'house', height: 10 } })] });
    const second = feed.filter((e) => e.kind === 'comment' && e.id === 6);
    expect(second.length).toBeGreaterThan(0);
    for (const e of second) expect(e.at).toBeGreaterThanOrEqual(firstLast + 0.5 - 1e-9);
  });
  it('waiting comments keep their place as time goes on (no reshuffling)', () => {
    const feed = updateFeed([], 10, { scored: [landing({ id: 5, home: BIG })] });
    let later = feed;
    for (let t = 10.5; t <= 14; t += 0.5) later = updateFeed(later, t);
    const before = queuedOf(feed).filter((e) => e.at > 14).map((e) => [e.text, e.at]);
    const after = queuedOf(later).filter((e) => e.at > 14).map((e) => [e.text, e.at]);
    expect(after).toEqual(before);
  });
  it('at most 20 wait: the oldest waiting are skipped, the newest kept', () => {
    const blocks = [5, 6, 7].map((id) => landing({ id, home: BIG }));
    const feed = updateFeed([], 10, { scored: blocks });
    const waiting = feed.filter((e) => e.kind === 'comment' && e.at > 10);
    expect(waiting).toHaveLength(20);
    const last = commentsFor(blocks[2]!, 10).map((c) => c.text);
    expect(waiting.filter((e) => e.id === 7).map((e) => e.text), 'all of the newest block').toEqual(last);
  });
  it("the engine warnings don't wait: with 20 in the queue, they still come within 3 s", () => {
    const blocks = [5, 6, 7].map((id) => landing({ id, home: BIG }));
    const feed = updateFeed(updateFeed([], 10, { scored: blocks }), 10.5, { engine: 'sputter' });
    const warnings = feed.filter((e) => POOLS.sputter.includes(e.text));
    expect(warnings).toHaveLength(2);
    for (const e of warnings) expect(e.at).toBeLessThanOrEqual(13.5);
  });
});

describe('a crash leaks fuel: in the feed', () => {
  const hit = at({ crashed: true, stunLeft: 1.8, fuel: 60 });
  it('crashLeak: a crash that just happened, what it will leak; otherwise 0', () => {
    near(crashLeak(at({}), hit), leakAhead(hit), 1e-9, 'just crashed');
    expect(crashLeak(at({}), hit)).toBeGreaterThan(0);
    expect(crashLeak(hit, { ...hit, stunLeft: 1.7 }), 'still stunned').toBe(0);
    expect(crashLeak(at({}), at({})), 'flying on').toBe(0);
    expect(crashLeak(hit, at({})), 'recovered').toBe(0);
  });
  it('a quiet line, "Fuel leak −n", rounded up, kind "leak", at once', () => {
    const shown = showFeed(updateFeed([], 5, { leak: 7.2 }), 5);
    expect(shown.map((e) => [e.kind, e.text])).toEqual([['leak', 'Fuel leak −8']]);
  });
  it('then 1–2 people on the street, from the leak list, queued like residents (within 3 s here)', () => {
    const feed = updateFeed([], 5, { leak: 7.2 });
    const said = feed.filter((e) => e.kind === 'comment');
    expect(said.map((e) => e.text)).toEqual(leakComments(5).map((c) => c.text));
    for (const e of said) {
      expect(e.due, 'queued').toBeDefined();
      expect(e.at).toBeGreaterThan(5);
      expect(e.at).toBeLessThanOrEqual(8);
    }
  });
  it('they queue behind earlier comments', () => {
    const block = updateFeed([], 5, { scored: [landing({ id: 5, home: { kind: 'apartment', height: 35 } })] });
    const feed = updateFeed(block, 5.5, { leak: 7.2 });
    const street = feed.filter((e) => e.kind === 'comment' && POOLS.leak.includes(e.text));
    const last = Math.max(...feed.filter((e) => e.kind === 'comment' && !POOLS.leak.includes(e.text)).map((e) => e.at));
    expect(street.length).toBeGreaterThan(0);
    for (const e of street) expect(e.at).toBeGreaterThan(last);
  });
  it('after the other news of that step: points, then the lost streak, then the leak', () => {
    const miss = landing({ id: 3, outcome: 'miss', points: -1 });
    const lines = showFeed(updateFeed([], 5, { scored: [miss], lostStreak: 3, leak: 7.2 }), 5).filter((e) => e.kind !== 'comment');
    expect(lines.map((e) => e.text)).toEqual([feedLine(miss), 'Streak of 3 lost', 'Fuel leak −8']);
  });
  it('nothing to leak, nothing said', () => {
    expect(updateFeed([], 5, { leak: 0 })).toEqual([]);
  });
});

describe('a tick\'s news, read off the run', () => {
  it('newsOf: the landings, a lost streak, the canister, the engine and a crash\'s leak', () => {
    const hit = landing({ id: 4 });
    const before = at({ heat: 0.3, fuel: 50 });
    const run = { ...newRun(), canisterNews: 'caught' as const, sleigh: at({ heat: 0.2, fuel: 50, crashed: true, stunLeft: 2 }) };
    const news = newsOf(before, { ...run, cannon: { ...run.cannon, scored: [hit], lostStreak: 2 } });
    expect(news).toEqual({ scored: [hit], lostStreak: 2, canister: 'caught', engine: 'sputter', leak: 8 });
  });
  it('newsOf: a quiet tick, nothing to say', () => {
    const run = newRun();
    const news = newsOf(run.sleigh, run);
    expect(updateFeed([], 0, news)).toEqual([]);
  });
});

describe('the list on screen', () => {
  const line = (over: Partial<FeedEntry>): FeedEntry => ({ kind: 'score', id: 1, text: 'x', points: 0, at: 10, ...over });
  it('one <li> per line, classed by kind; a comment has its name in <span class="who">', () => {
    const feed = [
      line({ text: '+25 Down the chimney!', points: 25, at: 1 }),
      line({ text: '−1 Splat', points: -1, at: 2 }),
      line({ text: '0 Twice as nice?', points: 0, at: 3 }),
      line({ kind: 'comment', name: '@elf_on_a_shelf', text: 'Yay 🎉', at: 4 }),
      line({ kind: 'lost', text: 'Streak of 3 lost', at: 5 }),
      line({ kind: 'fuel', text: 'FUEL DROP!', at: 6 }),
      line({ kind: 'leak', text: 'Fuel leak −8', at: 7 }),
    ];
    expect(feedHtml(feed, 7)).toBe([
      '<li class="score hit old">+25 Down the chimney!</li>',
      '<li class="score miss">−1 Splat</li>',
      '<li class="score again">0 Twice as nice?</li>',
      '<li class="comment"><span class="who">@elf_on_a_shelf</span> Yay 🎉</li>',
      '<li class="lost">Streak of 3 lost</li>',
      '<li class="fuel">FUEL DROP!</li>',
      '<li class="leak">Fuel leak −8</li>',
    ].join(''));
  });
  it('" old" once a line has shown for more than 5 s, not at 5 s', () => {
    expect(feedHtml([line({ at: 10 })], 15)).toBe('<li class="score again">x</li>');
    expect(feedHtml([line({ at: 10 })], 15.01)).toBe('<li class="score again old">x</li>');
  });
  it('only what showFeed shows: not a comment before its time', () => {
    expect(feedHtml([line({ kind: 'comment', name: '@a', at: 12 })], 11)).toBe('');
  });
});
