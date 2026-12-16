// Live comments (Day 9): the feed reads like a live stream's chat. After a
// landing, the people who got the present (or passers-by, for a miss) comment
// on it. Spec, as agreed with the user:
// - Safe for work and for kids: comments come only from fixed, hand-written
//   lists (nothing generated while playing), with emojis and gentle sarcasm,
//   never mean. Names are made-up silly handles from a fixed list.
// - How many residents comment scales with the home: a house 1–4 (by
//   height, 8–14 m), a townhouse 1–8 (by storeys, 2–4), an apartment block
//   4–20 (by height, 15–35 m). Picked by the present's id, so the same present
//   always gets the same comments.
// - They trickle in over ~3 s after the landing, like live chat, not at once.
// - The mood follows the delivery, but costs or gives no points: a chimney
//   gets mostly delighted comments (at least 70%), a rooftop is mixed
//   (30–70% delighted), and some sarcasm sneaks into both. A streak of ×3 or
//   more gets a hype comment naming the multiplier.
// - "Again" (a home that already has its present): 1–2 comments from the
//   "we already got one" list.
// - A miss: 1–3 passers-by; an autofire miss gets the snarkier list.
// - Day 11, the engine: viewers comment when it starts to sputter, when it
//   stalls and when the tank runs empty (when: tests/unit/feed.test.ts). They
//   remind what boost is for: most sputter and stall lines say "boost"; the
//   empty-tank lines point at fuel drops (deliveries, a streak, canisters).
// - Day 12, a crash leaks fuel: 1–2 people on the street notice the leak
//   (every line about it: fuel, a leak, drips, a puddle, the smell). Picked
//   by the moment of the crash, so the same moment gets the same lines;
//   different people, trickling in over ~3 s (when: tests/unit/feed.test.ts).
import { describe, expect, it } from 'vitest';
import { HANDLES, POOLS, commentsFor, leakComments, residents, type Home } from '../../src/render/comments';
import type { Scored } from '../../src/sim/presents';

const HOUSE: Home = { kind: 'house', height: 10 };
const landing = (over: Partial<Scored>): Scored => ({ id: 1, outcome: 'rooftop', autofire: false, multiplier: 1, points: 10, x: 0, y: 10.3, z: 0, home: HOUSE, ...over });
const IDS = Array.from({ length: 200 }, (_, i) => i + 1);
const all = (over: Partial<Scored>) => IDS.flatMap((id) => commentsFor(landing({ ...over, id }), 0));
const share = (texts: string[], pool: readonly string[]) => texts.filter((t) => pool.includes(t)).length / texts.length;
const average = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

describe('how many residents comment: scales with the home', () => {
  const cases: [string, Home, Home, number, number][] = [
    ['house, 8–14 m', { kind: 'house', height: 8 }, { kind: 'house', height: 14 }, 1, 4],
    ['townhouse, 2–4 storeys', { kind: 'townhouse', height: 8, storeys: 2 }, { kind: 'townhouse', height: 16, storeys: 4 }, 1, 8],
    ['apartment, 15–35 m', { kind: 'apartment', height: 15 }, { kind: 'apartment', height: 35 }, 4, 20],
  ];
  for (const [name, small, big, lo, hi] of cases) {
    it(`${name}: always ${lo}–${hi}; the smallest near ${lo}, the biggest near ${hi}, bigger means more`, () => {
      const counts = (home: Home) => IDS.map((id) => residents(home, id));
      for (const n of [...counts(small), ...counts(big)]) {
        expect(n).toBeGreaterThanOrEqual(lo);
        expect(n).toBeLessThanOrEqual(hi);
      }
      expect(Math.max(...counts(small))).toBeLessThanOrEqual(lo + 1);
      expect(Math.min(...counts(big))).toBeGreaterThanOrEqual(hi - 1);
      const mid: Home = { ...small, height: (small.height + big.height) / 2, ...(small.storeys ? { storeys: 3 } : {}) };
      expect(average(counts(mid))).toBeGreaterThan(average(counts(small)));
      expect(average(counts(big))).toBeGreaterThan(average(counts(mid)));
    });
  }
  it('a delivery gets one comment per resident', () => {
    const block: Home = { kind: 'apartment', height: 30 };
    for (const id of [1, 2, 3]) expect(commentsFor(landing({ id, home: block }), 0)).toHaveLength(residents(block, id));
  });
});

describe('they trickle in', () => {
  it('within 3 s after the landing, in order, none at the landing itself', () => {
    const cs = commentsFor(landing({ home: { kind: 'apartment', height: 35 } }), 100);
    expect(cs.length).toBeGreaterThan(1);
    cs.forEach((c, i) => {
      expect(c.at).toBeGreaterThan(100);
      expect(c.at).toBeLessThanOrEqual(103);
      if (i > 0) expect(c.at).toBeGreaterThanOrEqual(cs[i - 1]!.at);
    });
  });
  it('the same present always gets the same comments', () => {
    expect(commentsFor(landing({ id: 9 }), 5)).toEqual(commentsFor(landing({ id: 9 }), 5));
  });
});

