// Pausing (Day 9): the game pauses when its page is hidden (another tab,
// minimised: the Page Visibility API's `visibilitychange`, see MDN) and, as
// before, when the window loses focus. Pausing brings the start screen back,
// lets go of every held key and stops the sleigh. Coming back doesn't resume
// or fast-forward: you click (or press a game key) when you're ready.
// No ?test here: pausing is off in test mode, so these run on the real clock
// and wait a number of drawn frames instead of sleeping.
import { expect, test, type Page } from '@playwright/test';

async function open(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/?seed=1225&snow=0&mouse=stick');
  await page.waitForFunction(() => window.__game !== undefined);
  return errors;
}
const z = (page: Page) => page.evaluate(() => window.__game.state().z);
// Let the browser draw n frames (each runs the game loop once).
const frames = (page: Page, n: number) =>
  page.evaluate((count) => new Promise<void>((done) => {
    let k = 0;
    const next = () => (++k >= count ? done() : requestAnimationFrame(next));
    requestAnimationFrame(next);
  }), n);
// Pretend the page went to a background tab (or came back): what the browser
// reports, plus the event. Focus is left alone, so only the visibility path runs.
const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);

// Fly (a game key starts the game) holding ↑, and check it really moves.
async function flyHoldingUp(page: Page) {
  await page.keyboard.down('ArrowUp');
  await expect(page.locator('#start')).toBeHidden();
  const before = await z(page);
  await frames(page, 10);
  expect(await z(page), 'flying north before the pause').toBeLessThan(before - 0.5);
  await expect(page.locator('#keys')).toContainText('▲');
}
async function expectPaused(page: Page) {
  await expect(page.locator('#start')).toBeVisible();
  await expect(page.locator('#start')).toContainText('PAUSED');
  await expect(page.locator('#keys')).not.toContainText('▲'); // let go, though ↑ is still down
  const before = await z(page);
  await frames(page, 10);
  expect(await z(page), 'the sleigh stays put').toBe(before);
}

test('hiding the page pauses: start screen back, keys let go, the sleigh stops', async ({ page }) => {
  const errors = await open(page);
  await flyHoldingUp(page);
  await setHidden(page, true);
  await expectPaused(page);
  await page.keyboard.up('ArrowUp');
  expect(errors).toEqual([]);
});

test('coming back to the page stays paused, with no fast-forward', async ({ page }) => {
  await open(page);
  await flyHoldingUp(page);
  await setHidden(page, true);
  await frames(page, 30);
  const hiddenAt = await z(page);
  await setHidden(page, false);
  await expectPaused(page);
  expect(await z(page)).toBe(hiddenAt);
  await page.keyboard.up('ArrowUp');
});

test('losing focus pauses too (another window)', async ({ page }) => {
  await open(page);
  await flyHoldingUp(page);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expectPaused(page);
  await page.keyboard.up('ArrowUp');
});

// Day 11: the start screen (and the pause screen) says how to keep flying.
// Day 16, the user's words, lightly polished: keep the engine warm, the streaks
// coming and the gifts delivered, and watch out for Karjupukki. Gone while you fly.
test('the start screen tells how to keep flying; gone while flying, back on pause', async ({ page }) => {
  const errors = await open(page);
  const tip = page.locator('#tip');
  await expect(tip).toBeVisible();
  await expect(tip).toContainText('KEEP THE ENGINE WARM, THE STREAKS COMING AND THE GIFTS DELIVERED');
  await expect(tip).toContainText("AND WATCH OUT FOR KARJUPUKKI: HE'S LURKING OUT THERE, WAITING");
  await flyHoldingUp(page);
  await expect(tip).toBeHidden();
  await setHidden(page, true);
  await expectPaused(page);
  await expect(tip).toBeVisible();
  expect(errors).toEqual([]);
});
