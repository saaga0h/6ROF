// What the view draws for the city around block (cx, cz): one box per
// building (ground to roof), one per chimney (roof to its top) and one roof
// prism per pointed roof, exactly as the sim generated them (turned buildings
// turn about their centre), with a colour from each building kind's family;
// homes that got a present glow instead.
import type { BuildingKind, City } from '../sim/city';
import { homeKey } from '../sim/presents';

export interface DrawBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  bottom: number;
  top: number;
  kind?: BuildingKind;
  colour: number;
  lit?: boolean; // a delivered home: drawn in DELIVERED_COLOUR
  coaled?: boolean; // a home Karjupukki coaled: drawn in COALED_COLOUR, until reclaimed
  home?: string; // a building's homeKey (not chimneys)
  angle?: number; // turned about (pivotX, pivotZ)
  pivotX?: number;
  pivotZ?: number;
}

export interface DrawRoof {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  bottom: number;
  top: number;
  ridgeAlongX: boolean;
  angle: number;
  pivotX: number;
  pivotZ: number;
  colour: number;
}

// Separate colour families, so the kinds read apart at a glance.
const FAMILY: Record<BuildingKind, number[]> = {
  house: [0x7a5a4a, 0x6e5040, 0x856a52], // warm brick and timber
  apartment: [0x3b3f6b, 0x4a3f6b, 0x52506e], // blue-grey and plum
  office: [0x2f4d6b, 0x384a5c, 0x2a5570], // cool glassy blue
  townhouse: [0x8a7a5c, 0x7d6a4e, 0x6f7566, 0x86705e], // old-town plaster: ochre, sand, sage, rose
};
export const CHIMNEY_COLOUR = 0x8a3b2e; // brick
export const ROOF_COLOURS = [0x4a3236, 0x3e3a44, 0x553a30]; // dark tile and slate
export const DELIVERED_COLOUR = 0xffc35a; // warm window glow: this home got its present
export const COALED_COLOUR = 0x2c2a30; // soot: Karjupukki coaled it
export const VIEW_CELLS = 5; // the view draws blocks this many cells around the sleigh

export function cityBoxes(
  city: City, cx: number, cz: number, radius: number, delivered: ReadonlySet<string> = new Set(), coaled: ReadonlySet<string> = new Set(),
): { buildings: DrawBox[]; chimneys: DrawBox[]; roofs: DrawRoof[] } {
  const buildings: DrawBox[] = [];
  const chimneys: DrawBox[] = [];
  const roofs: DrawRoof[] = [];
  for (let dz = -radius; dz <= radius; dz++) {
    for (let dx = -radius; dx <= radius; dx++) {
      for (const b of city.buildingsInCell(cx + dx, cz + dz)) {
        const kind = b.kind ?? 'office';
        const family = FAMILY[kind];
        const base = b.base ?? 0;
        // Everything of a building turns with it, about its centre.
        const turn = { angle: b.angle ?? 0, pivotX: (b.minX + b.maxX) / 2, pivotZ: (b.minZ + b.maxZ) / 2 };
        buildings.push({
          minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, bottom: base, top: base + b.height,
          ...(delivered.has(homeKey(b)) ? { lit: true, colour: DELIVERED_COLOUR }
            : coaled.has(homeKey(b)) ? { coaled: true, colour: COALED_COLOUR }
            : { colour: family[Math.floor(b.shade * family.length) % family.length]! }),
          kind, home: homeKey(b), ...turn,
        });
        for (const c of b.chimneys ?? []) {
          chimneys.push({ minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ, bottom: c.base, top: c.top, colour: CHIMNEY_COLOUR, ...turn });
        }
        if (b.roof) {
          roofs.push({
            minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, bottom: base + b.height, top: base + b.height + b.roof.rise,
            ridgeAlongX: b.roof.ridgeAlongX, colour: ROOF_COLOURS[Math.floor(b.shade * 7) % ROOF_COLOURS.length]!, ...turn,
          });
        }
      }
    }
  }
  return { buildings, chimneys, roofs };
}
