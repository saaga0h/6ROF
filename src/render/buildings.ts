// The city as drawn: buildings (one instanced box mesh; delivered homes in a
// second one that glows), their outlines, chimneys and pointed roofs, for the
// blocks around the sleigh. Rebuilt when the sleigh enters another block or a
// home gets its present. On easy, the home in sight gets a pulsing gold
// highlight: gold light added over its own box.
import * as THREE from 'three';
import type { City } from '../sim/city';
import { VIEW_CELLS, cityBoxes, type DrawBox, type DrawRoof } from './cityBoxes';
import { glowAt } from './homeInSight';

const BLOCKS = (2 * VIEW_CELLS + 1) ** 2;
const MAX_BUILDINGS = BLOCKS * 16; // up to 3×3 lots per block; old towns reach ~12
const MAX_CHIMNEYS = BLOCKS * 16; // up to 4 apartments × 4 chimneys
const MAX_ROOFS = BLOCKS * 16; // one per townhouse
const HOME_IN_SIGHT = 0xf2c14e; // gold, like the aim ring; its glow pulses (homeInSight.ts)

export interface BuildingsView {
  object: THREE.Object3D;
  // Around block (cx, cz), delivered homes lit, coaled ones sooty. Returns the chimneys drawn.
  rebuild(cx: number, cz: number, delivered: readonly string[], coaled?: readonly string[]): readonly DrawBox[];
  // The home in sight (a homeKey; none: nothing glows); dt moves its pulse on.
  showHome(home: string | undefined, dt: number): void;
  counts(): { buildings: number; lit: number; chimneys: number; roofs: number };
  homeInSight(): { home: string; glow: number } | null; // drawn glowing at the last showHome
}

