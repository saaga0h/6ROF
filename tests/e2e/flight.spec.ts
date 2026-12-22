// End-to-end: the real page, real keyboard events, real game loop and WebGL.
// ?test freezes the clock so every test decides exactly how many 1/60 s
// ticks pass — no sleeps, no flakiness, nobody has to play.
import { expect, test, type Page } from '@playwright/test';

const SEED = 1225;

async function open(page: Page, extra = '') {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`/?test&seed=${SEED}${extra}`);
  await page.waitForFunction(() => window.__game?.testMode === true);
  return errors;
}

// Hold real arrow keys down while `ticks` ticks pass.
async function holdTicks(page: Page, keys: string[], ticks: number) {
  for (const k of keys) await page.keyboard.down(k);
  await page.evaluate((n) => window.__game.advance(n), ticks);
  for (const k of keys) await page.keyboard.up(k);
  return page.evaluate(() => window.__game.state());
}

const hud = (page: Page) => page.locator('#hud');
// The CRASHED! banner's text; Day 16 draws it on the HUD canvas from this, shown
// while it isn't hidden (tests/e2e/hud.spec.ts).
const banner = (page: Page) => page.locator('#banner');

test('loads without errors and actually draws a 3D scene', async ({ page }) => {
  const errors = await open(page);
  const colours = await page.evaluate(() => {
    const src = document.querySelector<HTMLCanvasElement>('#game')!;
    const c = Object.assign(document.createElement('canvas'), { width: src.width, height: src.height });
    const ctx = c.getContext('2d')!;
    ctx.drawImage(src, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    const seen = new Set<number>();
    for (let i = 0; i < d.length; i += 4) seen.add((d[i]! << 16) | (d[i + 1]! << 8) | d[i + 2]!);
    return seen.size;
  });
  expect(colours, 'a blank or single-colour canvas means nothing rendered').toBeGreaterThan(50);
  expect(errors).toEqual([]);
  await expect(hud(page)).toHaveText('ALT 030  HDG 000  SPD 024');
});

// Expected values: closed-form solutions of the flight rules (see unit tests).
test('Up arrow climbs: lift builds up, 2.2 m in the first half second', async ({ page }) => {
  await open(page);
  const s = await holdTicks(page, ['ArrowUp'], 30);
  expect(Math.abs(s.y - 32.207)).toBeLessThan(0.05);
  await expect(hud(page)).toContainText('ALT 032');
});

test('Down arrow dives: 2.2 m in the first half second', async ({ page }) => {
  await open(page);
  const s = await holdTicks(page, ['ArrowDown'], 30);
  expect(Math.abs(s.y - 27.793)).toBeLessThan(0.05);
  await expect(hud(page)).toContainText('ALT 028');
});

test('Left and Right arrows turn the sleigh, the nose following the aim', async ({ page }) => {
  await open(page);
  await holdTicks(page, ['ArrowUp'], 600); // above every rooftop (max 60 m): this tests steering, not the city layout
  const s = await holdTicks(page, ['ArrowLeft'], 60);
  expect(s.aimHeading).toBeCloseTo(Math.PI / 2, 2); // aim swung 90° left
  expect(s.heading).toBeGreaterThan(1); // nose most of the way there
  await holdTicks(page, ['ArrowRight'], 120); // aim swings 180° right: now east
  await holdTicks(page, [], 90); // let the nose settle
  await expect(hud(page)).toContainText('HDG 090');
});

test('it never flies above the 80 m ceiling or below street level', async ({ page }) => {
  await open(page);
  expect((await holdTicks(page, ['ArrowUp'], 600)).y).toBe(80); // still on the flat ground around the spawn
  await expect(hud(page)).toContainText('ALT 080');
  await open(page); // start again: the floor near the spawn, before the hills begin
  expect((await holdTicks(page, ['ArrowDown'], 180)).y).toBe(1.5);
});

test('it keeps flying forward on its own', async ({ page }) => {
  await open(page);
  const s = await holdTicks(page, [], 60);
  expect(s.z).toBeCloseTo(-24);
});

test('turning into the buildings at street level crashes, then recovers', async ({ page }) => {
  await open(page);
  await holdTicks(page, ['ArrowDown'], 180); // drop to street level
  await expect(banner(page)).toHaveAttribute('hidden');

  await page.keyboard.down('ArrowRight');
  let crashedAt = -1;
  for (let t = 0; t < 300; t++) {
    if ((await page.evaluate(() => window.__game.advance(1))).crashed) { crashedAt = t; break; }
  }
  await page.keyboard.up('ArrowRight');
  expect(crashedAt, 'should hit a building within 5 s of turning').toBeGreaterThanOrEqual(0);
  await expect(banner(page)).not.toHaveAttribute('hidden');

  // Stunned longer the faster you hit: wait out exactly the stun the game reports.
  const crashed = await page.evaluate(() => window.__game.state());
  expect(crashed.stunLeft).toBeGreaterThan(0.5);
  const after = await holdTicks(page, [], Math.ceil(crashed.stunLeft * 60) + 1);
  expect(after.crashed).toBe(false);
  expect(Math.hypot(after.x - crashed.x, after.z - crashed.z)).toBeLessThan(1); // recovered on the spot
  expect(after.speed).toBeGreaterThanOrEqual(12); // recovers at 12 m/s, already picking up speed
  expect(after.speed).toBeLessThan(12.5);
  await expect(banner(page)).toHaveAttribute('hidden');
});

test('same seed + same keys = same flight (replays will work)', async ({ browser }) => {
  const fly = async () => {
    const page = await browser.newPage();
    await open(page);
    await holdTicks(page, ['ArrowLeft', 'ArrowUp'], 45);
    await holdTicks(page, ['ArrowRight'], 80);
    const s = await holdTicks(page, ['ArrowDown'], 40);
    await page.close();
    return s;
  };
  expect(await fly()).toEqual(await fly());
});

test('without ?test it waits for a click, then runs by itself in real time', async ({ page }) => {
  await page.goto(`/?seed=${SEED}`);
  await page.waitForFunction(() => window.__game?.testMode === false);
  await page.waitForTimeout(300);
  expect((await page.evaluate(() => window.__game.state())).z, 'must not fly off before the player is ready').toBe(0);
  await page.getByRole('button', { name: /click to fly/i }).click();
  await page.waitForFunction(() => window.__game.state().z < -5, null, { timeout: 5000 });
  await expect(page.getByRole('button', { name: /click to fly/i })).toBeHidden();
});

// ---- Descent-style controls ----

test('A slides left: 2.9 m in half a second as the thruster builds up', async ({ page }) => {
  await open(page);
  expect(Math.abs((await holdTicks(page, ['KeyA'], 30)).x + 2.943)).toBeLessThan(0.05);
});

test('D slides right: 2.9 m in half a second (the street is only 16 m wide)', async ({ page }) => {
  await open(page);
  const s = await holdTicks(page, ['KeyD'], 30);
  expect(Math.abs(s.x - 2.943)).toBeLessThan(0.05);
  expect(s.crashed).toBe(false);
});

test('S boosts gradually to ~44 m/s in 2 s, then drag slows it without brakes', async ({ page }) => {
  await open(page);
  await page.keyboard.down('KeyS');
  await page.evaluate(() => window.__game.advance(30));
  await expect(hud(page)).toContainText('SPD 032'); // 31.6 m/s after 0.5 s
  await page.evaluate(() => window.__game.advance(90));
  await expect(hud(page)).toContainText('SPD 044'); // 43.5 m/s after 2 s
  await page.keyboard.up('KeyS');
  const s = await page.evaluate(() => window.__game.advance(60));
  expect(s.speed).toBeLessThan(40);
  expect(s.speed).toBeGreaterThan(30); // still fast: only air drag slows it
});

test('pointer-locked mouse: the aim moves instantly, the nose follows', async ({ page }) => {
  await open(page, '&mouse=delta');
  await page.mouse.move(400, 300);
  const before = await page.evaluate(() => window.__game.advance(1)); // settle the first move
  await page.mouse.move(500, 300); // 100 px right, default sensitivity ×0.5 (Day 16; was ×1.5)
  const aimed = await page.evaluate(() => window.__game.state()); // no tick needed: applied on the event
  expect(aimed.aimHeading - before.aimHeading).toBeCloseTo(-0.125, 3); // aim moved right: 100 × 0.0025 × 0.5
  expect(aimed.heading).toBe(before.heading); // nose hasn't turned yet
  await page.mouse.move(500, 200); // 100 px up
  expect((await page.evaluate(() => window.__game.state())).aimPitch).toBeCloseTo(0.125, 3);
  const settled = await page.evaluate(() => window.__game.advance(90));
  expect(settled.heading).toBeCloseTo(aimed.aimHeading, 2); // nose caught up
  await expect(page.locator('#keys')).toContainText('LOCK');
});

// The very first mousemove has no previous position, so its movement can't be
// trusted: Linux Chromium (CI) reports the jump from (0,0) — here 400 px right,
// 300 px down — which would pin the aim at its 1 rad limit. Synthetic events,
// so the bogus delta is the same on every OS.
test('pointer-locked mouse: the first mouse event moves nothing, the next ones do', async ({ page }) => {
  await open(page, '&mouse=delta');
  const move = (x: number, y: number, dx: number, dy: number) => page.evaluate(
    ([x, y, dx, dy]) => window.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: y, movementX: dx, movementY: dy })),
    [x, y, dx, dy]);
  await move(400, 300, 400, 300); // first event: bogus jump from the origin
  const first = await page.evaluate(() => window.__game.state());
  expect(first.aimHeading).toBe(0);
  expect(first.aimPitch).toBe(0);
  await move(500, 300, 100, 0); // a real 100 px move right, default sensitivity ×0.5
  const next = await page.evaluate(() => window.__game.state());
  expect(next.aimHeading).toBeCloseTo(-0.125, 3);
});

