// Difficulty levels in the real game (Day 7, round 2): the start-screen
// picker, the landing marker (easy only) and the delivered-home glow (every
// level). What each level turns on is pinned in tests/unit/levels.test.ts.
// Day 14: on easy the marker is a skylight: a faint spotlight from the sky.
import { expect, test, type Page } from '@playwright/test';

async function open(page: Page, query: string) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`/?seed=1225&snow=0${query}`);
  await page.waitForFunction(() => window.__game !== undefined);
  return errors;
}
const pressed = (page: Page, level: string) => page.locator(`#levels button[data-level="${level}"]`);
const view = (page: Page) => page.evaluate(() => window.__game.view());

test('the start screen offers three levels; the choice is remembered, the URL wins', async ({ page }) => {
  const errors = await open(page, '');
  await expect(page.locator('#levels button')).toHaveText(['EASY', 'HARD', 'OLD SCHOOL']);
  await expect(pressed(page, 'hard')).toHaveAttribute('aria-pressed', 'true'); // the default
  await pressed(page, 'oldschool').click();
  await expect(pressed(page, 'oldschool')).toHaveAttribute('aria-pressed', 'true');
  await expect(pressed(page, 'hard')).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => window.__game.level())).toBe('oldschool');
  await page.reload();
  await page.waitForFunction(() => window.__game !== undefined);
  await expect(pressed(page, 'oldschool')).toHaveAttribute('aria-pressed', 'true');
  await open(page, '&level=easy');
  await expect(pressed(page, 'easy')).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('easy shows the landing marker ~80 m ahead on the street; hard shows none', async ({ page }) => {
  await open(page, '&test&level=easy');
  const marker = (await view(page)).marker;
  expect(marker).not.toBeNull();
  expect(Math.abs(marker!.x)).toBeLessThan(0.5);
  expect(marker!.z).toBeGreaterThan(-80.5);
  expect(marker!.z).toBeLessThan(-79.5);
  expect(marker!.delivers).toBe(false);

  await open(page, '&test&level=hard');
  expect((await view(page)).marker).toBeNull();
  expect(await page.evaluate(() => window.__game.level())).toBe('hard');
});

// The canvas pixels (384×216, RGBA) at the last render.
type Pixels = { width: number; data: number[] };
const pixels = (page: Page): Promise<Pixels> =>
  page.evaluate(() => {
    const src = document.querySelector<HTMLCanvasElement>('#game')!;
    const c = Object.assign(document.createElement('canvas'), { width: src.width, height: src.height });
    const ctx = c.getContext('2d')!;
    ctx.drawImage(src, 0, 0);
    return { width: c.width, data: Array.from(ctx.getImageData(0, 0, c.width, c.height).data) };
  });
const at = (p: Pixels, x: number, y: number) => p.data.slice((y * p.width + x) * 4, (y * p.width + x) * 4 + 3);
const dist = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

// Day 14: the same flight drawn on hard and on easy. The frames are the same
// but for the skylight, so the pixels that differ are its light. `fly` steers,
// on the mouse (pointer locked).
async function hardAndEasy(page: Page, fly: () => Promise<void>) {
  await open(page, '&test&level=hard&mouse=delta');
  await fly();
  const hard = await pixels(page);
  await open(page, '&test&level=easy&mouse=delta');
  await fly();
  const easy = await pixels(page);
  const marker = (await view(page)).marker!;
  expect(marker.delivers, 'a miss: grey light').toBe(false);
  return { hard, easy, cx: Math.round(marker.screen!.x), cy: Math.round(marker.screen!.y) };
}
const aim = (page: Page, dy: number, ticks: number) => async () => {
  await page.mouse.move(400, 300);
  await page.evaluate(() => window.__game.advance(1)); // settle the first move
  await page.mouse.move(400, 300 + dy);
  await page.evaluate((n) => window.__game.advance(n), ticks);
};
const lighter = (e: number[], h: number[]) => e[0]! + e[1]! + e[2]! - (h[0]! + h[1]! + h[2]!);

