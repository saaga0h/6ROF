// Night sky, ground fog and snow in the real game (Day 3).
// Reads the rendered canvas (384×216) and looks at the pixels.
// ?snow=0 turns snowfall off where moving flakes would be mistaken for stars.
import { expect, test, type Page } from '@playwright/test';

async function open(page: Page, extra = '') {
  await page.goto(`/?test&seed=1225${extra}`);
  await page.waitForFunction(() => window.__game?.testMode === true);
}
async function holdTicks(page: Page, keys: string[], ticks: number) {
  for (const k of keys) await page.keyboard.down(k);
  await page.evaluate((n) => window.__game.advance(n), ticks);
  for (const k of keys) await page.keyboard.up(k);
}
// At the 80 m ceiling every building (max 60 m) is below the horizon, so the
// top third of the screen shows only sky.
async function climbToCeiling(page: Page) {
  await holdTicks(page, ['ArrowUp'], 600);
}

// Stars in the top third of the screen: pixels clearly brighter than the sky
// around them in the same row (any colour — stars are warm-tinted, and the sky
// itself brightens toward the misty horizon).
async function starPixels(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const src = document.querySelector<HTMLCanvasElement>('#game')!;
    const c = Object.assign(document.createElement('canvas'), { width: src.width, height: src.height });
    const ctx = c.getContext('2d')!;
    ctx.drawImage(src, 0, 0);
    const rows = Math.floor(c.height / 3);
    const d = ctx.getImageData(0, 0, c.width, rows).data;
    const out: string[] = [];
    for (let y = 0; y < rows; y++) {
      const sums: number[] = [];
      for (let x = 0; x < c.width; x++) { const i = (y * c.width + x) * 4; sums.push(d[i]! + d[i + 1]! + d[i + 2]!); }
      const median = [...sums].sort((a, b) => a - b)[Math.floor(c.width / 2)]!;
      sums.forEach((v, x) => { if (v > median + 150) out.push(`${x},${y}`); });
    }
    return out;
  });
}

// Average colour of a band across the middle of the screen (the far end of the street).
async function horizonColour(page: Page): Promise<[number, number, number]> {
  return page.evaluate(() => {
    const src = document.querySelector<HTMLCanvasElement>('#game')!;
    const c = Object.assign(document.createElement('canvas'), { width: src.width, height: src.height });
    const ctx = c.getContext('2d')!;
    ctx.drawImage(src, 0, 0);
    const d = ctx.getImageData(Math.floor(c.width * 0.4), Math.floor(c.height * 0.42), Math.floor(c.width * 0.2), 6).data;
    const sum: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) { sum[0] += d[i]!; sum[1] += d[i + 1]!; sum[2] += d[i + 2]!; }
    const n = d.length / 4;
    return [sum[0] / n, sum[1] / n, sum[2] / n] as [number, number, number];
  });
}

test('there are stars in the night sky', async ({ page }) => {
  await open(page, '&snow=0');
  await climbToCeiling(page);
  expect((await starPixels(page)).length).toBeGreaterThanOrEqual(30);
});

test('stars are warm-coloured: redder than they are blue', async ({ page }) => {
  await open(page, '&snow=0');
  await climbToCeiling(page);
  const tint = await page.evaluate((pixels) => {
    const src = document.querySelector<HTMLCanvasElement>('#game')!;
    const c = Object.assign(document.createElement('canvas'), { width: src.width, height: src.height });
    const ctx = c.getContext('2d')!;
    ctx.drawImage(src, 0, 0);
    let warm = 0;
    for (const p of pixels) {
      const [x, y] = p.split(',').map(Number) as [number, number];
      const [r, , b] = ctx.getImageData(x, y, 1, 1).data;
      if (r! - b! >= 20) warm++;
    }
    return warm / pixels.length;
  }, await starPixels(page));
  expect(tint).toBeGreaterThanOrEqual(0.9); // nearly every star pixel is warm
});

