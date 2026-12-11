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
