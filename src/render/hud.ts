// The HUD's text: score, best, fuel, the flight line, the keys line, the
// CRASHED! banner and Karjupukki's line. Pure: main.ts puts it on the page.
import type { Boss } from '../sim/boss';
import { BOSS_TIME, HIRED_DELIVERIES, HIRED_RATE, MAX_STREAK } from '../sim/config';
import type { RunRecord } from '../sim/run';
import { groundAt, type City } from '../sim/city';
import type { Sleigh } from '../sim/flight';

// Points as the HUD and the feed write them: "+25", "0", "−3" (a real minus sign).
export const signed = (points: number) => (points > 0 ? `+${points}` : points < 0 ? `−${-points}` : '0');
const plain = (n: number) => signed(n).replace('+', '');

// "SCORE 135", plus " ×3" while a streak of 2+ is on (the multiplier, so at most ×MAX_STREAK).
export function scoreText(score: number, streak: number): string {
  return `SCORE ${plain(score)}${streak >= 2 ? ` ×${Math.min(streak, MAX_STREAK)}` : ''}`;
}

// The best score (run.ts), the same way: "BEST n".
export function bestText(best: number): string {
  return `BEST ${plain(best)}`;
}

// "FUEL n", rounded up: 0 only when the tank is empty.
export function fuelText(fuel: number): string {
  return `FUEL ${Math.ceil(fuel)}`;
}

// "ALT 012  HDG 090  SPD 024": height above the ground there, a compass
// (0 = north = −z, 90 = east) and speed (0 while crashed), 3 digits each.
export function flightText(s: Sleigh, city: City): string {
  const pad = (n: number) => String(Math.round(n)).padStart(3, '0');
  const deg = ((-s.heading * 180) / Math.PI + 360) % 360;
  const above = s.y - groundAt(city, s.x, s.z);
  return `ALT ${pad(above)}  HDG ${pad(deg)}  SPD ${pad(s.crashed ? 0 : s.speed)}`;
}

const KEY_LABELS: [string, string][] = [
  ['ArrowUp', '▲'], ['ArrowDown', '▼'], ['ArrowLeft', '◀'], ['ArrowRight', '▶'],
  ['KeyA', 'A'], ['KeyD', 'D'], ['KeyS', 'S'], ['ShiftLeft', '⇧'], ['ShiftRight', '⇧'], ['Space', '␣'],
];

export interface MouseState {
  live: boolean; // movement arrived lately
  mode: 'delta' | 'stick';
  sensitivity: number;
}

// What the browser actually sent: if a key combo is missing here, the
// keyboard didn't send it (ghosting), not a game bug. The dot lights while
// mouse movement arrives: if it goes dark while you move and hold a key, the
// OS is blocking the touchpad while typing.
export function keysText(held: ReadonlySet<string>, mouse: MouseState, muted = false): string {
  const keys = KEY_LABELS.filter(([code]) => held.has(code)).map(([, label]) => label).join(' ');
  return `${keys || '·'}  MOUSE ${mouse.live ? '●' : '○'} ${mouse.mode === 'delta' ? 'LOCK' : 'STICK'} ×${mouse.sensitivity.toFixed(1)}${muted ? '  ♪ OFF' : ''}`;
}

// "CRASHED! 2.3" (the stun left) while crashed, else none.
export function bannerText(s: Sleigh): string | null {
  return s.crashed ? `CRASHED! ${s.stunLeft.toFixed(1)}` : null;
}

// Karjupukki: "KARJUPUKKI IN 5" while he's coming, "KARJUPUKKI 2/7 · 44 s"
// (gifts, what it takes on the level, seconds left, rounded up) while he's here; else none.
export function bossText(boss: Boss | null): string | null {
  if (!boss) return null;
  if (boss.arrivesIn > 0) return `KARJUPUKKI IN ${Math.ceil(boss.arrivesIn)}`;
  return `KARJUPUKKI ${boss.gifts}/${boss.needs} · ${Math.ceil(BOSS_TIME - boss.age - 1e-9)} s`;
}

// The end screen's lines for a run that won Karjupukki over (else none): the
// win, and for a near-perfect one (no crash at all, HIRED_DELIVERIES or more,
// HIRED_RATE of the landed presents delivered) the job offer.
export function wonText(won: boolean, record: RunRecord): { won: string; hired: string | null } | null {
  if (!won) return null;
  const landed = record.deliveries + record.misses + record.again;
  const nearPerfect = record.crashes === 0 && record.deliveries >= HIRED_DELIVERIES && record.deliveries >= HIRED_RATE * landed;
  return { won: 'KARJUPUKKI WON OVER!', hired: nearPerfect ? 'Congrats, you are hired! Your new address is Korvatunturi, 99999.' : null };
}
