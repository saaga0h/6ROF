// The landing marker (easy) is a skylight: a spotlight high in the sky shining
// straight down where a present fired now would land, gold for a new delivery,
// grey for a miss. It really lights what it falls on (a pool on the roof,
// street or wall, and the sleigh flying through it), and a faint cone shows
// its path down through the mist. In level flight the sleigh sits right in
// front of the spot; the cone's upper part shows above it. Wide, faint and
// steady: not the canister's narrow, pulsing orange column.
import * as THREE from 'three';
import { PRESENT_RADIUS } from '../sim/config';
import type { Landing } from '../sim/presents';

const MARKER_DELIVERS = 0xf2c14e; // gold, like the aim ring
const MARKER_MISS = 0xc8ccd8; // light grey
const SKY = 110; // m: where the light comes from, above the 80 m ceiling
const POOL_RADIUS = 6; // m: the pool of light on the spot, at any height
const SOURCE_RADIUS = 1.5; // m: the cone's top: a lamp, not a point
const LIGHT = 0.8; // how brightly it lights the pool (no fading with distance)
const CONE_GLOW = 0.2; // how much light the cone adds at its foot, fading out upward

export interface MarkerView {
  object: THREE.Object3D; // at the spot on the surface
  draw(marker: Landing | undefined): void; // none: hidden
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
  // 1 m tall, narrowing to the lamp at the top: scaled to the height of the sky above the spot.
  const cone = new THREE.Mesh(fadingUp(new THREE.CylinderGeometry(SOURCE_RADIUS, POOL_RADIUS, 1, 16, 8, true).translate(0, 0.5, 0)), coneMaterial);
  const g = new THREE.Group();
  g.add(light, light.target, cone); // the target at the spot itself
  let shown: Landing | undefined;

  return {
    object: g,
    draw(marker) {
      shown = marker;
      cone.visible = marker !== undefined;
      light.intensity = marker ? LIGHT : 0;
      if (!marker) return;
      const n = new THREE.Vector3(marker.normal.x, marker.normal.y, marker.normal.z);
      // On the surface under the resting present.
      g.position.set(marker.x, marker.y, marker.z).addScaledVector(n, -PRESENT_RADIUS);
      const height = SKY - g.position.y;
      light.position.set(0, height, 0); // straight above
      light.angle = Math.atan(POOL_RADIUS / height);
      cone.scale.set(1, height, 1);
      const colour = marker.delivers ? MARKER_DELIVERS : MARKER_MISS;
      light.color.setHex(colour);
      coneMaterial.color.setHex(colour);
    },
    shown: () => shown,
  };
}

// Vertex colours from white at the foot (y 0) to black at the top (y 1),
// faster than evenly: added light, so it fades out upward, mostly in the
// lower part.
function fadingUp(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const colours = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) colours.fill((1 - pos.getY(i)) ** 2, i * 3, i * 3 + 3);
  geo.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return geo;
}
