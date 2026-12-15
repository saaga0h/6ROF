# Ideas

> Notes for later — **not planned tasks**. Agents: don't implement anything
> here unless the user asks for it (see AGENTS.md: don't invent next steps).

## Notes to keep
- **Snow as a game mechanic** — if snow weight works out, the in-game
  instructions say: *"Watch out for the snow, it's heavy — angular momentum
  and speed are your friends."*
- **Hidden level win** — the message: *"Congrats, you are hired! Your new
  address is Korvatunturi, 99999."*

## Gameplay
- **Scoring:** accuracy and time per delivery. Ranks from Junior Santa up to
  Principal Santa; above that the hidden level (see the win message above).
- **Fixed map with named districts + minigames:** instead of a random city,
  one fixed map whose districts have Santa/Christmas-themed names. Each
  district hosts a minigame on a timer: first find the place (the gift/cat
  radar or sonar below could guide you), then do its tasks before time runs
  out. Score comes from how well you do each minigame and how many you
  complete — feeds into the scoring and ranks above.
- **District orders (score boosters):** optional tasks during a run, e.g.
  "Elm district wants 5 chimneys in 60 s" or "10 houses, no misses". Making it
  pays a bonus; failing costs nothing (the cold engine is what ends a run).
  Needs districts with names (a fixed seed gives a fixed city).
- **Gift radar:** HUD showing where to deliver (bearing, distance, above/below).
- **Cat radar:** a cat in the cockpit whose ears point toward the delivery
  target. At the start, a hint teaches players to watch the cat (fade the hint
  out once they've got it).
- **Sonar:** delivery targets ping; ping rate, stereo and pitch tell distance,
  direction and height. The cat hears it too.
- **Fuel canisters, the runaway loop:** today every canister gives 30 fuel with no cap, to see how hard it is to keep going. If strong players never run out: canisters that give less each time (half the last), a cap per run, or dawn as a hard time limit.
- ~~**Snow weight (adversary)**~~ — done on Day 10 as heavy snow, then replaced on Day 11 by the cold engine (boost warms it and burns fuel, cruising cools it, faster high up), which makes the player choose all the time instead of only pushing them down.
  Original note: snow falling from the sky piles onto the sleigh,
  drags it down and finally forces a full stop from the weight.
  Refinement: snow is heavier high up (more of it hits the sleigh), and flying
  low and fast sheds it — so the weight pushes you down into the fun part
  instead of ending the game quickly.
- ~~**Houses light up** when a delivery succeeds~~ — done (Day 7): delivered homes glow, on every level. Santa brings joy, and the dark
  city slowly fills with light.
- **Cockpit live view:** a corner portrait of Santa's face (or the cat) reacting
  to speed and turns — ears flatten at speed, squash in hard turns.
- **Phone controls:** tilt to fly. The gyroscope/accelerometer (`DeviceOrientationEvent`)
  steers the aim, a tap fires a present, maybe a thumb button for boost. The game
  isn't playable on a phone yet. iOS asks for motion permission from a tap, and
  on phones pausing would rely on the Page Visibility API (blur is unreliable there).
- **Keep the bounce trick:** bounce + boost + slide gets you out fast. It's a
  good exploit; keep it (a test pinning that it stays bounded would protect it).

## City, round 2
- ~~Hills like San Francisco~~ — done (Day 4, round 2).
- ~~Old towns with narrow, unplanned alleys~~ — done (Day 4, round 3): Voronoi alleys, ~40% of the city.
- ~~Pointed roofs~~ — done for old-town townhouses (30° gables); modern districts stay flat.
- Old towns are a bit sparse (~5–6 houses per block, ~88 per superblock); denser rows would feel more medieval.

## Open technical notes
- Residential areas look washed out from above: houses (≤14 m) sit in the thickest ground mist. Maybe thinner mist there.
- The GPU copy of the fog rule has no test of its own yet (proposed: a white
  test pillar 100 m ahead, base ~67% mist, top clear).
