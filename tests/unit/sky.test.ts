// Night sky spec (Day 3):
// - A real sky: stars are fixed in the world, infinitely far away. They stay
//   put on screen when the sleigh flies or climbs, and sweep across the
//   screen when it turns or pitches.
// - 400 stars, all above the horizon, spread around the whole sky; the same
//   seed always gives the same sky.
// - The sky is never fogged and is drawn behind everything.
//
// Expected screen positions come from projection geometry worked out
// separately: a star at angle a from the view centre lands at
// tan(a) / tan(fov/2) (÷ aspect for x), with fov 70° and aspect 384/216.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createSky, createStars, updateSky, type Star } from '../../src/render/sky';
import { createSnowMaterial } from '../../src/render/snowflake';
import { near } from './helpers';

function camera(x: number, y: number, z: number, yaw: number, pitch: number) {
  const cam = new THREE.PerspectiveCamera(70, 384 / 216, 0.5, 336);
  cam.position.set(x, y, z);
  cam.rotation.set(pitch, yaw, 0, 'YXZ');
  cam.updateMatrixWorld();
  return cam;
}

// Where star i of the sky lands on screen (normalised -1..1), as the renderer would put it.
function onScreen(sky: THREE.Points, cam: THREE.PerspectiveCamera, i = 0) {
  updateSky(sky, cam);
  sky.updateMatrixWorld();
  const p = new THREE.Vector3().fromBufferAttribute(sky.geometry.getAttribute('position') as THREE.BufferAttribute, i);
  const v = p.applyMatrix4(sky.matrixWorld).project(cam);
  return { x: v.x, y: v.y };
}

const AHEAD: Pick<Star, 'x' | 'y' | 'z' | 'brightness'> = { x: 0, y: 0, z: -1, brightness: 1 }; // due north, on the horizon

describe('the star field', () => {
  it('has 400 stars, and the same seed always gives the same sky', () => {
    expect(createStars(7, 400)).toHaveLength(400);
    expect(createStars(7, 400)).toEqual(createStars(7, 400));
    expect(createStars(7, 400)).not.toEqual(createStars(8, 400));
  });
  it('every star is a direction (unit length) above the horizon', () => {
    for (const s of createStars(1225, 400)) {
      near(Math.hypot(s.x, s.y, s.z), 1, 1e-9, 'length');
      expect(s.y).toBeGreaterThan(0);
    }
  });
  it('stars are spread all round the sky: each compass quarter has 15–35% of them', () => {
    const stars = createStars(1225, 400);
    const quarter = (s: Star) => (s.x >= 0 ? 0 : 1) + (s.z >= 0 ? 0 : 2);
    for (let q = 0; q < 4; q++) {
      const share = stars.filter((s) => quarter(s) === q).length / stars.length;
      expect(share).toBeGreaterThan(0.15);
      expect(share).toBeLessThan(0.35);
    }
  });
});

describe('stars move like a real sky', () => {
  it('flying 1 km forward and climbing 50 m, a star stays at exactly the same spot on screen', () => {
    const sky = createSky([AHEAD]);
    const before = onScreen(sky, camera(0, 30, 0, 0, 0));
    const after = onScreen(sky, camera(0, 80, -1000, 0, 0));
    near(after.x, before.x, 1e-9, 'x');
    near(after.y, before.y, 1e-9, 'y');
  });
  it('a star straight ahead is in the middle of the screen', () => {
    const p = onScreen(createSky([AHEAD]), camera(0, 30, 0, 0, 0));
    near(p.x, 0, 1e-9, 'x');
    near(p.y, 0, 1e-9, 'y');
  });
  it('turning right 0.1 rad sweeps it left on screen by 0.0806', () => {
    near(onScreen(createSky([AHEAD]), camera(0, 30, 0, -0.1, 0)).x, -0.0806, 1e-4, 'x');
  });
  it('turning left sweeps it right', () => {
    near(onScreen(createSky([AHEAD]), camera(0, 30, 0, 0.1, 0)).x, 0.0806, 1e-4, 'x');
  });
  it('pitching up 0.1 rad sweeps it down on screen by 0.1433', () => {
    near(onScreen(createSky([AHEAD]), camera(0, 30, 0, 0, 0.1)).y, -0.1433, 1e-4, 'y');
  });
});

