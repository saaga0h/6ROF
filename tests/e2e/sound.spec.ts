// Sound in the real game (Day 14). What makes a sound, and what it sounds like,
// is pinned in tests/unit/sound.test.ts; here: a real delivery asks for its
// jingle, and M mutes. Nothing is listened to: window.__game.sounds() lists the
// sound cues played since the page loaded (none while muted).
import { expect, test, type Page } from '@playwright/test';

async function open(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/?test&seed=1225&snow=0&level=hard');
  await page.waitForFunction(() => window.__game !== undefined);
  return errors;
}
const sounds = (page: Page) => page.evaluate(() => window.__game.sounds());

// Deliver for real (as in levels.spec.ts): climb above the rooftops, turn off
// the avenue, hold Space until a present lands on a new home.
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

test('a real delivery jingles, after its parachute opened with a "fwump"', async ({ page }) => {
  const errors = await open(page);
  expect(await sounds(page), 'nothing yet').toEqual([]);
  await deliver(page);
  const kinds = (await sounds(page)).map((c) => c.kind);
  expect(kinds).toContain('chute');
  expect(kinds).toContain('deliver');
  expect(kinds.indexOf('chute')).toBeLessThan(kinds.indexOf('deliver'));
  expect((await sounds(page)).find((c) => c.kind === 'deliver')).toEqual({ kind: 'deliver', step: 1 });
  expect(errors).toEqual([]);
});

test('M mutes and unmutes, shown in the keys line and remembered across reloads', async ({ page }) => {
  const errors = await open(page);
  await expect(page.locator('#help')).toContainText('M sound');
  await expect(page.locator('#keys')).not.toContainText('♪ OFF');
  await page.keyboard.press('KeyM');
  await expect(page.locator('#keys')).toContainText('♪ OFF');
  await deliver(page);
  expect(await sounds(page), 'muted: nothing played').toEqual([]);
  await page.reload();
  await page.waitForFunction(() => window.__game !== undefined);
  await expect(page.locator('#keys')).toContainText('♪ OFF');
  await page.keyboard.press('KeyM');
  await expect(page.locator('#keys')).not.toContainText('♪ OFF');
  expect(errors).toEqual([]);
});
