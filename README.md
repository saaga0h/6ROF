# Six Reindeer of Freedom

**Play:** https://saaga0h.github.io/6ROF/

Retro 3D sleigh flight, low over an endless night city. Advent calendar days 1–2:
bootstrap + flight controls + tests you don't have to play.

```sh
npm install
npx playwright install chromium   # once, for e2e
npm run dev                       # play: http://localhost:5173  (?seed=42 for another city)
npm run test:all                  # typecheck + unit + e2e
npm run balance                   # the bot plays whole runs, prints how they went
```

**Controls:** mouse aims the nose (Descent-style, pointer lock) · A D slide sideways · S or Shift boost · Space fire a present ·
↑ ↓ lift · ← → turn · - + or wheel = mouse sensitivity · M sound on/off · Esc pause (switching tab or window pauses too). The sleigh always flies forward. The mouse sensitivity starts at ×0.5 (good on a trackpad); scrolling changes it gradually, 10% per wheel notch or the same distance of trackpad scroll; the - and + keys change it 10% a press (handy if scrolling feels odd or happens by accident; = works as + too). Between ×0.3 and ×4, and each browser remembers its own (the keys line at the bottom right shows it).
If the browser refuses pointer lock, the mouse works as a joystick: cursor offset from the centre sets the turn rate.
The top-right HUD shows the keys the browser actually received (useful for spotting keyboard ghosting).

**Flight physics** (all numbers in `src/sim/config.ts`):
- Speed: thrust vs. air drag. Cruise 24 m/s; boost accelerates toward 48 m/s (hard cap) in ~2 s.
  No brakes — let go and drag takes ~4.4 s to bring you back near cruise.
- Turning: the mouse/arrow keys move the gold aim ring; the nose follows with inertia.
  Turn rate ≤ sideways force ÷ speed, so the faster you go, the wider you turn.
  The aim can lead the nose by 1 rad at most, so no instant 720s.
- Side thrusters toward the inside of a turn tighten it (mouse left + A); outward resists it (mouse left + D).
- Lift and side thrusters build up and fade over ~0.5 s.
- Collisions: hit a wall, roof or the street at more than 35° and you crash; shallower and you bounce off,
  losing speed (the steeper, the more). A bounce is a push away from the surface that fades over ~0.3 s
  while the nose turns to the reflected direction at its normal turn rate — nothing jumps.
- The chase camera's direction eases after the nose (0.12 s lag), so hard turns and bounces stay smooth.

**Night sky & weather** (Day 3):
- Stars are fixed in the world, infinitely far away: they sweep across the screen when you turn or pitch, never when you fly straight.
- Ground mist: thick on the streets (half hidden at 60 m), thinning upward, gone at 40 m — fly low and you can't see far. The sky above stays clean.
- Gentle snowfall of pixel-art ✱ flakes hanging in the world around you. `?snow=0` turns it off (tests).

**City** (Day 4):
- Districts of 4×4 blocks: **downtown** (offices 35–60 m, apartments 15–35 m), **residential** (houses 8–14 m, apartments, small lots and gardens) and **old town** (below). They form neighbourhoods; you start downtown.
- Chimneys: one per house, a row of 2–4 per apartment block, none on offices. They're solid — clip one and you bounce or crash.

**Old towns** (Day 4, round 3): about 40% of the city. Inside an old-town superblock there are no grid streets, just a tangle of narrow (10 m) unplanned alleys; the straight avenues on its edges stay. Townhouses of 2–4 storeys (mostly 2) line the alleys, each turned to face its alley, under 30° pointed roofs with one chimney each. Roofs are solid: skim one too low and you bounce off the slope. Downtown and the residential grid keep their flat roofs. If a recovery spot is blocked you're put back above the nearest avenue crossing (every 224 m).

**Hills** (Day 4, round 2): San Francisco-style hills nearly everywhere (up to 75 m, grades up to ~45%, never cliffs), flat downtown around the start. Buildings stand on the slopes. The ceiling is 80 m above the ground and the HUD altitude is height above the ground. Meeting the ground at under 8° just follows it; steeper bounces (straight up, never sideways) or, over 35°, crashes. Mist stays at a fixed height, so it fills the valleys.

**Presents** (Day 7): Space fires a present from the gift cannon at the front, gently: the sleigh's own velocity plus 12 m/s along the nose. Holding Space fires every 0.5 s, and a new press fires at once (at most 10 in the air). It flies an arc for 1.5 s (about 56 m ahead at cruise) before the parachute opens, then floats down at no more than 4 m/s, trailing a fading line. It stops on whatever it touches, rests 2 s and vanishes. Landing on a home's rooftop or chimney top (houses, townhouses, apartments; not offices) is a **delivery**: that home glows for the rest of the flight. Fly over the blocks, not along the streets, or presents just land in the street.

