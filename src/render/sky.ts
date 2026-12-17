// Night sky: stars fixed in the world, infinitely far away. The star sphere is
// centred on the camera every frame, so flying never moves the stars on
// screen; turning and pitching sweep them across it, like a real sky.
import * as THREE from 'three';
import { mulberry32 } from '../sim/rng';
import { MIST_COLOUR } from './fog';

export const SKY_COLOUR = 0x0b1026; // the night sky above the mist
export const STAR_COUNT = 400;
// Inside the camera's view distance (336 m) so the stars aren't clipped away.
export const SKY_RADIUS = 300;
const MIN_ELEVATION = 0.03; // sin of the lowest star's height above the horizon

export interface Star {
  x: number; // unit direction
  y: number;
  z: number;
  brightness: number; // 0.75..1
  r: number; // colour, 0..1 (brightness included)
  g: number;
  b: number;
  size: 1 | 2; // screen pixels: the brightest tenth are 2 px
}
// What createSky needs; colour and size default to a pale yellow 1 px star.
export type StarInput = Pick<Star, 'x' | 'y' | 'z' | 'brightness'> & Partial<Pick<Star, 'r' | 'g' | 'b' | 'size'>>;

// Warm mix, so stars never look like (cool blue-white) snowflakes.
const PALE_YELLOW = [1, 0.95, 0.8] as const;
const LIGHT_ORANGE = [1, 0.85, 0.68] as const;
const DEEP_ORANGE_RED = [1, 0.62, 0.45] as const;
const DEEP_SHARE = 0.2; // about one in five
const BIG_FROM = 0.975; // brightness above this (top ~10%) draws at 2 px

export function createStars(seed: number, count: number): Star[] {
  const rand = mulberry32(seed);
  const stars: Star[] = [];
  for (let i = 0; i < count; i++) {
    // Uniform over the upper hemisphere: height uniform in sin(elevation).
    const y = MIN_ELEVATION + rand() * (1 - MIN_ELEVATION);
    const around = rand() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    const brightness = 0.75 + rand() * 0.25;
    const tone = rand() < DEEP_SHARE
      ? DEEP_ORANGE_RED
      : mix(PALE_YELLOW, LIGHT_ORANGE, rand());
    stars.push({
      x: r * Math.cos(around), y, z: r * Math.sin(around), brightness,
      r: tone[0] * brightness, g: tone[1] * brightness, b: tone[2] * brightness,
      size: brightness >= BIG_FROM ? 2 : 1,
    });
  }
  return stars;
}

function mix(a: readonly number[], b: readonly number[], t: number): [number, number, number] {
  return [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * t) as [number, number, number];
}

export function createSky(stars: StarInput[]): THREE.Points {
  const positions = new Float32Array(stars.length * 3);
  const colours = new Float32Array(stars.length * 3);
  const sizes = new Float32Array(stars.length);
  stars.forEach((s, i) => {
    positions.set([s.x * SKY_RADIUS, s.y * SKY_RADIUS, s.z * SKY_RADIUS], i * 3);
    colours.set([s.r ?? PALE_YELLOW[0] * s.brightness, s.g ?? PALE_YELLOW[1] * s.brightness, s.b ?? PALE_YELLOW[2] * s.brightness], i * 3);
    sizes[i] = s.size ?? 1;
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.setAttribute('starSize', new THREE.Float32BufferAttribute(sizes, 1));
  const material = new THREE.PointsMaterial({ size: 1, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false });
  // Per-star size in screen pixels: multiply the 1 px base by each star's own size.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('uniform float size;', 'uniform float size;\nattribute float starSize;')
      .replace('gl_PointSize = size;', 'gl_PointSize = size * starSize;');
  };
  const sky = new THREE.Points(geometry, material);
  sky.renderOrder = -1; // behind everything
  sky.frustumCulled = false;
  return sky;
}

// Keep the sky centred on the camera: infinitely far away, so position never matters.
export function updateSky(sky: THREE.Object3D, camera: THREE.Camera): void {
  sky.position.copy(camera.position);
}

// Sky dome: mist colour at and below the horizon, fading to the night sky
// colour by ~12° up. Never fogged, drawn first, behind everything. Kept
// centred on the camera, like the stars.
export function createSkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(SKY_RADIUS + 20, 24, 12);
  const mist = new THREE.Color(MIST_COLOUR);
  const night = new THREE.Color(SKY_COLOUR);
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
