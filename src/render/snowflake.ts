// Snowflake look: a tiny pixel-art asterisk, magnified without smoothing so
// flakes near the camera stay crisp and blocky, distant ones shrink to dots.
import * as THREE from 'three';

const ART = [
  '...#...',
  '.#.#.#.',
  '..###..',
  '#######',
  '..###..',
  '.#.#.#.',
  '...#...',
];

export const FLAKE_SIZE = 0.45; // metres across: ~14 screen px at 5 m

export function snowflakePattern(): boolean[][] {
  return ART.map((row) => [...row].map((c) => c === '#'));
}

export function createSnowMaterial(): THREE.PointsMaterial {
  const pattern = snowflakePattern();
  const size = pattern.length;
  const data = new Uint8Array(size * size * 4);
  pattern.forEach((row, y) =>
    row.forEach((on, x) => {
      // Texture rows run bottom-up; flip so the art reads the right way round.
      const i = ((size - 1 - y) * size + x) * 4;
      data.set(on ? [238, 242, 255, 255] : [0, 0, 0, 0], i);
    }),
  );
  const map = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  map.magFilter = THREE.NearestFilter;
  map.minFilter = THREE.NearestFilter;
  map.needsUpdate = true;
  return new THREE.PointsMaterial({
    map,
    size: FLAKE_SIZE,
    sizeAttenuation: true,
    alphaTest: 0.5, // the gaps between the arms are see-through
    transparent: false,
  });
}