// Day 15 (found by the journey test on CI): FLY AGAIN takes the pointer lock
// again, and Linux Chromium's first event after that can be the same bogus
// jump. It pinned the aim (57° right, nose up) and flew the new run into a
// wall. Every click to fly starts the lock afresh, so its first event is untrusted too.
test('pointer-locked mouse: after FLY AGAIN, the first mouse event moves nothing either', async ({ page }) => {
  await open(page, '&snow=0&level=hard&mouse=delta');
  const move = (x: number, y: number, dx: number, dy: number) => page.evaluate(
    ([x, y, dx, dy]) => window.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: y, movementX: dx, movementY: dy })),
    [x, y, dx, dy]);
  await move(400, 300, 400, 300); // the page's first event: ignored
  await move(401, 300, 1, 0); // a real one: the mouse is trusted now
  for (let i = 0; i < 18 && !(await page.evaluate(() => window.__game.over())); i++) await page.evaluate(() => window.__game.advance(600));
  expect(await page.evaluate(() => window.__game.over()), 'precondition: the run ended').toBe(true);
  await page.locator('#again').click();
  await move(640, 465, 640, 465); // the lock comes back: a bogus jump from the origin
  const fresh = await page.evaluate(() => window.__game.state());
  expect([fresh.aimHeading, fresh.aimPitch]).toEqual([0, 0]);
  await move(740, 465, 100, 0); // a real 100 px move right, ×0.5
  expect((await page.evaluate(() => window.__game.state())).aimHeading).toBeCloseTo(-0.125, 3);
});

