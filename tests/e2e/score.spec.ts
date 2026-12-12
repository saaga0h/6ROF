// The score in the real game (Day 8): visible top right while you play, the
// feed of landings under it. The scoring rules are in tests/unit/scoring.test.ts,
// the feed's in tests/unit/feed.test.ts.
import { expect, test, type Page } from '@playwright/test';

async function open(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/?test&seed=1225&snow=0&level=hard');
  await page.waitForFunction(() => window.__game?.testMode === true);
  return errors;
}
const advance = (page: Page, ticks: number) => page.evaluate((n) => window.__game.advance(n), ticks);
const score = (page: Page) => page.evaluate(() => window.__game.cannon().score);

test('the score shows top right from the start: SCORE 0', async ({ page }) => {
  const errors = await open(page);
  await advance(page, 1);
  const hud = page.locator('#score');
  await expect(hud).toHaveText('SCORE 0');
  const box = (await hud.boundingBox())!;
  const view = page.viewportSize()!;
  expect(box.x, 'right half').toBeGreaterThan(view.width / 2);
  expect(box.y, 'top tenth').toBeLessThan(view.height / 10);
  expect(errors).toEqual([]);
});

test('a single press onto the street: −1, in the HUD and the feed', async ({ page }) => {
  await open(page);
  await page.keyboard.down('Space');
  await advance(page, 1);
  await page.keyboard.up('Space');
  await advance(page, 7 * 60); // lands on the avenue ~80 m ahead after ~6.2 s
  expect(await score(page)).toBe(-1);
  await expect(page.locator('#score')).toHaveText('SCORE −1');
  await expect(page.locator('#feed li.score')).toHaveCount(1); // Day 9: passers-by comment under it
  await expect(page.locator('#feed li.score')).toHaveText(/^−1 /);
  await expect(page.locator('#feed li.comment').first()).toContainText('@');
});

test('holding Space over the street: −1, then −3 for each autofire present', async ({ page }) => {
  await open(page);
  await page.keyboard.down('Space');
  await advance(page, 61); // ticks 1, 31, 61
  await page.keyboard.up('Space');
  await advance(page, 8 * 60);
  expect(await score(page)).toBe(-7);
  await expect(page.locator('#score')).toHaveText('SCORE −7');
});

test('a real delivery scores +10 or +25, and the feed says so', async ({ page }) => {
  await open(page);
  const hold = async (keys: string[], ticks: number) => {
    for (const k of keys) await page.keyboard.down(k);
    await advance(page, ticks);
    for (const k of keys) await page.keyboard.up(k);
  };
  await hold(['ArrowUp'], 240); // above the rooftops
  await hold(['ArrowRight'], 15); // off the avenue, over the blocks
  await hold([], 120);
  // Single presses, one a second, until a home gets one.
  let hit = '';
  for (let i = 0; i < 90 && !hit; i++) {
    await hold(['Space'], 1);
    await advance(page, 59);
    const lines = await page.locator('#feed li.score').allTextContents();
    hit = lines.find((l) => l.startsWith('+')) ?? '';
  }
  expect(hit, 'a delivery in the feed').toMatch(/^\+(10|25) /);
  const total = await score(page);
  await expect(page.locator('#score')).toHaveText(`SCORE ${String(total).replace('-', '−')}`);
});