**Score** (Day 8): top right. Each present scores once, when it lands: a new home's rooftop +10, its chimney top +25 (the present goes down the chimney), a home that already has one 0, and a miss −1, or −3 if it came from holding Space (carpet-bombing costs more). The score can go below zero. Deliveries in a row build a **streak** that multiplies them ×2, ×3 … up to ×5 (a chimney at ×5 is +125); a miss or a crash breaks it, a second present on the same home doesn't, and every 8 s without a new delivery wears it down one step. While it's on, the score shows it (`SCORE 135 ×3`). Under it, a feed like a stream's chat lists the latest landings with a word for each, misses included ("+25 Down the chimney!", "−3 Street confetti"), so you can keep your eyes on the next roof. After each landing the residents comment on their gift, like a live stream's chat (Day 9): a house gets 1–4 comments, a townhouse 1–8, an apartment block 4–20, trickling in over 3 s. A chimney makes them happier than a rooftop, a streak gets them hyped, and passers-by comment on misses. Some sarcasm, lots of emojis, and all from fixed hand-written lists, so it stays kid-friendly. Viewers also notice the engine (Day 11): when it starts to sputter, stalls or runs out of fuel, two of them chime in, mostly telling Santa to boost (or to keep delivering for a fuel drop). Lines stay 8 s, up to 16 at a time. The news (points, fuel drops, a lost streak, the engine) shows at once; the residents' comments queue and come in one every half second, so a big apartment block can't flood the feed (at most 20 wait, the oldest are skipped).

**Levels** (Day 7, round 2): pick EASY, HARD or OLD SCHOOL on the start or pause screen (remembered; `?level=easy|hard|oldschool` overrides). Levels change the helpers (and old school adds wind, below): on **easy** a headlight on the sleigh shines on where a present fired now would land (about 80 m ahead in level flight), gold if it would deliver and grey if it would miss, and the home it would deliver to gets a soft gold highlight with a slow pulse (nothing on a miss). Delivered homes glow steady amber. Hard (the default) and old school have no marker. Delivered homes glow on every level.

**Wind** (Day 7, round 3): old school only, so it's harder than hard. A base wind of 1–5 m/s wanders slowly (±45°), and every 12 s a gust of 3–10 m/s blows for 2–4 s. Presents drift with the air under their parachute (a steady 3 m/s moves one ~12 m from a 30 m drop); the arc before it isn't pushed, so a dive that lands before the parachute opens beats the wind (on purpose: diving is the old school skill). The sleigh ignores the base wind, but a gust over 6 m/s pushes it by the excess. There is no gauge: the snow and the chimney smoke (on every level, straight up in calm air) show which way it blows.

**Sound** (Day 14): short Christmas sound effects, all generated in code, with a soft reverb like a snowy night: a delivery jingles sleigh bells, longer and higher up the streak; a miss lands with a snowy "flump"; a parachute opens with a "fwump"; a crash thumps, crunches and rattles the bells; a fuel canister whistles down like a cartoon bomb and goes "glug" when caught; a stalling engine coughs to a stop. M mutes (remembered; the keys line shows ♪ OFF).

