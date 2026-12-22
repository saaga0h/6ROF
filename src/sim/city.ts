import {
  APARTMENT_CHIMNEY_HEIGHT, APARTMENT_HEIGHT, BLOCK_SIZE, CELL, CHIMNEY_MARGIN, CHIMNEY_SIZE,
  DISTRICT_SCALE, DOWNTOWN_BELOW, HOUSE_CHIMNEY_HEIGHT, HOUSE_HEIGHT, OFFICE_HEIGHT, RESIDENTIAL_BELOW,
  STREET_WIDTH, SUPERBLOCK,
} from './config';
import { oldTownLayout, turnedCorners, type OldTownLayout } from './oldtown';
import { hash3, mulberry32, type Rng } from './rng';
import { hillyGround, type Ground } from './terrain';

export type BuildingKind = 'house' | 'apartment' | 'office' | 'townhouse';
export type District = 'downtown' | 'residential' | 'oldtown';

// An old-town alley's centre line, in world (x, z).
export interface Alley {
  from: [number, number];
  to: [number, number];
}

const SPAN = SUPERBLOCK * CELL; // a superblock's side, avenue centre to avenue centre

// The old-town layout of a superblock (memoised: the same seed and superblock
// always give the same layout, so it's safe to share).
const layouts = new Map<string, OldTownLayout>();
function layoutOf(seed: number, sx: number, sz: number): OldTownLayout {
  const key = `${seed},${sx},${sz}`;
  let l = layouts.get(key);
  if (!l) {
    l = oldTownLayout(seed, sx, sz, SPAN);
    if (layouts.size > 512) layouts.clear(); // keep memory bounded on long flights
    layouts.set(key, l);
  }
  return l;
}

// An old-town superblock's alleys; none elsewhere.
export function alleysOf(seed: number, sx: number, sz: number): Alley[] {
  return districtOf(seed, sx * SUPERBLOCK, sz * SUPERBLOCK) === 'oldtown' ? layoutOf(seed, sx, sz).alleys : [];
}

export interface Chimney {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  base: number; // the roof it stands on
  top: number;
}

export interface Building {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  shade: number; // 0..1, for the renderer to vary colours
  kind?: BuildingKind; // always set by the generator; optional for hand-made test buildings
  chimneys?: readonly Chimney[];
  base?: number; // the ground it stands on; roof at base + height (absent for flat test buildings)
  depth?: number; // how far its walls go below its base (default 30: into the ground); 0 for something floating (Karjupukki)
  angle?: number; // turned about its centre (radians, like heading); its box and chimneys are in its own frame
  storeys?: number; // townhouses
  roof?: { rise: number; ridgeAlongX: boolean }; // pointed roof on top of the walls (townhouses)
}

export interface City {
  seed: number;
  buildingsInCell(cx: number, cz: number): readonly Building[];
  buildingsNear(x: number, z: number): Building[];
  ground?: Ground; // height of the ground; every generated city has hills (absent = flat, for tests)
}

// Ground height at (x, z): 0 for a flat test city.
export function groundAt(city: City, x: number, z: number): number {
  return city.ground ? city.ground(x, z) : 0;
}

const LOT_INSET = 1.5; // gap between neighbouring buildings inside a block

// Which district a block belongs to. Decided per superblock from smooth
// random noise, so districts form neighbourhoods; the spawn is always downtown.
export function districtOf(seed: number, cx: number, cz: number): District {
  const sx = Math.floor(cx / SUPERBLOCK);
  const sz = Math.floor(cz / SUPERBLOCK);
  if ((sx === 0 || sx === -1) && (sz === 0 || sz === -1)) return 'downtown';
  const v = smoothNoise(seed, sx / DISTRICT_SCALE, sz / DISTRICT_SCALE);
  return v < DOWNTOWN_BELOW ? 'downtown' : v < RESIDENTIAL_BELOW ? 'residential' : 'oldtown';
}

