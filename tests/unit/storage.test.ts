// What the game keeps in the browser (Day 13, tidied out of main.ts): the best
// score per level, the level picked and the mouse sensitivity, in
// localStorage. The game must work without it: a private window, blocked
// site data or no localStorage at all. load(key) is the text kept under key,
// or null if none or no storage; save(key, text) keeps it, or quietly does
// nothing. Neither ever throws.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { load, save } from '../../src/storage';

function memoryStorage() {
  const kept = new Map<string, string>();
  return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
}
const blocked = {
  getItem: () => { throw new DOMException('blocked', 'SecurityError'); },
  setItem: () => { throw new DOMException('full', 'QuotaExceededError'); },
};

afterEach(() => vi.unstubAllGlobals());

describe('kept in the browser', () => {
  it('saves and loads text by key; nothing kept is null', () => {
    vi.stubGlobal('localStorage', memoryStorage());
    expect(load('6rof.best.hard')).toBe(null);
    save('6rof.best.hard', '120');
    expect(load('6rof.best.hard')).toBe('120');
    expect(load('6rof.best.easy')).toBe(null);
  });
  it('storage blocked (private window, site data off, full): load is null, save does nothing, neither throws', () => {
    vi.stubGlobal('localStorage', blocked);
    expect(load('6rof.level')).toBe(null);
    expect(() => save('6rof.level', 'easy')).not.toThrow();
  });
  it('no storage at all: the same', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(load('6rof.level')).toBe(null);
    expect(() => save('6rof.level', 'easy')).not.toThrow();
  });
});
