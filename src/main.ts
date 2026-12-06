// Wiring: keyboard + mouse -> controls, fixed-step clock -> sim, sim -> view + HUD.
import { createCity } from './sim/city';
import { SIM_HZ } from './sim/config';
import { aim, spawnSleigh, step, stickAim, wrapAngle, type Sleigh } from './sim/flight';
import { GAME_KEYS, controlsFromKeys } from './sim/input';
import { createView, type ViewStats } from './render/view';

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
const banner = $('#banner');
const startButton = $<HTMLButtonElement>('#start');
const screen = $('#screen');

const FRAME = 1 / SIM_HZ;
let sleigh: Sleigh = spawnSleigh();
let prev: Sleigh = sleigh; // state one tick ago, for smooth drawing between ticks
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

// ---- start / pause ----
// Inside a frame the page only gets keyboard events once it has focus, and
// pointer lock needs a click. Esc, or losing the pointer lock, pauses.
let running = testMode;

function start() {
  running = true;
  startButton.hidden = true;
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
}
startButton.hidden = testMode;
startButton.addEventListener('click', start);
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
  if (!running) start();
  held.add(e.code);
});
window.addEventListener('keyup', (e) => held.delete(e.code));
window.addEventListener('blur', () => { held.clear(); pause(); });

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
    sleigh = aim(sleigh, dx * sensitivity, dy * sensitivity);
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
function tick() {
  prev = sleigh;
  if (mouseMode() === 'stick') sleigh = stickAim(sleigh, stickX, stickY, FRAME * sensitivity);
  sleigh = step(sleigh, controlsFromKeys(held), FRAME, city);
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
  ['KeyA', 'A'], ['KeyD', 'D'], ['KeyS', 'S'], ['ShiftLeft', '⇧'], ['ShiftRight', '⇧'],
];

function draw(t: number, dt: number) {
  view.render(blend(prev, sleigh, t), controlsFromKeys(held), dt);
  const deg = Math.round(((-sleigh.heading * 180) / Math.PI + 360) % 360); // compass: 0 = N, 90 = E
  const speed = sleigh.crashed ? 0 : sleigh.speed;
  const pad = (n: number) => String(Math.round(n)).padStart(3, '0');
  const above = sleigh.y - (city.ground?.(sleigh.x, sleigh.z) ?? 0); // altitude above the ground
  hud.textContent = `ALT ${pad(above)}  HDG ${pad(deg)}  SPD ${pad(speed)}`;
  // Shows what the browser actually received: if a key combo is missing here,
  // the keyboard didn't send it (ghosting), not a game bug. The dot lights while
  // mouse movement arrives: if it goes dark while you move and hold a key, the
  // OS is blocking the touchpad while typing.
  const mouseLive = performance.now() - lastMouseMove < 150 ? '●' : '○';
  const keys = KEY_LABELS.filter(([code]) => held.has(code)).map(([, label]) => label).join(' ');
  keysHud.textContent = `${keys || '·'}  MOUSE ${mouseLive} ${mouseMode() === 'delta' ? 'LOCK' : 'STICK'} ×${sensitivity.toFixed(1)}`;
  screen.classList.toggle('stick', running && mouseMode() === 'stick');
  banner.hidden = !sleigh.crashed;
  if (sleigh.crashed) banner.textContent = `CRASHED! ${sleigh.respawnIn.toFixed(1)}`;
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
    while (acc >= FRAME) {
      tick();
      acc -= FRAME;
    }
    draw(running ? acc / FRAME : 1, elapsed);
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
      advance(frames: number): Sleigh;
      view(): ViewStats; // what the view is drawing
    };
  }
}
window.__game = {
  seed,
  testMode,
  state: () => ({ ...sleigh }),
  view: () => view.stats(),
  advance(frames) {
    if (!testMode) throw new Error('advance() needs ?test in the URL');
    for (let i = 0; i < frames; i++) tick();
    draw(1, frames * FRAME);
    return { ...sleigh };
  },
};
