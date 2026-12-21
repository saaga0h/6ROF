# Architecture

How the game works, how a key press becomes sleigh movement on screen, and a
handover for the next person (or AI session) picking this up.

## How the game works

Three layers, and data only flows one way:

| Layer | Where | Job |
|---|---|---|
| Rules (sim) | `src/sim/` | Pure TypeScript, no DOM, no three.js. `step(sleigh, controls, seconds, city)` returns the next `Sleigh` state; `stepPresents(cannon, sleigh, fire, seconds, city)` the next `Cannon` (presents in the air, homes delivered to). A `Run` (`src/sim/run.ts`) holds both plus the run's clock: `stepRun()` steps them and ends the run when the engine has stalled and the sleigh is down; `newRun()` starts over. Engine heat and fuel (`src/sim/engine.ts`) are part of the `Sleigh` and change in `step()`. Every tuning number lives in `src/sim/config.ts`. |
| Wiring | `src/main.ts` | Browser events → `held` keys / mouse aim; fixed 60 Hz clock → `tick()` → `stepRun` (the sleigh, then its presents, then a fuel canister; the wind on old school); state → view + HUD; the end screen, FLY AGAIN / NEW RUN and the best score. Also the `window.__game` test hook. It only wires: the HUD's text comes from `src/render/hud.ts`, the feed's from `feed.ts`, drawing between ticks from `render/blend.ts`, what's kept in the browser goes through `src/storage.ts`, and sound cues from `render/sound.ts` are played by `src/audio.ts`. |
| View | `src/render/` | three.js. `view.render(sleigh, controls, dt, cannon, marker, air, canister)` reads the state and draws it; it never changes it. Look-only effects (banking, camera lag) live here. |

The sim never sees a key or a pixel: it only sees a `Controls` object (eight
booleans) and an elapsed time. That is why the rules can be tested in Node
without a browser.

### Which file does what

```mermaid
flowchart LR
    IN["Keyboard / mouse"] --> MAIN["src/main.ts<br/>events, held keys,<br/>60 Hz tick(), draw()"]
    MAIN -->|"controlsFromKeys(held)"| INP["src/sim/input.ts<br/>keys → Controls"]
    INP -.->|"Controls"| MAIN
    MAIN -->|"aim(), stickAim()"| FL["src/sim/flight.ts<br/>aim(), step() → substep():<br/>fly(), then ceiling, ground, buildings"]
    MAIN -->|"stepRun(run, Controls)"| RUN["src/sim/run.ts<br/>Run: sleigh, cannon, clock;<br/>the end; newRun()"]
    RUN -->|"step(sleigh, Controls)"| FL
    EN["src/sim/engine.ts<br/>heat, fuel, sputter, stall"] -.-> FL
    RUN -->|"streak reached ×3:<br/>dropCanister(), fall()"| CA["src/sim/canister.ts<br/>fuel canisters"]
    CFG["src/sim/config.ts<br/>all the numbers"] -.-> FL
    CO["src/sim/collide.ts<br/>building, roof and chimney shapes"] -.-> FL
    CO -.-> PR
    RUN -->|"stepPresents(cannon, sleigh,<br/>Controls.fire)"| PR["src/sim/presents.ts<br/>cannon, fall, delivery"]
    CFG -.-> PR
    RUN -.->|"next Run"| MAIN
    MAIN -->|"state + Controls + Cannon + canister,<br/>once per screen refresh"| VIEW["src/render/view.ts: scene + chase camera<br/>parts: ground, buildings, smoke, sleigh,<br/>presents, canister, marker (one file each)<br/>draw only"]
    VIEW --> PX["canvas"]
    LV["src/sim/levels.ts + wind.ts<br/>helpers per level, wind on old school"] -.-> MAIN
    MAIN -->|"each tick: updateFeed(feed, now,<br/>newsOf(prev, run))"| FEED["src/render/feed.ts + comments.ts<br/>the feed and its comments"]
    FEED -.->|"feedHtml(): the lines on screen"| MAIN
    MAIN --> HTML["HUD, feed, start / end screens<br/>(HTML over the canvas)"]
    HUD["src/render/hud.ts<br/>HUD text"] -.-> MAIN
    BL["src/render/blend.ts<br/>between two ticks"] -.-> MAIN
    ST["src/storage.ts<br/>best, level, sensitivity, mute"] -.-> MAIN
    MAIN -->|"each tick: cuesOf(before, run)"| SND["src/render/sound.ts<br/>sound cues + recipes (data)"]
    SND -.->|"cues, unless muted"| AU["src/audio.ts<br/>Web Audio: FM bells, noise, reverb"]
```

