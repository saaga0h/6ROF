// Retro 3D view: flat-coloured boxes with outlines, ground mist, a starry sky,
// snowfall, a ground grid,
// rendered at low resolution and scaled up with chunky pixels.
// Reads the sim state, never changes it.
import * as THREE from 'three';
import type { City } from '../sim/city';
import { alleysOf, cellOf, districtOf } from '../sim/city';
import type { Controls, Sleigh } from '../sim/flight';
import type { Cannon, Landing, Present } from '../sim/presents';
import type { Air } from '../sim/wind';
import { CELL, CHUTE_DELAY, MAX_PRESENTS, PRESENT_RADIUS, SUPERBLOCK } from '../sim/config';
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
const PRESENT_COLOURS = [0xd8282e, 0x2e9e5b, 0xf2c14e, 0x3d6fd8, 0xb04fc8]; // wrapping paper
const CHUTE_SIZE = 1.1; // parachute radius
const CHUTE_HEIGHT = 1.8; // parachute dome above the present's centre
const TRAIL_POINTS = 24; // a trail keeps this many recent positions (~0.3 m apart)
const MARKER_DELIVERS = 0xf2c14e; // gold, like the aim ring
const MARKER_MISS = 0xc8ccd8; // light grey, on a dark rim
const SMOKE_RANGE = 120; // chimneys smoke within this distance of the sleigh
const MAX_PLUMES = 48; // the nearest ones
const SMOKE_PUFFS = 6; // per plume
const SMOKE_LIFE = 4; // seconds a puff lives
const SMOKE_RISE = 1.5; // m/s: calm air, a plume ~6 m tall

export interface ViewStats {
  buildings: number;
  chimneys: number;
  nearestChimney: { x: number; z: number } | null; // to the sleigh, at the last render
  trianglesDrawn: number; // what the renderer really drew in the last frame
  roofs: number; // pointed roofs being drawn
  presents: number; // presents being drawn
  lit: number; // delivered homes glowing in view
  marker: { x: number; y: number; z: number; delivers: boolean } | null; // landing marker, if shown
  smoke: number; // chimney smoke plumes drawn
  flakes: number; // snowflakes drawn: more as the snowfall grows
  sleighSnow: number; // the snow load shown piled on the sleigh, 0–1
}

