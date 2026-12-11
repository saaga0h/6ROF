// Wind in the real game (Day 7, round 3): old school only. The wind's shape
// and what it pushes are pinned in tests/unit/wind.test.ts; here: it is on
// for old school, off elsewhere, and a real present drifts with it.
// Chimney smoke is on every level (it leans with the wind); how it looks is
// checked by eye.
import { expect, test, type Page } from '@playwright/test';

async function open(page: Page, level: string) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`/?test&seed=1225&snow=0&level=${level}`);
  await page.waitForFunction(() => window.__game?.testMode === true);
  return errors;
}
const advance = (page: Page, ticks: number) => page.evaluate((n) => window.__game.advance(n), ticks);
const wind = (page: Page) => page.evaluate(() => window.__game.wind());

test('old school has wind, and it changes; hard and easy have none', async ({ page }) => {
  const errors = await open(page, 'oldschool');
  const first = await wind(page);
  expect(first).not.toBeNull();
  expect(Math.hypot(first!.base.x, first!.base.z)).toBeGreaterThanOrEqual(1);
  await advance(page, 600);
  expect(await wind(page)).not.toEqual(first);
  expect(errors).toEqual([]);

  for (const level of ['hard', 'easy']) {
    await open(page, level);
    await advance(page, 600);
    expect(await wind(page), level).toBeNull();
  }
});

test('old school: the same shot lands somewhere else than on hard (the wind carries it)', async ({ page }) => {
  const landing = async (level: string) => {
    await open(page, level);
    await page.keyboard.down('Space');
    await advance(page, 1);
    await page.keyboard.up('Space');
    await advance(page, 7 * 60); // lands after ~6.2 s, rests 2 s
    const p = (await page.evaluate(() => window.__game.cannon().presents))[0]!;
    expect(p.landed, level).toBe(true);
    return p;
  };
  const calm = await landing('hard');
  const windy = await landing('oldschool');
  expect(Math.hypot(windy.x - calm.x, windy.z - calm.z)).toBeGreaterThan(1);
});

test('chimney smoke is drawn on every level', async ({ page }) => {
  for (const level of ['easy', 'hard', 'oldschool']) {
    await open(page, level);
    await advance(page, 1);
    expect((await page.evaluate(() => window.__game.view())).smoke, level).toBeGreaterThan(0);
  }
});
