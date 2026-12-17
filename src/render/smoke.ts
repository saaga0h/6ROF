// Chimney smoke, on every level: puffs rise from the chimneys near the sleigh
// and drift with the air, so in calm air plumes stand straight and in the wind
// they lean. The only wind indicator besides the snow (no HUD).
import * as THREE from 'three';
import type { Air } from '../sim/wind';
import type { DrawBox } from './cityBoxes';

const SMOKE_RANGE = 120; // chimneys smoke within this distance of the sleigh
const MAX_PLUMES = 48; // the nearest ones
const SMOKE_PUFFS = 6; // per plume
const SMOKE_LIFE = 4; // seconds a puff lives
const SMOKE_RISE = 1.5; // m/s: calm air, a plume ~6 m tall

export interface SmokeView {
  object: THREE.Object3D;
  setChimneys(chimneys: readonly DrawBox[]): void; // the chimneys drawn now
  draw(at: { x: number; z: number }, air: Air, dt: number): void;
  plumes(): number; // plumes drawn
}

export function createSmoke(): SmokeView {
  const smoke = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
    new THREE.MeshBasicMaterial({ color: 0x9aa0b4, transparent: true, opacity: 0.4, depthWrite: false }),
    MAX_PLUMES * SMOKE_PUFFS,
  );
  smoke.frustumCulled = false; // the puffs move every frame; no stale bounding sphere
  smoke.count = 0;
  let sources: { x: number; y: number; z: number; phase: number }[] = []; // chimney tops in view
  let time = 0;
  let plumes = 0;
  const m = new THREE.Matrix4();

  return {
    object: smoke,
    setChimneys(chimneys) {
      sources = chimneys.map((c, i) => {
        // The chimney's centre, turned with its building (as three.js turns about y).
        const [px, pz, a] = [c.pivotX ?? 0, c.pivotZ ?? 0, c.angle ?? 0];
        const [dx, dz] = [(c.minX + c.maxX) / 2 - px, (c.minZ + c.maxZ) / 2 - pz];
        return { x: px + dx * Math.cos(a) + dz * Math.sin(a), y: c.top, z: pz - dx * Math.sin(a) + dz * Math.cos(a), phase: (i * 0.618) % 1 };
      });
    },
    draw(at, air, dt) {
      time += dt;
      const near = sources
        .map((c) => ({ c, d: Math.hypot(c.x - at.x, c.z - at.z) }))
        .filter((n) => n.d < SMOKE_RANGE)
        .sort((p, q) => p.d - q.d)
        .slice(0, MAX_PLUMES);
      let i = 0;
      for (const { c } of near) {
        for (let k = 0; k < SMOKE_PUFFS; k++) {
          const age = (((time / SMOKE_LIFE + c.phase + k / SMOKE_PUFFS) % 1) + 1) % 1 * SMOKE_LIFE;
          const size = 0.5 + 0.9 * Math.sin((Math.PI * age) / SMOKE_LIFE); // swells, then thins out
          m.makeScale(size, size, size).setPosition(c.x + air.x * age, c.y + 0.3 + SMOKE_RISE * age - size / 2, c.z + air.z * age);
          smoke.setMatrixAt(i++, m);
        }
      }
      smoke.count = i;
      smoke.instanceMatrix.needsUpdate = true;
      plumes = near.length;
    },
    plumes: () => plumes,
  };
}
