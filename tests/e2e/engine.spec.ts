// The cold engine in the page (Day 11; rules in tests/unit/engine.test.ts):
// - FUEL under the score: 100 at takeoff, counting down while boosting (Shift
//   or S), not while cruising. It shows the fuel rounded up: 0 only when empty.
// - No heat gauge: the exhaust flame shows the engine heat. Orange while warm,
//   bigger while boosting, smaller and bluer as it cools, gone when it stalls.
// - Never boosting, the engine stalls and the run ends: tests/e2e/restart.spec.ts.
// - When the engine starts to sputter, viewers in the feed remind you to boost
//   (lists in src/render/comments.ts; when: tests/unit/feed.test.ts).
// - Day 12, a crash leaks fuel: FUEL counts down while CRASHED! is up, and
//   stops when the sleigh recovers; the feed says "Fuel leak −n" (grey, like a
//   lost streak), then 1–2 people on the street notice (rules:
//   tests/unit/engine.test.ts, feed.test.ts, comments.test.ts).
import { expect, test, type Page } from '@playwright/test';
import { POOLS } from '../../src/render/comments';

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
  await expect(page.locator('#fuel')).toBeAttached(); // drawn on the HUD canvas from this text (hud.spec.ts)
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

test('a sputtering engine: viewers in the feed remind you to boost', async ({ page }) => {
  const errors = await open(page);
  await page.keyboard.down('ArrowUp'); // up to the cold sky, never boosting
  let s = await advance(page, 30);
  for (let i = 0; i < 400 && s.heat >= 0.25; i++) s = await advance(page, 30);
  expect(s.heat, 'precondition: sputtering').toBeLessThan(0.25);
  expect(await page.locator('#feed li.comment').count(), 'nothing said yet').toBe(0);
  await advance(page, 200); // the comments trickle in within 3 s
  await page.keyboard.up('ArrowUp');
  const said = (await page.locator('#feed li.comment').allTextContents()).map((t) => t.slice(t.indexOf(' ') + 1));
  expect(said).toHaveLength(2);
  for (const text of said) expect(POOLS.sputter).toContain(text);
  expect(errors).toEqual([]);
});

test('a crash leaks fuel: FUEL counts down while stunned, the feed says so, the street notices', async ({ page }) => {
  const errors = await open(page);
  await page.keyboard.down('ArrowDown'); // down to the street
  await advance(page, 180);
  await page.keyboard.up('ArrowDown');
  await page.keyboard.down('ArrowRight'); // and into the buildings
  let hit = await advance(page, 1);
  for (let t = 0; t < 300 && !hit.crashed; t++) hit = await advance(page, 1);
  await page.keyboard.up('ArrowRight');
  expect(hit.crashed, 'precondition: crashed within 5 s of turning').toBe(true);
  expect(hit.fuel, 'precondition: never boosted').toBe(100);

  const leak = Math.min(hit.fuel, hit.stunLeft * 4);
  await expect(page.locator('#feed li.leak')).toHaveText(`Fuel leak −${Math.ceil(leak)}`);
  const midway = await advance(page, Math.floor(hit.stunLeft * 30));
  expect(midway.crashed).toBe(true);
  expect(midway.fuel, 'leaking while stunned').toBeLessThan(hit.fuel);
  await expect(page.locator('#fuel')).toHaveText(`FUEL ${Math.ceil(midway.fuel)}`);

  const after = await advance(page, Math.ceil(hit.stunLeft * 30) + 2);
  expect(after.crashed, 'recovered').toBe(false);
  expect(Math.abs(hit.fuel - after.fuel - leak), 'leaked all of it, no more').toBeLessThan(0.1);
  expect((await advance(page, 60)).fuel, 'then no more').toBe(after.fuel);

  await advance(page, 60); // 3 s and more after the crash: the street has spoken
  const said = (await page.locator('#feed li.comment').allTextContents()).map((t) => t.slice(t.indexOf(' ') + 1));
  expect(said.length).toBeGreaterThanOrEqual(1);
  expect(said.length).toBeLessThanOrEqual(2);
  for (const text of said) expect(POOLS.leak).toContain(text);
  expect(errors).toEqual([]);
});
