// Wiring: keyboard + mouse -> controls, fixed-step clock -> sim, sim -> view + HUD.
import { createCity } from './sim/city';
import { SIM_HZ } from './sim/config';
import { aim, stickAim, type Sleigh } from './sim/flight';
import { wrapAngle } from './sim/math';
import { GAME_KEYS, controlsFromKeys } from './sim/input';
import { predictLanding, type Cannon, type Landing, type Present } from './sim/presents';
import { bestAfter, bestFrom, newRun, stepRun, type Run } from './sim/run';
import { dropCanister, type Canister } from './sim/canister';
import { helpersFor, levelFrom, rulesFor, type Level } from './sim/levels';
import { createView, type ViewStats } from './render/view';
import { bestText, crashLeak, engineNews, scoreText, showFeed, updateFeed, type FeedEntry } from './render/feed';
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
const mouseMode = () => (forcedMouse === 'delta' || forcedMouse === 'stick' ? forcedMouse : locked ? 'delta' : 'stick');
let stickX = 0; // cursor offset from the view centre, -1..1
let stickY = 0;
let lastMouseMove = -Infinity; // for the HUD's mouse-activity dot

const SENS_KEY = 'sleigh-descent.sensitivity';
let sensitivity = 1.5;
try { sensitivity = Number(localStorage.getItem(SENS_KEY)) || sensitivity; } catch { /* no storage: default */ }

// ---- difficulty ----
// A level is a set of helpers (src/sim/levels.ts). ?level= wins, then the
// choice remembered from the start screen, then hard.
const LEVEL_KEY = '6rof.level';
let storedLevel: string | null = null;
try { storedLevel = localStorage.getItem(LEVEL_KEY); } catch { /* no storage: default */ }
let level: Level = levelFrom(params.get('level'), storedLevel);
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
    try { localStorage.setItem(LEVEL_KEY, level); } catch { /* fine */ }
    showLevel();
    best = storedBest();
    showBest();
    newRunNow();
  });
}

// ---- best score ----
// The highest final score of a run, per level, kept in the browser.
const bestKey = () => `6rof.best.${level}`;
function storedBest(): number | null {
  try { return bestFrom(localStorage.getItem(bestKey())); } catch { return null; }
}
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
  try { localStorage.setItem(bestKey(), String(best)); } catch { /* fine */ }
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
  try { localStorage.setItem(SENS_KEY, String(sensitivity)); } catch { /* fine */ }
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
  feed = updateFeed(feed, run.cannon.scored, run.time, run.cannon.lostStreak, run.canisterNews, engineNews(prev, run.sleigh), crashLeak(prev, run.sleigh));
  updateMarker();
  if (run.over) endRun();
}

// The feed: newest at the bottom, lines older than 5 s dimmed. All text
// comes from the game's own fixed lists.
function drawFeed() {
  const now = run.time;
  const html = showFeed(feed, now)
    .map((e) => {
      const old = now - e.at > 5 ? ' old' : '';
      if (e.kind === 'comment') return `<li class="comment${old}"><span class="who">${e.name}</span> ${e.text}</li>`;
      const mood = e.kind === 'lost' || e.kind === 'fuel' || e.kind === 'leak' ? e.kind : `score ${e.points > 0 ? 'hit' : e.points < 0 ? 'miss' : 'again'}`;
      return `<li class="${mood}${old}">${e.text}</li>`;
    })
    .join('');
  if (html !== shownFeed) feedList.innerHTML = shownFeed = html;
}

// Presents too, matched by id (a new one appears where it was fired).
function blendPresents(a: readonly Present[], b: readonly Present[], t: number): Present[] {
  if (t >= 1) return [...b];
  const before = new Map(a.map((p) => [p.id, p]));
  return b.map((p) => {
    const q = before.get(p.id);
    return q ? { ...p, x: q.x + (p.x - q.x) * t, y: q.y + (p.y - q.y) * t, z: q.z + (p.z - q.z) * t } : p;
  });
}

// Draw between the last two ticks so motion is smooth on 120/144 Hz screens.
function blend(a: Sleigh, b: Sleigh, t: number): Sleigh {
  const teleported = a.crashed !== b.crashed || Math.abs(a.x - b.x) + Math.abs(a.z - b.z) > 20;
  if (teleported || t >= 1) return b;
  const mix = (p: number, q: number) => p + (q - p) * t;
  return {
    ...b,
    x: mix(a.x, b.x), y: mix(a.y, b.y), z: mix(a.z, b.z),
    heading: wrapAngle(a.heading + wrapAngle(b.heading - a.heading) * t),
    pitch: mix(a.pitch, b.pitch),
  };
}

const KEY_LABELS: [string, string][] = [
  ['ArrowUp', '▲'], ['ArrowDown', '▼'], ['ArrowLeft', '◀'], ['ArrowRight', '▶'],
  ['KeyA', 'A'], ['KeyD', 'D'], ['KeyS', 'S'], ['ShiftLeft', '⇧'], ['ShiftRight', '⇧'], ['Space', '␣'],
];

function draw(t: number, dt: number) {
  const { sleigh, cannon } = run;
  const shown = { ...cannon, presents: blendPresents(prevPresents, cannon.presents, t), delivered: helpersFor(level).deliveredGlow ? cannon.delivered : [] };
  view.render(blend(prev, sleigh, t), controlsFromKeys(held), dt, shown, marker, airOf(windNow() ?? CALM), run.canister);
  const deg = Math.round(((-sleigh.heading * 180) / Math.PI + 360) % 360); // compass: 0 = N, 90 = E
  const speed = sleigh.crashed ? 0 : sleigh.speed;
  const pad = (n: number) => String(Math.round(n)).padStart(3, '0');
  const above = sleigh.y - (city.ground?.(sleigh.x, sleigh.z) ?? 0); // altitude above the ground
  hud.textContent = `ALT ${pad(above)}  HDG ${pad(deg)}  SPD ${pad(speed)}`;
  scoreHud.textContent = scoreText(cannon.score, cannon.streak);
  fuelHud.textContent = `FUEL ${Math.ceil(sleigh.fuel)}`; // rounded up: 0 only when empty
  drawFeed();
  // Shows what the browser actually received: if a key combo is missing here,
  // the keyboard didn't send it (ghosting), not a game bug. The dot lights while
  // mouse movement arrives: if it goes dark while you move and hold a key, the
  // OS is blocking the touchpad while typing.
  const mouseLive = performance.now() - lastMouseMove < 150 ? '●' : '○';
  const keys = KEY_LABELS.filter(([code]) => held.has(code)).map(([, label]) => label).join(' ');
  keysHud.textContent = `${keys || '·'}  MOUSE ${mouseLive} ${mouseMode() === 'delta' ? 'LOCK' : 'STICK'} ×${sensitivity.toFixed(1)}`;
  screen.classList.toggle('stick', running && mouseMode() === 'stick');
  banner.hidden = !sleigh.crashed;
  if (sleigh.crashed) banner.textContent = `CRASHED! ${sleigh.stunLeft.toFixed(1)}`;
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
    feed = updateFeed(feed, [], run.time, 0, 'drop');
  },
  cannon: () => ({ ...run.cannon, presents: run.cannon.presents.map((p) => ({ ...p })), delivered: [...run.cannon.delivered] }),
  advance(ticks) {
    if (!testMode) throw new Error('advance() needs ?test in the URL');
    for (let i = 0; i < ticks; i++) tick();
    draw(1, ticks * TICK);
    return { ...run.sleigh };
  },
};