**The cold engine** (Day 11, replacing Day 10's heavy snow): how a run ends. Boost is a rocket engine: it warms the engine and burns fuel (a full tank is 40 s of boost, shown as FUEL under the score). Cruising saves fuel but cools the engine, faster high up in the cold sky than low among the buildings. A cold-ish engine sputters: it climbs weakly and drifts down. A cold one stalls and the sleigh glides gently down; boost brings it back to life while there's fuel. A crash leaks fuel (Day 12): it drips out while you're stunned, so a harder hit costs more (about 7 at cruise, 12 at full speed; a bounce costs nothing), and the feed notes it ("Fuel leak −8") while people on the street notice the puddle. A stalled sleigh down on the street is the end of the run (DOWN IN THE SNOW). Never boosting it's over in about 2 minutes; boosting when needed, and flying low, stretches it to about 4. There is no heat gauge: the exhaust flame shows it, big and orange when warm, violet then small and blue as it cools, flickering when it sputters, gone when it stalls.

**Karjupukki** (Day 16): the boss, a rival Yule figure on a dark sleigh pulled by four huge boars (a nod to Pratchett's Hogfather). He comes after some serious play: every 5 deliveries in a row count as a ×5 streak (15 in a row are three), and once you have three behind you and have flown 3 minutes, the next one brings him. The feed and the HUD announce him, and 5 s later he arrives ahead of you, weaving along a course of his own, holding himself about 10 m below you, so climbing away doesn't escape him. Win him over with presents that reach his sleigh within 60 s, 5 on easy, 7 on hard and 9 on old school: +2000 plus 10 points per unit of fuel left, and the run ends there, won: the end screen says KARJUPUKKI WON OVER! under a shower of confetti. A near-perfect run (no crash at all, at least 20 deliveries, 95% of your landed presents delivered) gets a job offer too. So a high score is a strategy question: win early and safely, or keep delivering while he keeps coming back for your homes. Lead him as he weaves, get close (but his sleigh and boars are solid: a glancing touch bounces you off, flying straight into them is a crash), and keep moving: he throws lumps of coal where you're going to be, give or take a few metres (less on old school), and a hit is a crash. Don't take too long either: he heads for the homes you've delivered to and coals the ones he passes over, taking their presents and the points they scored. Their roofs turn sooty until you reclaim them with a new present. If time runs out he flies off, and he's back 90 s later, until you win him over. On easy he glows gold when a present fired now would reach him.

**Fuel canisters** (Day 11, round 2): a reward for a streak. Every time the streak reaches ×3, a canister drops by parachute somewhere ahead of you, off to one side, under a light column you can see from afar (the feed says FUEL DROP!). Fly into it in mid-air: +30 fuel and a warm engine at once, even a stalled one. If it lands, it's lost. Chasing it costs time, and the streak wears down while you do. Only one at a time.

**Runs** (Day 10): the end screen shows the final score and **FLY AGAIN**, which starts a new run without reloading (score 0, no presents, a fresh sleigh). Mid-run, the pause screen has **NEW RUN**, and picking another level starts a new run too, so a score never mixes levels. The **best score** shows under the score, per level, and stays across runs and reloads (kept in the browser). With the game open in two tabs, a run never lowers a best the other tab saved, and each tab shows the other's new best right away.

**Working with AI agents:** see `AGENTS.md` — TDD with user checkpoints, and how to write tests that can fail. Crash stun grows with impact speed: 1.75 s at cruise, 3 s at full boost.
  You recover on the spot at 12 m/s, facing your aim (mirrored off the wall if it points into it).
  On the street only a nose-down dive counts; the ↓ thruster just skims.

## Layout

| | |
|---|---|
| `src/sim/` | The game rules. Pure TypeScript, no DOM, no three.js. `step(sleigh, controls, seconds, city)` returns the next state. |
| `src/sim/config.ts` | Every rule number in one place (speeds, ceiling, city grid). |
| `src/render/` | three.js view. Reads sim state, never changes it. `view.ts` sets up the scene and camera; each thing drawn (ground, buildings, sleigh, presents, …) is its own file. HUD and feed text: `hud.ts`, `feed.ts`; the HUD is drawn on its own canvas (`hudLayout.ts`, `hudCanvas.ts`), so Firefox keeps every frame's mouse movement. |
| `src/main.ts` | Wiring only: keyboard → controls, fixed 60 Hz clock → `stepRun`, state → view + HUD. |

## Tests

- **Unit (`tests/unit`, Vitest):** the flight rules, crashes, recovery and city
  generation, run in Node. Expected values are literal numbers from the rules,
  not recomputed with the code's own formulas.
- **E2E (`tests/e2e`, Playwright):** the real page in a real browser with real
  key presses. `?test` freezes the game clock and `window.__game.advance(n)` runs
  exactly `n` ticks, so tests are exact and have no sleeps. Includes a
  "does it actually draw something" check and a determinism (replay) check.
- **Journey (`tests/e2e/journey.spec.ts`):** one test that plays like a person,
  start to finish: open the game, fly, deliver a present, let the run end, FLY AGAIN.
- **Bot (`src/bot/`, `tests/unit/bot.test.ts`):** a player made of code plays
  whole runs on the rules alone, in seconds. It aims with the exact landing
  prediction, catches fuel canisters and keeps the engine warm.
  `npm run balance` prints its runs on a few cities (score, deliveries, run
  length, canisters) for tuning the difficulty.

Proving the tests can fail: break a rule on purpose (swap climb/dive, remove the
ceiling, disable collision…), and at least one test must go red.

Gotchas we hit:
- A test that only checks the *end* state can miss a crash followed by a recovery.
- A reused dev/preview server can make e2e tests check an old build and still
  pass. `reuseExistingServer` is off for that reason.

Set `CHROME_PATH=/path/to/chrome` to use an installed Chrome instead of Playwright's.
