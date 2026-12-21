// Wiring: keyboard + mouse -> controls, fixed-step clock -> sim, sim -> view + HUD.
import { createCity } from './sim/city';
import { SIM_HZ } from './sim/config';
import { aim, stickAim, type Sleigh } from './sim/flight';
import { GAME_KEYS, controlsFromKeys } from './sim/input';
import { predictLanding, type Cannon, type Landing, type Present } from './sim/presents';
import { bestAfter, bestFrom, newRun, stepRun, type Run } from './sim/run';
import { dropCanister, type Canister } from './sim/canister';
import { helpersFor, levelFrom, rulesFor, type Level } from './sim/levels';
import { createView, type ViewStats } from './render/view';
import { feedHtml, newsOf, updateFeed, type FeedEntry } from './render/feed';
import { bannerText, bestText, flightText, fuelText, keysText, scoreText } from './render/hud';
import { blendPresents, blendSleigh } from './render/blend';
import { load, save } from './storage';
import { cuesOf, type Cue } from './render/sound';
import { createPlayer } from './audio';
import { CALM, airOf, windAt, type Wind } from './sim/wind';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') ?? 1225);
// ?test freezes the clock: time only moves when a test calls __game.advance().
const testMode = params.has('test');
// ?mouse=delta|stick forces a mouse mode (for tests); otherwise it follows pointer lock.
const forcedMouse = params.get('mouse');

const city = createCity(seed);
const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
// ?snow=0 turns snowfall off (tests that look for stars don't want moving flakes).
const view = createView($<HTMLCanvasElement>('#game'), city, { snow: params.get('snow') !== '0' });
const hud = $('#hud');
const keysHud = $('#keys');
const scoreHud = $('#score');
const bestHud = $('#best');
const fuelHud = $('#fuel');
const feedList = $('#feed');
const banner = $('#banner');
const startButton = $<HTMLButtonElement>('#start');
const levelsBox = $('#levels');
const overBox = $('#over');
const overScore = $('#over-score');
const overBest = $('#over-best');
const againButton = $<HTMLButtonElement>('#again');
const newRunButton = $<HTMLButtonElement>('#newrun');
const screen = $('#screen');

const TICK = 1 / SIM_HZ;
let run: Run = newRun(); // the sleigh, its presents and the score: all that a new run starts over
let prev: Sleigh = run.sleigh; // state one tick ago, for smooth drawing between ticks
let prevPresents: readonly Present[] = [];
let feed: FeedEntry[] = []; // the latest landings, for the feed under the score
let shownFeed = ''; // what the feed list shows now (redrawn only when it changes)
const held = new Set<string>();

// ---- mouse ----
// "delta": pointer locked, mouse movement turns the nose directly (like Descent).
// "stick": no lock (refused or not supported), cursor offset from the centre sets a turn rate.
let locked = false;
const mouseMode = (): 'delta' | 'stick' => (forcedMouse === 'delta' || forcedMouse === 'stick' ? forcedMouse : locked ? 'delta' : 'stick');
let stickX = 0; // cursor offset from the view centre, -1..1
let stickY = 0;
let lastMouseMove = -Infinity; // for the HUD's mouse-activity dot

const SENS_KEY = 'sleigh-descent.sensitivity';
let sensitivity = 1.5;
sensitivity = Number(load(SENS_KEY)) || sensitivity;

// ---- sound ----
// Short retro sounds (src/render/sound.ts), on to begin with; M mutes,
// remembered. ?test stays silent, but still lists what it would play.
const SOUND_KEY = '6rof.sound';
let muted = load(SOUND_KEY) === 'off';
const player = testMode ? null : createPlayer();
const played: Cue[] = []; // since the page loaded, for the test hook (the latest 500)
function play(cue: Cue) {
  if (muted) return;
  played.push(cue);
  if (played.length > 500) played.shift();
  player?.play(cue);
}

// ---- difficulty ----
// A level is a set of helpers (src/sim/levels.ts). ?level= wins, then the
// choice remembered from the start screen, then hard.
const LEVEL_KEY = '6rof.level';
let level: Level = levelFrom(params.get('level'), load(LEVEL_KEY));
let marker: Landing | undefined; // where a present fired now would land (landing-marker helper)
const levelButtons = [...document.querySelectorAll<HTMLButtonElement>('#levels button')];
function showLevel() {
  for (const b of levelButtons) b.setAttribute('aria-pressed', String(b.dataset.level === level));
}
function updateMarker() {
  marker = helpersFor(level).landingMarker ? predictLanding(run.sleigh, city, run.cannon.delivered) : undefined;
}
// Another level starts a new run, so a score never mixes levels.
for (const b of levelButtons) {
  b.addEventListener('click', () => {
    const picked = levelFrom(b.dataset.level ?? null, null);
    if (picked === level) return;
    level = picked;
    save(LEVEL_KEY, level);
    showLevel();
    best = storedBest();
    showBest();
    newRunNow();
  });
}

