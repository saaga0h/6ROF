// Game rules in one place. Units: metres, seconds, radians.
// World axes: x = east, y = up, z = south. Heading 0 flies north (-z);
// positive heading turns left (counter-clockwise seen from above).

// Forward speed: thrust vs. air drag, dv/dt = AIR_DRAG·(target² − v²).
// Target is CRUISE_SPEED, or MAX_SPEED while boosting. No brakes.
export const CRUISE_SPEED = 24;
export const MAX_SPEED = 48; // S / Shift boost, also a hard cap
export const AIR_DRAG = 0.01; // per metre
export const FORWARD_SPEED = CRUISE_SPEED; // the sleigh always flies forward

// Thrusters approach their top speed with a time constant (they build up and fade).
export const CLIMB_RATE = 12; // ↑ ↓ lift
export const STRAFE_SPEED = 16; // A / D slide
export const THRUSTER_TIME = 0.5;

// Turning: keys and mouse move an aim; the nose turns toward it with inertia.
export const TURN_RATE = Math.PI / 2; // ← → swing the aim at 90° per second
export const MOUSE_SENSITIVITY = 0.0025; // radians of aim per pixel of mouse movement, times the player's sensitivity:
export const SENSITIVITY = [0.3, 4] as const; // its range (the wheel sets it)…
export const SENSITIVITY_START = 0.5; // …and where it starts (Day 16: ×0.4–0.6 suits a trackpad; it was 1.5)
export const WHEEL_NOTCH = 100; // px of scroll: one mouse wheel notch…
export const WHEEL_STEP = 1.1; // …changes it by this factor (scrolling up raises it)
export const WHEEL_LINE = WHEEL_NOTCH / 3; // px per line (Firefox counts a notch as 3 lines)
export const AIM_LEAD = 1; // the aim can be at most this far (rad) from the nose: no 720s
export const TURN_ACCEL = 5; // rad/s², how fast turn speed builds up
export const TURN_GAIN = 5; // per second, how eagerly the nose chases the aim
export const MAX_TURN_RATE = 2; // rad/s
export const LATERAL_ACCEL = 40; // m/s²: turn rate ≤ this ÷ speed, so fast = wide turns
export const SLIDE_TURN_ASSIST = 24; // m/s²: side thrusters add (inward) or remove (outward) turning force
export const MAX_PITCH = 0.7; // nose up/down limit (~40°)
export const MAX_PITCH_RATE = 1.2; // rad/s
// Joystick-style mouse (when the pointer can't be locked): cursor offset swings the aim.
export const STICK_DEADZONE = 0.1;
export const STICK_YAW_RATE = 2.4;
export const STICK_PITCH_RATE = 1.6;

export const SLEIGH_RADIUS = 1.5; // collision sphere
export const FLOOR = SLEIGH_RADIUS; // lowest altitude: skimming the street
export const CEILING = 80; // "flying low": the top of the play area

export const SPAWN_ALTITUDE = 30;

// Collisions: steeper than CRASH_ANGLE (between flight path and surface) crashes,
// shallower bounces. Stun grows with impact speed. Recovery happens on the spot.
export const CRASH_ANGLE = (35 * Math.PI) / 180;
export const BOUNCE = 0.4; // springiness of a bounce (0 = slide along, 1 = mirror)
export const KNOCK_TIME = 0.3; // the push away from a surface fades with this time constant
export const SCRAPE_LOSS = 0.5; // speed × (1 − SCRAPE_LOSS·sin(hit angle))
export const STUN_BASE = 0.5; // seconds
export const STUN_AT_MAX_SPEED = 2.5; // extra seconds when hitting at MAX_SPEED
export const RECOVER_SPEED = 12;
// Meeting the ground (flat street or a hillside) at under this angle just follows it:
// no bounce, no speed lost. Steeper: the usual bounce / crash rules.
export const GROUND_FOLLOW = (8 * Math.PI) / 180;

// City grid: each cell is one block plus half a street on every side.
// Street centre lines run along x = k·CELL and z = k·CELL.
export const STREET_WIDTH = 16;
export const BLOCK_SIZE = 40;
export const CELL = BLOCK_SIZE + STREET_WIDTH; // 56
export const MIN_BUILDING_HEIGHT = 8;
export const MAX_BUILDING_HEIGHT = 60;

