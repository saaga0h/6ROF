// The ground as drawn: faceted terrain over the hills and street centre lines
// draped over it, for the blocks around the sleigh. Rebuilt when the sleigh
// enters another block.
import * as THREE from 'three';
import { alleysOf, cellOf, districtOf, type City } from '../sim/city';
import { CELL, SUPERBLOCK } from '../sim/config';
import { VIEW_CELLS } from './cityBoxes';

const STEP = 8; // m: terrain facets and street line pieces
const LIFT = 0.15; // m: street lines just above the ground, so they don't flicker

export interface GroundView {
  object: THREE.Object3D;
  rebuild(cx: number, cz: number): void; // around block (cx, cz)
}

export function createGround(city: City): GroundView {
  const hills = city.ground ?? (() => 0);
  const span = CELL * (2 * VIEW_CELLS + 1);
  const segments = Math.round(span / STEP);
  const terrain = new THREE.Mesh(
    new THREE.PlaneGeometry(span, span, segments, segments).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: 0xc8d2e8, flatShading: true }),
  );
  const lineGeo = new THREE.BufferGeometry();
  const streetLines = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0x7a86b0 }));
  const object = new THREE.Group().add(terrain, streetLines);

  function rebuild(cx: number, cz: number) {
    const centreX = (cx + 0.5) * CELL;
    const centreZ = (cz + 0.5) * CELL;
    const pos = terrain.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) pos.setY(i, hills(pos.getX(i) + centreX, pos.getZ(i) + centreZ));
    pos.needsUpdate = true;
    terrain.geometry.computeVertexNormals();
    terrain.geometry.computeBoundingSphere();
    terrain.position.set(centreX, 0, centreZ);
    // Street centre lines, draped over the hills. Old towns have no grid
    // streets inside them, only their avenues (superblock edges) and alleys.
    const pts: number[] = [];
    const superblock = CELL * SUPERBLOCK;
    const inOldTown = (x: number, z: number) => districtOf(city.seed, cellOf(x), cellOf(z)) === 'oldtown';
    const drape = (x0: number, z0: number, x1: number, z1: number) =>
      pts.push(x0, hills(x0, z0) + LIFT, z0, x1, hills(x1, z1) + LIFT, z1);
    for (let k = -VIEW_CELLS; k <= VIEW_CELLS + 1; k++) {
      const lx = (cx + k) * CELL;
      const lz = (cz + k) * CELL;
      const avenueX = (cx + k) % SUPERBLOCK === 0;
      const avenueZ = (cz + k) % SUPERBLOCK === 0;
      for (let t = -span / 2; t < span / 2; t += STEP) {
        if (avenueX || !inOldTown(lx, centreZ + t + STEP / 2)) drape(lx, centreZ + t, lx, centreZ + t + STEP);
        if (avenueZ || !inOldTown(centreX + t + STEP / 2, lz)) drape(centreX + t, lz, centreX + t + STEP, lz);
      }
    }
    // Alleys of the old towns in view, in STEP pieces so they follow the hills.
    const [sx0, sx1] = [Math.floor((centreX - span / 2) / superblock), Math.floor((centreX + span / 2) / superblock)];
    const [sz0, sz1] = [Math.floor((centreZ - span / 2) / superblock), Math.floor((centreZ + span / 2) / superblock)];
    for (let sz = sz0; sz <= sz1; sz++) for (let sx = sx0; sx <= sx1; sx++) {
      for (const { from, to } of alleysOf(city.seed, sx, sz)) {
        const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / STEP));
        for (let i = 0; i < steps; i++) {
          const [a, c] = [i / steps, (i + 1) / steps];
          drape(from[0] + (to[0] - from[0]) * a, from[1] + (to[1] - from[1]) * a, from[0] + (to[0] - from[0]) * c, from[1] + (to[1] - from[1]) * c);
        }
      }
    }
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    lineGeo.computeBoundingSphere();
  }

  return { object, rebuild };
}
