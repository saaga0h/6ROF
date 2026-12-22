# Glossary

The words we use when we talk about the game: one name per concept. Use them in
prompts, docs, tests and code comments. If something needs a new word, add it
here first, then use it.

**Sleigh**: what the player flies. It always moves forward; the mouse and ← →
steer it, ↑ ↓ lift it, A D slide it sideways and S/Shift boost it.
- In code: the `Sleigh` state in `src/sim/flight.ts` and the `sleigh` variable in `src/main.ts`.
- Not: plane, ship or "the player". The **player** is the person at the keyboard: the player aims, the sleigh turns.

**City**: everything the sleigh flies over. It is endless and generated from a
seed (`?seed=42`). It is made of districts (downtown, residential and old town).
Downtown and residential districts are grids of blocks and streets. Old town is a
tangle of alleys. The whole city lies on rolling hills.
- In code: `City` in `src/sim/city.ts`. Its numbers live in `src/sim/config.ts`.
- Not: "game world" or "map". "World" only means world coordinates (x east, y up, z south). "Map" is kept for the fixed-map idea in `IDEAS.md`.
- What appears in the game window is the **view** (`src/render/`). It draws the city but never changes it.

**Rooftop**: the top of a building, which the sleigh can skim over or hit like a
wall. Offices, apartments and houses have flat rooftops. Old-town townhouses
have a pointed roof on top, and it is solid up to the ridge.
- In code: `base + height` is the top of the walls. For a flat building that is the rooftop. For a townhouse, the pointed roof rises above it, by `roof.rise` at the ridge. A building's `roof` field (and `DrawRoof` in the view) is only that pointed roof.
- Known mismatch: some comments say "roof" for any rooftop, e.g. `city.ts` "roof at base + height", "ground to roof" in `cityBoxes.ts` and "flat roofs" in `README.md`. Read those as rooftop.

**Chimney**: a small solid box standing on a rooftop. A house or townhouse has
one, an apartment block has a row of 2–4, and offices have none. Clip one and
the sleigh bounces off or crashes, as it would on a wall.
- In code: `Chimney` and `Building.chimneys` in `src/sim/city.ts`.

**Present**: a gift fired from the cannon at the sleigh's front with Space. It flies an
arc for 1.5 s, then floats down under a parachute, stops on whatever it touches,
rests 2 s and vanishes.
- In code: `Present` and `stepPresents()` in `src/sim/presents.ts`. All presents in the air, plus the delivered homes, are the `Cannon`.
- Not: gift, package or projectile. "Gift cannon" is fine for the thing that fires them.

**Delivery**: a present coming to rest on a home's rooftop (a flat rooftop, a
pointed roof or a chimney top). Homes are houses, townhouses and apartment
blocks; offices are not. A delivered home stays delivered and glows for the rest
of the flight. A present on a wall, the street or an office is a miss.
- In code: `Cannon.delivered`, a list of `homeKey(building)`. The key is where the home stands, so it stays with the house however the city is generated.

**Score**: points for presents, counted once per present when it lands. A new
home's rooftop +10, its chimney top +25 (the present goes **down the chimney**
and is gone at once); a home that already has its present 0 (**again**);
anything else is a **miss**: −1 from a fresh press, −3 from **autofire** (the
2nd, 3rd… present of a held Space). New deliveries in a row are a **streak**:
they score ×2, ×3 … up to ×5; a miss or a crash breaks it, "again" doesn't, and
8 s without a new delivery wears it down one step.
Shown top right; each landing also gets a line in the **feed** under it,
followed by **comments** from the residents (or passers-by, for a miss).
- In code: `Cannon.score`, `Scored` and `Outcome` in `src/sim/presents.ts`; the feed is `src/render/feed.ts`.
- Not: points, hits, kills. A miss is not a "fail": the feed cheers misses too.

**Level**: how much help the player gets: easy, hard (the default) or old school. A
level turns **helpers** on or off. Helpers today: the landing marker (easy only)
and the delivered-home glow (every level). Future helpers (sonar, gift/cat radar,
cockpit view) join the same list. Old school also changes one rule: it has
**wind**, so it is harder than hard, not just hard without helpers.
- In code: `Level`, `helpersFor()` and `rulesFor()` in `src/sim/levels.ts`; the marker is `predictLanding()` in `src/sim/presents.ts`.
- Not: difficulty mode or game mode. "Level" never means a stage or map here.

**Landing marker**: the easy-level helper: where a present fired now would
land. Two cues show it:
- the **headlight**: a spotlight on the sleigh's nose aimed at that spot, gold
  if it would deliver and grey if it would miss. It really lights what it falls
  on (a pool on the roof, street or wall), and a faint cone shows it through
  the mist;
