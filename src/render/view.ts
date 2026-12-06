// Retro 3D view: flat-coloured boxes with outlines, ground mist, a starry sky,
// snowfall, a ground grid,
// rendered at low resolution and scaled up with chunky pixels.
// Reads the sim state, never changes it.
import * as THREE from 'three';
import type { City } from '../sim/city';
import { alleysOf, cellOf, districtOf } from '../sim/city';
import type { Controls, Sleigh } from '../sim/flight';
import { CELL, SUPERBLOCK } from '../sim/config';
import { followCamera, type CameraAim } from './camera';
import { cityBoxes, type DrawBox, type DrawRoof } from './cityBoxes';
import { MIST_COLOUR, installHeightFog } from './fog';
import { SKY_RADIUS, STAR_COUNT, createSky, createStars, updateSky } from './sky';
import { SNOW_COUNT, createSnow, stepSnow, type Flake } from './snow';
import { createSnowMaterial } from './snowflake';

export const RENDER_WIDTH = 384;
export const RENDER_HEIGHT = 216;
const VIEW_CELLS = 5; // draw blocks this many cells around the sleigh
const MAX_BUILDINGS = (2 * VIEW_CELLS + 1) ** 2 * 16; // up to 3×3 lots per block; old towns reach ~12
const MAX_CHIMNEYS = (2 * VIEW_CELLS + 1) ** 2 * 16; // up to 4 apartments × 4 chimneys
const MAX_ROOFS = (2 * VIEW_CELLS + 1) ** 2 * 16; // one per townhouse
const SKY = 0x0b1026;

export interface ViewStats {
  buildings: number;
  chimneys: number;
  nearestChimney: { x: number; z: number } | null; // to the sleigh, at the last render
  trianglesDrawn: number; // what the renderer really drew in the last frame
  roofs: number; // pointed roofs being drawn
}

export interface View {
  // dt: seconds since the last render, for smoothing (camera lag, banking).
  render(sleigh: Sleigh, controls: Controls, dt: number): void;
  stats(): ViewStats; // what is being drawn (for tests)
}

export interface ViewOptions {
  snow?: boolean; // default on; ?snow=0 turns it off (tests)
}

