// Runs and flying again (Day 10). The heavy snow ends a run (rules in
// tests/unit/snowfall.test.ts and run.test.ts); then:
// - the end screen shows the final score and a FLY AGAIN button, and nothing
//   moves any more;
// - FLY AGAIN starts a new run without reloading: score 0, no presents in the
//   air, an empty feed, a fresh sleigh, flying again;
// - the best score stays visible (under the score) across new runs and
//   reloads, kept per level; there is none to show before a run has ended;
// - mid-run, the pause screen has a NEW RUN button, and picking another
//   level there starts a new run too (a score never mixes levels);
// - the snowfall thickens over the run and the snow load shows on the sleigh.
import { expect, test, type Page } from '@playwright/test';

test.setTimeout(120_000); // a run is ~2 minutes of game time (~7000 ticks)

async function open(page: Page, query = '?test&seed=1225&snow=0&level=hard') {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`/${query}`);
  await page.waitForFunction(() => window.__game !== undefined);
  return errors;
}
const advance = (page: Page, ticks: number) => page.evaluate((n) => window.__game.advance(n), ticks);
const cannon = (page: Page) => page.evaluate(() => window.__game.cannon());
const state = (page: Page) => page.evaluate(() => window.__game.state());
const isOver = (page: Page) => page.evaluate(() => window.__game.over());
const shown = (n: number) => String(n).replace('-', '−'); // a real minus sign, like the HUD

// Fly with Space held (autofire: misses, so a score below 0, and presents in
// the air) until the heavy snow ends the run: about 2 minutes, at most 3.
async function flyUntilOver(page: Page) {
  await page.keyboard.down('Space');
  for (let i = 0; i < 18 && !(await isOver(page)); i++) await advance(page, 600);
  await page.keyboard.up('Space');
  expect(await isOver(page), 'the run ended within 3 minutes').toBe(true);
}

test('the heavy snow ends the run: the end screen with the final score, and nothing moves', async ({ page }) => {
  const errors = await open(page);
  await expect(page.locator('#over')).toBeHidden();
  await flyUntilOver(page);
  const final = await cannon(page);
  expect(final.score).toBeLessThan(0);
  await expect(page.locator('#over')).toBeVisible();
  await expect(page.locator('#over')).toContainText(`SCORE ${shown(final.score)}`);
  await expect(page.locator('#again')).toBeVisible();
  const [s, c] = [await state(page), await cannon(page)];
  await advance(page, 120);
  expect(await state(page)).toEqual(s);
  expect(await cannon(page)).toEqual(c);
  expect(errors).toEqual([]);
});

test('FLY AGAIN: score 0, no presents, an empty feed, a fresh sleigh, flying again, without a reload', async ({ page }) => {
  const errors = await open(page);
  await flyUntilOver(page);
  expect((await cannon(page)).presents.length, 'precondition: presents at the end').toBeGreaterThan(0);
  await page.evaluate(() => { (window as unknown as { samePage: boolean }).samePage = true; });
  await page.locator('#again').click();
  await expect(page.locator('#over')).toBeHidden();
  await expect(page.locator('#score')).toHaveText('SCORE 0');
  const c = await cannon(page);
  expect(c.score).toBe(0);
  expect(c.presents).toEqual([]);
  expect(c.delivered).toEqual([]);
  await expect(page.locator('#feed li')).toHaveCount(0);
  const s = await state(page);
  expect([s.x, s.y, s.z, s.snowLoad, s.crashed]).toEqual([0, 30, 0, 0, false]);
  expect(await isOver(page)).toBe(false);
  expect((await advance(page, 60)).z, 'flying north again').toBeLessThan(-10);
  expect(await page.evaluate(() => (window as unknown as { samePage?: boolean }).samePage)).toBe(true);
  expect(errors).toEqual([]);
});

test('the best score stays visible across new runs and reloads, per level', async ({ page }) => {
  await open(page);
  await expect(page.locator('#best')).toBeHidden(); // no run has ended yet
  await flyUntilOver(page);
  const best = `BEST ${shown((await cannon(page)).score)}`;
  await expect(page.locator('#best')).toHaveText(best);
  await page.locator('#again').click();
  await expect(page.locator('#best')).toBeVisible();
  await expect(page.locator('#best')).toHaveText(best);
  await page.reload();
  await page.waitForFunction(() => window.__game !== undefined);
  await expect(page.locator('#best')).toHaveText(best);
  await page.goto('/?test&seed=1225&snow=0&level=easy');
  await page.waitForFunction(() => window.__game !== undefined);
  await expect(page.locator('#best')).toBeHidden(); // easy has its own best: none yet
});

// Mid-run: on the real clock, like tests/e2e/pause.spec.ts (pausing is off in ?test).
const frames = (page: Page, n: number) =>
  page.evaluate((count) => new Promise<void>((done) => {
    let k = 0;
    const next = () => (++k >= count ? done() : requestAnimationFrame(next));
    requestAnimationFrame(next);
  }), n);
async function fireThenPause(page: Page) {
  await open(page, '?seed=1225&snow=0&mouse=stick&level=hard');
  await page.keyboard.down('Space'); // a game key starts the game, and fires
  await frames(page, 20);
  await page.keyboard.up('Space');
  expect((await cannon(page)).presents.length, 'precondition: presents in the air').toBeGreaterThan(0);
  expect((await state(page)).z, 'precondition: flown north').toBeLessThan(-1);
  await page.keyboard.press('Escape');
  await expect(page.locator('#start')).toBeVisible();
}
async function expectNewRun(page: Page) {
  const c = await cannon(page);
  expect(c.presents).toEqual([]);
  expect(c.score).toBe(0);
  const s = await state(page);
  expect([s.x, s.y, s.z, s.snowLoad]).toEqual([0, 30, 0, 0]);
  await expect(page.locator('#score')).toHaveText('SCORE 0');
  await expect(page.locator('#start'), 'still paused until you click to fly').toBeVisible();
  await frames(page, 10);
  expect((await state(page)).z).toBe(0);
}

test('mid-run: NEW RUN on the pause screen starts a new run', async ({ page }) => {
  await fireThenPause(page);
  await page.locator('#newrun').click();
  await expectNewRun(page);
});

test('mid-run: picking another level starts a new run', async ({ page }) => {
  await fireThenPause(page);
  await page.locator('#levels button[data-level="easy"]').click();
  await expectNewRun(page);
});

test('the snowfall thickens over the run and the load shows on the sleigh', async ({ page }) => {
  await open(page, '?test&seed=1225&level=hard'); // snow on
  await advance(page, 1);
  const start = await page.evaluate(() => window.__game.view());
  await advance(page, 60 * 60);
  const minute = await page.evaluate(() => window.__game.view());
  await advance(page, 30 * 60);
  const later = await page.evaluate(() => window.__game.view());
  expect(minute.flakes).toBeGreaterThan(start.flakes);
  expect(later.flakes).toBeGreaterThan(minute.flakes);
  expect(start.sleighSnow).toBeLessThan(0.001); // one tick of light snow
  expect(later.sleighSnow).toBeGreaterThan(minute.sleighSnow);
  expect(later.sleighSnow).toBeCloseTo((await state(page)).snowLoad, 6);
});