export function createBuildings(city: City): BuildingsView {
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const buildings = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial(), MAX_BUILDINGS);
  // Delivered homes glow by themselves (emissive), so they read as lit even in the dark.
  const litBuildings = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial({ emissive: 0x9a6418 }), MAX_BUILDINGS);
  const outlineGeo = new THREE.BufferGeometry();
  const outlines = new THREE.LineSegments(outlineGeo, new THREE.LineBasicMaterial({ color: 0x9fb0ff }));
  const chimneys = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial(), MAX_CHIMNEYS);
  // Pointed roofs: one unit prism (ridge along x, 1 high), stretched per house.
  const prism = makeRoofPrism();
  const roofs = new THREE.InstancedMesh(prism, new THREE.MeshLambertMaterial({ flatShading: true }), MAX_ROOFS);
  // The home in sight: gold light added over the home's own box, so it keeps
  // its colour (pulled toward the camera so it wins over the faces it lies on).
  const homeGlow = new THREE.Mesh(box, new THREE.MeshBasicMaterial({
    color: HOME_IN_SIGHT, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
  }));
  homeGlow.matrixAutoUpdate = false;
  homeGlow.visible = false;
  const object = new THREE.Group().add(buildings, litBuildings, outlines, chimneys, roofs, homeGlow);
  const boxEdges = new THREE.EdgesGeometry(box).getAttribute('position') as THREE.BufferAttribute;
  const roofEdges = new THREE.EdgesGeometry(prism).getAttribute('position') as THREE.BufferAttribute;
  const m = new THREE.Matrix4();
  const v = new THREE.Vector3();
  const turn = new THREE.Matrix4();
  const shift = new THREE.Matrix4();
  let drawnBuildings: DrawBox[] = [];
  let glowing: { home: string; time: number } | null = null; // the home in sight, and how long it has been

  // Box or roof matrix (in m): stretch the unit shape, put it where it sits in
  // the building's own frame, then turn that frame about the building centre.
  function matrixOf(b: DrawBox | DrawRoof, quarterTurn: boolean) {
    const w = b.maxX - b.minX;
    const d = b.maxZ - b.minZ;
    const px = b.pivotX ?? 0;
    const pz = b.pivotZ ?? 0;
    if (quarterTurn) m.makeRotationY(Math.PI / 2).scale(v.set(d, b.top - b.bottom, w)); // ridge along z
    else m.makeScale(w, b.top - b.bottom, d);
    m.setPosition(b.minX + w / 2 - px, b.bottom, b.minZ + d / 2 - pz);
    turn.makeRotationY(b.angle ?? 0);
    shift.makeTranslation(px, 0, pz);
    return m.premultiply(turn).premultiply(shift);
  }

  function rebuild(cx: number, cz: number, delivered: readonly string[], coaled: readonly string[] = []) {
    const lines: number[] = [];
    const colour = new THREE.Color();
    const place = <T extends DrawBox | DrawRoof>(mesh: THREE.InstancedMesh, all: T[], edges: THREE.BufferAttribute, quarterTurn: (b: T) => boolean) => {
      const list = all.slice(0, mesh.instanceMatrix.count);
      list.forEach((b, i) => {
        matrixOf(b, quarterTurn(b));
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, colour.setHex(b.colour));
        for (let k = 0; k < edges.count; k++) {
          v.fromBufferAttribute(edges, k).applyMatrix4(m);
          lines.push(v.x, v.y, v.z);
        }
      });
      mesh.count = list.length;
      mesh.instanceMatrix.needsUpdate = true;
      // three.js decides whether to draw the whole batch from its bounding
      // sphere, computed once and cached: after moving the boxes it must be
      // recomputed, or the city is skipped once you fly away from the start.
      mesh.computeBoundingSphere();
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };
    const drawn = cityBoxes(city, cx, cz, VIEW_CELLS, new Set(delivered), new Set(coaled));
    drawnBuildings = drawn.buildings;
    if (glowing) placeGlow(glowing.home); // the city moved under it
    place(buildings, drawn.buildings.filter((b) => !b.lit), boxEdges, () => false);
    place(litBuildings, drawn.buildings.filter((b) => b.lit), boxEdges, () => false);
    place(chimneys, drawn.chimneys, boxEdges, () => false);
    place(roofs, drawn.roofs, roofEdges, (r) => !r.ridgeAlongX);
    outlineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    outlineGeo.computeBoundingSphere();
    return drawn.chimneys;
  }

  // Over the home's box, if it is drawn; false if not.
  function placeGlow(home: string): boolean {
    const b = drawnBuildings.find((d) => d.home === home);
    if (b) homeGlow.matrix.copy(matrixOf(b, false));
    return b !== undefined;
  }

  function showHome(home: string | undefined, dt: number) {
    if (home !== glowing?.home) glowing = home !== undefined && placeGlow(home) ? { home, time: 0 } : null;
    else if (glowing) glowing.time += dt;
    homeGlow.visible = glowing !== null;
    if (glowing) homeGlow.material.opacity = glowAt(glowing.time);
  }

  return {
    object,
    rebuild,
    showHome,
    counts: () => ({ buildings: buildings.count + litBuildings.count, lit: litBuildings.count, chimneys: chimneys.count, roofs: roofs.count }),
    homeInSight: () => (glowing ? { home: glowing.home, glow: glowAt(glowing.time) } : null),
  };
}

// A unit pointed roof: 1 long (x, the ridge), 1 wide (z), 1 high, base at y 0.
// Two slopes and two gables; no underside (it sits on its walls).
function makeRoofPrism(): THREE.BufferGeometry {
  const [l, r, f, b] = [-0.5, 0.5, -0.5, 0.5];
  const p = (x: number, y: number, z: number) => [x, y, z];
  const tris = [
    // slope facing −z
    p(l, 0, f), p(r, 1, 0), p(r, 0, f), p(l, 0, f), p(l, 1, 0), p(r, 1, 0),
    // slope facing +z
    p(l, 0, b), p(r, 0, b), p(r, 1, 0), p(l, 0, b), p(r, 1, 0), p(l, 1, 0),
    // gables
    p(l, 0, f), p(l, 0, b), p(l, 1, 0),
    p(r, 0, f), p(r, 1, 0), p(r, 0, b),
  ].flat();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris, 3));
  g.computeVertexNormals();
  return g;
}