test('flying straight, the stars stay exactly where they are on screen', async ({ page }) => {
  await open(page, '&snow=0');
  await climbToCeiling(page);
  await holdTicks(page, [], 60); // let the camera settle
  const before = await starPixels(page);
  expect(before.length).toBeGreaterThanOrEqual(30); // otherwise "no stars" would trivially pass
  await holdTicks(page, [], 60); // fly 24 m straight on
  expect(await starPixels(page)).toEqual(before);
});

test('turning right, the stars sweep left across the screen', async ({ page }) => {
  await open(page, '&snow=0');
  await climbToCeiling(page);
  await holdTicks(page, [], 60);
  const toXY = (p: string) => p.split(',').map(Number) as [number, number];
  const before = (await starPixels(page)).map(toXY);
  await holdTicks(page, ['ArrowRight'], 10); // aim 15° (0.2618 rad) right
  await holdTicks(page, [], 60); // nose and camera settle there
  const after = (await starPixels(page)).map(toXY);
  expect(after.length).toBeGreaterThanOrEqual(30); // otherwise "no stars" would trivially pass
  // How many star pixels line up if the old sky is shifted dx pixels sideways?
  // ±2 px slack: in perspective, stars further from the centre move a bit more.
  const lineUp = (dx: number) =>
    after.filter(([x, y]) => before.some(([bx, by]) => Math.abs(bx + dx - x) <= 2 && Math.abs(by - y) <= 2)).length;
  let best = { dx: 0, matches: -1 };
  for (let dx = -150; dx <= 150; dx++) {
    const m = lineUp(dx);
    if (m > best.matches) best = { dx, matches: m };
  }
  // Projection of a 15° turn at the centre of a 384 px wide, 70° tall view:
  // tan(0.2618) ÷ tan(35°) ÷ (384/216) × 192 px ≈ 41 px.
  expect(best.dx).toBeGreaterThanOrEqual(-47);
  expect(best.dx).toBeLessThanOrEqual(-35); // moved left, by the right amount
  expect(best.matches).toBeGreaterThanOrEqual(3 * lineUp(0)); // clearly the same stars, moved
});

test('snow is falling: with snow on, the sky changes while flying straight', async ({ page }) => {
  await open(page);
  await climbToCeiling(page);
  await holdTicks(page, [], 60);
  const before = await starPixels(page);
  await holdTicks(page, [], 30);
  expect(await starPixels(page)).not.toEqual(before);
});

test('ground fog: low down, the far end of the street disappears into pale mist', async ({ page }) => {
  await open(page, '&snow=0');
  await holdTicks(page, ['ArrowDown'], 240); // street level
  await holdTicks(page, [], 60);
  const [r, g, b] = await horizonColour(page);
  // Mist is a pale grey-blue, much lighter than the night sky (11, 16, 38).
  expect(r + g + b).toBeGreaterThan(3 * 60);
  expect(b).toBeGreaterThanOrEqual(r); // bluish, not warm
});

// Guard: passes before the feature too. Paired with the ground-mist test, it
// makes sure the fog stays on the ground and never covers the sky.
test('high up, there is no mist between you and the sky', async ({ page }) => {
  await open(page, '&snow=0');
  await climbToCeiling(page);
  const [r, g, b] = await page.evaluate(() => {
    const src = document.querySelector<HTMLCanvasElement>('#game')!;
    const c = Object.assign(document.createElement('canvas'), { width: src.width, height: src.height });
    const ctx = c.getContext('2d')!;
    ctx.drawImage(src, 0, 0);
    // Darkest-ish background colour at the very top: sort and take the median.
    const d = ctx.getImageData(0, 0, c.width, 8).data;
    const px: [number, number, number][] = [];
    for (let i = 0; i < d.length; i += 4) px.push([d[i]!, d[i + 1]!, d[i + 2]!]);
    px.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
    return px[Math.floor(px.length / 2)]!;
  });
  expect(r + g + b).toBeLessThan(3 * 40); // dark night sky, not mist
});
