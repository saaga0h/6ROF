// Runs and flying again (Day 10). A stalled engine ends a run (Day 11; rules
// in tests/unit/engine.test.ts and run.test.ts); then:
// - the end screen shows the final score and a FLY AGAIN button, and nothing
//   moves any more;
// - FLY AGAIN starts a new run without reloading: score 0, no presents in the
//   air, an empty feed, a fresh sleigh (warm, a full tank), flying again;
// - the best score stays visible (under the score) across new runs and
//   reloads, kept per level; there is none to show before a run has ended
//   (Day 16: drawn on the HUD canvas from #best, shown while it isn't hidden);
// - the game open in two tabs (Day 12 bug): a run never lowers the best that
//   another tab saved meanwhile, and a tab's BEST follows the other tab's
//   new best right away, still flying (only for the level it's on);
// - mid-run, the pause screen has a NEW RUN button, and picking another
//   level there starts a new run too (a score never mixes levels).
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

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
// the air), never boosting, until the engine stalls and the run ends: about 2
// minutes, at most 3.
async function flyUntilOver(page: Page) {
  await page.keyboard.down('Space');
  for (let i = 0; i < 18 && !(await isOver(page)); i++) await advance(page, 600);
  await page.keyboard.up('Space');
  expect(await isOver(page), 'the run ended within 3 minutes').toBe(true);
}

test('a stalled engine ends the run: the end screen with the final score, and nothing moves', async ({ page }) => {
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
  await expect(page.locator('#fuel')).toHaveText('FUEL 100');
  const c = await cannon(page);
  expect(c.score).toBe(0);
  expect(c.presents).toEqual([]);
  expect(c.delivered).toEqual([]);
  await expect(page.locator('#feed li')).toHaveCount(0);
  const s = await state(page);
  expect([s.x, s.y, s.z, s.heat, s.fuel, s.crashed]).toEqual([0, 30, 0, 1, 100, false]);
  expect(await isOver(page)).toBe(false);
  expect((await advance(page, 60)).z, 'flying north again').toBeLessThan(-10);
  expect(await page.evaluate(() => (window as unknown as { samePage?: boolean }).samePage)).toBe(true);
  expect(errors).toEqual([]);
});

test('the best score stays visible across new runs and reloads, per level', async ({ page }) => {
  await open(page);
  await expect(page.locator('#best')).toHaveAttribute('hidden'); // no run has ended yet
  await flyUntilOver(page);
  const best = `BEST ${shown((await cannon(page)).score)}`;
  await expect(page.locator('#best')).toHaveText(best);
  await page.locator('#again').click();
  await expect(page.locator('#best')).not.toHaveAttribute('hidden');
  await expect(page.locator('#best')).toHaveText(best);
  await page.reload();
  await page.waitForFunction(() => window.__game !== undefined);
  await expect(page.locator('#best')).toHaveText(best);
  await page.goto('/?test&seed=1225&snow=0&level=easy');
  await page.waitForFunction(() => window.__game !== undefined);
  await expect(page.locator('#best')).toHaveAttribute('hidden'); // easy has its own best: none yet
});

// Two tabs share the browser's storage: two pages in one context. Tab B ends
// a run without firing (score 0); tab A, open since before that, ends one with
// misses (below 0).
async function twoTabs(context: BrowserContext) {
  const [a, b] = [await context.newPage(), await context.newPage()];
  const errors = [...(await open(a)), ...(await open(b))];
  return { a, b, errors };
}
async function flyWithoutFiring(page: Page) {
  for (let i = 0; i < 18 && !(await isOver(page)); i++) await advance(page, 600);
  expect(await isOver(page), 'the run ended within 3 minutes').toBe(true);
  expect((await cannon(page)).score, 'precondition: never fired, score 0').toBe(0);
}

test('two tabs: a lower score in one never overwrites the higher best the other saved meanwhile', async ({ context }) => {
  const { a, b, errors } = await twoTabs(context);
  await flyWithoutFiring(b);
  await flyUntilOver(a);
  expect((await cannon(a)).score, 'precondition: below the other tab\'s 0').toBeLessThan(0);
  await expect(a.locator('#over-best'), 'not a new best').toHaveText('BEST 0');
  await expect(a.locator('#best')).toHaveText('BEST 0');
  await a.reload();
  await a.waitForFunction(() => window.__game !== undefined);
  await expect(a.locator('#best')).toHaveText('BEST 0');
  expect(errors).toEqual([]);
});

test('two tabs: a new best in one shows in the other right away, still flying, on the same level only', async ({ context }) => {
  const { a, b, errors } = await twoTabs(context);
  const easy = await context.newPage();
  errors.push(...(await open(easy, '?test&seed=1225&snow=0&level=easy')));
  await advance(a, 60);
  await flyWithoutFiring(b);
  await expect(a.locator('#best')).toHaveText('BEST 0');
  expect(await isOver(a), 'A still flying').toBe(false);
  await expect(easy.locator('#best'), 'easy has its own best').toHaveAttribute('hidden');
  expect(errors).toEqual([]);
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
  await page.keyboard.down('Shift'); // and boosts: fuel used
  await frames(page, 20);
  await page.keyboard.up('Shift');
  await page.keyboard.up('Space');
  expect((await cannon(page)).presents.length, 'precondition: presents in the air').toBeGreaterThan(0);
  expect((await state(page)).z, 'precondition: flown north').toBeLessThan(-1);
  expect((await state(page)).fuel, 'precondition: fuel used').toBeLessThan(100);
  await page.keyboard.press('Escape');
  await expect(page.locator('#start')).toBeVisible();
}
async function expectNewRun(page: Page) {
  const c = await cannon(page);
  expect(c.presents).toEqual([]);
  expect(c.score).toBe(0);
  const s = await state(page);
  expect([s.x, s.y, s.z, s.heat, s.fuel]).toEqual([0, 30, 0, 1, 100]);
  await expect(page.locator('#score')).toHaveText('SCORE 0');
  await expect(page.locator('#fuel')).toHaveText('FUEL 100');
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
