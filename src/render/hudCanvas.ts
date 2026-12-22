// Draws the HUD (hudLayout.ts) on its own canvas over the game. A canvas never
// changes the page's layout, so Firefox keeps every frame's mouse movement
// (it drops it in frames where visible page text changes).
import type { TextOp } from './hudLayout';

const FONT = 'ui-monospace, "Courier New", monospace';

// Size the canvas to `width` × `height` CSS pixels at the device pixel ratio
// (only when that changed: resizing clears it) and draw the lines on it.
export function drawHud(canvas: HTMLCanvasElement, ops: readonly TextOp[], width: number, height: number, dpr: number) {
  const w = Math.round(width * dpr);
  const h = Math.round(height * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  for (const op of ops) {
    ctx.font = `${op.size}px ${FONT}`;
    ctx.letterSpacing = `${op.spacing}em`; // ignored where unsupported: the text just sits tighter
    ctx.textAlign = op.align;
    ctx.textBaseline = op.align === 'center' ? 'middle' : 'top';
    ctx.globalAlpha = op.alpha;
    ctx.fillStyle = '#000';
    ctx.fillText(op.text, op.x + op.shadow, op.y + op.shadow);
    ctx.fillStyle = op.colour;
    ctx.fillText(op.text, op.x, op.y);
  }
  ctx.globalAlpha = 1;
}
