// Retro 3D view: flat-coloured boxes with outlines, ground mist, a starry sky,
// snowfall, the sleigh with its exhaust flame, rendered at low resolution and
// scaled up with chunky pixels. Reads the sim state, never changes it.
// This file sets up the scene and the chase camera; each thing drawn is its
// own part (ground.ts, buildings.ts, sleigh.ts, presents.ts, …) with an
// `object` in the scene and a way to update it.
import * as THREE from 'three';
import { cellOf, type City } from '../sim/city';
import type { Boss } from '../sim/boss';
import type { Canister } from '../sim/canister';
import { CELL } from '../sim/config';
import type { Controls, Sleigh } from '../sim/flight';
import type { Cannon, Landing } from '../sim/presents';
import type { Air } from '../sim/wind';
import { createBoss } from './boss';
import { createBuildings } from './buildings';
import { followCamera, type CameraAim } from './camera';
import { createCanister } from './canister';
import type { Flame } from './flame';
import { MIST_COLOUR, installHeightFog } from './fog';
import { createGround } from './ground';
import { createMarker } from './marker';
import { createPresents } from './presents';
import { SKY_COLOUR, STAR_COUNT, createSky, createSkyDome, createStars, updateSky } from './sky';
import { createSleigh } from './sleigh';
import { createSmoke } from './smoke';
import { SNOW_COUNT, createSnow, stepSnow, type Flake } from './snow';
import { createSnowMaterial } from './snowflake';

const RENDER_WIDTH = 384;
const RENDER_HEIGHT = 216;

export interface ViewStats {
  buildings: number;
  chimneys: number;
  nearestChimney: { x: number; z: number } | null; // to the sleigh, at the last render
  trianglesDrawn: number; // what the renderer really drew in the last frame
  roofs: number; // pointed roofs being drawn
  presents: number; // presents being drawn
  lit: number; // delivered homes glowing in view
  marker: { x: number; y: number; z: number; delivers: boolean; home: string | null; screen: { x: number; y: number } | null } | null; // landing marker, if shown, the home it would deliver to, and its spot on the canvas in pixels (null: behind the camera)
  homeInSight: { home: string; glow: number } | null; // the home glowing gold, and how strongly now
  smoke: number; // chimney smoke plumes drawn
  flame: Flame; // the sleigh's exhaust flame: the engine heat (size 0 = none)
  canister: { x: number; y: number; z: number; beam: number } | null; // a fuel canister drawn, and how far its light column reaches above it
  boss: { x: number; y: number; z: number; inSight: boolean } | null; // Karjupukki drawn (once he's here), and whether he glows (easy: a present would reach him)
  coal: number; // his lumps of coal drawn
}

export interface View {
  // dt: seconds since the last render, for smoothing (camera lag, banking).
  // marker: where a present fired now would land (only when that helper is on):
  // the headlight shines on it, and the home it would deliver to glows.
  // air: how the air moves (wind, old school): snow and chimney smoke drift with it.
  // canister: a fuel canister in the air, drawn under its light column.
  // boss: Karjupukki, drawn once he's here; bossInSight: he glows gold (easy);
  // coaled: the homes he coaled, drawn sooty.
  render(sleigh: Sleigh, controls: Controls, dt: number, cannon?: Cannon, marker?: Landing, air?: Air, canister?: Canister | null, boss?: Boss | null, bossInSight?: boolean, coaled?: readonly string[]): void;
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
  scene.background = new THREE.Color(SKY_COLOUR);
  scene.fog = new THREE.Fog(MIST_COLOUR, 60, 5 * CELL); // colour only: the mist rule lives in fog.ts
  scene.add(new THREE.HemisphereLight(0x9fb4ff, 0x202030, 1.6));
  const moon = new THREE.DirectionalLight(0xffffff, 1.4);
  moon.position.set(-1, 2, 1.5);
  scene.add(moon);
  const camera = new THREE.PerspectiveCamera(70, RENDER_WIDTH / RENDER_HEIGHT, 0.5, 6 * CELL);

  // The parts drawn.
  const ground = createGround(city);
  const buildings = createBuildings(city);
  const smoke = createSmoke();
  const sleigh = createSleigh();
  const presents = createPresents();
  const canister = createCanister();
  const marker = createMarker();
  const karjupukki = createBoss();
  scene.add(ground.object, buildings.object, smoke.object, sleigh.object, presents.object, canister.object, marker.object, karjupukki.object);