- the **home in sight**: the home a present fired now would deliver to gets a
  gold highlight with a slow pulse: a tint over its own colour, not a glare.
  Nothing is highlighted on a miss: no highlight, don't fire. Delivered homes
  glow, steady and amber.
- In code: `predictLanding()` (and its `home`) in `src/sim/presents.ts`; the headlight is `src/render/marker.ts`, the home in sight is drawn by `src/render/buildings.ts`.
- Not: target, crosshair, reticle (the reticle is the gold ring where the nose aims). Headlight: not a light column (that's the canister's: narrow, orange, pulsing, rising from the can).

**Wind**: the air moving over the city, on old school only: a steady **base wind**
plus short **gusts** on top. Presents drift with it under their parachute; the
sleigh only feels a **strong gust** (over 6 m/s). There is no wind gauge: the
falling snow and the chimney **smoke** show it (smoke is on every level and
stands straight in calm air).
- In code: `Wind { base, gust }`, `windAt()`, `airOf()` and `gustPush()` in `src/sim/wind.ts`.
- Not: weather, breeze, draft.

**Engine heat**: how warm the sleigh's rocket engine is, from 1 (warm) down to
0 (cold). **Boost warms it; cruising cools it**, faster high up and slower low
among the buildings (warm city, cold sky). A cold-ish engine **sputters**: it
climbs weakly and drifts down. A cold engine **stalls**: no thrust, the sleigh
glides down. Boosting brings it back to life, as long as there is fuel. There is
no gauge: the **exhaust flame** shows the heat (big and orange when warm, small
and blue when cold, flickering when it sputters, gone when it stalls).
- In code: `Sleigh.heat`, `src/sim/engine.ts`; the flame is `src/render/flame.ts`.
- Not: temperature, overheat, snow weight (that was Day 10's ending, now gone).

**Fuel**: what boost burns. A run starts with a full tank (100); more only
comes in fuel canisters. Cruising burns none. With an empty tank boost
does nothing: no speed, no warmth, so the engine cools down for good. Shown as
FUEL under the score, the only gauge.
- In code: `Sleigh.fuel`.

**Fuel leak**: what a crash costs besides the stun. While the sleigh is
stunned, fuel drips out steadily (4 a second) until it recovers, so a harder
hit (a longer stun) leaks more: about 7 at cruise, 12 at full speed. A bounce
leaks none. The feed says "Fuel leak −n" and people on the street notice.
- In code: `LEAK_RATE`, `leakAhead()` in `src/sim/engine.ts`; `crashLeak()` in `src/render/feed.ts`.
- Not: damage, fuel loss (loss is for a fuel canister that lands).

**Fuel canister**: a reward for a streak. Every time the streak reaches ×3, a
canister drops by parachute somewhere ahead of the sleigh, off to one side,
under a **light column** that shows where it is. Fly into it in mid-air to
**catch** it: +30 fuel (up to a full tank) and a warm engine at once. If it
lands (on the street or a rooftop) it is **lost**. Only one at a time; the
feed tells when one drops, is caught or is lost.
- In code: `Canister`, `dropCanister()` and `fall()` in `src/sim/canister.ts`; `Run.canister`.
- Not: power-up, pickup, crate, bonus (the score has bonuses; this is fuel).

**Karjupukki**: the boss (Day 16), a rival Yule figure on a dark sleigh pulled
by four huge boars, a nod to Pratchett's Hogfather. He comes after some
serious play: every fifth delivery in a row is a **×5 streak**, and with three
behind you and 3 minutes flown, the next one announces him ("KARJUPUKKI IS
COMING!"). 5 s later he arrives ahead, flying a weaving course of his own about
10 m below the sleigh (62–78 m up), toward the nearest home with your present.
You don't shoot him down: a present that reaches him is a **gift**, and enough
of them within 60 s (easy 5, hard 7, old school 9) **win him over**: +2000 and
10 points per unit of fuel left, and the **run ends, won** (the end screen says
so, with confetti; a near-perfect run, by the run's **record** of deliveries,
misses, agains and crashes, also gets the Korvatunturi job offer). Meanwhile he throws
**coal** where the sleigh will be, give or take (a better aim on old school):
a hit is a crash. And he **coals** your homes: passing over one, its present
is gone and you lose what it scored, until you deliver to it again
(**reclaim** it). If time runs out he flies off, and he's back 90 s later,
until he's won over. On easy he glows gold when a present would reach him.
His sleigh and boars are solid (`body()`, one floating box turned the way he
moves): the sleigh bounces off or crashes into him as into a building.
- In code: `Boss`, `BossRules`, `summon()`, `stepBoss()`, `giftInSight()` and `Coal` in `src/sim/boss.ts`; `Rules.boss` in `levels.ts`; `Run.row`, `Run.fives`, `Run.boss`, `Run.bossBack`, `Run.bossWon`, `Run.bossNews`, `Run.homePoints`, `Run.coaled`, `Run.coaling`; drawn by `src/render/boss.ts`.
- A **coaled home** is drawn sooty (`COALED_COLOUR` in `cityBoxes.ts`) until reclaimed.
- **Deliveries in a row** (`Run.row`) are not the **streak**: the streak (the multiplier) stops at ×5 and wears down; the row keeps counting until a miss, a crash or the streak wearing out to nothing.
- Not: Hogfather (his name is ours), enemy, villain (he's won over, not beaten). The code says "boss" for him.

**Run**: one game, from takeoff until the engine stalls and the sleigh is down on
the street or the ground, or until Karjupukki is won over (the **end**). **Fly again** starts a new run: score 0, no presents, a fresh sleigh.
The **best score** is the highest final score of a run, kept per level.
- In code: `Run`, `newRun()` and `stepRun()` in `src/sim/run.ts`.
- Not: game, round, session, restart (as a noun).
- The falling flakes in the view are just **snow**: weather, no rule.

**HUD**: the game's own lines over the view: the **flight line** (ALT / HDG /
SPD) top left; the score, fuel, best, Karjupukki's line and the **keys line** top
right; CRASHED! in the middle. Since Day 16 it's drawn on its own canvas, the
**HUD canvas**, not as page text: Firefox drops the mouse movement of every
frame in which visible page text changes, and the HUD changed every frame. The
**feed** (the delivery lines and comments under it) stays page text: it changes
only on news.
- In code: the text from `src/render/hud.ts`, where it goes from `hudLayout()` in `src/render/hudLayout.ts`, drawn by `drawHud()` in `src/render/hudCanvas.ts`; `#hudcanvas` in `index.html`. The same text is kept in the hidden `#hudtext` for the tests, `#score` for screen readers.
- Not: overlay, status bar.

**Sound**: short Christmas foley sound effects, generated in code (no
recordings), with a soft reverb like a snowy night. Each moment that makes a
sound is a **sound cue**: a **delivery** jingles sleigh bells, longer and
higher with each streak step (×1 … ×5); a **miss** lands with a snowy "flump";
a present's parachute opens with a "fwump"; a **crash** thumps, crunches and
rattles the bells; a fuel canister dropping whistles down like a cartoon bomb,
catching it goes "glug" up; the engine stalling coughs to a stop. A home that
already has its present (again) makes none. **M** mutes and unmutes
(remembered); sound is on to begin with.
- In code: `Cue`, `cuesOf()`, `recipe()` (its `Voice`s) and `REVERB` in `src/render/sound.ts` (what to play, as data); playing it in `src/audio.ts`, switched on by `unlock()` in the click or key press that starts flying (Safari plays nothing otherwise).
- Not: SFX, music, audio clip.

**Tick**: one step of the game rules, exactly 1/60 s. Only ticks move the sleigh.
A **frame** is one picture drawn in the game window, once per screen refresh.
Drawing never changes the game.
- In code: `tick()` → `step(sleigh, controls, TICK, city)` in `src/main.ts`, where `TICK` is 1/60 s.
- The test hook `window.__game.advance(ticks)` runs that many ticks and then draws one frame.
- E2e tests hold keys with `holdTicks(page, keys, ticks)`.
- The unit `hold(sleigh, controls, seconds)` steps once per tick (60 per second unless a test passes another `hz`, to show the result doesn't depend on the rate).
- "Frame" also means a building's own coordinate frame, used for turned buildings (`collide.ts`, `city.ts`, `oldtown.ts`, `render/buildings.ts`). That meaning is unrelated.

**Bot**: a player made of code (Day 15). It plays whole runs on the rules
alone, with no browser, only picking controls each tick like a player at the
keyboard. It aims with the exact landing prediction (what easy's headlight
shows) on every level, goes for fuel canisters and boosts when the engine gets
cold. The **balance report** (`npm run balance`) is the bot's runs on a few
cities, printed for tuning the difficulty: it checks nothing.
- In code: `playRun()` and `BotRun` in `src/bot/bot.ts`; the report in `tests/balance/`.
- Not: AI, autopilot (that would sound like a game feature), agent (that's the AI coding assistant).

**Journey test**: one e2e test that plays the game the way a person does, start to
finish: open it, fly, deliver a present, the run ends, FLY AGAIN. The parts have
their own tests; this one checks they work together.
- In code: `tests/e2e/journey.spec.ts`.
- Not: smoke test, integration test (too vague here).
