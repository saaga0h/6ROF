import { SENSITIVITY, SENSITIVITY_START, WHEEL_LINE, WHEEL_NOTCH, WHEEL_STEP } from './config';
import type { Controls } from './flight';

// Physical key positions (KeyboardEvent.code), so A/S/D sit in the same place
// on Finnish, AZERTY or any other layout.
export const GAME_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'KeyS', 'ShiftLeft', 'ShiftRight', 'Space']);

// Held keys -> what the player wants. Unrelated keys are ignored.
export function controlsFromKeys(held: ReadonlySet<string>): Controls {
  return {
    up: held.has('ArrowUp'),
    down: held.has('ArrowDown'),
    left: held.has('ArrowLeft'),
    right: held.has('ArrowRight'),
    slideLeft: held.has('KeyA'),
    slideRight: held.has('KeyD'),
    // Shift too: touchpads that block input while typing usually let modifiers through.
    boost: held.has('KeyS') || held.has('ShiftLeft') || held.has('ShiftRight'),
    fire: held.has('Space'),
  };
}

export const DEFAULT_SENSITIVITY = SENSITIVITY_START;

// The mouse sensitivity after a wheel event: by how far it scrolls (deltaY,
// in pixels, lines or pages per deltaMode 0/1/2), not how many events come, so
// a trackpad's dozens of small ones are as gradual as a wheel's notches.
export function sensitivityAfter(sensitivity: number, deltaY: number, deltaMode: number): number {
  const px = deltaMode === 1 ? deltaY * WHEEL_LINE : deltaMode === 2 ? deltaY * WHEEL_NOTCH : deltaY;
  const next = sensitivity * WHEEL_STEP ** (-px / WHEEL_NOTCH);
  return Math.min(SENSITIVITY[1], Math.max(SENSITIVITY[0], next));
}

// The keys for it too, for when scrolling feels odd or happens by accident:
// - lowers it one notch, + raises it one notch. By the character typed
// (KeyboardEvent.key), not the position: a Finnish keyboard has + where US
// layouts have -. = is + unshifted on US layouts. undefined for any other key.
const SENSITIVITY_KEYS: Readonly<Record<string, number>> = { '-': 1, '+': -1, '=': -1 };
export function sensitivityAfterKey(sensitivity: number, key: string): number | undefined {
  const notches = SENSITIVITY_KEYS[key];
  return notches === undefined ? undefined : sensitivityAfter(sensitivity, notches * WHEEL_NOTCH, 0);
}
