// The HUD drawn on a canvas (Day 16): Firefox recalculates the page's layout
// whenever text on it changes, and while the mouse is captured it then drops
// that frame's mouse movement. The HUD's text changed every frame, so a full
// swipe came out as a nudge (measured: ~600 px a swipe against Chrome's ~3000;
// ~2000 with the HUD text hidden). So the HUD is drawn on its own canvas,
// which never changes the layout. Spec, as agreed with the user:
// - It looks as before: the flight line top left; the right column score, fuel,
//   best, Karjupukki's line, the keys line, right-aligned, in that order; the
//   CRASHED! banner in the middle. The same colours and sizes as the old CSS:
//   sizes follow the window's width (vw) between the same limits.
// - Best and Karjupukki's line only when there is one; the lines below move up.
// - The feed stays page text (it changes only on news): it starts under the
//   column, so the layout says where.
// hudLayout() works in CSS pixels; drawing (src/render/hudCanvas.ts) scales by
// the device pixel ratio.
import { describe, expect, it } from 'vitest';
import { hudLayout, type HudLines } from '../../src/render/hudLayout';

const LINES: HudLines = {
  flight: 'ALT 030  HDG 000  SPD 024',
  score: 'SCORE 135 ×3',
  fuel: 'FUEL 80',
  best: 'BEST 900',
  boss: 'KARJUPUKKI 1/5 · 42 s',
  keys: '▲  MOUSE ● LOCK ×0.5',
  banner: null,
};
const W = 1280;
const H = 720;
const layout = (lines: Partial<HudLines> = {}, vw = W) => hudLayout({ ...LINES, ...lines }, W, H, vw);
const op = (l: ReturnType<typeof hudLayout>, text: string) => {
  const found = l.ops.find((o) => o.text === text);
  expect(found, text).toBeDefined();
  return found!;
};

describe('the HUD on the canvas', () => {
  it('the flight line: top left, 2% in, large and light', () => {
    const f = op(layout(), LINES.flight);
    expect(f).toMatchObject({ align: 'left', x: W * 0.02, y: H * 0.02, colour: '#e8ecff' });
    expect(f.size).toBeCloseTo(22, 9); // 2.2vw of 1280 = 28, at most 22
  });

  it('the right column: score, fuel, best, Karjupukki, keys, top down, right-aligned 2% in', () => {
    const l = layout();
    const column = [LINES.score, LINES.fuel, LINES.best!, LINES.boss!, LINES.keys].map((t) => op(l, t));
    for (const o of column) expect(o).toMatchObject({ align: 'right', x: W * 0.98 });
    expect(column[0]!.y).toBe(H * 0.02);
    for (let i = 1; i < column.length; i++) expect(column[i]!.y, `line ${i} under the one above`).toBeGreaterThan(column[i - 1]!.y + column[i - 1]!.size);
  });

  it('the old colours: score gold, fuel orange, best grey, Karjupukki red, the keys light and dimmed', () => {
    const l = layout();
    expect(op(l, LINES.score).colour).toBe('#f2c14e');
    expect(op(l, LINES.fuel).colour).toBe('#ff9b4a');
    expect(op(l, LINES.best!).colour).toBe('#c8ccd8');
    expect(op(l, LINES.boss!).colour).toBe('#ff6a5a');
    expect(op(l, LINES.keys)).toMatchObject({ colour: '#e8ecff', alpha: 0.8 });
    expect(op(l, LINES.score).alpha).toBe(1);
  });

  it('no best and no Karjupukki: those lines left out, the keys line and the feed move up', () => {
    const all = layout();
    const fewer = layout({ best: null, boss: null });
    expect(fewer.ops.map((o) => o.text)).toEqual([LINES.flight, LINES.score, LINES.fuel, LINES.keys]);
    expect(op(fewer, LINES.keys).y).toBeLessThan(op(all, LINES.keys).y);
    expect(fewer.feedTop).toBeLessThan(all.feedTop);
  });

  it('the feed starts under the keys line', () => {
    const l = layout();
    const keys = op(l, LINES.keys);
    expect(l.feedTop).toBeGreaterThan(keys.y + keys.size);
  });

  it('the CRASHED! banner: in the middle, large and red, only while crashed', () => {
    expect(layout().ops.some((o) => o.text.startsWith('CRASHED!'))).toBe(false);
    const b = op(layout({ banner: 'CRASHED! 2.3' }), 'CRASHED! 2.3');
    expect(b).toMatchObject({ align: 'center', x: W / 2, y: H / 2, colour: '#ff5050', size: 64 });
  });

  it('sizes follow the window width between the old limits', () => {
    const narrow = layout({ banner: 'CRASHED! 1.0' }, 400);
    expect(op(narrow, LINES.flight).size).toBe(12); // 2.2vw = 8.8, at least 12
    expect(op(narrow, LINES.fuel).size).toBe(10); // 1.6vw = 6.4, at least 10
    expect(op(narrow, 'CRASHED! 1.0').size).toBe(24); // 6vw
    const mid = layout({}, 800);
    expect(op(mid, LINES.score).size).toBeCloseTo(17.6, 9); // 2.2vw
    expect(op(mid, LINES.keys).size).toBeCloseTo(12.8, 9); // 1.6vw
    const wide = layout({ banner: 'CRASHED! 1.0' }, 2000);
    expect(op(wide, LINES.score).size).toBe(22);
    expect(op(wide, LINES.fuel).size).toBe(16);
    expect(op(wide, 'CRASHED! 1.0').size).toBe(64);
  });
});
