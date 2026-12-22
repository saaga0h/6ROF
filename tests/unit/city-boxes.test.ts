// The view draws exactly what the sim generated: one box per building and
// one per chimney, in the right place, coloured by building kind.
import { describe, expect, it } from 'vitest';
import { COALED_COLOUR, DELIVERED_COLOUR, cityBoxes } from '../../src/render/cityBoxes';
import { createCity, districtOf, type Building, type Chimney } from '../../src/sim/city';
import { homeKey } from '../../src/sim/presents';

describe('what the view draws', () => {
  const city = createCity(1225);
  let cached: ReturnType<typeof cityBoxes> | undefined;
  const drawn = () => (cached ??= cityBoxes(city, 0, 0, 5));

  it('one box per building and one per chimney in the 11×11 blocks around the sleigh', () => {
    let buildings = 0;
    let chimneys = 0;
    for (let cz = -5; cz <= 5; cz++) for (let cx = -5; cx <= 5; cx++) {
      for (const b of city.buildingsInCell(cx, cz)) { buildings++; chimneys += b.chimneys?.length ?? 0; }
    }
    expect(drawn().buildings).toHaveLength(buildings);
    expect(drawn().chimneys).toHaveLength(chimneys);
    expect(chimneys).toBeGreaterThan(0);
  });
  it('each chimney box sits exactly where its chimney is: on top of its roof', () => {
    const sim: Chimney[] = [];
    for (let cz = -5; cz <= 5; cz++) for (let cx = -5; cx <= 5; cx++) {
      for (const b of city.buildingsInCell(cx, cz)) sim.push(...(b.chimneys ?? []));
    }
    expect(sim.length, 'some chimneys to check').toBeGreaterThan(0);
    drawn().chimneys.forEach((box, i) => {
      const c = sim[i]!;
      expect([box.minX, box.maxX, box.minZ, box.maxZ, box.bottom, box.top]).toEqual([c.minX, c.maxX, c.minZ, c.maxZ, c.base, c.top]);
    });
  });
  it('building boxes run from the ground they stand on to the roof, and remember their kind for colouring', () => {
    const sim: Building[] = [];
    for (let cz = -5; cz <= 5; cz++) for (let cx = -5; cx <= 5; cx++) sim.push(...city.buildingsInCell(cx, cz));
    drawn().buildings.forEach((box, i) => {
      const b = sim[i]!;
      expect(box.bottom).toBe(b.base ?? 0);
      expect(box.top).toBe((b.base ?? 0) + b.height);
      expect(['house', 'apartment', 'office', 'townhouse']).toContain(box.kind);
    });
  });
  it('houses, apartments and offices are drawn in different colour families', () => {
    const colours = (k: string) => new Set(drawn().buildings.filter((b) => b.kind === k).map((b) => b.colour));
    const house = colours('house');
    const apartment = colours('apartment');
    const office = colours('office');
    expect(house.size * apartment.size * office.size, 'all three kinds drawn').toBeGreaterThan(0);
    for (const c of house) { expect(apartment.has(c)).toBe(false); expect(office.has(c)).toBe(false); }
    for (const c of apartment) expect(office.has(c)).toBe(false);
  });
});

