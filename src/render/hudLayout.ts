// Where the HUD's lines go on the HUD canvas (Day 16): the flight line top
// left, the right column (score, fuel, best, Karjupukki, keys) and the
// CRASHED! banner in the middle, with the colours and sizes the HUD had as
// page text. Drawn on a canvas because Firefox drops the mouse movement of
// every frame in which visible page text changes (while the mouse is
// captured). Pure, in CSS pixels; hudCanvas.ts draws it.

export interface HudLines {
  flight: string;
  score: string;
  fuel: string;
  best: string | null; // none before a run on this level has ended
  boss: string | null; // only while Karjupukki is coming or here
  keys: string;
  banner: string | null; // only while crashed
}

export interface TextOp {
  text: string;
  x: number;
  y: number; // the top of the line (its middle for 'center')
  size: number; // font size, px
  colour: string;
  alpha: number;
  align: 'left' | 'right' | 'center';
  spacing: number; // letter spacing, em
  shadow: number; // the black shadow's offset, px
}

const LIGHT = '#e8ecff';
const EDGE = 0.02; // 2% in from the screen's edges
const GAP = 6.4; // between the column's lines (.4em of the page's 16 px)
const LINE = 1.2; // a line's height per font size
const FEED_GAP = 0.6; // above the feed, in its own font size

const clamp = (lo: number, v: number, hi: number) => Math.min(hi, Math.max(lo, v));

// The HUD for a screen of width × height, in a window viewportWidth wide
// (the sizes follow the window, as the CSS's vw did); feedTop is where the
// feed (still page text) starts, under the column.
export function hudLayout(lines: HudLines, width: number, height: number, viewportWidth: number): { ops: TextOp[]; feedTop: number } {
  const large = clamp(12, 0.022 * viewportWidth, 22);
  const small = clamp(10, 0.016 * viewportWidth, 16);
  const text = (t: string, x: number, y: number, size: number, colour: string, align: TextOp['align'], more: Partial<TextOp> = {}): TextOp => ({
    text: t, x, y, size, colour, alpha: 1, align, spacing: 0.1, shadow: 2, ...more,
  });

  const ops = [text(lines.flight, width * EDGE, height * EDGE, large, LIGHT, 'left')];
  const column: [string | null, number, string, Partial<TextOp>?][] = [
    [lines.score, large, '#f2c14e'],
    [lines.fuel, small, '#ff9b4a'],
    [lines.best, small, '#c8ccd8'],
    [lines.boss, small, '#ff6a5a'],
    [lines.keys, small, LIGHT, { alpha: 0.8, spacing: 0.08 }],
  ];
  let y = height * EDGE;
  for (const [t, size, colour, more] of column) {
    if (t === null) continue;
    ops.push(text(t, width * (1 - EDGE), y, size, colour, 'right', more));
    y += size * LINE + GAP;
  }
  if (lines.banner !== null) {
    ops.push(text(lines.banner, width / 2, height / 2, clamp(20, 0.06 * viewportWidth, 64), '#ff5050', 'center', { spacing: 0, shadow: 3 }));
  }
  return { ops, feedTop: y - GAP + FEED_GAP * small };
}