describe('the sky stays clean', () => {
  it('is never fogged', () => {
    const material = createSky(createStars(1, 10)).material as THREE.PointsMaterial;
    expect(material.fog).toBe(false);
  });
  it('is drawn behind everything (never hides a building)', () => {
    const sky = createSky(createStars(1, 10));
    expect((sky.material as THREE.PointsMaterial).depthWrite).toBe(false);
    expect(sky.renderOrder).toBeLessThan(0);
  });
  it("fits inside the camera's view distance, so it is not clipped away", () => {
    const sky = createSky([AHEAD]);
    const p = new THREE.Vector3().fromBufferAttribute(sky.geometry.getAttribute('position') as THREE.BufferAttribute, 0);
    expect(p.length()).toBeLessThan(336);
  });
});

// Star colours and sizes (Day 3, round 2):
// - Warm mix: every star is redder than it is blue (never plain white), so it
//   never looks like a snowflake (cool blue-white). About one in five is a
//   deep orange-red (red exceeds blue by 0.35 or more); the rest run from pale
//   yellow to orange. Every star stays bright: strongest colour ≥ 0.6.
// - Size: 1 px, except the brightest ~10% (5–15%), which are 2 px.
describe('star colours and sizes', () => {
  const stars = createStars(1225, 400);
  it('every star is warmer than snow: redder than it is blue, never plain white', () => {
    for (const s of stars) expect(s.r - s.b).toBeGreaterThanOrEqual(0.08);
  });
  it('about one in five is a deep orange-red', () => {
    const deep = stars.filter((s) => s.r - s.b >= 0.35).length / stars.length;
    expect(deep).toBeGreaterThan(0.1);
    expect(deep).toBeLessThan(0.3);
  });
  it('no star is greener than it is red', () => {
    for (const s of stars) expect(s.g).toBeLessThanOrEqual(s.r);
  });
  it('every star stays bright: its strongest colour is at least 0.6', () => {
    for (const s of stars) expect(Math.max(s.r, s.g, s.b)).toBeGreaterThanOrEqual(0.6);
  });
  it('snowflakes are cool by contrast: bluer than they are red', () => {
    const img = createSnowMaterial().map!.image as { data: Uint8Array; width: number };
    const centre = (3 * img.width + 3) * 4; // the middle pixel of the 7×7 flake
    expect(img.data[centre + 2]!).toBeGreaterThan(img.data[centre]!);
  });
  it('most stars are 1 px; the brightest 5–15% are 2 px', () => {
    const big = stars.filter((s) => s.size === 2);
    const small = stars.filter((s) => s.size === 1);
    expect(big.length + small.length).toBe(stars.length);
    expect(big.length / stars.length).toBeGreaterThanOrEqual(0.05);
    expect(big.length / stars.length).toBeLessThanOrEqual(0.15);
    const dimmestBig = Math.min(...big.map((s) => s.brightness));
    const brightestSmall = Math.max(...small.map((s) => s.brightness));
    expect(dimmestBig).toBeGreaterThanOrEqual(brightestSmall);
  });
  it('the sky draws each star at its own size in screen pixels, not scaled by distance', () => {
    const sky = createSky(stars);
    const sizes = sky.geometry.getAttribute('starSize') as THREE.BufferAttribute;
    expect(sizes.count).toBe(stars.length);
    stars.forEach((s, i) => expect(sizes.getX(i)).toBe(s.size));
    const material = sky.material as THREE.PointsMaterial;
    expect(material.size).toBe(1);
    expect(material.sizeAttenuation).toBe(false);
  });
  it('the sky shows each star in its own colour', () => {
    const colours = createSky(stars).geometry.getAttribute('color') as THREE.BufferAttribute;
    stars.forEach((s, i) => {
      expect(colours.getX(i)).toBeCloseTo(s.r, 5);
      expect(colours.getY(i)).toBeCloseTo(s.g, 5);
      expect(colours.getZ(i)).toBeCloseTo(s.b, 5);
    });
  });
});
