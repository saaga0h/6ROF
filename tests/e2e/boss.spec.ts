// Karjupukki in the real game (Day 16; his rules: tests/unit/boss.test.ts).
// window.__game.summon() (?test only) announces him now, as his fourth ×5
// would; __game.boss() reads him. Here:
// - announced: the feed says so, the HUD counts down, his grunt plays; 5 s
//   later he's drawn ahead and high up, the HUD counts gifts and time, and his
//   coal is drawn once he throws it;
// - easy: fly up behind and above him like a player (watching where he is),
//   fire when he glows gold (a present would reach him): a gift, in the
//   feed, the HUD and a bell;
// - hard: he never glows; it takes 7 gifts there (the HUD says 0/7), 9 on old school.
// - round 6, winning him over ends the run: the end screen with the score (his
//   bonus in it), KARJUPUKKI WON OVER! and confetti, nothing moving; FLY AGAIN
//   clears them. __game.giftNow() (?test only) puts a present at his sleigh,
//   and the game's own rules make it a gift (no chase needed). No Korvatunturi
//   line here: this run delivered nothing (that line's rule: hud.test.ts).
import { expect, test, type Page } from '@playwright/test';

// The chases play up to 40 s of game time, a few round trips every 6 ticks:
// ~11 s here, over 30 s on CI's software rendering.
test.setTimeout(90_000);

async function open(page: Page, level: string) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`/?test&seed=1225&snow=0&level=${level}`);
  await page.waitForFunction(() => window.__game !== undefined);
  return errors;
}
const advance = (page: Page, n: number) => page.evaluate((m) => window.__game.advance(m), n);
const view = (page: Page) => page.evaluate(() => window.__game.view());
const boss = (page: Page) => page.evaluate(() => window.__game.boss());

// Chase him like a player: steer at him, hold 12 m above him, boost while
// further than 20 m behind; `each` runs every 6 ticks (return true to stop).
async function chase(page: Page, seconds: number, each: () => Promise<boolean>) {
  const held = new Set<string>();
  const want = async (key: string, on: boolean) => {
    if (on && !held.has(key)) { await page.keyboard.down(key); held.add(key); }
    if (!on && held.has(key)) { await page.keyboard.up(key); held.delete(key); }
  };
  for (let i = 0; i < seconds * 10; i++) {
    const [s, b] = [await page.evaluate(() => window.__game.state()), await boss(page)];
    if (!b) break;
    const turn = Math.atan2(-(b.x - s.x), -(b.z - s.z)) - s.aimHeading;
    const wrapped = Math.atan2(Math.sin(turn), Math.cos(turn));
    await want('ArrowLeft', wrapped > 0.03);
    await want('ArrowRight', wrapped < -0.03);
    await want('ArrowUp', s.y < b.y + 11);
    await want('ArrowDown', s.y > b.y + 13);
    await want('KeyS', Math.hypot(b.x - s.x, b.z - s.z) > 20);
    await advance(page, 6);
    if (await each()) break;
  }
  for (const k of held) await page.keyboard.up(k);
}

