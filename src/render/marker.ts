// The landing marker (easy): a cross lying on the surface where a present
// fired now would land, gold for a new delivery, grey for a miss, with a dark
// rim so it reads on light streets and dark rooftops alike. Its arms follow
// the city grid (on a rooftop or street, along x and z).
import * as THREE from 'three';
import { PRESENT_RADIUS } from '../sim/config';
import type { Landing } from '../sim/presents';

const MARKER_DELIVERS = 0xf2c14e; // gold, like the aim ring
const MARKER_MISS = 0xc8ccd8; // light grey, on a dark rim

export interface MarkerView {
  object: THREE.Object3D;
  draw(marker: Landing | undefined): void; // none: hidden
  shown(): Landing | undefined;
}

export function createMarker(): MarkerView {
  const cross = new THREE.Group();
  const fill = new THREE.MeshBasicMaterial({ color: MARKER_MISS, side: THREE.DoubleSide, fog: false });
  const rim = new THREE.MeshBasicMaterial({ color: 0x0b1026, side: THREE.DoubleSide, fog: false });
  for (const turn of [0, Math.PI / 2]) {
    cross.add(
      new THREE.Mesh(new THREE.PlaneGeometry(6, 1.4).rotateZ(turn), rim),
      new THREE.Mesh(new THREE.PlaneGeometry(5.4, 0.8).rotateZ(turn).translate(0, 0, 0.02), fill),
    );
  }
  cross.visible = false;
  let shown: Landing | undefined;

  return {
    object: cross,
    draw(marker) {
      shown = marker;
      cross.visible = marker !== undefined;
      if (!marker) return;
      const n = new THREE.Vector3(marker.normal.x, marker.normal.y, marker.normal.z);
      // On the surface under the resting present, lifted a hair so it doesn't flicker.
      cross.position.set(marker.x, marker.y, marker.z).addScaledVector(n, 0.05 - PRESENT_RADIUS);
      cross.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n); // the cross faces +z
      fill.color.setHex(marker.delivers ? MARKER_DELIVERS : MARKER_MISS);
    },
    shown: () => shown,
  };
}