// In level flight the sleigh sits right between the camera and the spot 80 m
// ahead, hiding it.
async function levelFlight(page: Page) {
  const frames = await hardAndEasy(page, aim(page, 0, 1));
  const sleigh = (x: number, y: number) => { const [r, , b] = at(frames.hard, x, y); return r! - b! > 40; }; // red or brown, not the blue-grey city
  expect(sleigh(frames.cx, frames.cy), 'precondition: the sleigh is drawn over the spot').toBe(true);
  return { ...frames, sleigh };
}

test('easy: the faint skylight shows above the sleigh in front of the spot', async ({ page }) => {
  const { hard, easy, cx, cy, sleigh } = await levelFlight(page);
  let top = cy;
  while (sleigh(cx, top - 1)) top--; // the sleigh's top edge above the spot
  const light: number[] = []; // how much lighter each changed pixel is
  for (let y = top - 20; y < top; y++) {
    for (let x = cx - 3; x <= cx + 3; x++) {
      const [e, h] = [at(easy, x, y), at(hard, x, y)];
      if (dist(e, h) > 0) light.push(lighter(e, h));
    }
  }
  expect(light.length, 'the skylight, above the sleigh').toBeGreaterThanOrEqual(5);
  expect(Math.min(...light), 'light: lighter than what is behind it').toBeGreaterThan(0);
  expect(Math.max(...light) / 3, 'faint: only a little lighter').toBeLessThan(90);
});

test('easy: nothing is drawn over the sleigh in front of the spot (it stays solid)', async ({ page }) => {
  const { hard, easy, cx, cy, sleigh } = await levelFlight(page);
  let checked = 0;
  for (let y = cy - 12; y <= cy + 12; y++) {
    for (let x = cx - 12; x <= cx + 12; x++) {
      if (!sleigh(x, y)) continue;
      checked++;
      expect(at(easy, x, y), `the sleigh at ${x},${y}`).toEqual(at(hard, x, y));
    }
  }
  expect(checked, 'precondition: sleigh pixels around the spot').toBeGreaterThan(50);
});

// Nose up, the spot is in the open on the street below the sleigh.
test('easy: the skylight lights a pool on the street where a present would land, and draws nothing on it', async ({ page }) => {
  const { hard, easy, cx, cy } = await hardAndEasy(page, aim(page, -60, 30));
  const [r, , b] = at(hard, cx, cy);
  expect(b! - r!, 'precondition: the blue-grey street is drawn there').toBeGreaterThan(10);
  const light: number[] = [];
  for (let y = cy - 12; y <= cy + 12; y++) {
    for (let x = cx - 12; x <= cx + 12; x++) {
      const [e, h] = [at(easy, x, y), at(hard, x, y)];
      if (dist(e, h) > 0) light.push(lighter(e, h));
    }
  }
  expect(light.length, 'a pool of light around the spot').toBeGreaterThanOrEqual(40);
  expect(Math.min(...light), 'only light: no cross with a dark rim').toBeGreaterThan(0);
  expect(lighter(at(easy, cx, cy), at(hard, cx, cy)), 'lit right at the spot').toBeGreaterThan(0);
});

// Deliver for real: climb above the rooftops, turn off the avenue, hold Space.
async function deliver(page: Page) {
  const hold = async (keys: string[], ticks: number) => {
    for (const k of keys) await page.keyboard.down(k);
    await page.evaluate((n) => window.__game.advance(n), ticks);
    for (const k of keys) await page.keyboard.up(k);
  };
  await hold(['ArrowUp'], 240);
  await hold(['ArrowRight'], 15);
  await hold([], 120);
  await page.keyboard.down('Space');
  for (let i = 0; i < 90; i++) {
    await page.evaluate(() => window.__game.advance(60));
    if ((await page.evaluate(() => window.__game.cannon().delivered.length)) > 0) break;
  }
  await page.keyboard.up('Space');
  expect(await page.evaluate(() => window.__game.cannon().delivered.length), 'a real delivery').toBeGreaterThan(0);
}

for (const level of ['hard', 'oldschool']) {
  test(`${level}: a delivered home glows, but there is no marker`, async ({ page }) => {
    await open(page, `&test&level=${level}`);
    await deliver(page);
    const v = await view(page);
    expect(v.lit).toBeGreaterThan(0);
    expect(v.marker).toBeNull();
  });
}