// ---- best score ----
// The highest final score of a run, per level, kept in the browser.
const bestKey = () => `6rof.best.${level}`;
const storedBest = () => bestFrom(load(bestKey()));
let best = storedBest();
function showBest() {
  bestHud.hidden = best === null;
  if (best !== null) bestHud.textContent = bestText(best);
}
// The game open in another tab saved a new best for this level: show it now.
addEventListener('storage', (e) => {
  if (e.key !== bestKey()) return;
  best = storedBest();
  showBest();
});
showLevel();
showBest();
updateMarker();

// ---- start / pause ----
// Inside a frame the page only gets keyboard events once it has focus, and
// pointer lock needs a click. Esc, losing the pointer lock or focus, or the
// page being hidden (another tab, minimised) pauses.
let running = testMode;

function start() {
  if (run.over) return; // the end screen's FLY AGAIN starts the next run
  running = true;
  startButton.hidden = true;
  levelsBox.hidden = true;
  newRunButton.hidden = true;
  window.focus();
  firstMouseMove = true; // the pointer lock starts afresh: its first event is untrusted too
  if (forcedMouse) return;
  try {
    Promise.resolve(screen.requestPointerLock()).catch(() => {}); // refused: stick mode
  } catch { /* not supported: stick mode */ }
}
function pause() {
  if (testMode || !running) return;
  running = false;
  held.clear();
  startButton.textContent = '❚❚ PAUSED · CLICK TO FLY';
  startButton.hidden = false;
  levelsBox.hidden = false;
  newRunButton.hidden = false;
}
startButton.hidden = levelsBox.hidden = testMode;
startButton.addEventListener('click', start);

// ---- runs ----
// A new run: everything in a Run starts over, and the view's own leftovers
// (the feed, the blend between ticks) go too. Paused stays paused.
function newRunNow() {
  run = newRun();
  prev = run.sleigh;
  prevPresents = [];
  feed = [];
  overBox.hidden = true;
  if (!running && !testMode) {
    startButton.textContent = '▶ CLICK TO FLY';
    startButton.hidden = levelsBox.hidden = false;
  }
  updateMarker();
  draw(1, 0);
}
// The engine stalled and the sleigh is down: the final score, the best, and FLY AGAIN.
function endRun() {
  running = false;
  held.clear();
  best = storedBest(); // another tab may have saved a higher one meanwhile
  const newBest = best === null || run.cannon.score > best;
  best = bestAfter(best, run.cannon.score);
  save(bestKey(), String(best));
  showBest();
  overScore.textContent = scoreText(run.cannon.score, 0);
  overBest.textContent = newBest ? 'NEW BEST!' : bestText(best);
  overBox.hidden = false;
  newRunButton.hidden = true;
  levelsBox.hidden = testMode;
  if (document.pointerLockElement) document.exitPointerLock();
}
againButton.addEventListener('click', () => {
  newRunNow();
  start();
});
newRunButton.addEventListener('click', newRunNow);
document.addEventListener('pointerlockchange', () => {
  const wasLocked = locked;
  locked = document.pointerLockElement === screen;
  if (wasLocked && !locked) pause();
});

// ---- input events ----
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') return pause();
  if (e.code === 'KeyM') {
    muted = !muted;
    save(SOUND_KEY, muted ? 'off' : 'on');
    return draw(1, 0); // the keys line shows it at once, even paused
  }
  if (!GAME_KEYS.has(e.code)) return;
  e.preventDefault();
  if (run.over) return; // the end screen: only FLY AGAIN goes on
  if (!running) start();
  held.add(e.code);
});
window.addEventListener('keyup', (e) => held.delete(e.code));
window.addEventListener('blur', () => { held.clear(); pause(); });
// Page Visibility API: the signal for "hidden" (blur only means "unfocused",
// and isn't reliable on phones). Coming back stays paused.
document.addEventListener('visibilitychange', () => { if (document.hidden) { held.clear(); pause(); } });