describe('the mood follows the delivery (no points)', () => {
  it('a chimney: at least 70% delighted, some sarcasm', () => {
    const texts = all({ outcome: 'chimney', points: 25 }).map((c) => c.text);
    expect(share(texts, POOLS.delighted)).toBeGreaterThanOrEqual(0.7);
    expect(share(texts, POOLS.sarcastic)).toBeGreaterThan(0);
  });
  it('a rooftop: mixed, 30–70% delighted, the rest sarcastic', () => {
    const texts = all({}).map((c) => c.text);
    expect(share(texts, POOLS.delighted)).toBeGreaterThanOrEqual(0.3);
    expect(share(texts, POOLS.delighted)).toBeLessThanOrEqual(0.7);
    expect(share(texts, POOLS.delighted) + share(texts, POOLS.sarcastic)).toBeCloseTo(1, 9);
  });
  it('a streak of ×3 or more: a hype comment naming the multiplier', () => {
    for (const id of IDS.slice(0, 20)) {
      const texts = commentsFor(landing({ id, multiplier: 4, points: 40 }), 0).map((c) => c.text);
      expect(texts.some((t) => t.includes('×4')), `present ${id}`).toBe(true);
    }
    expect(all({ multiplier: 2, points: 20 }).some((c) => c.text.includes('×'))).toBe(false);
  });
  it('"again": 1–2 comments, all "we already got one"', () => {
    for (const id of IDS) {
      const cs = commentsFor(landing({ id, outcome: 'again', points: 0 }), 0);
      expect(cs.length).toBeGreaterThanOrEqual(1);
      expect(cs.length).toBeLessThanOrEqual(2);
      for (const c of cs) expect(POOLS.again).toContain(c.text);
    }
  });
  it('a miss: 1–3 passers-by; an autofire miss, the snarkier ones', () => {
    for (const [autofire, pool] of [[false, POOLS.passerby], [true, POOLS.snark]] as const) {
      for (const id of IDS) {
        const cs = commentsFor(landing({ id, outcome: 'miss', autofire, points: autofire ? -3 : -1, home: undefined }), 0);
        expect(cs.length).toBeGreaterThanOrEqual(1);
        expect(cs.length).toBeLessThanOrEqual(3);
        for (const c of cs) expect(pool).toContain(c.text);
      }
    }
  });
});

describe('safe for kids', () => {
  const texts = Object.values(POOLS).flat();
  it('every list has some variety', () => {
    for (const [name, pool] of Object.entries(POOLS)) expect(pool.length, name).toBeGreaterThanOrEqual(name === 'hype' ? 3 : 8);
  });
  it('every comment is short and has an emoji', () => {
    for (const t of texts) {
      expect(t.length, t).toBeLessThanOrEqual(60);
      expect(/\p{Extended_Pictographic}/u.test(t), t).toBe(true);
    }
  });
  it('no mean words', () => {
    const MEAN = /\b(stupid|dumb|idiot|hate|kill|die|dead|ugly|fat|loser|shut up|sucks?|trash|crap|damn|hell|moron|lame)\b/i;
    for (const t of texts) expect(t, t).not.toMatch(MEAN);
  });
  it('handles: made up, @lowercase_words, from a fixed list', () => {
    expect(HANDLES.length).toBeGreaterThanOrEqual(20);
    for (const h of HANDLES) expect(h).toMatch(/^@[a-z][a-z0-9_]{2,18}$/);
    for (const c of all({ home: { kind: 'apartment', height: 35 } })) expect(HANDLES).toContain(c.name);
  });
});

describe('the engine in the chat: what boost is for', () => {
  const says = (pool: readonly string[], word: RegExp) => pool.filter((t) => word.test(t)).length / pool.length;
  it('sputter and stall: most lines say boost', () => {
    expect(says(POOLS.sputter, /boost/i)).toBeGreaterThanOrEqual(0.5);
    expect(says(POOLS.stall, /boost/i)).toBeGreaterThanOrEqual(0.5);
  });
  it('an empty tank: every line points at fuel drops (deliveries, a streak, a canister, fuel)', () => {
    expect(says(POOLS.empty, /deliver|streak|canister|fuel/i)).toBe(1);
  });
});

describe('a crash leaks fuel: the street notices', () => {
  const MOMENTS = Array.from({ length: 200 }, (_, i) => 10 + i * 0.37);
  it('every line is about the leak: fuel, a leak, drips, a puddle, the smell', () => {
    for (const t of POOLS.leak) expect(t, t).toMatch(/fuel|leak|drip|puddle|spill|smell/i);
  });
  it('1–2 people, both counts happen, from the leak list, different people', () => {
    const counts = new Set<number>();
    for (const now of MOMENTS) {
      const said = leakComments(now);
      counts.add(said.length);
      for (const c of said) {
        expect(POOLS.leak).toContain(c.text);
        expect(HANDLES).toContain(c.name);
      }
      expect(new Set(said.map((c) => c.name)).size).toBe(said.length);
    }
    expect([...counts].sort()).toEqual([1, 2]);
  });
  it('they trickle in within 3 s after the crash, in order, none at the crash itself', () => {
    for (const now of MOMENTS) {
      const times = leakComments(now).map((c) => c.at);
      for (const t of times) {
        expect(t).toBeGreaterThan(now);
        expect(t).toBeLessThanOrEqual(now + 3);
      }
      expect(times).toEqual([...times].sort((a, b) => a - b));
    }
  });
  it('the same moment, the same comments', () => {
    expect(leakComments(42.5)).toEqual(leakComments(42.5));
  });
});