// Districts: superblocks of SUPERBLOCK × SUPERBLOCK blocks are downtown
// (offices, apartments) or residential (houses, apartments on smaller lots).
export const SUPERBLOCK = 4;
export const DISTRICT_SCALE = 3; // neighbourhood size, in superblocks
// District noise cut points (measured): ~35% downtown, ~25% residential grid, ~40% old town.
export const DOWNTOWN_BELOW = 0.3935;
export const RESIDENTIAL_BELOW = 0.554;
// Old towns: narrow alleys, townhouses of 2–4 storeys under pointed roofs.
export const ALLEY_WIDTH = 10;
export const STOREY_HEIGHT = 4;
export const ROOF_PITCH = Math.PI / 6; // 30°
export const TOWNHOUSE_WIDTH = [6, 9] as const;
export const TOWNHOUSE_LENGTH = [8, 14] as const;
export const HOUSE_HEIGHT = [8, 14] as const;
export const APARTMENT_HEIGHT = [15, 35] as const;
export const OFFICE_HEIGHT = [35, 60] as const;
export const CHIMNEY_SIZE = 1.2; // square
export const CHIMNEY_MARGIN = 1; // from the roof edge
export const HOUSE_CHIMNEY_HEIGHT = 2.5;
export const APARTMENT_CHIMNEY_HEIGHT = 3;

export const SIM_HZ = 60; // fixed simulation rate
export const MAX_SUBSTEP = 1 / SIM_HZ; // longer steps are split, so nothing tunnels through walls

// Presents (gift cannon at the front, Space): a gentle lob, not a bullet.
export const GRAVITY = 9.81;
export const MUZZLE_SPEED = 12; // m/s along the nose, on top of the sleigh's own velocity
export const MUZZLE_OFFSET = 2; // presents start this far ahead of the sleigh, along the nose
export const FIRE_INTERVAL = 0.5; // seconds between presents while Space is held
export const MAX_PRESENTS = 10; // at a time; another one removes the oldest
export const CHUTE_DELAY = 1.5; // seconds of plain arc before the parachute opens
export const CHUTE_FALL_SPEED = 4; // m/s: the fastest a present falls under its parachute
export const CHUTE_DRAG = 1.5; // per second: horizontal speed fades as exp(−CHUTE_DRAG·t)
export const PRESENT_RADIUS = 0.3; // collision sphere
export const PRESENT_REST = 2; // seconds a landed present stays before it vanishes
export const PRESENT_RANGE = 150; // a resting present further than this from the sleigh vanishes at once

// Score, per present, when it lands (Day 8). A home scores once.
export const ROOFTOP_POINTS = 10; // a new home's rooftop
export const CHIMNEY_POINTS = 25; // a new home's chimney top: down the chimney
export const MISS_POINTS = -1; // street, wall, office: a present from a fresh press
export const AUTOFIRE_MISS_POINTS = -3; // the same, from a held Space: carpet-bombing costs more
export const MAX_STREAK = 5; // deliveries in a row multiply points ×1, ×2 … up to ×5; a miss or crash resets
export const STREAK_WEAR = 8; // seconds without a new delivery: the streak drops one step

// Wind (old school only): base wind plus gusts; see src/sim/wind.ts.
export const WIND_MIN = 1; // m/s, base wind
export const WIND_MAX = 5;
export const WIND_SWING = Math.PI / 4; // the base wind wanders ±45° around its prevailing direction
export const GUST_EVERY = 12; // seconds: one gust in each such slot
export const GUST_LENGTH = [2, 4] as const; // seconds
export const GUST_PEAK = [3, 10] as const; // m/s
export const GUST_SPREAD = Math.PI / 6; // a gust blows within ±30° of the base wind
export const STRONG_GUST = 6; // m/s: the part of a gust above this pushes the sleigh