// Value noise in 0..1: random values on a lattice, smoothly blended between.
function smoothNoise(seed: number, x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const lattice = (i: number, j: number) => hash3(seed ^ 0x5eed, i, j) / 4294967296;
  const ease = (t: number) => t * t * (3 - 2 * t);
  const tx = ease(x - ix);
  const tz = ease(z - iz);
  const top = lattice(ix, iz) + (lattice(ix + 1, iz) - lattice(ix, iz)) * tx;
  const bottom = lattice(ix, iz + 1) + (lattice(ix + 1, iz + 1) - lattice(ix, iz + 1)) * tx;
  return top + (bottom - top) * tz;
}

export function cellOf(coord: number): number {
  // Cell k spans street-centre k·CELL to (k+1)·CELL.
  return Math.floor(coord / CELL);
}

// An endless city, generated lazily one block at a time from (seed, cell).
export function createCity(seed: number): City {
  const ground = hillyGround(seed);
  const cache = new Map<string, Building[]>();

  function buildingsInCell(cx: number, cz: number): readonly Building[] {
    const key = `${cx},${cz}`;
    let list = cache.get(key);
    if (!list) {
      list = generateBlock(seed, cx, cz).map((b) => onGround(b, ground));
      cache.set(key, list);
    }
    return list;
  }

  function buildingsNear(x: number, z: number): Building[] {
    const cx = cellOf(x);
    const cz = cellOf(z);
    const out: Building[] = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) out.push(...buildingsInCell(cx + dx, cz + dz));
    return out;
  }

  return { seed, buildingsInCell, buildingsNear, ground };
}

// Stand a building on the lowest ground under it (so no gap under any corner
// on a slope); its roof and chimneys move up with it.
function onGround(b: Building, ground: Ground): Building {
  const base = Math.min(
    ...turnedCorners(b).map(([x, z]) => ground(x, z)),
    ground((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2),
  );
  return { ...b, base, chimneys: (b.chimneys ?? []).map((c) => ({ ...c, base: c.base + base, top: c.top + base })) };
}

function generateBlock(seed: number, cx: number, cz: number): Building[] {
  const district = districtOf(seed, cx, cz);
  if (district === 'oldtown') return oldTownBlock(seed, cx, cz);
  const rand = mulberry32(hash3(seed, cx, cz));
  const x0 = cx * CELL + STREET_WIDTH / 2;
  const z0 = cz * CELL + STREET_WIDTH / 2;
  return district === 'downtown' ? downtownBlock(rand, x0, z0) : residentialBlock(rand, x0, z0);
}

// Old town: the superblock's townhouses whose centre falls in this block.
function oldTownBlock(seed: number, cx: number, cz: number): Building[] {
  const sx = Math.floor(cx / SUPERBLOCK);
  const sz = Math.floor(cz / SUPERBLOCK);
  return layoutOf(seed, sx, sz).houses
    .filter((h) => cellOf((h.minX + h.maxX) / 2) === cx && cellOf((h.minZ + h.maxZ) / 2) === cz)
    .map((h) => ({
      minX: h.minX, maxX: h.maxX, minZ: h.minZ, maxZ: h.maxZ,
      angle: h.angle, height: h.height, storeys: h.storeys, shade: h.shade, kind: 'townhouse' as const,
      roof: { rise: h.rise, ridgeAlongX: true },
      chimneys: [{ ...h.chimney, base: h.height, top: h.height + h.chimney.top }],
    }));
}

// Downtown: 1, 2 or 4 big lots of offices and apartments; the odd empty square.
function downtownBlock(rand: Rng, x0: number, z0: number): Building[] {
  const roll = rand();
  let cols = 1;
  let rows = 1;
  if (roll < 0.1) return [];
  else if (roll < 0.45) { /* one big building */ }
  else if (roll < 0.6) cols = 2;
  else if (roll < 0.75) rows = 2;
  else { cols = 2; rows = 2; }
  const out: Building[] = [];
  for (const lot of lots(x0, z0, cols, rows)) {
    out.push(building(rand, rand() < 0.55 ? 'office' : 'apartment', lot));
  }
  return out;
}

// Residential: 2×2 or 3×3 small lots; mostly houses, some apartments, a few gardens.
function residentialBlock(rand: Rng, x0: number, z0: number): Building[] {
  const n = rand() < 0.5 ? 2 : 3;
  const out: Building[] = [];
  for (const lot of lots(x0, z0, n, n)) {
    if (rand() < 0.15) continue; // a garden
    if (rand() < 0.75) {
      // A house: at most 12 m across, somewhere on its lot.
      const w = Math.min(lot.maxX - lot.minX, 8 + rand() * 4);
      const d = Math.min(lot.maxZ - lot.minZ, 8 + rand() * 4);
      const x = lot.minX + rand() * (lot.maxX - lot.minX - w);
      const z = lot.minZ + rand() * (lot.maxZ - lot.minZ - d);
      out.push(building(rand, 'house', { minX: x, maxX: x + w, minZ: z, maxZ: z + d }));
    } else {
      out.push(building(rand, 'apartment', lot));
    }
  }
  return out;
}

type Footprint = { minX: number; maxX: number; minZ: number; maxZ: number };

function lots(x0: number, z0: number, cols: number, rows: number): Footprint[] {
  const w = BLOCK_SIZE / cols;
  const d = BLOCK_SIZE / rows;
  const out: Footprint[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      out.push({
        minX: x0 + c * w + LOT_INSET, maxX: x0 + (c + 1) * w - LOT_INSET,
        minZ: z0 + r * d + LOT_INSET, maxZ: z0 + (r + 1) * d - LOT_INSET,
      });
    }
  }
  return out;
}

