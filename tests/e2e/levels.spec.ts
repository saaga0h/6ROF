// Difficulty levels in the real game (Day 7, round 2): the start-screen
// picker, the landing marker (easy only) and the delivered-home glow (every
// level). What each level turns on is pinned in tests/unit/levels.test.ts.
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