test('announced: feed, HUD countdown and his grunt; 5 s later he\'s drawn ahead and high up, his coal too', async ({ page }) => {
  const errors = await open(page, 'easy');
  await expect(page.locator('#boss')).toHaveAttribute('hidden');
  await page.evaluate(() => window.__game.summon());
  await advance(page, 1);
  await expect(page.locator('#feed li.boss')).toHaveText('KARJUPUKKI IS COMING!');
  await expect(page.locator('#boss')).toHaveText('KARJUPUKKI IN 5');
  expect((await page.evaluate(() => window.__game.sounds())).map((c) => c.kind)).toContain('boss');
  await advance(page, 5 * 60);
  const [s, b, v] = [await page.evaluate(() => window.__game.state()), await boss(page), await view(page)];
  expect(b!.arrivesIn).toBe(0);
  expect(v.boss, 'drawn').not.toBeNull();
  expect(Math.hypot(v.boss!.x - s.x, v.boss!.z - s.z), 'about 70 m ahead').toBeLessThan(80);
  expect(v.boss!.y - s.y, 'high up').toBeGreaterThan(20);
  await expect(page.locator('#boss')).toHaveText(/^KARJUPUKKI 0\/5 · (60|59) s$/);
  await advance(page, 2 * 60 + 5);
  expect((await view(page)).coal, 'his coal, drawn').toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('easy: he glows when a present would reach him; firing then is a gift: feed, HUD, a bell', async ({ page }) => {
  const errors = await open(page, 'easy');
  await page.evaluate(() => window.__game.summon());
  await advance(page, 5 * 60 + 1);
  let glowed = false;
  await chase(page, 40, async () => {
    if (!(await view(page)).boss?.inSight) return false;
    glowed = true;
    await page.keyboard.down('Space');
    await advance(page, 1);
    await page.keyboard.up('Space');
    return (await boss(page))?.gifts === 1;
  });
  expect(glowed, 'he glowed').toBe(true);
  for (let i = 0; i < 60 && (await boss(page))?.gifts === 0; i++) await advance(page, 6); // the last present still on its way
  expect((await boss(page))!.gifts).toBeGreaterThanOrEqual(1);
  await expect(page.locator('#feed li.boss').filter({ hasText: 'Gift for Karjupukki!' }).first()).toHaveText(/^Gift for Karjupukki! [1-5]\/5$/);
  await expect(page.locator('#boss')).toHaveText(/^KARJUPUKKI [1-5]\/5 · \d+ s$/);
  expect((await page.evaluate(() => window.__game.sounds())).map((c) => c.kind)).toContain('gift');
  expect(errors).toEqual([]);
});

test('hard: he never glows, even chased; it takes 7 gifts (old school: 9)', async ({ page }) => {
  await open(page, 'oldschool');
  await page.evaluate(() => window.__game.summon());
  await advance(page, 5 * 60 + 1);
  await expect(page.locator('#boss')).toHaveText(/^KARJUPUKKI 0\/9 · /);
  await open(page, 'hard');
  await page.evaluate(() => window.__game.summon());
  await advance(page, 5 * 60 + 1);
  await expect(page.locator('#boss')).toHaveText(/^KARJUPUKKI 0\/7 · /);
  let checks = 0;
  await chase(page, 20, async () => {
    expect((await view(page)).boss?.inSight ?? false).toBe(false);
    checks++;
    return false;
  });
  expect(checks, 'precondition: chased him').toBeGreaterThan(50);
});

test('winning him over ends the run: the end screen, KARJUPUKKI WON OVER!, confetti; FLY AGAIN clears them', async ({ page }) => {
  const errors = await open(page, 'easy');
  await page.evaluate(() => window.__game.summon());
  await advance(page, 5 * 60 + 1);
  for (let i = 0; i < 5; i++) {
    await page.evaluate(() => window.__game.giftNow());
    await advance(page, 1);
  }
  expect(await page.evaluate(() => window.__game.over()), 'the run is over').toBe(true);
  const fuel = (await page.evaluate(() => window.__game.state())).fuel;
  const score = (await page.evaluate(() => window.__game.cannon())).score;
  expect(score, '+2000 and 10 per fuel left').toBe(2000 + 10 * Math.ceil(fuel));
  await expect(page.locator('#over')).toBeVisible();
  await expect(page.locator('#over')).toContainText(`SCORE ${score}`);
  await expect(page.locator('#over-boss')).toHaveText('KARJUPUKKI WON OVER!');
  await expect(page.locator('#over-hired')).toBeHidden();
  expect(await page.locator('#confetti i').count(), 'confetti').toBeGreaterThan(20);
  expect((await page.evaluate(() => window.__game.sounds())).map((c) => c.kind)).toContain('won');
  const still = await page.evaluate(() => window.__game.state());
  await advance(page, 60);
  expect(await page.evaluate(() => window.__game.state()), 'nothing moves').toEqual(still);
  await page.locator('#again').click();
  await expect(page.locator('#over')).toBeHidden();
  expect(await page.locator('#confetti i').count(), 'confetti cleared').toBe(0);
  expect(await page.evaluate(() => window.__game.boss())).toBe(null);
  expect(errors).toEqual([]);
});