// Day 16: a trackpad's two-finger scroll is dozens of small wheel events; the
// sensitivity changes by the distance scrolled (tests/unit/sensitivity.test.ts),
// so a swipe is gradual. It was stuck at ×4 or ×0.3 in some browsers, so the
// remembered one starts over once (kept under a new name), at the new default
// ×0.5 (the user: ×0.4–0.6 is right on a trackpad).
test('the wheel: a trackpad swipe changes the sensitivity gradually; the old remembered one starts over at ×0.5', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('sleigh-descent.sensitivity', '4'));
  await open(page);
  await page.evaluate(() => window.__game.advance(1));
  await expect(page.locator('#keys')).toContainText('×0.5');
  for (let i = 0; i < 60; i++) await page.mouse.wheel(0, -5); // 300 px up: three notches, ×0.5 × 1.1³ ≈ ×0.67
  await page.evaluate(() => window.__game.advance(1));
  await expect(page.locator('#keys')).toContainText('×0.7');
  await page.reload();
  await page.waitForFunction(() => window.__game !== undefined);
  await page.evaluate(() => window.__game.advance(1));
  await expect(page.locator('#keys'), 'remembered').toContainText('×0.7');
});

// Day 16: the - and + keys set the sensitivity too, for when the wheel feels
// odd or scrolls by accident: one notch (10%) a press, by the character typed
// (Equal is = here, US layout: + unshifted). They work paused too, like M, and
// the help line names them.
test('the - and + keys: one notch a press, remembered, and named in the help line', async ({ page }) => {
  await open(page);
  await expect(page.locator('#help')).toContainText('- + or wheel sensitivity');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Equal'); // ×0.5 × 1.1³ ≈ ×0.67
  await page.evaluate(() => window.__game.advance(1));
  await expect(page.locator('#keys')).toContainText('×0.7');
  await page.keyboard.press('Minus'); // back one notch: ×0.5 × 1.1² ≈ ×0.61
  await page.evaluate(() => window.__game.advance(1));
  await expect(page.locator('#keys')).toContainText('×0.6');
  await page.reload();
  await page.waitForFunction(() => window.__game !== undefined);
  await page.evaluate(() => window.__game.advance(1));
  await expect(page.locator('#keys'), 'remembered').toContainText('×0.6');
});