export function createView(canvas: HTMLCanvasElement, city: City, options: ViewOptions = {}): View {
  installHeightFog(); // before any material is drawn
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(RENDER_WIDTH, RENDER_HEIGHT, false);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(MIST_COLOUR, 60, 5 * CELL); // colour only: the mist rule lives in fog.ts
  scene.add(new THREE.HemisphereLight(0x9fb4ff, 0x202030, 1.6));
  const moon = new THREE.DirectionalLight(0xffffff, 1.4);
  moon.position.set(-1, 2, 1.5);
  scene.add(moon);

  const camera = new THREE.PerspectiveCamera(70, RENDER_WIDTH / RENDER_HEIGHT, 0.5, 6 * CELL);

  // Snowy ground + street grid that follows the sleigh one cell at a time.
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: 0xc8d2e8 }),
  );
  const grid = new THREE.GridHelper(CELL * 2 * VIEW_CELLS, 2 * VIEW_CELLS, 0x7a86b0, 0x7a86b0);
  grid.position.y = 0.05;
  scene.add(ground, grid);

  // Faceted terrain + street lines that follow the hills.
  const hills = city.ground ?? (() => 0);
  const terrainSpan = CELL * (2 * VIEW_CELLS + 1);
  const terrainSegs = Math.round(terrainSpan / 8);
  const terrain = new THREE.Mesh(
    new THREE.PlaneGeometry(terrainSpan, terrainSpan, terrainSegs, terrainSegs).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: 0xc8d2e8, flatShading: true }),
  );
  const streetLineGeo = new THREE.BufferGeometry();
  const streetLines = new THREE.LineSegments(streetLineGeo, new THREE.LineBasicMaterial({ color: 0x7a86b0 }));
  ground.visible = false;
  grid.visible = false;
  scene.add(terrain, streetLines);
  function rebuildTerrain(cx: number, cz: number) {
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
    const lift = 0.15;
    const span = CELL * SUPERBLOCK;
    const inOldTown = (x: number, z: number) => districtOf(city.seed, cellOf(x), cellOf(z)) === 'oldtown';
    const drape = (x0: number, z0: number, x1: number, z1: number) =>
      pts.push(x0, hills(x0, z0) + lift, z0, x1, hills(x1, z1) + lift, z1);
    for (let k = -VIEW_CELLS; k <= VIEW_CELLS + 1; k++) {
      const lx = (cx + k) * CELL;
      const lz = (cz + k) * CELL;
      const avenueX = (cx + k) % SUPERBLOCK === 0;
      const avenueZ = (cz + k) % SUPERBLOCK === 0;
      for (let t = -terrainSpan / 2; t < terrainSpan / 2; t += 8) {
        if (avenueX || !inOldTown(lx, centreZ + t + 4)) drape(lx, centreZ + t, lx, centreZ + t + 8);
        if (avenueZ || !inOldTown(centreX + t + 4, lz)) drape(centreX + t, lz, centreX + t + 8, lz);
      }
    }
    // Alleys of the old towns in view, in 8 m steps so they follow the hills.
    const [sx0, sx1] = [Math.floor((centreX - terrainSpan / 2) / span), Math.floor((centreX + terrainSpan / 2) / span)];
    const [sz0, sz1] = [Math.floor((centreZ - terrainSpan / 2) / span), Math.floor((centreZ + terrainSpan / 2) / span)];
    for (let sz = sz0; sz <= sz1; sz++) for (let sx = sx0; sx <= sx1; sx++) {
      for (const { from, to } of alleysOf(city.seed, sx, sz)) {
        const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 8));
        for (let i = 0; i < steps; i++) {
          const [a, c] = [i / steps, (i + 1) / steps];
          drape(from[0] + (to[0] - from[0]) * a, from[1] + (to[1] - from[1]) * a, from[0] + (to[0] - from[0]) * c, from[1] + (to[1] - from[1]) * c);
        }
      }
    }
    streetLineGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    streetLineGeo.computeBoundingSphere();
  }

  // Buildings: one instanced box mesh + one merged outline geometry.
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const buildings = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial(), MAX_BUILDINGS);
  const outlineGeo = new THREE.BufferGeometry();
  const outlines = new THREE.LineSegments(outlineGeo, new THREE.LineBasicMaterial({ color: 0x9fb0ff }));
  const chimneys = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial(), MAX_CHIMNEYS);
  // Pointed roofs: one unit prism (ridge along x, 1 high), stretched per house.
  const prism = makeRoofPrism();
  const roofs = new THREE.InstancedMesh(prism, new THREE.MeshLambertMaterial({ flatShading: true }), MAX_ROOFS);
  scene.add(buildings, outlines, chimneys, roofs);
  let chimneySpots: { x: number; z: number }[] = [];
  let lastSleigh = { x: 0, z: 0 };

  const sleighMesh = makeSleigh();
  scene.add(sleighMesh);

  // Sky: a dome that glows with mist at the horizon and darkens upward,
  // stars in front of it, both centred on the camera (infinitely far away).
  const dome = makeSkyDome();
  const stars = createSky(createStars(city.seed, STAR_COUNT));
  scene.add(dome, stars);

  // Snow: flakes hang in the world around the camera.
  const snowOn = options.snow !== false;
  let flakes: Flake[] = snowOn ? createSnow(city.seed, SNOW_COUNT, { x: 0, y: 33.5, z: 10 }) : [];
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(flakes.length * 3), 3));
  const snow = new THREE.Points(snowGeo, createSnowMaterial()); // pixel-art ✱ flakes
  snow.frustumCulled = false;
  snow.visible = snowOn;
  scene.add(snow);

  // Aim marker: where the player wants to go; the nose turns toward it.
  const reticle = new THREE.Mesh(
    new THREE.RingGeometry(1.2, 1.7, 12),
    new THREE.MeshBasicMaterial({ color: 0xf2c14e, depthTest: false, transparent: true, opacity: 0.85, fog: false }),
  );
  reticle.renderOrder = 10;
  scene.add(reticle);

  let shownCell = '';
  let bank = 0;
  let lastHeading = 0;
  let cam: CameraAim | undefined;
  const m = new THREE.Matrix4();

  function rebuildCity(cx: number, cz: number) {
    const boxEdges = new THREE.EdgesGeometry(box).getAttribute('position') as THREE.BufferAttribute;
    const roofEdges = new THREE.EdgesGeometry(prism).getAttribute('position') as THREE.BufferAttribute;
    const lines: number[] = [];
    const v = new THREE.Vector3();
    const colour = new THREE.Color();
    const turn = new THREE.Matrix4();
    const shift = new THREE.Matrix4();
    // Box or roof matrix: stretch the unit shape, put it where it sits in the
    // building's own frame, then turn that frame about the building centre.
    const matrixOf = (b: DrawBox | DrawRoof, quarterTurn: boolean) => {
      const w = b.maxX - b.minX;
      const d = b.maxZ - b.minZ;
      const px = b.pivotX ?? 0;
      const pz = b.pivotZ ?? 0;
      if (quarterTurn) m.makeRotationY(Math.PI / 2).scale(v.set(d, b.top - b.bottom, w)); // ridge along z
      else m.makeScale(w, b.top - b.bottom, d);
      m.setPosition(b.minX + w / 2 - px, b.bottom, b.minZ + d / 2 - pz);
      turn.makeRotationY(b.angle ?? 0);
      shift.makeTranslation(px, 0, pz);
      return m.premultiply(turn).premultiply(shift);
    };
    const place = <T extends DrawBox | DrawRoof>(mesh: THREE.InstancedMesh, all: T[], edges: THREE.BufferAttribute, quarterTurn: (b: T) => boolean) => {
      const list = all.slice(0, mesh.instanceMatrix.count);
      list.forEach((b, i) => {
        matrixOf(b, quarterTurn(b));
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, colour.setHex(b.colour));
        for (let k = 0; k < edges.count; k++) {
          v.fromBufferAttribute(edges, k).applyMatrix4(m);
          lines.push(v.x, v.y, v.z);
        }
      });
      mesh.count = list.length;
      mesh.instanceMatrix.needsUpdate = true;
      // three.js decides whether to draw the whole batch from its bounding
      // sphere, computed once and cached: after moving the boxes it must be
      // recomputed, or the city is skipped once you fly away from the start.
      mesh.computeBoundingSphere();
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };
    const drawn = cityBoxes(city, cx, cz, VIEW_CELLS);
    place(buildings, drawn.buildings, boxEdges, () => false);
    place(chimneys, drawn.chimneys, boxEdges, () => false);
    place(roofs, drawn.roofs, roofEdges, (r) => !r.ridgeAlongX);
    chimneySpots = drawn.chimneys.map((c) => ({ x: (c.minX + c.maxX) / 2, z: (c.minZ + c.maxZ) / 2 }));
    outlineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    outlineGeo.computeBoundingSphere();
    grid.position.set(cx * CELL, 0.05, cz * CELL);
    ground.position.set(cx * CELL, 0, cz * CELL);
  }

  return {
    stats() {
      let nearest: { x: number; z: number } | null = null;
      let best = Infinity;
      for (const c of chimneySpots) {
        const d = Math.hypot(c.x - lastSleigh.x, c.z - lastSleigh.z);
        if (d < best) { best = d; nearest = c; }
      }
      return { buildings: buildings.count, chimneys: chimneys.count, nearestChimney: nearest, trianglesDrawn: renderer.info.render.triangles, roofs: roofs.count };
    },
    render(sleigh, controls, dt) {
      lastSleigh = { x: sleigh.x, z: sleigh.z };
      const cx = cellOf(sleigh.x);
      const cz = cellOf(sleigh.z);
      const key = `${cx},${cz}`;
      if (key !== shownCell) {
        rebuildCity(cx, cz);
        rebuildTerrain(cx, cz);
        shownCell = key;
      }

      // Lean into turns and slides (looks only — not part of the sim).
      let turned = sleigh.heading - lastHeading;
      turned -= Math.PI * 2 * Math.round(turned / (Math.PI * 2));
      lastHeading = sleigh.heading;
      const slide = Number(controls.slideLeft) - Number(controls.slideRight);
      const turnRate = dt > 0 ? turned / dt : 0;
      const targetBank = sleigh.crashed ? 1.2 : Math.max(-0.7, Math.min(0.7, turnRate * 0.4 + slide * 0.3));
      bank += (targetBank - bank) * (1 - Math.exp(-dt / 0.15)); // eases in, crash roll too
      sleighMesh.position.set(sleigh.x, sleigh.y, sleigh.z);
      sleighMesh.rotation.set(sleigh.pitch, sleigh.heading, bank, 'YXZ');

      // Chase camera: behind and a little above, its direction easing after the
      // nose so bounces and hard turns don't jerk the view. Position stays on
      // the sleigh, so it never drifts out of frame at speed.
      cam = cam ? followCamera(cam, { yaw: sleigh.heading, pitch: sleigh.pitch }, dt) : { yaw: sleigh.heading, pitch: sleigh.pitch };
      const look = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(cam.pitch, cam.yaw, 0, 'YXZ'));
      camera.position.set(sleigh.x, sleigh.y + 3.5, sleigh.z).addScaledVector(look, -10);
      camera.lookAt(sleigh.x + look.x * 20, sleigh.y + 1 + look.y * 20, sleigh.z + look.z * 20);

      updateSky(stars, camera);
      dome.position.copy(camera.position);
      if (snowOn) {
        flakes = stepSnow(flakes, dt, camera.position);
        const pos = snowGeo.getAttribute('position') as THREE.BufferAttribute;
        flakes.forEach((f, i) => pos.setXYZ(i, f.x, f.y, f.z));
        pos.needsUpdate = true;
      }

      const aimDir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(sleigh.aimPitch, sleigh.aimHeading, 0, 'YXZ'));
      reticle.position.set(sleigh.x, sleigh.y + 1, sleigh.z).addScaledVector(aimDir, 40);
      reticle.quaternion.copy(camera.quaternion);

      renderer.render(scene, camera);
    },
  };
}

