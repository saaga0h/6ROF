// Presents in the real game (Day 7): real Space presses, the frozen test clock,
// and what the rules and the view report. The rules themselves are in
// tests/unit/presents.test.ts.
import { expect, test, type Page } from '@playwright/test';

async function open(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/?test&seed=1225&snow=0');
  await page.waitForFunction(() => window.__game?.testMode === true);
  return errors;
}
const advance = (page: Page, ticks: number) => page.evaluate((n) => window.__game.advance(n), ticks);
const presents = (page: Page) => page.evaluate(() => window.__game.cannon().presents);

test('Space fires one present, and the view draws it', async ({ page }) => {
  const errors = await open(page);
  expect(await presents(page)).toHaveLength(0);
  await page.keyboard.down('Space');
  await advance(page, 1);
  await page.keyboard.up('Space');
  expect(await presents(page)).toHaveLength(1);
  expect((await page.evaluate(() => window.__game.view())).presents).toBe(1);
  await expect(page.locator('#start')).toBeHidden(); // Space neither paused nor clicked anything
  expect(errors).toEqual([]);
});

test('the present falls, then disappears', async ({ page }) => {
  const errors = await open(page);
  await page.keyboard.down('Space');
  await advance(page, 1);
  await page.keyboard.up('Space');
  // Watch it every half second: it only ever goes down, and it is gone within 12 s.
  let lastY = Infinity;
  let goneAt = -1;
  for (let t = 1; t <= 24; t++) {
    await advance(page, 30);
    const now = await presents(page);
    if (now.length === 0) { goneAt = t / 2; break; }
    expect(now[0]!.y, `at ${t / 2} s`).toBeLessThanOrEqual(lastY);
    lastY = now[0]!.y;
  }
  expect(lastY, 'it fell from the 30 m spawn height').toBeLessThan(25);
  expect(goneAt, 'gone within 12 s').toBeGreaterThan(0);
  expect((await page.evaluate(() => window.__game.view())).presents).toBe(0);
  expect(errors).toEqual([]);
});

test('holding Space fires every half second; a new press fires at once', async ({ page }) => {
  await open(page);
  await page.keyboard.down('Space');
  await advance(page, 61); // ticks 1, 31 and 61
  await expect(page.locator('#keys')).toContainText('␣');
  await page.keyboard.up('Space');
  expect(await presents(page)).toHaveLength(3);
  await advance(page, 1);
  await page.keyboard.down('Space');
  await advance(page, 1);
  await page.keyboard.up('Space');
  expect(await presents(page)).toHaveLength(4);
});
