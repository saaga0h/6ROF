// Old towns: an unplanned tangle of narrow alleys inside each old-town
// superblock, lined with turned townhouses under pointed roofs.
//
// Layout: scatter points over the superblock (a jittered grid, so the patches
// are irregular but not tiny); each point owns the ground nearest to it (a
// Voronoi diagram). The borders between those patches are the alleys; the
// superblock's own edges are the straight avenues. Townhouses line the alleys,
// each turned to face its alley.
import {
  ALLEY_WIDTH, CHIMNEY_MARGIN, CHIMNEY_SIZE, ROOF_PITCH, STOREY_HEIGHT, STREET_WIDTH,
  TOWNHOUSE_LENGTH, TOWNHOUSE_WIDTH,
} from './config';
import { mulberry32, type Rng } from './rng';

export type Point = [number, number]; // world (x, z)
export interface Segment { from: Point; to: Point }

// A townhouse before it is set on the ground: a box in its own frame, turned
// by `angle` about its centre, with its chimney in that same frame.
export interface Townhouse {
  minX: number; maxX: number; minZ: number; maxZ: number;
  angle: number;
  storeys: number;
  height: number;
  rise: number;
  shade: number;
  chimney: { minX: number; maxX: number; minZ: number; maxZ: number; top: number }; // top above the walls' top
}

const POINTS_PER_SIDE = 6; // 6×6 patches per superblock
const JITTER = 0.38; // how far each point may wander from its grid spot (fraction of spacing)
const GAP = 1.2; // between neighbouring townhouses along an alley

// ---------- small plane geometry ----------

type Poly = Point[]; // convex, counter-clockwise or clockwise — clipping keeps whichever side holds `inside`

// Keep the part of a convex polygon where a·x + b·z <= c.
function clip(poly: Poly, a: number, b: number, c: number): Poly {
  const out: Poly = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const fp = a * p[0] + b * p[1] - c;
    const fq = a * q[0] + b * q[1] - c;
    if (fp <= 0) out.push(p);
    if ((fp < 0 && fq > 0) || (fp > 0 && fq < 0)) {
      const t = fp / (fp - fq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

const insidePoly = (poly: Poly, p: Point) => {
  // Convex: on the same side of every edge as the polygon's centre.
  const c = centroid(poly);
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const side = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const ref = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (side * ref < -1e-9) return false;
  }
  return true;
};

function centroid(poly: Poly): Point {
  let x = 0;
  let z = 0;
  for (const p of poly) { x += p[0]; z += p[1]; }
  return [x / poly.length, z / poly.length];
}

export function distanceToSegment(p: Point, s: Segment): number {
  const [vx, vz] = [s.to[0] - s.from[0], s.to[1] - s.from[1]];
  const len2 = vx * vx + vz * vz;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - s.from[0]) * vx + (p[1] - s.from[1]) * vz) / len2));
  return Math.hypot(p[0] - (s.from[0] + t * vx), p[1] - (s.from[1] + t * vz));
}

// World corners of a box turned by `angle` about its centre (three.js rotation about +y).
export function turnedCorners(b: { minX: number; maxX: number; minZ: number; maxZ: number; angle?: number }): Point[] {
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  const a = b.angle ?? 0;
  const turn = (x: number, z: number): Point => {
    const dx = x - cx;
    const dz = z - cz;
    return [cx + dx * Math.cos(a) + dz * Math.sin(a), cz - dx * Math.sin(a) + dz * Math.cos(a)];
  };
  return [turn(b.minX, b.minZ), turn(b.maxX, b.minZ), turn(b.maxX, b.maxZ), turn(b.minX, b.maxZ)];
}

// Do two turned rectangles (as corner lists) overlap? Separating-axis test.
function overlaps(a: Point[], b: Point[]): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < 4; i++) {
      const p = poly[i]!;
      const q = poly[(i + 1) % 4]!;
      const [nx, nz] = [q[1] - p[1], p[0] - q[0]];
      const project = (r: Point[]) => r.map(([x, z]) => x * nx + z * nz);
      const [pa, pb] = [project(a), project(b)];
      if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return false;
    }
  }
  return true;
}