// Sky dome: mist colour at and below the horizon, fading to the night sky
// colour by ~12° up. Never fogged, drawn first, behind everything.
function makeSkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(SKY_RADIUS + 20, 24, 12);
  const mist = new THREE.Color(MIST_COLOUR);
  const night = new THREE.Color(SKY);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const colours: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const up = pos.getY(i) / (SKY_RADIUS + 20); // sin(elevation)
    const t = Math.min(1, Math.max(0, up / 0.21)); // 0 at horizon, 1 at ~12°
    const c = mist.clone().lerp(night, t * t * (3 - 2 * t));
    colours.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  const dome = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }),
  );
  dome.renderOrder = -2;
  dome.frustumCulled = false;
  return dome;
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
  g.rotation.order = 'YXZ';
  return g;
}

// A unit pointed roof: 1 long (x, the ridge), 1 wide (z), 1 high, base at y 0.
// Two slopes and two gables; no underside (it sits on its walls).
function makeRoofPrism(): THREE.BufferGeometry {
  const [l, r, f, b] = [-0.5, 0.5, -0.5, 0.5];
  const p = (x: number, y: number, z: number) => [x, y, z];
  const tris = [
    // slope facing −z
    p(l, 0, f), p(r, 1, 0), p(r, 0, f), p(l, 0, f), p(l, 1, 0), p(r, 1, 0),
    // slope facing +z
    p(l, 0, b), p(r, 0, b), p(r, 1, 0), p(l, 0, b), p(r, 1, 0), p(l, 1, 0),
    // gables
    p(l, 0, f), p(l, 0, b), p(l, 1, 0),
    p(r, 0, f), p(r, 1, 0), p(r, 0, b),
  ].flat();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris, 3));
  g.computeVertexNormals();
  return g;
}
