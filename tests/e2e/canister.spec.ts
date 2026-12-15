// Fuel canisters in the page (Day 11, step 2; rules in tests/unit/canister.test.ts
// and run.test.ts). Three new deliveries in a row are hard to script in the
// real city, so `__game.drop()` (?test only) drops one as a ×3 streak would.
// - A drop says "FUEL DROP!" in the feed; the view draws the canister where
//   it is, under a light column reaching at least 100 m above it.
// - Flying into it (real keys): "+30 FUEL" in the feed, FUEL up by 30, the
//   engine warm.
// - Nobody catches it: it lands, is gone from the view, "Fuel drop lost".
import { expect, test, type Page } from '@playwright/test';
import type { Canister } from '../../src/sim/canister';
import type { Sleigh } from '../../src/sim/flight';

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
const canister = (page: Page) => page.evaluate(() => window.__game.canister());
const feedLines = (page: Page) => page.locator('#feed li').allTextContents();
async function hold(page: Page, keys: string[], ticks: number) {
  for (const k of keys) await page.keyboard.down(k);
  const s = await advance(page, ticks);
  for (const k of keys) await page.keyboard.up(k);
  return s;
}
// Real keys toward it, 6 ticks at a time: ← → to face it, ↑ ↓ to its height.
// No boost, so the fuel only changes by the catch.
async function chase(page: Page): Promise<Sleigh> {
  let s = await page.evaluate(() => window.__game.state());
  for (let i = 0; i < 300; i++) {
    const c: Canister | null = await canister(page);
    if (!c) break;
    const off = Math.atan2(-(c.x - s.x), -(c.z - s.z)) - s.heading;
    const turn = Math.atan2(Math.sin(off), Math.cos(off));
    const keys = [turn > 0.05 ? 'ArrowLeft' : turn < -0.05 ? 'ArrowRight' : '', c.y > s.y + 1 ? 'ArrowUp' : c.y < s.y - 1 ? 'ArrowDown' : ''];
    s = await hold(page, keys.filter(Boolean), 6);
  }
  return s;
}

test('a drop: FUEL DROP! in the feed, the canister under its light column; flying into it: +30 FUEL, warm engine', async ({ page }) => {
  const errors = await open(page);
  await hold(page, ['Shift', 'ArrowUp'], 780); // burn a third of the tank (room for +30), up above the rooftops
  const before = await hold(page, [], 120); // cooling a little
  expect(before.fuel, 'precondition: room in the tank for all 30').toBeLessThanOrEqual(70);
  expect(before.heat, 'precondition: cooled a little').toBeLessThan(1);
  await page.evaluate(() => window.__game.drop());
  await advance(page, 1);
  expect(await feedLines(page)).toContain('FUEL DROP!');
  const c = (await canister(page))!;
  expect(c).not.toBe(null);
  const drawn = await page.evaluate(() => window.__game.view().canister);
  expect(drawn).not.toBe(null);
  expect(drawn!.x).toBeCloseTo(c.x, 3);
  expect(drawn!.y).toBeCloseTo(c.y, 3);
  expect(drawn!.z).toBeCloseTo(c.z, 3);
  expect(drawn!.beam, 'the light column reaches 100 m above it').toBeGreaterThanOrEqual(100);

  const fuelThen = (await page.evaluate(() => window.__game.state())).fuel;
  const after = await chase(page);
  expect(await canister(page), 'caught').toBe(null);
  expect(await feedLines(page)).toContain('+30 FUEL');
  expect(after.fuel).toBeCloseTo(fuelThen + 30, 6);
  expect(after.heat).toBeGreaterThan(0.99);
  await expect(page.locator('#fuel')).toHaveText(`FUEL ${Math.ceil(after.fuel)}`);
  expect(await page.evaluate(() => window.__game.view().canister)).toBe(null);
  expect(errors).toEqual([]);
});

test('nobody catches it: it lands, is gone, "Fuel drop lost", and no fuel', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => window.__game.drop());
  const fuel = (await advance(page, 1)).fuel;
  for (let i = 0; i < 40 && (await canister(page)); i++) await advance(page, 30);
  expect(await canister(page), 'landed within 20 s').toBe(null);
  expect(await feedLines(page)).toContain('Fuel drop lost');
  expect((await advance(page, 1)).fuel).toBe(fuel);
  expect(await page.evaluate(() => window.__game.view().canister)).toBe(null);
  expect(errors).toEqual([]);
});