## From input to movement, in time order

Two clocks run in `src/main.ts`:
- **tick**, exactly every 1/60 s (`SIM_HZ`; an accumulator in the `requestAnimationFrame` loop): `tick()` → `stepRun()` → `step()`. Only ticks move the sleigh. A long gap counts as at most 0.25 s (15 ticks), so the game never fast-forwards after a pause.
- **draw**, once per screen refresh: `draw()` → `blendSleigh(prev, sleigh, t)` (`render/blend.ts`) → `view.render()` + HUD. Only reads the state.

Keys never act on the event: `keydown` just adds the code to `held` (only
`GAME_KEYS`, and starts the game if it isn't running). Esc, losing focus,
losing the pointer lock or the page being hidden (another tab, minimised)
pauses, and pausing clears `held`. The next tick
reads `held`. The one input that acts on the event is the pointer-locked mouse.

Inputs split by *mechanism*: **steering** (mouse, ← →) moves an aim that the
nose then chases; **thrusters** (↑ ↓, A D, S / Shift) ease toward a target speed.
↑ ↓ are lift thrusters — they change altitude, not the nose's pitch.

In the diagrams below, `main.ts` → `flight.ts` / `presents.ts` is shorthand:
`tick()` calls `stepRun()` in `src/sim/run.ts`, which calls `step()`, then
`stepPresents()`, then moves or drops a fuel canister.

### Steering: mouse and ← →

```mermaid
sequenceDiagram
    actor P as Player
    participant M as main.ts
    participant I as input.ts
    participant F as flight.ts
    participant V as view.ts

    alt mouse, pointer locked (delta mode)
        P->>M: mousemove (movementX, movementY)
        M->>F: aim(sleigh, dx × sensitivity, dy × sensitivity)
        F-->>M: aim moved now (at most 1 rad from the nose), nose unchanged
    else mouse, no lock (stick mode)
        P->>M: mousemove (cursor position)
        Note over M: stickX, stickY = offset from the centre
    else ← → keys
        P->>M: keydown ArrowLeft
        Note over M: held += ArrowLeft, nothing moves yet
    end

    loop every tick (1/60 s)
        opt stick mode
            M->>F: stickAim(sleigh, stickX, stickY, 1/60 × sensitivity)
        end
        M->>I: controlsFromKeys(held)
        I-->>M: Controls (left / right)
        M->>F: step(sleigh, controls, 1/60, city)
        Note over F: fly(): ← → swing the aim at TURN_RATE<br/>nose chases the aim: turn rate ≤ LATERAL_ACCEL ÷ speed<br/>pitch chases the aim's pitch (only the mouse moves it)<br/>then move, then underCeiling(), onGround(), offBuildings()
        F-->>M: next Sleigh (heading, pitch, x, y, z)
    end

    loop every screen refresh
        M->>V: render(blendSleigh(prev, sleigh, t), controls, dt)
        Note over V: bank into turns and slides, camera eases after the nose (looks only)
    end
```

The aim jumps; the nose catches up over the next ticks. That lag is the
"inertia" in the flight model, and it is why a turn shows up on screen a few
frames after the input. While crashed, `step` only counts down to recovery,
but `aim()` still works, so the player picks the direction they recover in.

### Thrusters: ↑ ↓ lift, A D slide, S / Shift boost

```mermaid
sequenceDiagram
    actor P as Player
    participant M as main.ts
    participant I as input.ts
    participant F as flight.ts

    P->>M: keydown ArrowUp / KeyA / KeyS
    Note over M: held += code, nothing moves yet

    loop every tick while the key is held
        M->>I: controlsFromKeys(held)
        I-->>M: Controls (up / slideLeft / boost = true)
        M->>F: step(sleigh, controls, 1/60, city)
        Note over F: ↑ ↓: lift eases toward ±CLIMB_RATE (THRUSTER_TIME)<br/>A D: slide eases toward ±STRAFE_SPEED (same THRUSTER_TIME)<br/>and adds or removes turning force (SLIDE_TURN_ASSIST)<br/>S / Shift: speed rises toward MAX_SPEED against AIR_DRAG
        F-->>M: next Sleigh (y / x, z / speed)
    end

    P->>M: keyup
    Note over M: held -= code

    loop every tick after release
        M->>F: step(sleigh, controls with that key false, 1/60, city)
        Note over F: lift and slide fade to 0 (THRUSTER_TIME)<br/>drag slows speed back toward CRUISE_SPEED, no brakes
    end
    Note over M: drawing works as in the steering diagram
```

Thrusters build up and fade, so a short tap moves the sleigh less than
`speed × time` would suggest: ↑ for ½ s climbs 2.2 m, not 6 m.

### Presents: Space

```mermaid
sequenceDiagram
    actor P as Player
    participant M as main.ts
    participant F as flight.ts
    participant G as presents.ts
    participant V as view.ts

    P->>M: keydown Space
    Note over M: held += Space, nothing fires yet

    loop every tick (1/60 s)
        M->>F: step(sleigh, controls, 1/60, city)
        F-->>M: next Sleigh (Space changes nothing here)
        M->>G: stepPresents(cannon, sleigh, controls.fire, 1/60, city)
        Note over G: 1. move every present: arc for CHUTE_DELAY, then parachute<br/>(fall ≤ CHUTE_FALL_SPEED, sideways speed fades by CHUTE_DRAG)<br/>2. touching ground / wall / rooftop / chimney: stop, rest PRESENT_REST<br/>resting on a home's rooftop: add homeKey(home) to delivered<br/>3. remove: rested out, or resting > PRESENT_RANGE from the sleigh<br/>4. Space held and cooldown over: fire (sleigh velocity + MUZZLE_SPEED<br/>along the nose), cooldown = FIRE_INTERVAL, keep MAX_PRESENTS newest
        G-->>M: next Cannon (presents, delivered)
        opt landing-marker helper on (easy)
            M->>G: predictLanding(sleigh, city, delivered)
            G-->>M: where a present fired now would rest, and whether it delivers
        end
    end

    loop every screen refresh
        M->>V: render(…, cannon with presents blended between ticks, marker)
        Note over V: boxes, parachutes, fading trails (look only)<br/>delivered homes glow (cityBoxes marks them lit)<br/>marker: a headlight on the spot (gold = would deliver, grey = miss)<br/>+ the home in sight: a pulsing gold highlight
    end
```

Releasing Space resets the cooldown, so a new press fires at once; holding it
fires every `FIRE_INTERVAL`. A falling present always finishes its fall, even
out of sight, so a delivery is never lost to distance. `delivered` keeps homes
by where they stand (`homeKey`), not by object, so it would survive a fixed map.

**Score** (Day 8): `touchDown()` says what a landing present touched
(`Outcome`: chimney, rooftop, again or miss); `stepPresents` turns it into
points once, on the landing tick, adds them to `Cannon.score` and lists the
step's landings in `Cannon.scored`. A present on a chimney top is removed at
once (down the chimney). Autofire is known at firing time: Space was already
held on the step before (`Cannon.firing`). `main.ts` feeds `scored` into the
feed (`src/render/feed.ts`) on the game clock and draws `#score` / `#feed`.
The streak lives in the cannon too (`Cannon.streak`): a new delivery adds one
(up to `MAX_STREAK`) and scores × the streak; a miss, or the sleigh being
crashed, resets it and reports the broken streak once in `Cannon.lostStreak`.
`Cannon.streakClock` counts game time since the last new delivery: every
`STREAK_WEAR` seconds the streak drops one step (not reported as lost).

**Levels** (`src/sim/levels.ts`) choose which *helpers* are shown, and
`rulesFor()` the one rule a level changes: wind, on old school only. Easy:
landing marker + glow; hard (default): glow; old school: glow + wind.
**Wind** (`src/sim/wind.ts`) is a pure function of seed and game time
(`windAt(seed, t)` on the run's clock, `Run.time`), so replays match. `stepPresents`
takes it (presents drift toward the air's speed under the parachute) and so
does `step` (only `gustPush()`, the part of a gust over `STRONG_GUST`, moves
the sleigh). The arc before the parachute is never pushed: diving so the
present lands within `CHUTE_DELAY` beats the wind, on purpose (the user: diving
is the old school skill); `presents.test.ts` pins it. The view gets the air's speed for snow drift and chimney smoke. `main.ts` reads `?level=`, else the choice
remembered from the start-screen buttons (`localStorage`, through `src/storage.ts`), else hard. The marker
is `predictLanding()`: the same flight code as a real present, run ahead in the
same 1/60 s steps, so it is exact; it costs ~1 ms per tick from high up.

## Where to change things

| You want to change… | Edit |
|---|---|
| How fast / how sharply the sleigh flies (speeds, turn rate, lift, drag, ceiling, crash angle) | `src/sim/config.ts` — numbers only (constants below) |
| How it moves (thrust, turning toward the aim, collisions, bounces, crash + recovery) | `src/sim/flight.ts` — `step()` → `substep()`: `fly()` (turning, speed, thrusters, engine, the move), then `underCeiling()`, `onGround()`, `offBuildings()`; `stunned()` while crashed; `impact()` (bounce or crash) and `recover()` |
| The shape of buildings, pointed roofs and chimneys for collisions | `buildingContact()` in `src/sim/collide.ts` (shared by the sleigh, presents and canisters); `clamp`, `wrapAngle`, `Vec` in `src/sim/math.ts`; `groundAt()` in `src/sim/city.ts` |
| Which key does what | `src/sim/input.ts` — `GAME_KEYS` and `controlsFromKeys()` |
| Mouse feel (sensitivity, delta vs. stick) | `aim()` / `stickAim()` in `src/sim/flight.ts`; mode switching in `src/main.ts` |
| How it looks while moving (camera, banking) | `src/render/camera.ts` and `follow()` in `src/render/view.ts`; banking in `src/render/sleigh.ts` |
| Adding something to draw | a new part in `src/render/` like `marker.ts` (an `object` for the scene and a `draw()`), added and drawn in `createView()` in `view.ts`; anything tests need goes in `ViewStats` |
| How presents fly, land and deliver (cannon, parachute, what counts as a home) | `src/sim/presents.ts`, numbers in `config.ts` (`MUZZLE_SPEED`, `CHUTE_*`, `FIRE_INTERVAL`, `PRESENT_*`) |
| How presents and delivered homes look (parachute, trail, glow) | `src/render/presents.ts`; the landing marker's headlight in `src/render/marker.ts`, the home in sight (gold light added over its box; its pulse in `src/render/homeInSight.ts`) in `src/render/buildings.ts`; a delivered home's colour (`DELIVERED_COLOUR`) in `src/render/cityBoxes.ts`, its glow (emissive) on `litBuildings` in `src/render/buildings.ts` |
| How the city and the ground are drawn (boxes, outlines, roofs, terrain, street lines, how far) | `src/render/buildings.ts`, `src/render/ground.ts`; which boxes and `VIEW_CELLS` in `src/render/cityBoxes.ts`; the sky dome and stars in `src/render/sky.ts` |
| What each difficulty level shows; adding a helper | `src/sim/levels.ts` (one flag per helper), then use it in `main.ts` / the view |
| Points per landing, what counts as a hit, miss or again | `touchDown()` / `pointsFor()` in `src/sim/presents.ts`, numbers in `config.ts` (`*_POINTS`) |
| Feed words (points lines, fuel lines) | `WORDS`, `FUEL_LINES` in `src/render/feed.ts`; score/feed layout in `index.html` (`#side`) |
| Residents' comments: the lists, handles, how many per home size, mood | `src/render/comments.ts` (fixed, kid-safe lists; `comments.test.ts` checks them) |
| The feed: how long lines stay, how many show, when they dim, the comment queue (`PACE`, `MAX_WAITING`) | `src/render/feed.ts` (`updateFeed()`, `queue()`, `showFeed()`, `feedHtml()`; `FEED_LIFE`, `FEED_LINES`, `DIM_AFTER`) |
| What news the feed gets from a tick | `newsOf(before, run)` → `FeedNews` in `src/render/feed.ts`; a new kind of news is a new `FeedNews` field |
| Viewers on the engine: when they speak (sputter, stall, empty) and how often | `engineNews()` and `updateFeed()` in `src/render/feed.ts`; their lines in `POOLS.sputter`, `.stall`, `.empty` in `comments.ts` |
| A crash's fuel leak in the feed: the "Fuel leak −n" line and the street's comments | `crashLeak()` and `updateFeed()` in `src/render/feed.ts`; `leakComments()` and `POOLS.leak` in `comments.ts`; the leak itself is `leakAhead()` / `LEAK_RATE` in `src/sim/engine.ts` |
| Wind strength, gusts, what a gust does to the sleigh | `src/sim/wind.ts`, numbers in `config.ts` (`WIND_*`, `GUST_*`, `STRONG_GUST`) |
| Chimney smoke, snow drift | `src/render/smoke.ts`, `stepSnow()` in `src/render/snow.ts` |
| The cold engine: how fast it warms and cools (and by height), the fuel, a crash's fuel leak, sputtering and the stalled glide | `src/sim/engine.ts`, numbers in `config.ts` (`FUEL_*`, `BOOST_HEAT`, `COOL_*`, `SPUTTER`, `GLIDE_*`, `LEAK_RATE`); used in `fly()` and `stunned()` in `flight.ts` |
| Fuel canisters: when one drops (the streak), where, how it falls, what a catch gives | `stepRun()` in `src/sim/run.ts`; `src/sim/canister.ts`, numbers in `config.ts` (`DROP_*`, `CANISTER_*`, `CATCH_RADIUS`, `MIN_FALL`); the feed lines in `updateFeed()` (`src/render/feed.ts`); how it looks (can, parachute, light column) in `src/render/canister.ts` |
| What a run is, when it ends, what a new run resets; best score | `src/sim/run.ts`; the end screen, FLY AGAIN, NEW RUN and best score in `src/main.ts` (`newRunNow()`, `endRun()` re-reads it; a `storage` listener follows other tabs), kept with `load()` / `save()` from `src/storage.ts`, layout in `index.html` (`#over`, `#best`, `#fuel`, `#newrun`) |
| How the exhaust flame shows the heat (size, colour, flicker) | `flameFor()` in `src/render/flame.ts`; the cone in `makeSleigh()` in `src/render/sleigh.ts` |
| Tick rate | `SIM_HZ` in `src/sim/config.ts` |
| Pause | `src/main.ts` (`pause()`, `start()`) |
| HUD text (score, best, fuel, ALT / HDG / SPD, the keys line, CRASHED!) | `src/render/hud.ts`; put on the page in `draw()` in `src/main.ts` |
| Drawing smoothly between ticks | `blendSleigh()`, `blendPresents()` in `src/render/blend.ts` |
| How the bot plays (cruising height, when it turns, boosting, chasing canisters, looking ahead); which cities and levels the balance report plays | `createBot()` in `src/bot/bot.ts` (its numbers at the top); `SEEDS`, `LEVELS` in `tests/balance/balance.test.ts` |
| Sound: which moments make one, what each sounds like, mute | `cuesOf()` and `recipe()` in `src/render/sound.ts`; playing (Web Audio, started at the first cue; FM bells, filtered noise, vibrato, one reverb) in `src/audio.ts`, where `createMixer()` also plays into an offline context to listen without the game; M, the remembered mute and `play()` in `src/main.ts` |

A movement change normally touches `config.ts` or `flight.ts` and its tests;
nothing in `src/render/` needs to change for the sleigh to move differently.

The tuning knobs in `src/sim/config.ts`, and the traps:
- **Climb (↑ ↓):** `CLIMB_RATE` (top lift speed, m/s) and `THRUSTER_TIME` (how
  fast lift builds up). `THRUSTER_TIME` is shared with the A/D slide
  thrusters, so changing it changes sliding too. Climbing faster also reaches
  the ceiling (`CEILING`, 80 m above the ground) sooner; at the ceiling the
  lift is cut to zero.
- **Turning:** `TURN_RATE` (how fast ← → swing the aim), `AIM_LEAD` (how far
  the aim may lead the nose), `TURN_GAIN` / `TURN_ACCEL` (how eagerly the nose
  follows), `LATERAL_ACCEL` and `SLIDE_TURN_ASSIST` (sideways force), and
  `MAX_TURN_RATE` (cap). The nose turns at most
  `(LATERAL_ACCEL ± SLIDE_TURN_ASSIST) ÷ speed`, capped at `MAX_TURN_RATE`
  (see `fly()`). With today's numbers, at cruise (24 m/s):
  - no slide: 40 ÷ 24 ≈ 1.67 rad/s — under the 2 rad/s cap, so raise `LATERAL_ACCEL` for tighter turns;
  - sliding into the turn: (40 + 24) ÷ 24 ≈ 2.67 → capped at 2, so here `MAX_TURN_RATE` is what limits it.
  So "turn more sharply" can mean several knobs — ask which feel is wanted.
- **Speed:** `CRUISE_SPEED`, `MAX_SPEED`, `AIR_DRAG`.

A rule that depends on *combinations* (e.g. "turn tighter only while ↑ is
held") is not a number: it is new logic in `fly()` plus new tests.

## How the bot plays

The bot (`src/bot/bot.ts`) is a player made of code, used only by its tests
and the balance report. It plays like a person at the keyboard, but without
the browser: each tick it picks `Controls`, and the run steps by the game's
own `stepRun()`, so it can't break a rule. A whole run takes ~12 s.

```mermaid
sequenceDiagram
    participant P as playRun(seed, level)
    participant B as the bot
    participant R as stepRun (the rules)
    loop every tick, until the run ends or the 15 min limit
        P->>B: controls(run, wind)
        B->>B: steer: cruise diagonally high up, or chase a canister; boost if cold
        B->>B: look 1 s ahead with step(): would it hit something? climb / turn away
        B->>B: predictLanding (every 3rd tick): a new home? fire one press
        B-->>P: Controls
        P->>R: stepRun(run, Controls)
        R-->>P: next run (count shots, deliveries, misses, crashes, catches)
    end
```

## How the movement tests reach the rules

Unit tests skip the browser and both clocks: they call `step()` directly, and
no frame is ever drawn.

```mermaid
sequenceDiagram
    participant U as unit test (Vitest, Node)
    participant H as hold() in tests/unit/helpers.ts
    participant F as flight.ts

    U->>H: hold(spawnSleigh(), UP, 0.5)
    loop 30 times (½ s at 60 Hz)
        H->>F: step(s, UP, 1/60, EMPTY city)
        F-->>H: next Sleigh
    end
    H-->>U: Sleigh
    Note over U: expect y ≈ 32.207, worked out on paper<br/>no browser, no canvas, no frame drawn
```

E2E tests use the real page and real key events, but `?test` freezes the clock:
nothing moves until the test calls `__game.advance(n)`.

```mermaid
sequenceDiagram
    participant E as e2e test (Playwright)
    participant M as main.ts (page opened with ?test)
    participant F as flight.ts

    E->>M: keyboard.down(ArrowUp)
    Note over M: held += ArrowUp, clock frozen, nothing moves
    E->>M: __game.advance(30)
    loop 30 ticks
        M->>F: step(sleigh, controlsFromKeys(held), 1/60, city)
        F-->>M: next Sleigh
    end
    M->>M: draw() once
    E->>M: __game.state()
    M-->>E: Sleigh
    Note over E: expect y ≈ 32.207 and HUD shows ALT 032
```

Both check the same hand-worked numbers, so the e2e tests prove the whole
keyboard → `held` → `controlsFromKeys` → `step` chain, and the unit tests pin
the rules themselves.

## Handover

**Open the game**
```sh
npm ci                     # once (or npm install)
npm run dev                # http://localhost:5173 — click to fly; ?seed=42 for another city
```
Live build: https://saaga0h.github.io/6ROF/ (deployed from `main` by CI after all tests pass).
Useful URL flags: `?test` (frozen clock, drive with `window.__game.advance(n)`; `__game.drop()` drops a fuel canister),
`?seed=n`, `?level=easy|hard|oldschool`, `?snow=0`, `?mouse=delta|stick`.

**Run the tests**
```sh
npm test                                   # unit (Vitest)
npx vitest run tests/unit/flight.test.ts   # one file
npx playwright install chromium            # once, for e2e
npm run test:e2e                           # e2e (Playwright); builds + serves fresh on :4174
npm run test:all                           # typecheck + unit + e2e — what CI runs
npm run balance                            # the bot plays whole runs and prints how they went (~2 min; checks nothing)
```

**Tests that guard sleigh movement and presents** (counts from the 2026-12-21 run: 513
unit tests in 35 files, ~16 s, most of it the bot playing a whole run per level, side by side; 72 e2e tests in 14 files, ~18 s locally; all green):

| File | Tests | What it pins down |
|---|---|---|
| `tests/unit/flight.test.ts` | 26 | spawn, lift, turning toward the aim, ceiling/floor, crash basics |
| `tests/unit/thrusters.test.ts` | 49 | A/D slides, boost and drag, mouse aim and joystick, speed-limited turning, key mapping |
| `tests/unit/collision.test.ts` | 33 | bounce vs. crash angles, stun, recovery |
| `tests/unit/hills-flight.test.ts` | 9 | following the ground over hills |
| `tests/unit/roofs-collision.test.ts`, `chimney-collision.test.ts` | 11 + 4 | pointed roofs, chimneys |
| `tests/unit/camera.test.ts` | 5 | chase-camera easing (look only) |
| `tests/unit/presents.test.ts` | 38 | Space fires, cannon velocity, hold/repeat/cap, arc + parachute numbers, landing, walls, delivery, range, landing marker (exact vs. a real present, the home it would deliver to), drifting in the wind |
| `tests/unit/levels.test.ts` | 9 | which helpers each level shows, wind on old school only; URL vs. remembered vs. default |
| `tests/unit/scoring.test.ts` | 26 | points per landing: rooftop, chimney (gone at once), again, misses (press vs. autofire), scores once, cap, far away; streak ×1…×5, broken by a miss or crash, worn down every 8 s; which home |
| `tests/unit/feed.test.ts` | 40 | feed line format and words per kind, 8 s lifetime, 16 lines on screen, the queue (news at once, comments 0.5 s apart, at most 20 waiting), comments shown when due; streak suffix, "streak lost" line; fuel canister lines; engine news (sputter, stall, empty) and the viewers' comments on it, not repeated while in the feed; a crash's "Fuel leak −n" line and the street's queued comments; a tick's news read off the run (`newsOf`), the list's HTML (`feedHtml`) |
| `tests/unit/hud.test.ts` | 11 | SCORE / BEST / FUEL text; ALT / HDG / SPD (compass points, height above a hill, 0 while crashed); the keys line (♪ OFF when muted); CRASHED! |
| `tests/unit/sound.test.ts` | 16 | which moments make a sound (deliveries by streak step, miss, parachute, crash, canister, stall) and what each sounds like (short, never loud even layered; sleigh bells growing up the streak, a low flump, a rising fwump, thump + crunch + bells, a falling whistle, rising bubbles, slowing putts; the reverb) |
| `tests/unit/blend.test.ts` | 7 | drawing between ticks: halfway, the heading the short way, exactly the latest at t ≥ 1, no blend across a crash or a jump; presents by id |
| `tests/unit/storage.test.ts` | 3 | the browser's storage: save and load; blocked or missing storage never throws |
| `tests/unit/comments.test.ts` | 21 | residents per home size, trickle timing, mood per delivery, hype, again, passers-by; kid-safe lists and handles; engine lines say boost, empty-tank lines point at fuel drops; the street on a fuel leak (1–2, about the leak, trickling in) |
| `tests/unit/engine.test.ts` | 27 | engine heat: boost warms, cruising cools (faster high up), stunned cools; fuel: ~40 s of boost, empty tank does nothing; sputtering (weaker, sinks); stalled (no climbing, a gentle glide, boost revives it with fuel); a crash leaks fuel while stunned (4/s, ~7 at cruise, ~12 at full speed, none on a bounce), `leakAhead` |
| `tests/unit/run.test.ts` | 23 | a new run (warm, full tank), a tick of the run, the end (stalled + down, fuel or not), nothing moves after; pacing (never boosting ~2 min, 1 s in 4 ~4, held boost sooner, low outlasts high); fuel canisters (dropped on reaching ×3, one at a time, caught within 4 m: +30 fuel and warm, lost on landing); best score |
| `tests/unit/canister.test.ts` | 9 | where a canister drops (cone ahead, 60 m up, same seed same spot), 10 s of falling in the real city, falling and drifting, landing on street or rooftop; reachable by a sleigh flying at it (90 drops) |
| `tests/unit/flame.test.ts` | 6 | the exhaust flame: orange → blue and smaller as it cools, bigger boosting, steady vs. flickering, none when stalled |
| `tests/unit/wind.test.ts` | 24 | base wind and gusts over 10 min (bounds, slow change, no jumps), what pushes the sleigh, never into a wall |
| `tests/unit/city-boxes.test.ts` | 11 | what the view draws, incl. delivered homes lit (2), each building's home |
| `tests/unit/bot-easy.test.ts`, `bot-hard.test.ts`, `bot-oldschool.test.ts` | 1 + 1 + 1 | a whole run per level, each in its own file so they play side by side (checks in `bot-checks.ts`): every shot delivers on easy and hard (10+ homes, a canister caught, ≤ 2 crashes), old school still scores; it ends or hits the limit |
| `tests/unit/bot.test.ts` | 3 | the bot's spec, on short runs: the 15 min limit and a run stopped by it; easy = hard (2 min); same seed, same run |
| `tests/unit/home-in-sight.test.ts` | 3 | the home in sight's pulse: every 1.6 s, 0.12–0.3 gold light, smooth |
| `tests/e2e/flight.spec.ts` | 20 | real keys + mouse → movement and HUD in the browser; the first mouse event after each click to fly (pointer lock) moves nothing |
| `tests/e2e/rooftops.spec.ts` | 5 | the view really draws every building and chimney near the sleigh, at the start and far out, and old-town roofs (`__game.view()`) |
| `tests/e2e/hills.spec.ts` | 2 | altitude HUD and hill following in the browser |
| `tests/e2e/presents.spec.ts` | 3 | real Space presses: fire, fall and vanish, hold/repeat |
| `tests/e2e/sound.spec.ts` | 2 | a real delivery asks for a "pff" then its chime; M mutes, shown and remembered (`__game.sounds()`: nothing is listened to) |
| `tests/e2e/levels.spec.ts` | 8 | level picker remembered, URL wins; marker on easy only; the headlight draws nothing over the sleigh and lights a pool on the street with no dark cross (canvas pixels, easy vs. hard); the home in sight glows and pulses on easy, never on hard; glow after a real delivery |
| `tests/e2e/score.spec.ts` | 4 | SCORE top right; −1 and −7 over the street; a real delivery in the feed |
| `tests/e2e/pause.spec.ts` | 4 | hidden page (Page Visibility API) or lost focus pauses: start screen, keys let go, sleigh stops; no fast-forward on return; the start screen's tip (keep the engine warm, deliveries for fuel) |
| `tests/e2e/restart.spec.ts` | 7 | a stalled engine ends a run: end screen, frozen; FLY AGAIN without a reload (refuelled); best score across runs, reloads and levels, and in two tabs (never lowered, shown live); NEW RUN and level change mid-run |
| `tests/e2e/engine.spec.ts` | 4 | FUEL under the score counts down only while boosting; the flame warm → boost → cool → stalled; a sputtering engine gets viewers' comments; a crash leaks fuel: FUEL counts down while stunned, the feed line, the street's comments |
| `tests/e2e/canister.spec.ts` | 2 | a drop (via `__game.drop()`, ?test only): feed line, canister and light column drawn; caught with real keys (+30 FUEL, warm), or lost |
| `tests/e2e/journey.spec.ts` | 1 | a player's whole run with real keys: open, climb / turn / boost, deliver a present to the home in sight (score, feed, jingle), the run ends (end screen, NEW BEST!, frozen), FLY AGAIN gives a fresh run whose feed never shows the old run's lines |
| `tests/e2e/wind.spec.ts` | 3 | wind on old school only; a real present lands elsewhere in it; smoke on every level |

When you change a movement rule: work out the new expected numbers on paper
first (see AGENTS.md, "Writing tests that can fail"), update the tests, see
them go red, then change `config.ts` / `flight.ts`. The same hand-worked
number often appears in several files, unit *and* e2e, and in mirrored forms.
Grep for every value the changed constant feeds:
- `CLIMB_RATE` / `THRUSTER_TIME`: the ½ s climb `32.207` and dive `27.793`
  (`flight.test.ts`, `thrusters.test.ts`, `e2e/flight.spec.ts`); slide distances too for `THRUSTER_TIME`.
- `LATERAL_ACCEL` / `SLIDE_TURN_ASSIST` / `MAX_TURN_RATE`: the turn-rate
  formulas `40 / 24`, `(40 + 24) / 48`… and the 2 rad/s cap in
  `thrusters.test.ts`, plus heading / `HDG` checks in `e2e/flight.spec.ts`.

`grep -rn "32.207\|27.793" tests` finds the climb ones.

**Not covered by tests yet** (known gaps on the input path):
- How a *person* plays: the bot aims perfectly (it knows where a present will land on every level), so its runs are the best case, not a typical one, and easy and hard look the same to it.
- How the sounds really sound, and that Web Audio plays them (`src/audio.ts`; `?test` is silent): checked by ear, from WAVs rendered offline with `createMixer()`.
- How presents and the marker look (parachute, trail, glow, the headlight's gold, the home in sight's highlight), and how smoke and snow drift: checked by eye from screenshots, not by tests. The headlight is pixel-checked (grey) only as added light; the home in sight through `ViewStats` (which home, how strongly it glows), since it is often behind a nearer building.