// ---------- the layout ----------

export interface OldTownLayout {
  alleys: Segment[];
  houses: Townhouse[];
}

export function oldTownLayout(seed: number, sx: number, sz: number, span: number): OldTownLayout {
  const rand = mulberry32(((seed * 2654435761) ^ (sx * 0x27d4eb2d) ^ (sz * 0x165667b1)) >>> 0);
  const x0 = sx * span;
  const z0 = sz * span;
  const square: Poly = [[x0, z0], [x0 + span, z0], [x0 + span, z0 + span], [x0, z0 + span]];

  // Scatter the patch centres.
  const step = span / POINTS_PER_SIDE;
  const seeds: Point[] = [];
  for (let j = 0; j < POINTS_PER_SIDE; j++) {
    for (let i = 0; i < POINTS_PER_SIDE; i++) {
      seeds.push([
        x0 + (i + 0.5 + (rand() * 2 - 1) * JITTER) * step,
        z0 + (j + 0.5 + (rand() * 2 - 1) * JITTER) * step,
      ]);
    }
  }

  // Each patch: the part of the square nearer its own centre than any other.
  const cells: Poly[] = seeds.map((p, i) => {
    let poly = square;
    seeds.forEach((q, j) => {
      if (i === j) return;
      // |x − p|² <= |x − q|²  ⇔  2(q − p)·x <= |q|² − |p|²
      poly = clip(poly, 2 * (q[0] - p[0]), 2 * (q[1] - p[1]), q[0] ** 2 + q[1] ** 2 - p[0] ** 2 - p[1] ** 2);
    });
    return poly;
  });

  // Snap corners shared by neighbouring patches to identical numbers, so the
  // alleys join up exactly.
  const corners: Point[] = [];
  const snap = (p: Point): Point => {
    for (const c of corners) if (Math.hypot(c[0] - p[0], c[1] - p[1]) < 1e-5) return c;
    // Points on the square's edge sit exactly on the avenue line.
    const q: Point = [
      Math.abs(p[0] - x0) < 1e-5 ? x0 : Math.abs(p[0] - x0 - span) < 1e-5 ? x0 + span : p[0],
      Math.abs(p[1] - z0) < 1e-5 ? z0 : Math.abs(p[1] - z0 - span) < 1e-5 ? z0 + span : p[1],
    ];
    corners.push(q);
    return q;
  };
  const snapped = cells.map((poly) => poly.map(snap));

  // Alleys: patch borders that aren't on the square's edge, each once.
  const onEdge = (a: Point, b: Point) =>
    (a[0] === x0 && b[0] === x0) || (a[0] === x0 + span && b[0] === x0 + span) ||
    (a[1] === z0 && b[1] === z0) || (a[1] === z0 + span && b[1] === z0 + span);
  const alleys: Segment[] = [];
  const seen = new Set<string>();
  for (const poly of snapped) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]!;
      const b = poly[(i + 1) % poly.length]!;
      if (a === b || onEdge(a, b)) continue;
      const key = [a, b].map((p) => p.join(',')).sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      alleys.push({ from: a, to: b });
    }
  }

  // Townhouses: along each alley side of each patch, set back to the alley's
  // edge, inside the patch's buildable area, facing that alley.
  const houses: Townhouse[] = [];
  const placed: Point[][] = [];
  const nearestAlley = (p: Point) =>
    alleys.reduce((best, s) => (distanceToSegment(p, s) < distanceToSegment(p, best) ? s : best));
  snapped.forEach((poly) => {
    const buildable = inset(poly, (a, b) => (onEdge(a, b) ? STREET_WIDTH / 2 : ALLEY_WIDTH / 2));
    if (buildable.length < 3) return;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]!;
      const b = poly[(i + 1) % poly.length]!;
      if (onEdge(a, b)) continue;
      const alley = alleys.find((s) => (s.from === a && s.to === b) || (s.from === b && s.to === a))!;
      lineAlley(rand, alley, poly, buildable, nearestAlley, placed, houses);
    }
  });
  return { alleys, houses };
}

