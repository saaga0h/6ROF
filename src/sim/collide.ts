// Collision geometry: where something round touches a building, its pointed
// roof or a chimney. Pure: no rules here, only shapes (flight.ts, presents.ts
// and canister.ts decide what a touch means).
import type { Building } from './city';
import { SLEIGH_RADIUS } from './config';
import { clamp, type Vec } from './math';

// Something solid, in its building's own frame (turned by `angle` about the
// building centre): a box (walls, chimney) or a pointed roof — a prism whose
// cross-section is a triangle, ridge along local x.
type Frame = { angle: number; pivotX: number; pivotZ: number };
type Solid = Frame & (
  | { shape: 'box'; minX: number; maxX: number; minZ: number; maxZ: number; bottom: number; top: number }
  | { shape: 'roof'; minX: number; maxX: number; minZ: number; maxZ: number; bottom: number; rise: number; ridgeAlongX: boolean }
);

function solidsOf(b: Building): Solid[] {
  const frame: Frame = { angle: b.angle ?? 0, pivotX: (b.minX + b.maxX) / 2, pivotZ: (b.minZ + b.maxZ) / 2 };
  const base = b.base ?? 0;
  const out: Solid[] = [
    { ...frame, shape: 'box', minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, bottom: base - (b.depth ?? 30), top: base + b.height },
    ...(b.chimneys ?? []).map((c): Solid => ({ ...frame, shape: 'box', minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ, bottom: c.base, top: c.top })),
  ];
  if (b.roof) out.push({ ...frame, shape: 'roof', minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, bottom: base + b.height, rise: b.roof.rise, ridgeAlongX: b.roof.ridgeAlongX });
  return out;
}

// World <-> the building's own frame (three.js rotation about +y by angle).
function toLocal(p: Vec, f: Frame): Vec {
  const dx = p.x - f.pivotX;
  const dz = p.z - f.pivotZ;
  const [c, s] = [Math.cos(f.angle), Math.sin(f.angle)];
  return { x: f.pivotX + dx * c - dz * s, y: p.y, z: f.pivotZ + dx * s + dz * c };
}
function toWorld(p: Vec, f: Frame): Vec {
  const dx = p.x - f.pivotX;
  const dz = p.z - f.pivotZ;
  const [c, s] = [Math.cos(f.angle), Math.sin(f.angle)];
  return { x: f.pivotX + dx * c + dz * s, y: p.y, z: f.pivotZ - dx * s + dz * c };
}

// Closest point to (u, v) on the triangle a–b–c in a plane.
function closestOnTriangle(p: [number, number], a: [number, number], b: [number, number], c: [number, number]): [number, number] {
  const sub = (q: [number, number], r: [number, number]): [number, number] => [q[0] - r[0], q[1] - r[1]];
  const dot = (q: [number, number], r: [number, number]) => q[0] * r[0] + q[1] * r[1];
  const ab = sub(b, a); const ac = sub(c, a); const ap = sub(p, a);
  const d1 = dot(ab, ap); const d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b); const d3 = dot(ab, bp); const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const t = d1 / (d1 - d3); return [a[0] + t * ab[0], a[1] + t * ab[1]]; }
  const cp = sub(p, c); const d5 = dot(ab, cp); const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const t = d2 / (d2 - d6); return [a[0] + t * ac[0], a[1] + t * ac[1]]; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const t = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return [b[0] + t * (c[0] - b[0]), b[1] + t * (c[1] - b[1])];
  }
  const denom = 1 / (va + vb + vc);
  const v = vb * denom; const w = vc * denom;
  return [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w];
}

// Closest point on a solid to p (world coordinates in, world out).
function closest(p: Vec, s: Solid): Vec {
  const l = toLocal(p, s);
  if (s.shape === 'box') {
    return toWorld({ x: clamp(l.x, s.minX, s.maxX), y: clamp(l.y, s.bottom, s.top), z: clamp(l.z, s.minZ, s.maxZ) }, s);
  }
  // Roof prism: straight along the ridge; across it, a triangle (eaves to ridge).
  if (s.ridgeAlongX) {
    const mid = (s.minZ + s.maxZ) / 2;
    const [z, y] = closestOnTriangle([l.z, l.y], [s.minZ, s.bottom], [s.maxZ, s.bottom], [mid, s.bottom + s.rise]);
    return toWorld({ x: clamp(l.x, s.minX, s.maxX), y, z }, s);
  }
  const mid = (s.minX + s.maxX) / 2;
  const [x, y] = closestOnTriangle([l.x, l.y], [s.minX, s.bottom], [s.maxX, s.bottom], [mid, s.bottom + s.rise]);
  return toWorld({ x, y, z: clamp(l.z, s.minZ, s.maxZ) }, s);
}

// Where a sphere of radius r at p touches a building, its pointed roof or a
// chimney, if it does: the closest point on it, the outward normal there, and
// whether that was a chimney.
export function buildingContact(p: Vec, r: number, b: Building): { point: Vec; normal: Vec; chimney: boolean } | undefined {
  // Quick reject: everything of a building (turned or not) stays within the
  // circle around its centre through its corners.
  const reach = Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ) / 2 + r;
  if ((p.x - (b.minX + b.maxX) / 2) ** 2 + (p.z - (b.minZ + b.maxZ) / 2) ** 2 > reach * reach) return undefined;
  const chimneys = b.chimneys?.length ?? 0;
  for (const [i, solid] of solidsOf(b).entries()) {
    const c = closest(p, solid);
    const d = { x: p.x - c.x, y: p.y - c.y, z: p.z - c.z };
    const dist = Math.hypot(d.x, d.y, d.z);
    if (dist >= r) continue;
    const normal = dist > 1e-9 ? { x: d.x / dist, y: d.y / dist, z: d.z / dist } : { x: 0, y: 1, z: 0 };
    return { point: c, normal, chimney: i >= 1 && i <= chimneys }; // solidsOf: walls, chimneys, roof
  }
  return undefined;
}

// The sleigh (a sphere of SLEIGH_RADIUS) vs the building, its roof and its chimneys.
export function hitsBuilding(s: Vec, b: Building): boolean {
  return buildingContact(s, SLEIGH_RADIUS, b) !== undefined;
}
