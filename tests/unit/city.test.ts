import { describe, expect, it } from 'vitest';
import { createCity, districtOf } from '../../src/sim/city';
import { NO_CONTROLS, spawnSleigh, step, type Controls } from '../../src/sim/flight';
import { controlsFromKeys } from '../../src/sim/input';

const CELL = 56; // 40 m block + 16 m street
const HALF_STREET = 8;

describe('city generation', () => {
  it('the same seed always builds the same city', () => {
    expect(createCity(7).buildingsInCell(3, -12)).toEqual(createCity(7).buildingsInCell(3, -12));
  });

  it('different seeds build different cities', () => {
    const a = createCity(1);
    const b = createCity(2);
    const differs = [...Array(25).keys()].some((i) =>
      JSON.stringify(a.buildingsInCell(i % 5, Math.floor(i / 5))) !==
      JSON.stringify(b.buildingsInCell(i % 5, Math.floor(i / 5))));
    expect(differs).toBe(true);
  });

  it('streets are always clear: no building pokes into a street', () => {
    // (Old towns have no grid streets inside them, only alleys: see oldtown.test.ts.)
    const city = createCity(1225);
    let checked = 0;
    for (let cz = -10; cz < 10; cz++) {
      for (let cx = -10; cx < 10; cx++) {
        if (districtOf(1225, cx, cz) === 'oldtown') continue;
        checked++;
        for (const b of city.buildingsInCell(cx, cz)) {
          expect(b.minX).toBeGreaterThanOrEqual(cx * CELL + HALF_STREET);
          expect(b.maxX).toBeLessThanOrEqual((cx + 1) * CELL - HALF_STREET);
          expect(b.minZ).toBeGreaterThanOrEqual(cz * CELL + HALF_STREET);
          expect(b.maxZ).toBeLessThanOrEqual((cz + 1) * CELL - HALF_STREET);
        }
      }
    }
    expect(checked, 'some grid blocks to check').toBeGreaterThan(100);
  });

  it('buildings are 8–60 m tall, with a mix of low and tall', () => {
    const city = createCity(1225);
    const heights = [];
    for (let i = 0; i < 400; i++) heights.push(...city.buildingsInCell(i % 20, Math.floor(i / 20)).map((b) => b.height));
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(8);
    expect(Math.max(...heights)).toBeLessThanOrEqual(60);
    expect(heights.filter((h) => h < 20).length).toBeGreaterThan(heights.length / 3);
    expect(heights.some((h) => h > 45)).toBe(true);
  });
});

describe('flying the real city', () => {
  it.each([1, 1225, 99999])('seed %i: a minute straight up the spawn street at street level never crashes, hills and all', (seed) => {
    const city = createCity(seed);
    const g = city.ground!;
    let s = step(spawnSleigh(), { ...NO_CONTROLS, down: true }, 3, city); // dive to street level
    let highest = 0;
    for (let i = 0; i < 60 * 60; i++) {
      s = step(s, { ...NO_CONTROLS, down: true }, 1 / 60, city);
      expect(s.crashed, `crashed at frame ${i}, z=${s.z.toFixed(1)}`).toBe(false);
      expect(s.y).toBeGreaterThanOrEqual(g(s.x, s.z) + 1.5 - 1e-6); // never underground
      highest = Math.max(highest, g(s.x, s.z));
    }
    expect(highest, 'the street really went over hills').toBeGreaterThan(15);
    expect(s.z).toBeLessThan(-1000); // still flying north, over a kilometre on
  });

  it('turning off the street at street level crashes into the block', () => {
    const city = createCity(1225);
    let s = step(spawnSleigh(), { ...NO_CONTROLS, down: true }, 3, city);
    const right: Controls = { ...NO_CONTROLS, right: true };
    for (let i = 0; i < 60 * 5 && !s.crashed; i++) s = step(s, right, 1 / 60, city);
    expect(s.crashed).toBe(true);
  });
});

describe('keyboard mapping', () => {
  it('arrow keys map to the four controls', () => {
    expect(controlsFromKeys(new Set(['ArrowUp']))).toEqual({ ...NO_CONTROLS, up: true });
    expect(controlsFromKeys(new Set(['ArrowDown']))).toEqual({ ...NO_CONTROLS, down: true });
    expect(controlsFromKeys(new Set(['ArrowLeft']))).toEqual({ ...NO_CONTROLS, left: true });
    expect(controlsFromKeys(new Set(['ArrowRight']))).toEqual({ ...NO_CONTROLS, right: true });
  });
  it('other keys do nothing', () => {
    expect(controlsFromKeys(new Set(['w', 'a', ' ', 'Enter']))).toEqual(NO_CONTROLS);
  });
});
