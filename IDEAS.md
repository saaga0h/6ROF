# Ideas

> Notes for later — **not planned tasks**. Agents: don't implement anything
> here unless the user asks for it (see AGENTS.md: don't invent next steps).

## Notes to keep
- **Snow as a game mechanic** — if snow weight works out, the in-game
  instructions say: *"Watch out for the snow, it's heavy — angular momentum
  and speed are your friends."*
- **Hidden level win** — the message: *"Congrats, you are hired! Your new
  address is Korvatunturi, 99999."* Used since Day 16 for a near-perfect win
  over Karjupukki (no crash, 20+ deliveries, 95% of landed presents
  delivered); a hidden level of its own is still an idea.
- **Loophole, kept on purpose (Day 16):** a fuel canister drops each time the
  streak climbs back to ×3, so breaking a streak and rebuilding it pays. With
  Karjupukki around (his coal crashes you, chasing him lets the streak wear
  down), a run gets more canisters and lasts longer. The user wants it kept:
  finding loopholes is part of the fun. Don't "fix" it unless asked; the
  options if it's ever wanted are halving canisters, none during his fight,
  or a cooldown between drops.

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

## A bot that learns to play
Today's bot (`src/bot/bot.ts`, Day 15) is told how to play: cruise high,
fire on a predicted delivery, chase canisters. The idea: let one work it out
itself, like the Trackmania bots trained by reinforcement learning, and see
if and when it beats the game. The user suspects old school is still too easy
for a good player, even though today's bot scores ~400 there (it fires from
~66 m, so the wind carries its presents for ~12 s under the parachute; fired
from under ~11 m above a rooftop, a present lands before its parachute opens
and the wind can't touch it).
- **#2 Neuroevolution:** a small neural network, inputs what a player sees
  (height, heat, fuel, wind, where a present would land, where the canister
  is), outputs the keys; evolve its weights over many runs (plain TypeScript,
  worker threads). Early bots crash and score below 0, so the reward likely
  needs staging (stay alive, then deliver, then score).
- **#3 Deep RL (PPO or similar):** the classic route; needs a Python ML stack
  (through the proxies) and a bridge to the TypeScript sim (port it, or run
  it over IPC), plus long training. The training itself is worth watching.
- Either way the sim helps: pure, deterministic, ~40× real time per core with
  today's bot (faster without its look-ahead), and `playRun()` / the balance
  report already measure a run. A smaller first step: let the bot evolve
  only its own settings (cruise height, boost thresholds…) and see if it
  finds "fly low on old school" unprompted.

## Open technical notes
- Residential areas look washed out from above: houses (≤14 m) sit in the thickest ground mist. Maybe thinner mist there.
- The GPU copy of the fog rule has no test of its own yet (proposed: a white
  test pillar 100 m ahead, base ~67% mist, top clear).
