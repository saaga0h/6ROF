// A player's journey (Day 15): one test that plays the game the way a person
// does, start to finish, on the real page with real keys. The parts each have
// their own tests (flight, presents, score, levels, sound, restart); this one
// checks they work together, in the order a player meets them:
// - open: the game draws the city, SCORE 0, FUEL 100, no end screen;
// - move: ↑ climbs, → turns, S boosts (faster, FUEL going down);
// - drop a present: on easy, fly on until the headlight shows a home in sight,
//   press Space once: one present flies, its parachute opens, it lands on that
//   very home: +10 or +25 in the HUD and the feed, and its jingle plays;
// - the end: never boosting again, the engine stalls and the sleigh comes down
//   (within 3 minutes): the end screen shows that score, NEW BEST!, and
//   nothing moves any more;
// - restart: FLY AGAIN gives a fresh run without a reload: score 0, FUEL 100,
//   no presents, nothing delivered, an empty feed, the sleigh at its spawn,
//   flying again, and the old run's feed lines never come back;
// - and no errors on the page all along.
import { expect, test, type Page } from '@playwright/test';

test.setTimeout(120_000); // a run is ~2 minutes of game time

let ticks = 0; // advanced since the page opened (an upper bound on the run's clock)
const advance = (page: Page, n: number) => { ticks += n; return page.evaluate((m) => window.__game.advance(m), n); };
const state = (page: Page) => page.evaluate(() => window.__game.state());
const cannon = (page: Page) => page.evaluate(() => window.__game.cannon());
const view = (page: Page) => page.evaluate(() => window.__game.view());
async function hold(page: Page, keys: string[], ticks: number) {
  for (const k of keys) await page.keyboard.down(k);
  await advance(page, ticks);
  for (const k of keys) await page.keyboard.up(k);
}

test('a player\'s journey: open, fly, deliver a present, the run ends, FLY AGAIN', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  // Open.
  await page.goto('/?test&seed=1225&snow=0&level=easy');
  await page.waitForFunction(() => window.__game !== undefined);
  await advance(page, 1);
  expect((await view(page)).buildings, 'the city is drawn').toBeGreaterThan(0);
  await expect(page.locator('#score')).toHaveText('SCORE 0');
  await expect(page.locator('#fuel')).toHaveText('FUEL 100');
  await expect(page.locator('#over')).toBeHidden();

  // Move: climb, turn right, boost.
  const start = await state(page);
  await hold(page, ['ArrowUp'], 120);
  const climbed = await state(page);
  expect(climbed.y, '↑ climbs').toBeGreaterThan(start.y + 10);
  await hold(page, ['ArrowRight'], 15);
  const turned = await state(page);
  expect(turned.heading, '→ turns right (heading down)').toBeLessThan(start.heading - 0.1);
  await hold(page, ['KeyS'], 60);
  const boosted = await state(page);
  expect(boosted.speed, 'S boosts').toBeGreaterThan(turned.speed + 5);
  expect(boosted.fuel, 'boosting burns fuel').toBeLessThan(100);
  await expect(page.locator('#fuel')).toHaveText(`FUEL ${Math.ceil(boosted.fuel)}`);

  // Drop a present: wait for a home in sight, press Space once.
  let home: string | null = null;
  for (let i = 0; i < 900 && !home; i++) {
    await advance(page, 1);
    home = (await view(page)).homeInSight?.home ?? null;
  }
  expect(home, 'the headlight found a home').not.toBeNull();
  await hold(page, ['Space'], 1);
  expect((await cannon(page)).presents, 'one present flies').toHaveLength(1);
  let landed = await cannon(page);
  for (let i = 0; i < 20 * 60 && landed.delivered.length === 0; i += 10) {
    await advance(page, 10);
    landed = await cannon(page);
  }
  expect(landed.delivered, 'it lands on the home in sight').toEqual([home]);
  expect([10, 25]).toContain(landed.score);
  await expect(page.locator('#score')).toHaveText(`SCORE ${landed.score}`);
  await expect(page.locator('#feed li.hit')).toHaveCount(1);
  await expect(page.locator('#feed li.hit')).toHaveText(new RegExp(`^\\+${landed.score} `));
  const kinds = (await page.evaluate(() => window.__game.sounds())).map((c) => c.kind);
  expect(kinds, 'the parachute, then the jingle').toEqual(['chute', 'deliver']);

  // The end: fly on without boosting until the engine stalls and the sleigh is down.
  for (let i = 0; i < 18 && !(await page.evaluate(() => window.__game.over())); i++) await advance(page, 600);
  expect(await page.evaluate(() => window.__game.over()), 'the run ended within 3 minutes').toBe(true);
  const final = await cannon(page);
  expect(final.score, 'the delivery still counts').toBe(landed.score);
  await expect(page.locator('#over')).toBeVisible();
  await expect(page.locator('#over')).toContainText(`SCORE ${final.score}`);
  await expect(page.locator('#over-best')).toHaveText('NEW BEST!');
  const still = await state(page);
  await advance(page, 120);
  expect(await state(page), 'nothing moves').toEqual(still);

  // Restart.
  const oldRun = ticks;
  await page.locator('#again').click();
  // Without pointer lock (as here) the cursor is a joystick, and it was left on
  // the button, below the middle: put it back in the middle like a player
  // would, or the new run steers (on CI it once flew into a wall).
  const game = (await page.locator('#screen').boundingBox())!;
  await page.mouse.move(game.x + game.width / 2, game.y + game.height / 2);
  await expect(page.locator('#over')).toBeHidden();
  await expect(page.locator('#score')).toHaveText('SCORE 0');
  await expect(page.locator('#fuel')).toHaveText('FUEL 100');
  await expect(page.locator('#feed li')).toHaveCount(0);
  const fresh = await cannon(page);
  expect([fresh.score, fresh.presents, fresh.delivered]).toEqual([0, [], []]);
  const s = await state(page);
  expect([s.x, s.y, s.z, s.heat, s.fuel, s.crashed]).toEqual([0, 30, 0, 1, 100, false]);
  expect((await advance(page, 60)).z, 'flying again').toBeLessThan(-10);
  // The old run's feed lines must be gone, not just hidden until the new run's
  // clock reaches their times again (they'd show for 8 s): fly the new run past
  // the old one's length, boosting 1 s in 6 to stay warm (no engine lines of
  // its own), without firing, and look at the feed every second.
  ticks = 60;
  while (ticks < oldRun + 60) {
    await hold(page, ['KeyS'], 60);
    for (let i = 0; i < 5; i++) {
      await advance(page, 60);
      expect(await page.locator('#feed li').count(), `the old run's lines never come back (${(ticks / 60).toFixed(0)} s)`).toBe(0);
    }
  }
  expect(await page.evaluate(() => window.__game.over()), 'precondition: still flying').toBe(false);
  expect(errors).toEqual([]);
});