// The cold engine (Day 11): see src/sim/engine.ts. Heat goes from 1 (warm)
// to 0 (cold); fuel from FUEL_TANK (full) to 0.
export const FUEL_TANK = 100;
export const FUEL_BURN = 2.5; // per second of boost: a full tank is 40 s of boost
export const BOOST_HEAT = 0.1; // heat per second while boosting
export const COOL_LOW = 1 / 200; // heat per second cruising on the street…
export const COOL_HIGH = 3 / 200; // …and at the ceiling (straight line between)
export const SPUTTER = 0.25; // below this heat the engine sputters (weaker), at 0 it stalls
export const GLIDE_SPEED = 18; // m/s: a stalled sleigh slows to this
export const LEAK_RATE = 4; // fuel a second a crash leaks, while stunned (Day 12)
export const GLIDE_SINK = 4; // m/s: a stalled sleigh sinks this fast (less while it only sputters)

// Fuel canisters (Day 11): a reward for a streak; see src/sim/canister.ts.
export const DROP_STREAK = 3; // reaching this streak drops one
export const CANISTER_FUEL = 30; // fuel in one (the tank still holds at most FUEL_TANK)
export const CATCH_RADIUS = 4; // m, sleigh centre to canister centre
export const CANISTER_RADIUS = 0.5; // m: it lands when this touches the ground or a rooftop
export const DROP_HEIGHT = 60; // m above the ground where it drops
export const DROP_ANGLE = [Math.PI / 6, Math.PI / 2] as const; // off the nose, left or right
export const DROP_DISTANCE = [60, 150] as const; // m over the ground from the sleigh
export const MIN_FALL = 10; // s: it never drops where it would land sooner

// Karjupukki (Day 16): the boss, won over with presents; see src/sim/boss.ts.
export const ROW_FIVE = 5; // every this many deliveries in a row is a ×5 streak
export const BOSS_FIVES = 3; // ×5 streaks behind you before the next one brings him…
export const BOSS_AFTER = 180; // …and not before this many seconds into the run
export const BOSS_BACK = 90; // s after he flew off (not won over) until he's announced again
export const BOSS_WARNING = 5; // s between his announcement and his arrival
export const BOSS_AHEAD = 70; // m ahead of the sleigh where he arrives
export const BOSS_HEIGHT = 62; // m above the ground at the lowest: over every rooftop
export const BOSS_TOP = CEILING - 2; // m above the ground at the highest
export const BOSS_BELOW = 10; // m below the sleigh he holds himself (within those)
export const BOSS_CLIMB = 8; // m/s he climbs or sinks toward that
export const BOSS_SPEED = CRUISE_SPEED; // m/s along his course
export const BOSS_BODY = { behind: 4, ahead: 20, halfWidth: 3, under: 2.5, over: 2 }; // m: his sleigh and boars, solid (from him, along the way he faces)
export const BOSS_WEAVE = 8; // m to either side of his course…
export const BOSS_WEAVE_PERIOD = 6; // …and back, every this many seconds
export const BOSS_TIME = 60; // s he stays
export const BOSS_RADIUS = 4; // m: a present this close to his sleigh is a gift
export const BOSS_GIFTS = 5; // gifts that win him over (easy)…
export const BOSS_GIFTS_HARD = 7;
export const BOSS_GIFTS_OLDSCHOOL = 9;
export const BOSS_BONUS = 2000; // …for these points, and the run ends there, won…
export const FUEL_POINTS = 10; // …plus these per unit of fuel left (as the HUD rounds it up)
export const HIRED_DELIVERIES = 20; // a near-perfect win: at least this many deliveries,…
export const HIRED_RATE = 0.95; // …at least this share of landed presents delivered, and no crash at all
export const COAL_EVERY = 2; // s between his lumps of coal
export const COAL_SPEED = 30; // m/s, in a straight line
export const COAL_SPREAD = 4; // m: how far off his aim can be (not a sure hit; easy and hard)
export const COAL_SPREAD_OLDSCHOOL = 3; // m: old school, a better aim
export const BOSS_SEEK = 300; // m: the homes with your presents he goes for, within this
export const BOSS_TURN = 0.6; // rad/s he turns toward one
export const SOOT_REACH = 10; // m across the ground: passing this close over one, he coals it…
export const SOOT_EVERY = 2; // …at most one every this many seconds
export const COAL_LIFE = 4; // s a lump flies before it's gone
export const COAL_RADIUS = 0.3; // m
export const COAL_HIT = 2; // m, sleigh centre to lump: a hit
export const COAL_STUN = 1.5; // s stunned by a hit