function building(rand: Rng, kind: BuildingKind, at: Footprint): Building {
  const [lo, hi] = kind === 'house' ? HOUSE_HEIGHT : kind === 'apartment' ? APARTMENT_HEIGHT : OFFICE_HEIGHT;
  const height = Math.round(lo + rand() * (hi - lo));
  const b: Building = { ...at, height, shade: rand(), kind, chimneys: [] };
  b.chimneys = kind === 'house' ? houseChimney(rand, b) : kind === 'apartment' ? apartmentChimneys(rand, b) : [];
  return b;
}

const chimneyAt = (x: number, z: number, base: number, tall: number): Chimney => ({
  minX: x - CHIMNEY_SIZE / 2, maxX: x + CHIMNEY_SIZE / 2,
  minZ: z - CHIMNEY_SIZE / 2, maxZ: z + CHIMNEY_SIZE / 2,
  base, top: base + tall,
});

// Room for a chimney centre: CHIMNEY_MARGIN from the edge plus half its width.
const inset = CHIMNEY_MARGIN + CHIMNEY_SIZE / 2;

function houseChimney(rand: Rng, b: Building): Chimney[] {
  const x = b.minX + inset + rand() * (b.maxX - b.minX - 2 * inset);
  const z = b.minZ + inset + rand() * (b.maxZ - b.minZ - 2 * inset);
  return [chimneyAt(x, z, b.height, HOUSE_CHIMNEY_HEIGHT)];
}

// 2–4 chimneys, evenly spaced in a row along the middle of the long side.
function apartmentChimneys(rand: Rng, b: Building): Chimney[] {
  const n = 2 + Math.floor(rand() * 3);
  const alongX = b.maxX - b.minX >= b.maxZ - b.minZ;
  const [from, to] = alongX ? [b.minX + inset, b.maxX - inset] : [b.minZ + inset, b.maxZ - inset];
  const across = alongX ? (b.minZ + b.maxZ) / 2 : (b.minX + b.maxX) / 2;
  return Array.from({ length: n }, (_, i) => {
    const along = from + ((to - from) * i) / (n - 1);
    return alongX ? chimneyAt(along, across, b.height, APARTMENT_CHIMNEY_HEIGHT) : chimneyAt(across, along, b.height, APARTMENT_CHIMNEY_HEIGHT);
  });
}
