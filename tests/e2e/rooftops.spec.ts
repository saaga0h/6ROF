// Rooftops and chimneys in the real game (Day 4, round 1).
// The game reports what the view is drawing: window.__game.view() gives
// { buildings, chimneys, nearestChimney: {x, z} | null, trianglesDrawn } —
// trianglesDrawn is what the renderer really drew in the last frame.
import { expect, test, type Page } from '@playwright/test';

async function open(page: Page) {
  await page.goto('/?test&seed=1225&snow=0');
  await page.waitForFunction(() => window.__game?.testMode === true);
}
const view = (page: Page) => page.evaluate(() => window.__game.view());

test('the city is drawn with rooftops and chimneys', async ({ page }) => {
  await open(page);
  const v = await view(page);
  expect(v.buildings).toBeGreaterThan(100);
  expect(v.chimneys).toBeGreaterThan(10);
});

test('new rooftops and chimneys keep appearing as you fly', async ({ page }) => {
  await open(page);
  const start = await view(page);
  // Climb above every building (max 60 m) and boost north for 30 s: well over a kilometre.
  for (const k of ['ArrowUp', 'KeyS']) await page.keyboard.down(k);
  const s = await page.evaluate(() => window.__game.advance(30 * 60));
  for (const k of ['ArrowUp', 'KeyS']) await page.keyboard.up(k);
  expect(s.crashed).toBe(false);
  expect(s.z).toBeLessThan(-1000);

  const later = await view(page);
  expect(later.buildings).toBeGreaterThan(100);
  expect(later.chimneys).toBeGreaterThan(10);
  // Different chimneys now, and close to where the sleigh is.
  expect(later.nearestChimney).not.toEqual(start.nearestChimney);
  expect(Math.hypot(later.nearestChimney!.x - s.x, later.nearestChimney!.z - s.z)).toBeLessThan(150);
});

// Regression (Day 4): three.js skipped the whole city once you flew away from
// the spawn, because the boxes' bounding sphere was never updated. Counting
// what the view *meant* to draw didn't notice; count what the renderer drew.
// Every box is 12 triangles.
test('at the start, every building and chimney is really drawn', async ({ page }) => {
  await open(page);
  const v = await view(page);
  expect(v.trianglesDrawn).toBeGreaterThanOrEqual(12 * (v.buildings + v.chimneys));
});

test('far from the start, facing either way, every building and chimney is still drawn', async ({ page }) => {
  await open(page);
  for (const k of ['ArrowUp', 'KeyS']) await page.keyboard.down(k);
  await page.evaluate(() => window.__game.advance(30 * 60)); // well over a kilometre north
  for (const k of ['ArrowUp', 'KeyS']) await page.keyboard.up(k);
  const north = await view(page);
  expect(north.trianglesDrawn, 'facing away from the start').toBeGreaterThanOrEqual(12 * (north.buildings + north.chimneys));

  await page.keyboard.down('ArrowRight');
  await page.evaluate(() => window.__game.advance(120)); // swing round...
  await page.keyboard.up('ArrowRight');
  await page.evaluate(() => window.__game.advance(120)); // ...to face back south
  const south = await view(page);
  expect(south.trianglesDrawn, 'facing back toward the start').toBeGreaterThanOrEqual(12 * (south.buildings + south.chimneys));
});

test('flying out across the city, old-town pointed roofs appear', async ({ page }) => {
  await open(page);
  for (const k of ['ArrowUp', 'KeyS']) await page.keyboard.down(k);
  let mostRoofs = 0;
  for (let i = 0; i < 12; i++) {
    await page.evaluate(() => window.__game.advance(5 * 60)); // a minute in 5 s hops: several kilometres
    mostRoofs = Math.max(mostRoofs, (await view(page)).roofs);
  }
  for (const k of ['ArrowUp', 'KeyS']) await page.keyboard.up(k);
  expect(mostRoofs).toBeGreaterThan(20);
});