test('joystick mouse (no pointer lock): cursor right of centre keeps turning right', async ({ page }) => {
  await open(page, '&mouse=stick');
  await holdTicks(page, ['ArrowUp'], 600); // above every rooftop (max 60 m): this tests steering, not the city layout
  const box = (await page.locator('#screen').boundingBox())!;
  const cy = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width / 2, cy); // centre: no turn
  expect((await page.evaluate(() => window.__game.advance(30))).heading).toBe(0);
  await page.mouse.move(box.x + box.width - 1, cy); // right edge: aim runs right as far as it may (×0.5: 1.2 rad/s)
  const s = await page.evaluate(() => window.__game.advance(60));
  expect(s.aimHeading - s.heading).toBeLessThan(-0.1); // the aim right of the nose (×0.5: the nose keeps close behind it)
  expect(s.heading).toBeLessThan(-0.2); // nose turning right
  await expect(page.locator('#keys')).toContainText('STICK');
  await page.mouse.move(box.x + box.width / 2, box.y - 20); // leave the game: the aim stops moving
  const a = await page.evaluate(() => window.__game.advance(10));
  const b = await page.evaluate(() => window.__game.advance(60));
  expect(b.aimHeading).toBe(a.aimHeading);
  expect(b.heading).toBeCloseTo(b.aimHeading, 2); // and the nose settles onto it
});

test('all keys at once plus the mouse: every input still counts', async ({ page }) => {
  await open(page, '&mouse=delta');
  await page.mouse.move(400, 300);
  for (const k of ['KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft']) await page.keyboard.down(k);
  await page.mouse.move(400, 250); // nose up a little while holding everything
  const s = await page.evaluate(() => window.__game.advance(30));
  // checked while the keys are still held (the HUD redraws once per frame)
  await expect(page.locator('#keys')).toContainText('▲ ◀ D S');
  await expect(hud(page)).toContainText('SPD 032'); // boosting
  for (const k of ['KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft']) await page.keyboard.up(k);
  expect(s.heading).toBeGreaterThan(0.2); // ◀ turning left
  expect(s.aimPitch).toBeCloseTo(0.0625, 3); // 50 px × 0.0025 × 0.5
  expect(s.y).toBeGreaterThan(32.2); // lift + nose up
  expect(s.x).toBeGreaterThan(0); // D slid right
});

test('Shift boosts too, and the HUD shows it', async ({ page }) => {
  await open(page);
  await page.keyboard.down('Shift');
  const s = await page.evaluate(() => window.__game.advance(30));
  await expect(hud(page)).toContainText('SPD 032');
  await expect(page.locator('#keys')).toContainText('⇧');
  await page.keyboard.up('Shift');
  expect(s.speed).toBeGreaterThan(31);
});

test('mouse dot goes dark when no mouse movement arrives', async ({ page }) => {
  await open(page, '&mouse=delta');
  await page.mouse.move(300, 300);
  await page.mouse.move(350, 300);
  await page.evaluate(() => window.__game.advance(1));
  await expect(page.locator('#keys')).toContainText('MOUSE ●');
  await page.waitForTimeout(300); // no movement for a while
  await page.evaluate(() => window.__game.advance(1));
  await expect(page.locator('#keys')).toContainText('MOUSE ○');
});

test('while crashed you can still aim, and you recover facing away from the wall', async ({ page }) => {
  await open(page, '&mouse=delta');
  await holdTicks(page, ['ArrowDown'], 180); // street level
  await page.keyboard.down('ArrowRight');
  let s = await page.evaluate(() => window.__game.state());
  for (let f = 0; f < 300 && !s.crashed; f++) s = await page.evaluate(() => window.__game.advance(1));
  await page.keyboard.up('ArrowRight');
  expect(s.crashed).toBe(true);
  await expect(banner(page)).toContainText('CRASHED!');

  await page.mouse.move(400, 300);
  const before = await page.evaluate(() => window.__game.state());
  await page.mouse.move(300, 300); // 100 px left while crashed: +0.125 rad
  const aimed = await page.evaluate(() => window.__game.state());
  expect(aimed.crashed).toBe(true);
  expect(aimed.aimHeading - before.aimHeading).toBeCloseTo(0.125, 3);

  const after = await holdTicks(page, [], Math.ceil(aimed.stunLeft * 60) + 1);
  expect(after.crashed).toBe(false);
  // Facing the aim — or its mirror image if the aim still pointed into the wall.
  const n = { x: aimed.hitNx, z: aimed.hitNz };
  const facing = { x: -Math.sin(after.heading), z: -Math.cos(after.heading) };
  expect(facing.x * n.x + facing.z * n.z).toBeGreaterThanOrEqual(-1e-9);
  // ... and it flies on without hitting the same wall straight away
  for (let f = 0; f < 20; f++) expect((await page.evaluate(() => window.__game.advance(1))).crashed).toBe(false);
});