export interface View {
  // dt: seconds since the last render, for smoothing (camera lag, banking).
  // marker: where a present fired now would land (only when that helper is on).
  // air: how the air moves (wind, old school): snow and chimney smoke drift with it.
  // snowfall: how hard it snows (load per second, snowfall.ts): more flakes.
  render(sleigh: Sleigh, controls: Controls, dt: number, cannon?: Cannon, marker?: Landing, air?: Air, snowfall?: number): void;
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
  renderer.localClippingEnabled = true; // the snow coat on the sack (makeSleigh)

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
  // Delivered homes glow by themselves (emissive), so they read as lit even in the dark.
  const litBuildings = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial({ emissive: 0x9a6418 }), MAX_BUILDINGS);
  const outlineGeo = new THREE.BufferGeometry();
  const outlines = new THREE.LineSegments(outlineGeo, new THREE.LineBasicMaterial({ color: 0x9fb0ff }));
  const chimneys = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial(), MAX_CHIMNEYS);
  // Pointed roofs: one unit prism (ridge along x, 1 high), stretched per house.
  const prism = makeRoofPrism();
  const roofs = new THREE.InstancedMesh(prism, new THREE.MeshLambertMaterial({ flatShading: true }), MAX_ROOFS);
  scene.add(buildings, litBuildings, outlines, chimneys, roofs);
  let chimneySpots: { x: number; z: number }[] = [];
  let lastSleigh = { x: 0, z: 0 };

  const sleighMesh = makeSleigh();
  const snowPile = sleighMesh.userData.snow as SnowHeap[];
  const snowCoat = sleighMesh.userData.coat as SnowCoat;
  scene.add(sleighMesh);

  // Sky: a dome that glows with mist at the horizon and darkens upward,
  // stars in front of it, both centred on the camera (infinitely far away).
  const dome = makeSkyDome();
  const stars = createSky(createStars(city.seed, STAR_COUNT));
  scene.add(dome, stars);

  // Snow: flakes hang in the world around the camera. As the snowfall grows
  // more of them are drawn: from ~380 at takeoff to all MAX_FLAKES at ~4 minutes.
  const snowOn = options.snow !== false;
  const MAX_FLAKES = 4 * SNOW_COUNT;
  const flakesFor = (snowfall: number) => (snowOn ? Math.min(MAX_FLAKES, Math.round(SNOW_COUNT * (0.5 + snowfall / 0.008))) : 0);
  let flakes: Flake[] = snowOn ? createSnow(city.seed, MAX_FLAKES, { x: 0, y: 33.5, z: 10 }) : [];
  let shownFlakes = 0;
  let shownLoad = 0;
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

  // Presents: wrapped boxes, a parachute once it opens (dome + 4 strings), and
  // a fading trail behind each falling present (looks only, kept here in the view).
  const presentMeshes = new THREE.InstancedMesh(
    new THREE.BoxGeometry(2 * PRESENT_RADIUS, 2 * PRESENT_RADIUS, 2 * PRESENT_RADIUS),
    new THREE.MeshLambertMaterial({ flatShading: true }),
    MAX_PRESENTS,
  );
  const chutes = new THREE.InstancedMesh(
    new THREE.SphereGeometry(CHUTE_SIZE, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: 0xf4efe6, side: THREE.DoubleSide, flatShading: true }),
    MAX_PRESENTS,
  );
  const presentLineGeo = new THREE.BufferGeometry();
  const presentLines = new THREE.LineSegments(presentLineGeo, new THREE.LineBasicMaterial({ vertexColors: true, fog: false })) // a magic trail: shines through the mist;
  for (const mesh of [presentMeshes, chutes, presentLines]) mesh.frustumCulled = false; // few, and they move
  presentMeshes.count = chutes.count = 0;
  scene.add(presentMeshes, chutes, presentLines);
  const trails = new Map<number, THREE.Vector3[]>(); // present id -> recent positions, newest last

  // Landing marker: a cross lying on the surface where a present fired now
  // would land, gold for a new delivery, grey for a miss, with a dark rim so
  // it reads on light streets and dark rooftops alike. Its arms follow the
  // city grid (on a rooftop or street, along x and z).
  const markerCross = new THREE.Group();
  const markerFill = new THREE.MeshBasicMaterial({ color: MARKER_MISS, side: THREE.DoubleSide, fog: false });
  const markerRim = new THREE.MeshBasicMaterial({ color: 0x0b1026, side: THREE.DoubleSide, fog: false });
  for (const turn of [0, Math.PI / 2]) {
    markerCross.add(
      new THREE.Mesh(new THREE.PlaneGeometry(6, 1.4).rotateZ(turn), markerRim),
      new THREE.Mesh(new THREE.PlaneGeometry(5.4, 0.8).rotateZ(turn).translate(0, 0, 0.02), markerFill),
    );
  }
  markerCross.visible = false;
  scene.add(markerCross);
  let shownMarker: Landing | undefined;

  // Chimney smoke, on every level: puffs rise from the chimneys near the
  // sleigh and drift with the air, so in calm air plumes stand straight and in
  // the wind they lean. The only wind indicator besides the snow (no HUD).
  const smoke = new THREE.InstancedMesh(
    box,
    new THREE.MeshBasicMaterial({ color: 0x9aa0b4, transparent: true, opacity: 0.4, depthWrite: false }),
    MAX_PLUMES * SMOKE_PUFFS,
  );
  smoke.frustumCulled = false; // the puffs move every frame; no stale bounding sphere
  smoke.count = 0;
  scene.add(smoke);
  let smokeSources: { x: number; y: number; z: number; phase: number }[] = []; // chimney tops in view
  let smokeTime = 0;
  let plumes = 0;

  let shownCell = '';
  let bank = 0;
  let lastHeading = 0;
  let cam: CameraAim | undefined;
  const m = new THREE.Matrix4();

  function rebuildCity(cx: number, cz: number, delivered: readonly string[]) {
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
    const drawn = cityBoxes(city, cx, cz, VIEW_CELLS, new Set(delivered));
    place(buildings, drawn.buildings.filter((b) => !b.lit), boxEdges, () => false);
    place(litBuildings, drawn.buildings.filter((b) => b.lit), boxEdges, () => false);
    place(chimneys, drawn.chimneys, boxEdges, () => false);
    place(roofs, drawn.roofs, roofEdges, (r) => !r.ridgeAlongX);
    chimneySpots = drawn.chimneys.map((c) => ({ x: (c.minX + c.maxX) / 2, z: (c.minZ + c.maxZ) / 2 }));
    smokeSources = drawn.chimneys.map((c, i) => {
      // The chimney's centre, turned with its building (as three.js turns about y).
      const [px, pz, a] = [c.pivotX ?? 0, c.pivotZ ?? 0, c.angle ?? 0];
      const [dx, dz] = [(c.minX + c.maxX) / 2 - px, (c.minZ + c.maxZ) / 2 - pz];
      return { x: px + dx * Math.cos(a) + dz * Math.sin(a), y: c.top, z: pz - dx * Math.sin(a) + dz * Math.cos(a), phase: (i * 0.618) % 1 };
    });
    outlineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    outlineGeo.computeBoundingSphere();
    grid.position.set(cx * CELL, 0.05, cz * CELL);
    ground.position.set(cx * CELL, 0, cz * CELL);
  }

  function drawPresents(presents: readonly Present[]) {
    const colour = new THREE.Color();
    const lines: number[] = [];
    const lineColours: number[] = [];
    const line = (a: THREE.Vector3, b: THREE.Vector3, ca: THREE.Color, cb: THREE.Color) => {
      lines.push(a.x, a.y, a.z, b.x, b.y, b.z);
      lineColours.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b);
    };
    let chuteCount = 0;
    presents.forEach((p, i) => {
      m.makeRotationY(p.id * 0.7).setPosition(p.x, p.y, p.z); // each one turned a little differently
      presentMeshes.setMatrixAt(i, m);
      presentMeshes.setColorAt(i, colour.setHex(PRESENT_COLOURS[p.id % PRESENT_COLOURS.length]!));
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
    presentMeshes.count = presents.length;
    chutes.count = chuteCount;
    presentMeshes.instanceMatrix.needsUpdate = chutes.instanceMatrix.needsUpdate = true;
    if (presentMeshes.instanceColor) presentMeshes.instanceColor.needsUpdate = true;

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
    presentLineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    presentLineGeo.setAttribute('color', new THREE.Float32BufferAttribute(lineColours, 3));
  }

  function drawSmoke(at: { x: number; z: number }, air: Air, dt: number) {
    smokeTime += dt;
    const near = smokeSources
      .map((c) => ({ c, d: Math.hypot(c.x - at.x, c.z - at.z) }))
      .filter((n) => n.d < SMOKE_RANGE)
      .sort((p, q) => p.d - q.d)
      .slice(0, MAX_PLUMES);
    let i = 0;
    for (const { c } of near) {
      for (let k = 0; k < SMOKE_PUFFS; k++) {
        const age = (((smokeTime / SMOKE_LIFE + c.phase + k / SMOKE_PUFFS) % 1) + 1) % 1 * SMOKE_LIFE;
        const size = 0.5 + 0.9 * Math.sin((Math.PI * age) / SMOKE_LIFE); // swells, then thins out
        m.makeScale(size, size, size).setPosition(c.x + air.x * age, c.y + 0.3 + SMOKE_RISE * age - size / 2, c.z + air.z * age);
        smoke.setMatrixAt(i++, m);
      }
    }
    smoke.count = i;
    smoke.instanceMatrix.needsUpdate = true;
    plumes = near.length;
  }

  function drawMarker(marker: Landing | undefined) {
    shownMarker = marker;
    markerCross.visible = marker !== undefined;
    if (!marker) return;
    const n = new THREE.Vector3(marker.normal.x, marker.normal.y, marker.normal.z);
    // On the surface under the resting present, lifted a hair so it doesn't flicker.
    markerCross.position.set(marker.x, marker.y, marker.z).addScaledVector(n, 0.05 - PRESENT_RADIUS);
    markerCross.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n); // the cross faces +z
    markerFill.color.setHex(marker.delivers ? MARKER_DELIVERS : MARKER_MISS);
  }

  return {
    stats() {
      let nearest: { x: number; z: number } | null = null;
      let best = Infinity;
      for (const c of chimneySpots) {
        const d = Math.hypot(c.x - lastSleigh.x, c.z - lastSleigh.z);
        if (d < best) { best = d; nearest = c; }
      }
      return {
        buildings: buildings.count + litBuildings.count, chimneys: chimneys.count, nearestChimney: nearest, trianglesDrawn: renderer.info.render.triangles,
        roofs: roofs.count, presents: presentMeshes.count, lit: litBuildings.count,
        smoke: plumes,
        flakes: shownFlakes,
        sleighSnow: shownLoad,
        marker: shownMarker ? { x: shownMarker.x, y: shownMarker.y, z: shownMarker.z, delivers: shownMarker.delivers } : null,
      };
    },
    render(sleigh, controls, dt, cannon, marker, air = { x: 0, z: 0 }, snowfall = 0) {
      lastSleigh = { x: sleigh.x, z: sleigh.z };
      const cx = cellOf(sleigh.x);
      const cz = cellOf(sleigh.z);
      const delivered = cannon?.delivered ?? [];
      const key = `${cx},${cz},${delivered.length}`; // a new delivery lights its home at once
      if (key !== shownCell) {
        rebuildCity(cx, cz, delivered);
        if (!shownCell.startsWith(`${cx},${cz},`)) rebuildTerrain(cx, cz);
        shownCell = key;
      }
      drawPresents(cannon?.presents ?? []);
      drawMarker(marker);
      drawSmoke(sleigh, air, dt);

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
      // The snow load piles up on the sleigh (see makeSleigh): dusting, heaps, then a snowsleigh.
      shownLoad = sleigh.snowLoad;
      sleighMesh.updateMatrixWorld();
      pileSnow(snowPile, shownLoad);
      coatSnow(snowCoat, sleighMesh, shownLoad);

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
        shownFlakes = flakesFor(snowfall);
        snowGeo.setDrawRange(0, shownFlakes);
        flakes = stepSnow(flakes, dt, camera.position, air);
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
  // Snow piled on (the snow load), in stages from the top down: first a coat
  // on the presents sack, creeping down from its top; a pyramid on the
  // presents; then the seat gets a dusting and a mound; then one big dome
  // over everything with its own peak: a snowsleigh, only the runners poking
  // out. Each heap grows out of the sleigh between its two loads (pileSnow,
  // in render()). Soft shadows: snow, not ice.
  const white = new THREE.MeshLambertMaterial({ color: 0xf4f7ff, emissive: 0x2c3444, flatShading: true });
  const heap = (geo: THREE.BufferGeometry, at: [number, number, number], size: [number, number, number], from: number, to: number, layer = false): SnowHeap => {
    const mesh = part(lumpy(geo), white, ...at);
    mesh.visible = false;
    return { mesh, size, from, to, layer };
  };
  const blob = () => new THREE.IcosahedronGeometry(1, 2);
  const dome = () => new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2); // open at the bottom
  const peak = () => new THREE.ConeGeometry(1, 1, 8, 3).translate(0, 0.5, 0);
  // The coat: the sack's own shape, a little bigger, cut off below a height
  // that moves down the sack as the load grows (a clipping plane, coatSnow()).
  const cut = new THREE.Plane();
  const coatMaterial = new THREE.MeshLambertMaterial({ color: 0xf4f7ff, emissive: 0x2c3444, flatShading: true, clippingPlanes: [cut] });
  const coat = part(new THREE.IcosahedronGeometry(0.75 * 1.08, 0), coatMaterial, 0, 0.7, 0.6);
  coat.visible = false;
  g.userData.coat = { mesh: coat, cut, top: 0.7 + 0.81, bottom: 0.25, from: 0, to: 0.3 } satisfies SnowCoat;
  g.userData.snow = [
    heap(peak(), [0, 1.4, 0.6], [0.6, 0.55, 0.6], 0.1, 0.45), // pyramid on the presents
    heap(blob(), [0, 0.35, 0.1], [0.84, 0.12, 1.24], 0.2, 0.4, true), // dusting on the seat
    heap(blob(), [0, 0.45, -0.45], [0.78, 0.45, 0.7], 0.3, 0.6), // mound in the seat
    heap(dome(), [0, -0.5, 0.05], [1.25, 2.15, 1.8], 0.5, 0.95), // the snowsleigh
    heap(peak(), [0, 1.45, 0.3], [0.9, 0.65, 0.9], 0.75, 1), // its peak
  ] satisfies SnowHeap[];
  g.rotation.order = 'YXZ';
  return g;
}

