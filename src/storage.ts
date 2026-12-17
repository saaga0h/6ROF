// What the game keeps in the browser: the best score per level, the level
// picked and the mouse sensitivity (localStorage). The game works without it
// (a private window, site data blocked, no storage at all): load() is then
// null and save() keeps nothing. Neither ever throws.
export function load(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

export function save(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* not kept */ }
}
