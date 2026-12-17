// A fuel canister as drawn: a red can under a parachute, and a light column
// from it up into the sky, glowing through the mist so it can be found from
// afar.
import * as THREE from 'three';
import type { Canister } from '../sim/canister';
import { CHUTE_HEIGHT, CHUTE_SIZE } from './presents';

const BEAM_HEIGHT = 160; // m above the canister

export interface CanisterView {
  object: THREE.Object3D;
  draw(canister: Canister | null, dt: number): void; // none: hidden
  shown(): { x: number; y: number; z: number; beam: number } | null; // and how far its light column reaches
}

export function createCanister(): CanisterView {
  const g = new THREE.Group();
  const can = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1, 10), new THREE.MeshLambertMaterial({ color: 0xd8282e, emissive: 0x401010, flatShading: true }));
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.25, 8), new THREE.MeshLambertMaterial({ color: 0xf2c14e, flatShading: true }));
  cap.position.y = 0.6;
  const chute = new THREE.Mesh(
    new THREE.SphereGeometry(CHUTE_SIZE * 1.3, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: 0xff9b4a, side: THREE.DoubleSide, flatShading: true }),
  );
  chute.position.y = CHUTE_HEIGHT + 0.4;
  const beamMaterial = new THREE.MeshBasicMaterial({ color: 0xffc46b, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, BEAM_HEIGHT, 8, 1, true).translate(0, BEAM_HEIGHT / 2, 0), beamMaterial);
  g.add(can, cap, chute, beam);
  g.visible = false;
  let shown: ReturnType<CanisterView['shown']> = null;
  let time = 0;

  return {
    object: g,
    draw(canister, dt) {
      g.visible = canister !== null;
      shown = canister && { ...canister, beam: BEAM_HEIGHT };
      if (canister) {
        g.position.set(canister.x, canister.y, canister.z);
        beamMaterial.opacity = 0.25 + 0.1 * Math.sin(time * 6); // a slow pulse
      }
      time += dt;
    },
    shown: () => shown && { ...shown },
  };
}
