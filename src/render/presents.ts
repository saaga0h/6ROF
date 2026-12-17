// Presents as drawn: wrapped boxes, a parachute once it opens (dome + 4
// strings), and a fading trail behind each falling present (looks only, kept
// here in the view, not in the sim).
import * as THREE from 'three';
import { CHUTE_DELAY, MAX_PRESENTS, PRESENT_RADIUS } from '../sim/config';
import type { Present } from '../sim/presents';
import { MIST_COLOUR } from './fog';

const PRESENT_COLOURS = [0xd8282e, 0x2e9e5b, 0xf2c14e, 0x3d6fd8, 0xb04fc8]; // wrapping paper
export const CHUTE_SIZE = 1.1; // parachute radius
export const CHUTE_HEIGHT = 1.8; // parachute dome above the present's centre
const TRAIL_POINTS = 24; // a trail keeps this many recent positions (~0.3 m apart)

export interface PresentsView {
  object: THREE.Object3D;
  draw(presents: readonly Present[]): void;
  count(): number; // presents drawn
}

export function createPresents(): PresentsView {
  const boxes = new THREE.InstancedMesh(
    new THREE.BoxGeometry(2 * PRESENT_RADIUS, 2 * PRESENT_RADIUS, 2 * PRESENT_RADIUS),
    new THREE.MeshLambertMaterial({ flatShading: true }),
    MAX_PRESENTS,
  );
  const chutes = new THREE.InstancedMesh(
    new THREE.SphereGeometry(CHUTE_SIZE, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: 0xf4efe6, side: THREE.DoubleSide, flatShading: true }),
    MAX_PRESENTS,
  );
  const lineGeo = new THREE.BufferGeometry();
  const lines = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ vertexColors: true, fog: false })); // a magic trail: shines through the mist
  for (const mesh of [boxes, chutes, lines]) mesh.frustumCulled = false; // few, and they move
  boxes.count = chutes.count = 0;
  const trails = new Map<number, THREE.Vector3[]>(); // present id -> recent positions, newest last
  const m = new THREE.Matrix4();

  function draw(presents: readonly Present[]) {
    const colour = new THREE.Color();
    const points: number[] = [];
    const pointColours: number[] = [];
    const line = (a: THREE.Vector3, b: THREE.Vector3, ca: THREE.Color, cb: THREE.Color) => {
      points.push(a.x, a.y, a.z, b.x, b.y, b.z);
      pointColours.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b);
    };
    let chuteCount = 0;
    presents.forEach((p, i) => {
      m.makeRotationY(p.id * 0.7).setPosition(p.x, p.y, p.z); // each one turned a little differently
      boxes.setMatrixAt(i, m);
      boxes.setColorAt(i, colour.setHex(PRESENT_COLOURS[p.id % PRESENT_COLOURS.length]!));
      if (!p.landed && p.age >= CHUTE_DELAY) {
        const top = new THREE.Vector3(p.x, p.y + CHUTE_HEIGHT, p.z);
        m.makeTranslation(top.x, top.y, top.z);
        chutes.setMatrixAt(chuteCount++, m);
        const knot = new THREE.Vector3(p.x, p.y + PRESENT_RADIUS, p.z);
        const white = new THREE.Color(0xf4efe6);
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          line(knot, top.clone().add(new THREE.Vector3(dx * CHUTE_SIZE, 0, dz * CHUTE_SIZE)), white, white);
        }
      }
      // Trail: remember where it has been while it falls.
      const trail = trails.get(p.id) ?? [];
      const last = trail[trail.length - 1];
      if (!p.landed && (!last || last.distanceTo(new THREE.Vector3(p.x, p.y, p.z)) > 0.3)) trail.push(new THREE.Vector3(p.x, p.y, p.z));
      trails.set(p.id, trail);
    });
    boxes.count = presents.length;
    chutes.count = chuteCount;
    boxes.instanceMatrix.needsUpdate = chutes.instanceMatrix.needsUpdate = true;
    if (boxes.instanceColor) boxes.instanceColor.needsUpdate = true;

    // Trails of landed or vanished presents shrink away from the tail; all keep TRAIL_POINTS at most.
    const falling = new Set(presents.filter((p) => !p.landed).map((p) => p.id));
    const head = new THREE.Color(0xfff2b0); // bright at the present, fading into the mist
    const tail = new THREE.Color(MIST_COLOUR);
    for (const [id, trail] of trails) {
      if (!falling.has(id) || trail.length > TRAIL_POINTS) trail.shift();
      if (trail.length === 0) { trails.delete(id); continue; }
      for (let k = 1; k < trail.length; k++) {
        const fadeA = tail.clone().lerp(head, (k - 1) / TRAIL_POINTS);
        const fadeB = tail.clone().lerp(head, k / TRAIL_POINTS);
        line(trail[k - 1]!, trail[k]!, fadeA, fadeB);
      }
    }
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    lineGeo.setAttribute('color', new THREE.Float32BufferAttribute(pointColours, 3));
  }

  return { object: new THREE.Group().add(boxes, chutes, lines), draw, count: () => boxes.count };
}