// Old town (Day 4, round 3): pointed roofs and turned buildings are drawn as generated.
describe('what the view draws in an old town', () => {
  const city = createCity(1225);
  // An old-town block near the start to centre the view on (found lazily, so a
  // missing old town fails each test instead of breaking the whole file).
  let found: { centre: [number, number]; sim: Building[] } | undefined;
  const oldTown = () => {
    if (found) return found;
    let centre: [number, number] | undefined;
    for (let r = 0; r < 30 && !centre; r++) for (let cz = -r; cz <= r && !centre; cz++) for (let cx = -r; cx <= r && !centre; cx++) {
      if (districtOf(1225, cx, cz) === 'oldtown') centre = [cx, cz];
    }
    expect(centre, 'an old town near the start').toBeDefined();
    const sim: Building[] = [];
    for (let cz = -5; cz <= 5; cz++) for (let cx = -5; cx <= 5; cx++) sim.push(...city.buildingsInCell(centre![0] + cx, centre![1] + cz));
    return (found = { centre: centre!, sim });
  };
  const drawn = () => cityBoxes(city, oldTown().centre[0], oldTown().centre[1], 5);

  it('there is an old town near the start, with townhouses to draw', () => {
    expect(oldTown().sim.filter((b) => b.kind === 'townhouse').length).toBeGreaterThan(20);
  });
  it('one roof per townhouse, none for any other building', () => {
    expect(drawn().roofs).toHaveLength(oldTown().sim.filter((b) => b.kind === 'townhouse').length);
  });
  it('each roof sits on its walls and is turned with its house', () => {
    const houses = oldTown().sim.filter((b) => b.kind === 'townhouse');
    expect(drawn().roofs.length, 'roofs to check').toBeGreaterThan(20);
    drawn().roofs.forEach((r, i) => {
      const b = houses[i]!;
      expect(r.bottom).toBe((b.base ?? 0) + b.height);
      expect(r.top).toBeCloseTo((b.base ?? 0) + b.height + b.roof!.rise, 9);
      expect([r.minX, r.maxX, r.minZ, r.maxZ]).toEqual([b.minX, b.maxX, b.minZ, b.maxZ]);
      expect(r.ridgeAlongX).toBe(b.roof!.ridgeAlongX);
      expect(r.angle).toBe(b.angle ?? 0);
      expect([r.pivotX, r.pivotZ]).toEqual([(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2]);
    });
  });
  it('turned buildings and their chimneys are drawn turned, about the building centre', () => {
    const sim = oldTown().sim;
    const turned = sim.filter((b) => (b.angle ?? 0) !== 0);
    expect(turned.length, 'some turned buildings to check').toBeGreaterThan(10);
    const boxes = drawn().buildings;
    sim.forEach((b, i) => {
      expect(boxes[i]!.angle ?? 0).toBe(b.angle ?? 0);
      expect([boxes[i]!.pivotX, boxes[i]!.pivotZ]).toEqual([(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2]);
    });
    const chimneyOwners = sim.flatMap((b) => (b.chimneys ?? []).map(() => b));
    drawn().chimneys.forEach((c, i) => {
      const b = chimneyOwners[i]!;
      expect(c.angle ?? 0).toBe(b.angle ?? 0);
      expect([c.pivotX, c.pivotZ]).toEqual([(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2]);
    });
  });
});

// Day 7: a home that got a present stays lit in a warm glow for the rest of the flight.
describe('delivered homes', () => {
  const city = createCity(1225);
  const sim: Building[] = [];
  for (let cz = -5; cz <= 5; cz++) for (let cx = -5; cx <= 5; cx++) sim.push(...city.buildingsInCell(cx, cz));
  const homes = sim.filter((b) => b.kind !== 'office');

  it('every building drawn names its home, so the view can find the home in sight (Day 14)', () => {
    const boxes = cityBoxes(city, 0, 0, 5).buildings;
    expect(boxes).toHaveLength(sim.length);
    sim.forEach((b, i) => expect(boxes[i]!.home, `building ${i}`).toBe(homeKey(b)));
  });
  it('nothing is lit before any delivery', () => {
    expect(cityBoxes(city, 0, 0, 5).buildings.filter((b) => b.lit)).toHaveLength(0);
  });
  it('exactly the delivered homes are lit, in the glow colour', () => {
    expect(homes.length, 'some homes to deliver to').toBeGreaterThan(2);
    const delivered = new Set([homeKey(homes[0]!), homeKey(homes[2]!)]);
    const boxes = cityBoxes(city, 0, 0, 5, delivered).buildings;
    sim.forEach((b, i) => {
      const lit = delivered.has(homeKey(b));
      expect(boxes[i]!.lit ?? false, `building ${i}`).toBe(lit);
      if (lit) expect(boxes[i]!.colour).toBe(DELIVERED_COLOUR);
      else expect(boxes[i]!.colour).not.toBe(DELIVERED_COLOUR);
    });
  });
  // Day 16, round 4: a home Karjupukki coaled is sooty until it's reclaimed.
  it('coaled homes: sooty (the coal colour), not lit', () => {
    const coaled = new Set([homeKey(homes[1]!)]);
    const boxes = cityBoxes(city, 0, 0, 5, new Set([homeKey(homes[0]!)]), coaled).buildings;
    sim.forEach((b, i) => {
      const sooty = coaled.has(homeKey(b));
      expect(boxes[i]!.coaled ?? false, `building ${i}`).toBe(sooty);
      if (sooty) expect([boxes[i]!.colour, boxes[i]!.lit ?? false]).toEqual([COALED_COLOUR, false]);
      else expect(boxes[i]!.colour).not.toBe(COALED_COLOUR);
    });
  });
});