// The buildable part of a patch: each side pushed in by its own setback.
function inset(poly: Poly, setback: (a: Point, b: Point) => number): Poly {
  const c = centroid(poly);
  let out = poly;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const len = Math.hypot(dx, dz);
    if (len < 1e-9) continue;
    let [nx, nz] = [dz / len, -dx / len]; // a unit normal; make it point away from the centre
    if ((c[0] - a[0]) * nx + (c[1] - a[1]) * nz > 0) [nx, nz] = [-nx, -nz];
    // Keep points at least `setback` inside this side: n·x <= n·a − setback.
    out = clip(out, nx, nz, nx * a[0] + nz * a[1] - setback(a, b));
    if (out.length < 3) return [];
  }
  return out;
}

// Townhouses in a row along one alley side of a patch.
function lineAlley(
  rand: Rng, alley: Segment, poly: Poly, buildable: Poly,
  nearestAlley: (p: Point) => Segment, placed: Point[][], houses: Townhouse[],
) {
  const [a, b] = [alley.from, alley.to];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len < TOWNHOUSE_LENGTH[0]) return;
  const along: Point = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  // Inward: toward this patch's centre.
  const c = centroid(poly);
  let inward: Point = [-along[1], along[0]];
  if ((c[0] - a[0]) * inward[0] + (c[1] - a[1]) * inward[1] < 0) inward = [-inward[0], -inward[1]];
  // Local x runs along the alley: world direction of local x is (cos θ, −sin θ).
  const angle = Math.atan2(-along[1], along[0]);

  let t = rand() * 3;
  while (t < len) {
    const wide = TOWNHOUSE_WIDTH[0] + rand() * (TOWNHOUSE_WIDTH[1] - TOWNHOUSE_WIDTH[0]);
    // The long side faces the alley, so it must really be the longer one.
    const shortest = Math.max(TOWNHOUSE_LENGTH[0], wide);
    const long = shortest + rand() * (TOWNHOUSE_LENGTH[1] - shortest);
    const back = ALLEY_WIDTH / 2 + 0.2; // front wall just behind the alley's edge
    const mid = t + long / 2;
    const centre: Point = [
      a[0] + along[0] * mid + inward[0] * (back + wide / 2),
      a[1] + along[1] * mid + inward[1] * (back + wide / 2),
    ];
    const box = { minX: centre[0] - long / 2, maxX: centre[0] + long / 2, minZ: centre[1] - wide / 2, maxZ: centre[1] + wide / 2, angle };
    const corners = turnedCorners(box);
    const fits = corners.every((p) => insidePoly(buildable, p))
      && !placed.some((other) => overlaps(other, corners))
      && nearestAlley(centre) === alley;
    if (fits) {
      placed.push(corners);
      const roll = rand();
      const storeys = roll < 0.5 ? 2 : roll < 0.82 ? 3 : 4;
      const height = storeys * STOREY_HEIGHT;
      const rise = (wide / 2) * Math.tan(ROOF_PITCH);
      // Chimney somewhere on the roof, at least CHIMNEY_MARGIN in from the walls,
      // tall enough to clear the roof slope where it stands by 1–1.8 m.
      const inX = CHIMNEY_MARGIN + CHIMNEY_SIZE / 2;
      const ccx = box.minX + inX + rand() * (long - 2 * inX);
      const ccz = box.minZ + inX + rand() * (wide - 2 * inX);
      const roofThere = rise - Math.abs(ccz - centre[1]) * Math.tan(ROOF_PITCH);
      houses.push({
        ...box, storeys, height, rise, shade: rand(),
        chimney: {
          minX: ccx - CHIMNEY_SIZE / 2, maxX: ccx + CHIMNEY_SIZE / 2,
          minZ: ccz - CHIMNEY_SIZE / 2, maxZ: ccz + CHIMNEY_SIZE / 2,
          top: roofThere + 1 + rand() * 0.8,
        },
      });
    }
    t += long + GAP;
  }
}