interface SnowHeap {
  mesh: THREE.Mesh;
  size: [number, number, number]; // full size (scale), at load `to`
  from: number; // the load it starts growing at
  to: number; // the load it is full at
  layer: boolean; // spreads out at once and grows only in height (else grows out of the sleigh)
}

// Grow each heap with the load: nothing before `from`, full at `to`. A layer
// covers its whole spot at once and only gets thicker.
function pileSnow(heaps: SnowHeap[], load: number) {
  for (const h of heaps) {
    const grown = Math.min(1, Math.max(0, (load - h.from) / (h.to - h.from)));
    const wide = h.layer ? 1 : grown;
    h.mesh.visible = grown > 0.01;
    h.mesh.scale.set(h.size[0] * wide, h.size[1] * grown, h.size[2] * wide);
  }
}

interface SnowCoat {
  mesh: THREE.Mesh;
  cut: THREE.Plane; // the coat shows above it
  top: number; // the cut's height in the sleigh (y) at load `from`: nothing shows
  bottom: number; // and at load `to`: the whole sack is coated
  from: number;
  to: number;
}

// Move the coat's cut down the sack as the load grows. The plane is in world
// space, so it follows the sleigh's tilt: "up" is the sleigh's own up.
function coatSnow(c: SnowCoat, sleigh: THREE.Object3D, load: number) {
  const grown = Math.min(1, Math.max(0, (load - c.from) / (c.to - c.from)));
  c.mesh.visible = grown > 0.01;
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(sleigh.quaternion);
  const at = sleigh.localToWorld(new THREE.Vector3(0, c.top + (c.bottom - c.top) * grown, 0));
  c.cut.setFromNormalAndCoplanarPoint(up, at);
}

// Make a shape lumpy like piled snow: every vertex pushed out or in a little,
// by where it is, so shared corners move together (no cracks).
function lumpy(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const bump = 1 + 0.12 * Math.sin(x * 7.1 + z * 3.3) * Math.cos(y * 5.7 - z * 4.9) + 0.06 * Math.sin(x * 13 + y * 11);
    pos.setXYZ(i, x * bump, y >= 0 ? y * bump : y, z * bump);
  }
  geo.computeVertexNormals();
  return geo;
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
