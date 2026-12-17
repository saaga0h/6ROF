// Small maths shared by the rules and the view.
export type Vec = { x: number; y: number; z: number };

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

// An angle in (−π, π]: the same direction, the short way round.
export function wrapAngle(a: number): number {
  const twoPi = Math.PI * 2;
  const w = a - twoPi * Math.floor((a + Math.PI) / twoPi);
  return w === -Math.PI ? Math.PI : w;
}
