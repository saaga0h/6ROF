// The landing marker (easy) is a headlight: a spotlight on the sleigh's nose
// aimed at where a present fired now would land, gold for a new delivery, grey
// for a miss. It really lights what it falls on (a pool on the roof, street or
// wall), and a faint cone shows it through the mist, brightest at the lamp.
// The home it would deliver to glows as well (buildings.ts).
import * as THREE from 'three';
import { PRESENT_RADIUS } from '../sim/config';
import type { Sleigh } from '../sim/flight';
import type { Landing } from '../sim/presents';

const MARKER_DELIVERS = 0xf2c14e; // gold, like the aim ring
const MARKER_MISS = 0xc8ccd8; // light grey
const POOL_RADIUS = 6; // m: the pool of light on the spot, from any distance
const LAMP_RADIUS = 0.4; // m: the cone at the lamp: not a point
const NOSE = 1.6; // m ahead of the sleigh's middle: where the lamp sits
const LIGHT = 2.4; // how brightly it lights the pool (no fading with distance)
const CONE_GLOW = 0.2; // how much light the cone adds at the lamp, fading out toward the spot

export interface MarkerView {
  object: THREE.Object3D; // at the spot on the surface
  draw(marker: Landing | undefined, sleigh: Sleigh): void; // none: hidden
  shown(): Landing | undefined;
}

export function createMarker(): MarkerView {
  // The light stays in the scene even with no marker (dark then): adding and
  // removing a light would recompile every material's shader.
  const light = new THREE.SpotLight(MARKER_MISS, 0, 0, Math.PI / 4, 0.6, 0);
  const coneMaterial = new THREE.MeshBasicMaterial({
    color: MARKER_MISS, vertexColors: true, transparent: true, opacity: CONE_GLOW,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false, // one side: the back would add its light twice
  });
  // 1 m long from the spot (y 0) to the lamp (y 1): turned and stretched to reach the lamp.
  const geo = new THREE.CylinderGeometry(LAMP_RADIUS, POOL_RADIUS, 1, 16, 8, true).translate(0, 0.5, 0);
  const cone = new THREE.Mesh(fadingToSpot(geo), coneMaterial);
  const g = new THREE.Group();
  g.add(light, light.target, cone); // the target at the spot itself
  let shown: Landing | undefined;

  return {
    object: g,
    draw(marker, sleigh) {
      shown = marker;
      cone.visible = marker !== undefined;
      light.intensity = marker ? LIGHT : 0;
      if (!marker) return;
      const n = new THREE.Vector3(marker.normal.x, marker.normal.y, marker.normal.z);
      // On the surface under the resting present.
      g.position.set(marker.x, marker.y, marker.z).addScaledVector(n, -PRESENT_RADIUS);
      const lamp = nose(sleigh).sub(g.position); // from the spot
      const length = lamp.length();
      light.position.copy(lamp);
      light.angle = Math.atan(POOL_RADIUS / length);
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), lamp.divideScalar(length));
      cone.scale.set(1, length, 1);
      const colour = marker.delivers ? MARKER_DELIVERS : MARKER_MISS;
      light.color.setHex(colour);
      coneMaterial.color.setHex(colour);
    },
    shown: () => shown,
  };
}

// The sleigh's nose, where the lamp sits.
function nose(s: Sleigh): THREE.Vector3 {
  const ahead = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(s.pitch, s.heading, 0, 'YXZ'));
  return new THREE.Vector3(s.x, s.y, s.z).addScaledVector(ahead, NOSE);
}

// Vertex colours from white at the lamp (y 1) to black at the spot (y 0),
// faster than evenly: added light, so it fades out toward the spot.
function fadingToSpot(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const colours = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) colours.fill(pos.getY(i) ** 2, i * 3, i * 3 + 3);
  geo.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return geo;
}
