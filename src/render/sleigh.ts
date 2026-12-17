// The sleigh as drawn: body, runners, the sack of presents and the exhaust
// flame out of the back, leaning into turns and slides (looks only, not part
// of the sim). The flame shows the engine heat (flame.ts).
import * as THREE from 'three';
import { boosting } from '../sim/engine';
import type { Controls, Sleigh } from '../sim/flight';
import { flameFor, type Flame } from './flame';

export interface SleighView {
  object: THREE.Object3D;
  draw(sleigh: Sleigh, controls: Controls, dt: number): void;
  flame(): Flame; // the exhaust flame drawn (size 0 = none)
}

export function createSleigh(): SleighView {
  const g = makeSleigh();
  const exhaust = g.userData.flame as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  let flame = flameFor(1, false, 0);
  let time = 0;
  let bank = 0;
  let lastHeading = 0;

  return {
    object: g,
    draw(sleigh, controls, dt) {
      // Lean into turns and slides.
      let turned = sleigh.heading - lastHeading;
      turned -= Math.PI * 2 * Math.round(turned / (Math.PI * 2));
      lastHeading = sleigh.heading;
      const slide = Number(controls.slideLeft) - Number(controls.slideRight);
      const turnRate = dt > 0 ? turned / dt : 0;
      const targetBank = sleigh.crashed ? 1.2 : Math.max(-0.7, Math.min(0.7, turnRate * 0.4 + slide * 0.3));
      bank += (targetBank - bank) * (1 - Math.exp(-dt / 0.15)); // eases in, crash roll too
      g.position.set(sleigh.x, sleigh.y, sleigh.z);
      g.rotation.set(sleigh.pitch, sleigh.heading, bank, 'YXZ');
      time += dt;
      flame = flameFor(sleigh.heat, boosting(controls.boost, sleigh.fuel), time);
      exhaust.visible = flame.size > 0;
      exhaust.scale.set(flame.size, flame.size, flame.size);
      exhaust.material.color.setRGB(flame.r, flame.g, flame.b, THREE.SRGBColorSpace); // as seen, not linear
    },
    flame: () => ({ ...flame }),
  };
}

function makeSleigh(): THREE.Group {
  const red = new THREE.MeshLambertMaterial({ color: 0xd8282e, flatShading: true });
  const gold = new THREE.MeshLambertMaterial({ color: 0xf2c14e, flatShading: true });
  const sack = new THREE.MeshLambertMaterial({ color: 0x8a5a2b, flatShading: true });
  const g = new THREE.Group();
  const part = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    g.add(mesh);
    return mesh;
  };
  part(new THREE.BoxGeometry(1.6, 0.7, 2.4), red, 0, 0, 0); // body
  part(new THREE.BoxGeometry(1.6, 0.9, 0.3), red, 0, 0.4, -1.2).rotation.x = -0.4; // front
  part(new THREE.BoxGeometry(0.15, 0.15, 3.2), gold, -0.7, -0.55, -0.1); // runners
  part(new THREE.BoxGeometry(0.15, 0.15, 3.2), gold, 0.7, -0.55, -0.1);
  part(new THREE.IcosahedronGeometry(0.75, 0), sack, 0, 0.7, 0.6); // presents sack
  // The exhaust flame out of the back: a cone, its tip pointing backwards
  // (+z), scaled and coloured by draw(). Unlit: it glows.
  const cone = new THREE.ConeGeometry(0.35, 1.6, 8).translate(0, 0.8, 0).rotateX(Math.PI / 2);
  g.userData.flame = part(cone, new THREE.MeshBasicMaterial({ color: 0xff8c26, fog: false }), 0, 0, 1.25); // glows through the mist
  g.rotation.order = 'YXZ';
  return g;
}
