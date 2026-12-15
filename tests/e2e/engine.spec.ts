// The cold engine in the page (Day 11; rules in tests/unit/engine.test.ts):
// - FUEL under the score: 100 at takeoff, counting down while boosting (Shift
//   or S), not while cruising. It shows the fuel rounded up: 0 only when empty.
// - No heat gauge: the exhaust flame shows the engine heat. Orange while warm,
//   bigger while boosting, smaller and bluer as it cools, gone when it stalls.
// - Never boosting, the engine stalls and the run ends: tests/e2e/restart.spec.ts.
import { expect, test, type Page } from '@playwright/test';

test.setTimeout(60_000);

async function open(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/?test&seed=1225&snow=0&level=hard');
  await page.waitForFunction(() => window.__game !== undefined);
  return errors;
}
const advance = (page: Page, ticks: number) => page.evaluate((n) => window.__game.advance(n), ticks);
const flame = (page: Page) => page.evaluate(() => window.__game.view().flame);

test('FUEL under the score: 100 at takeoff, counting down while boosting, not while cruising', async ({ page }) => {
  const errors = await open(page);
  await expect(page.locator('#fuel')).toBeVisible();
  await expect(page.locator('#fuel')).toHaveText('FUEL 100');
  await page.keyboard.down('Shift');
  const boosted = await advance(page, 120);
  await page.keyboard.up('Shift');
  expect(boosted.fuel).toBeLessThan(100);
  expect(boosted.fuel).toBeGreaterThan(80);
  await expect(page.locator('#fuel')).toHaveText(`FUEL ${Math.ceil(boosted.fuel)}`);
  await page.keyboard.down('KeyS');
  const more = await advance(page, 120);
  await page.keyboard.up('KeyS');
  expect(more.fuel, 'S boosts too').toBeLessThan(boosted.fuel);
  const cruised = await advance(page, 120);
  expect(cruised.fuel).toBe(more.fuel);
  await expect(page.locator('#fuel')).toHaveText(`FUEL ${Math.ceil(more.fuel)}`);
  expect(errors).toEqual([]);
});

test('the exhaust flame: orange while warm, bigger while boosting, bluer and smaller as it cools, gone when it stalls', async ({ page }) => {
  const errors = await open(page);
  await advance(page, 1);
  const warm = await flame(page);
  expect(warm.size).toBeGreaterThan(0);
  expect(warm.r).toBeGreaterThan(warm.b);

  await page.keyboard.down('Shift');
  await advance(page, 30);
  expect((await flame(page)).size, 'boosting').toBeGreaterThan(warm.size);
  await page.keyboard.up('Shift');

  // Up to the cold sky and wait, never boosting, until it is about to sputter.
  await page.keyboard.down('ArrowUp');
  let s = await advance(page, 30);
  for (let i = 0; i < 400 && s.heat >= 0.35; i++) s = await advance(page, 30);
  expect(s.heat, 'precondition: cooled to under 0.35').toBeLessThan(0.35);
  expect(s.heat, 'precondition: not sputtering yet').toBeGreaterThanOrEqual(0.25);
  const cool = await flame(page);
  expect(cool.size).toBeGreaterThan(0);
  expect(cool.size).toBeLessThan(warm.size);
  expect(cool.b - cool.r).toBeGreaterThan(warm.b - warm.r);

  for (let i = 0; i < 400 && s.heat > 0; i++) s = await advance(page, 10);
  await page.keyboard.up('ArrowUp');
  expect(s.heat, 'precondition: stalled').toBe(0);
  expect(await page.evaluate(() => window.__game.over()), 'precondition: still gliding').toBe(false);
  expect((await flame(page)).size).toBe(0);
  expect(errors).toEqual([]);
});