// The first mousemove has no previous position, so its movement is untrusted:
// Linux Chromium reports the whole jump from (0,0), which would pin the aim.
// The same can come after each click to fly (start()), when the pointer lock
// comes back: start() sets this again.
let firstMouseMove = true;
window.addEventListener('mousemove', (e) => {
  const [dx, dy] = firstMouseMove ? [0, 0] : [e.movementX, e.movementY];
  firstMouseMove = false;
  if (!running) return;
  if (dx || dy) lastMouseMove = performance.now();
  if (mouseMode() === 'delta') {
    // Move the aim right away, at the mouse's own rate; the nose follows in tick().
    run = { ...run, sleigh: aim(run.sleigh, dx * sensitivity, dy * sensitivity) };
  } else {
    const r = screen.getBoundingClientRect();
    stickX = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    stickY = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
  }
});
screen.addEventListener('mouseleave', () => { stickX = stickY = 0; }); // stop turning when the cursor leaves
window.addEventListener('wheel', (e) => {
  if (!running) return;
  e.preventDefault();
  sensitivity = Math.min(4, Math.max(0.3, sensitivity * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
  save(SENS_KEY, String(sensitivity));
}, { passive: false });

// ---- simulation ----
// The wind now, where the level has it (old school), else none. Its clock is the run's.
const windNow = (): Wind | null => (rulesFor(level).wind ? windAt(seed, run.time) : null);

function tick() {
  if (run.over) return;
  prev = run.sleigh;
  prevPresents = run.cannon.presents;
  if (mouseMode() === 'stick') run = { ...run, sleigh: stickAim(run.sleigh, stickX, stickY, TICK * sensitivity) };
  run = stepRun(run, controlsFromKeys(held), TICK, city, windNow() ?? CALM);
  feed = updateFeed(feed, run.time, newsOf(prev, run));
  for (const cue of cuesOf({ sleigh: prev, presents: prevPresents }, run)) play(cue);
  updateMarker();
  if (run.over) endRun();
}

// The feed: redrawn only when it changes.
function drawFeed() {
  const html = feedHtml(feed, run.time);
  if (html !== shownFeed) feedList.innerHTML = shownFeed = html;
}

function draw(t: number, dt: number) {
  const { sleigh, cannon } = run;
  const shown = { ...cannon, presents: blendPresents(prevPresents, cannon.presents, t), delivered: helpersFor(level).deliveredGlow ? cannon.delivered : [] };
  view.render(blendSleigh(prev, sleigh, t), controlsFromKeys(held), dt, shown, marker, airOf(windNow() ?? CALM), run.canister);
  hud.textContent = flightText(sleigh, city);
  scoreHud.textContent = scoreText(cannon.score, cannon.streak);
  fuelHud.textContent = fuelText(sleigh.fuel);
  drawFeed();
  const mouse = { live: performance.now() - lastMouseMove < 150, mode: mouseMode(), sensitivity };
  keysHud.textContent = keysText(held, mouse, muted);
  screen.classList.toggle('stick', running && mouseMode() === 'stick');
  const crashed = bannerText(sleigh);
  banner.hidden = crashed === null;
  if (crashed !== null) banner.textContent = crashed;
  screen.classList.toggle('crashed', sleigh.crashed);
}

if (testMode) {
  draw(1, 0);
} else {
  let last: number | undefined;
  let acc = 0;
  const loop = (now: number) => {
    const elapsed = Math.min((now - (last ?? now)) / 1000, 0.25); // don't fast-forward after a pause
    acc += elapsed;
    last = now;
    if (!running) acc = 0;
    while (acc >= TICK) {
      tick();
      acc -= TICK;
    }
    draw(running ? acc / TICK : 1, elapsed);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

// Test hook. state() is read-only; advance() only works in ?test mode.
declare global {
  interface Window {
    __game: {
      seed: number;
      testMode: boolean;
      state(): Sleigh;
      advance(ticks: number): Sleigh;
      view(): ViewStats; // what the view is drawing
      cannon(): Cannon; // presents in the air and homes delivered to (a copy)
      level(): Level;
      wind(): Wind | null; // the wind now, or null where the level has none
      over(): boolean; // the engine stalled and the sleigh is down: the run ended
      canister(): Canister | null; // a fuel canister in the air (a copy)
      drop(): void; // ?test only: drop a canister now, as reaching ×3 would
      sounds(): Cue[]; // the sound cues played since the page loaded (none while muted)
    };
  }
}
window.__game = {
  seed,
  testMode,
  state: () => ({ ...run.sleigh }),
  view: () => view.stats(),
  level: () => level,
  wind: () => windNow(),
  over: () => run.over,
  canister: () => (run.canister ? { ...run.canister } : null),
  drop() {
    if (!testMode) throw new Error('drop() needs ?test in the URL');
    if (run.canister) return;
    const drops = run.drops + 1;
    run = { ...run, canister: dropCanister(run.sleigh, city, drops), drops, canisterNews: 'drop' };
    feed = updateFeed(feed, run.time, { canister: 'drop' });
    play({ kind: 'drop' });
  },
  sounds: () => played.map((c) => ({ ...c })),
  cannon: () => ({ ...run.cannon, presents: run.cannon.presents.map((p) => ({ ...p })), delivered: [...run.cannon.delivered] }),
  advance(ticks) {
    if (!testMode) throw new Error('advance() needs ?test in the URL');
    for (let i = 0; i < ticks; i++) tick();
    draw(1, ticks * TICK);
    return { ...run.sleigh };
  },
};
