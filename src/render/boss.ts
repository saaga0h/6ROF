// Karjupukki as drawn: a dark red sleigh with a red lantern, pulled by four huge
// boars in two pairs, flat-shaded boxes like everything else, in a soft red
// lantern glow that shows past your own sleigh (he's often right ahead and
// below it); and his lumps of
// coal, dark with a glowing ember so they can be seen coming. On easy he
// glows gold (pulsing like the home in sight) when a present fired now would
// reach him.
import * as THREE from 'three';
import type { Boss } from '../sim/boss';
import { glowAt } from './homeInSight';

const MAX_COAL = 8; // lumps drawn at once (he throws one every 2 s, each flies ≤ 4 s)
const BOAR = 0xb07058;
const TUSK = 0xf2ead8;
const SLEIGH = 0x6a1e28;
const TRIM = 0xe0483a;
const LANTERN = 0xff5a3a;
const SIZE = 1.6; // huge boars: he reads from afar
const GOLD = 0xf2c14e;

export interface BossView {
  object: THREE.Object3D;
  draw(boss: Boss | null, inSight: boolean, dt: number): void; // none, or not here yet: hidden
  shown(): { x: number; y: number; z: number; inSight: boolean } | null;
  coal(): number; // lumps of coal drawn
}

const box = (w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0, emissive = 0x000000) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color, emissive, flatShading: true }));
  m.position.set(x, y, z);
  return m;
};

// One boar, facing −z: body, head, snout, tusks, four legs.
function boar(x: number, z: number): THREE.Group {
  const g = new THREE.Group();
  g.add(
    box(1.6, 1.4, 3, BOAR, 0, 0, 0, 0x2a1008),
    box(1.2, 1.1, 1, BOAR, 0, 0.2, -1.9),
    box(0.7, 0.5, 0.5, 0x9a6a5a, 0, 0, -2.6),
    box(0.15, 0.5, 0.15, TUSK, -0.35, 0.1, -2.5),
    box(0.15, 0.5, 0.15, TUSK, 0.35, 0.1, -2.5),
  );
  for (const [lx, lz] of [[-0.5, -1], [0.5, -1], [-0.5, 1], [0.5, 1]] as const) g.add(box(0.35, 1, 0.35, 0x5a3a2e, lx, -1.1, lz));
  g.position.set(x, 0, z);
  return g;
}

export function createBoss(): BossView {
  const rig = new THREE.Group();
  // The sleigh at the centre (where the sim has him), the boars ahead of it.
  rig.add(
    box(3, 1.2, 5, SLEIGH, 0, -0.4, 0, 0x200508),
    box(3.2, 0.3, 5.2, TRIM, 0, -1.1, 0),
    box(3, 1.6, 1, SLEIGH, 0, 0.6, 2.2), // the high back
    box(0.5, 0.5, 0.5, 0xffd08a, 1.4, 1.2, -2.2, 0xff5020), // the lantern
    boar(-1.2, -6), boar(1.2, -6), boar(-1.2, -10), boar(1.2, -10),
  );
  const glowMaterial = new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const glow = new THREE.Mesh(new THREE.BoxGeometry(4, 3, 14).translate(0, 0, -4), glowMaterial);
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(6, 12, 8).translate(0, 0, -4),
    new THREE.MeshBasicMaterial({ color: LANTERN, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  );
  rig.add(glow, halo);
  rig.scale.setScalar(SIZE);
  rig.visible = false;

  const coalMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.6, 0.6, 0.6),
    new THREE.MeshLambertMaterial({ color: 0x1a1a1a, emissive: 0xff4a10, emissiveIntensity: 0.6, flatShading: true }),
    MAX_COAL,
  );
  coalMesh.count = 0;
  coalMesh.frustumCulled = false;

  const object = new THREE.Group();
  object.add(rig, coalMesh);

  let shown: ReturnType<BossView['shown']> = null;
  let lumps = 0;
  let glowTime = 0;
  const m = new THREE.Matrix4();

  return {
    object,
    draw(boss, inSight, dt) {
      const here = boss !== null && boss.arrivesIn <= 0;
      rig.visible = here;
      shown = here ? { x: boss.x, y: boss.y, z: boss.z, inSight } : null;
      if (here) {
        rig.rotation.y = boss.facing; // the way he moves (his course, weaving): his solid body turns the same
        rig.position.set(boss.x, boss.y, boss.z);
        glowTime = inSight ? glowTime + dt : 0;
        glowMaterial.opacity = inSight ? glowAt(glowTime) : 0;
      }

      const coal = here ? boss.coal.slice(-MAX_COAL) : [];
      coal.forEach((c, i) => coalMesh.setMatrixAt(i, m.makeTranslation(c.x, c.y, c.z)));
      coalMesh.count = lumps = coal.length;
      coalMesh.instanceMatrix.needsUpdate = true;
    },
    shown: () => shown && { ...shown },
    coal: () => lumps,
  };
}
