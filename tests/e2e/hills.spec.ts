// Hills in the real game (Day 4, round 2): always on, no switch needed.
import { expect, test, type Page } from '@playwright/test';

async function open(page: Page) {
  await page.goto('/?test&seed=1225&snow=0');
  await page.waitForFunction(() => window.__game?.testMode === true);
}

test('the altitude on the HUD is height above the ground: 080 at the ceiling over a hill', async ({ page }) => {
  await open(page);
  for (const k of ['ArrowUp', 'KeyS']) await page.keyboard.down(k);
  const s = await page.evaluate(() => window.__game.advance(30 * 60)); // over a kilometre north, into the hills
  for (const k of ['ArrowUp', 'KeyS']) await page.keyboard.up(k);
  expect(s.y).toBeGreaterThan(85); // really higher than 80 m: the ground below is a hill
  await expect(page.locator('#hud')).toContainText('ALT 080');
});

test('flying low up the street, the sleigh follows the hills without crashing', async ({ page }) => {
  await open(page);
  await page.keyboard.down('ArrowDown');
  let highest = 0;
  for (let i = 0; i < 50; i++) {
    const s = await page.evaluate(() => window.__game.advance(60)); // 50 s at street level, over a kilometre
    expect(s.crashed, `crashed after ${i + 1} s`).toBe(false);
    if (i >= 5) highest = Math.max(highest, s.y); // once down at street level (it starts at 30 m)
  }
  await page.keyboard.up('ArrowDown');
  expect(highest, 'climbed real hills').toBeGreaterThan(15);
});
