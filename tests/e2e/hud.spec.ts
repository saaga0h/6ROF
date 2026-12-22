// The HUD on its own canvas (Day 16; the layout: tests/unit/hud-layout.test.ts).
// Firefox recalculates the page layout whenever visible text changes, and
// while the mouse is captured that drops the frame's mouse movement: with the
// HUD text changing every frame, a full swipe turned only a nudge. Here:
// - flying, turning and boosting (the flight line, fuel and keys line all
//   changing) changes nothing on the visible page: the HUD's text is kept for
//   the tests in a hidden box (display: none, no layout), the score (a live
//   region for screen readers) is written only when it changes. (High up,
//   clear of rooftops: a crash rightly changes the page, its feed line and tint);
// - the HUD is drawn on the canvas: the flight line top left, the score in
//   gold top right.
import { expect, test, type Page } from '@playwright/test';

async function open(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/?test&seed=1225&snow=0');
  await page.waitForFunction(() => window.__game !== undefined);
  return errors;
}

test('flying, turning and boosting changes nothing on the visible page; the HUD text is kept hidden', async ({ page }) => {
  const errors = await open(page);
  const box = page.locator('#hudtext');
  for (const id of ['#hud', '#fuel', '#best', '#boss', '#keys', '#banner']) await expect(box.locator(id), id).toHaveCount(1);
  expect(await box.evaluate((e) => getComputedStyle(e).display)).toBe('none');
  await page.keyboard.down('ArrowUp');
  await page.evaluate(() => window.__game.advance(600)); // above every rooftop: a crash would rightly show (feed, red tint)
  await page.keyboard.up('ArrowUp');
  await page.evaluate(() => {
    const w = window as unknown as { changed: string[] };
    w.changed = [];
    new MutationObserver((records) => {
      for (const r of records) {
        const el = r.target instanceof Element ? r.target : r.target.parentElement;
        if (!el?.closest('#hudtext')) w.changed.push(`${r.type} ${el?.id || el?.tagName}`);
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  });
  for (const k of ['ArrowLeft', 'ArrowUp', 'ShiftLeft']) await page.keyboard.down(k);
  for (let i = 0; i < 30; i++) await page.evaluate(() => window.__game.advance(2)); // drawn 30 times, the HUD text changing each time
  for (const k of ['ArrowLeft', 'ArrowUp', 'ShiftLeft']) await page.keyboard.up(k);
  await page.evaluate(() => window.__game.advance(1));
  await expect(page.locator('#hud')).not.toContainText('HDG 000'); // it did turn
  await expect(page.locator('#fuel')).not.toHaveText('FUEL 100'); // and boost
  expect(await page.evaluate(() => (window as unknown as { changed: string[] }).changed)).toEqual([]);
  expect(errors).toEqual([]);
});

test('the HUD is drawn on its canvas: the flight line top left, the score in gold top right', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => window.__game.advance(1));
  const drawn = await page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('#hudcanvas')!;
    const px = (x0: number, y0: number, x1: number, y1: number) => {
      const [x, y, w, h] = [x0 * c.width, y0 * c.height, (x1 - x0) * c.width, (y1 - y0) * c.height].map(Math.round) as [number, number, number, number];
      return c.getContext('2d')!.getImageData(x, y, w, h).data;
    };
    const count = (d: Uint8ClampedArray, match: (r: number, g: number, b: number) => boolean) => {
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i + 3]! > 200 && match(d[i]!, d[i + 1]!, d[i + 2]!)) n++;
      return n;
    };
    const near = (r: number, g: number, b: number, [R, G, B]: number[]) => Math.abs(r - R!) < 25 && Math.abs(g - G!) < 25 && Math.abs(b - B!) < 25;
    return {
      flight: count(px(0, 0, 0.4, 0.08), (r, g, b) => near(r, g, b, [0xe8, 0xec, 0xff])),
      score: count(px(0.6, 0, 1, 0.08), (r, g, b) => near(r, g, b, [0xf2, 0xc1, 0x4e])),
      middle: count(px(0.3, 0.3, 0.7, 0.7), () => true), // nothing there: no banner, the game shows through
    };
  });
  expect(drawn.flight, 'the flight line').toBeGreaterThan(50);
  expect(drawn.score, 'the score').toBeGreaterThan(50);
  expect(drawn.middle, 'the middle is clear').toBe(0);
  expect(errors).toEqual([]);
});