  // Sky: a dome that glows with mist at the horizon and darkens upward,
  // stars in front of it, both centred on the camera (infinitely far away).
  const dome = createSkyDome();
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
  let chimneySpots: { x: number; z: number }[] = [];
  let lastSleigh = { x: 0, z: 0 };
  let cam: CameraAim | undefined;

  // The city around block (cx, cz): rebuilt on entering another block, or when
  // a new delivery lights its home or Karjupukki coals one (the ground only on
  // another block).
  function showCity(cx: number, cz: number, delivered: readonly string[], coaled: readonly string[]) {
    const key = `${cx},${cz},${delivered.length},${coaled.length}`;
    if (key === shownCell) return;
    const chimneys = buildings.rebuild(cx, cz, delivered, coaled);
    chimneySpots = chimneys.map((c) => ({ x: (c.minX + c.maxX) / 2, z: (c.minZ + c.maxZ) / 2 }));
    smoke.setChimneys(chimneys);
    if (!shownCell.startsWith(`${cx},${cz},`)) ground.rebuild(cx, cz);
    shownCell = key;
  }

  // Chase camera: behind and a little above, its direction easing after the
  // nose so bounces and hard turns don't jerk the view. Position stays on
  // the sleigh, so it never drifts out of frame at speed.
  function follow(s: Sleigh, dt: number) {
    cam = cam ? followCamera(cam, { yaw: s.heading, pitch: s.pitch }, dt) : { yaw: s.heading, pitch: s.pitch };
    const look = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(cam.pitch, cam.yaw, 0, 'YXZ'));
    camera.position.set(s.x, s.y + 3.5, s.z).addScaledVector(look, -10);
    camera.lookAt(s.x + look.x * 20, s.y + 1 + look.y * 20, s.z + look.z * 20);
  }

  // Where a point was on the canvas at the last render, in pixels from the top left.
  function onScreen(p: THREE.Vector3): { x: number; y: number } | null {
    const v = p.clone().project(camera);
    if (v.z > 1) return null; // behind the camera
    return { x: ((v.x + 1) / 2) * RENDER_WIDTH, y: ((1 - v.y) / 2) * RENDER_HEIGHT };
  }

  return {
    stats() {
      let nearest: { x: number; z: number } | null = null;
      let best = Infinity;
      for (const c of chimneySpots) {
        const d = Math.hypot(c.x - lastSleigh.x, c.z - lastSleigh.z);
        if (d < best) { best = d; nearest = c; }
      }
      const counts = buildings.counts();
      const shownMarker = marker.shown();
      return {
        buildings: counts.buildings, chimneys: counts.chimneys, nearestChimney: nearest, trianglesDrawn: renderer.info.render.triangles,
        roofs: counts.roofs, presents: presents.count(), lit: counts.lit,
        smoke: smoke.plumes(),
        flame: sleigh.flame(),
        canister: canister.shown(),
        marker: shownMarker ? { x: shownMarker.x, y: shownMarker.y, z: shownMarker.z, delivers: shownMarker.delivers, home: shownMarker.home ?? null, screen: onScreen(marker.object.position) } : null,
        homeInSight: buildings.homeInSight(),
        boss: karjupukki.shown(),
        coal: karjupukki.coal(),
      };
    },
    render(s, controls, dt, cannon, landing, air = { x: 0, z: 0 }, fuelDrop = null, boss = null, bossInSight = false, coaled = []) {
      lastSleigh = { x: s.x, z: s.z };
      showCity(cellOf(s.x), cellOf(s.z), cannon?.delivered ?? [], coaled);
      buildings.showHome(landing?.home, dt);
      presents.draw(cannon?.presents ?? []);
      marker.draw(landing, s);
      smoke.draw(s, air, dt);
      canister.draw(fuelDrop, dt);
      karjupukki.draw(boss, bossInSight, dt);
      sleigh.draw(s, controls, dt);
      follow(s, dt);

      updateSky(stars, camera);
      dome.position.copy(camera.position);
      if (snowOn) {
        flakes = stepSnow(flakes, dt, camera.position, air);
        const pos = snowGeo.getAttribute('position') as THREE.BufferAttribute;
        flakes.forEach((f, i) => pos.setXYZ(i, f.x, f.y, f.z));
        pos.needsUpdate = true;
      }

      const aimDir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(s.aimPitch, s.aimHeading, 0, 'YXZ'));
      reticle.position.set(s.x, s.y + 1, s.z).addScaledVector(aimDir, 40);
      reticle.quaternion.copy(camera.quaternion);

      renderer.render(scene, camera);
    },
  };
}
