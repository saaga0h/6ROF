# Instructions for AI-agents

## Overview
Six Reindeer of Freedom: a retro 3D sleigh flight game, low over an endless night city.

Tech stack: TypeScript + Vite, three.js (WebGL on a `<canvas>`), HTML + CSS for the HUD.
Tests: Vitest (unit, Node) and Playwright (e2e, real browser).

This project is a series of planned tasks. So don't try to invent next steps.

## Project layout
- `src/sim/` — the game rules. Pure TypeScript: no DOM, no three.js. `step(state, controls, seconds, city)` returns the next state.
- `src/sim/config.ts` — every rule number (speeds, physics constants, city grid). Change tuning here.
- `src/render/` — three.js view. Reads sim state, never changes it. Render-only math that needs testing lives in small pure functions (e.g. `camera.ts`).
- `src/main.ts` — wiring only: keyboard + mouse → controls, fixed 60 Hz clock → `stepRun`, state → view + HUD. Anything worth testing goes in a pure module (`render/hud.ts`, `render/hudLayout.ts`, `render/blend.ts`, `render/feed.ts`, `storage.ts`).
- `src/bot/` — the bot: a player made of code, for tests and the balance report only (not shipped).
- `tests/unit/` — rules and pure render math. `tests/e2e/` — the real page. `tests/balance/` — the balance report (checks nothing).

**Words:** [GLOSSARY.md](GLOSSARY.md) — one name per game concept (sleigh, city, rooftop, chimney, present, delivery, score, level, wind, engine heat, fuel, fuel leak, fuel canister, run, HUD, tick, sound, Karjupukki, bot, journey test). Read it before working; use those words in code, comments, tests, docs and when asking the user questions. If the user uses a different word, map it to the glossary term or ask. Add a new term there before using it.

**Start here:** [ARCHITECTURE.md](ARCHITECTURE.md) — how a key press reaches the rules and the screen (diagrams), where to change sleigh movement, and the handover: how to open the game and run its tests.

## Commands
- `npm run dev` — play at http://localhost:5173 (`?seed=42` for another city)
- `npm test` — unit tests
- `npm run test:e2e` — e2e (`npx playwright install chromium` once, or set `CHROME_PATH`)
- `npm run test:all` — typecheck + unit + e2e
- `npm run balance` — the bot plays whole runs on a few cities and prints how they went (~2 min), for difficulty tuning

## Development workflow

We are using TDD for development. Development workflow is:

1) Create tests according to specification. If spec isn't clear, ask clarifying questions from the user.
2) Ask user to verify test cases and that they are failing
3) After user has verified correct tests and their failure, implement the changes. At this point don't change tests
4) Ask user to verify that tests are now green.
5) If the change moved how input, rules and view connect, added or moved files, or changed test commands, update `ARCHITECTURE.md` (diagrams, "Where to change things", handover) to match.

### Run the game, not just the rules
Unit tests prove a rule; only the browser proves the game still plays. Before
reporting a change green:
- Anything a player can see, hear or feel (flight, presents, score, the feed, the
  HUD, levels, sound, runs and restarting, the view): run `npm run test:all`, e2e
  included, not just `npm test`. `tests/e2e/journey.spec.ts` plays a whole run
  like a person; if it fails, the game is broken for players even when every
  rule passes.
- A change to the rules' numbers or pacing (`config.ts`, engine, fuel, canisters,
  scoring): also run `npm run balance` before and after, and report how the
  bot's runs changed (score, run length, canisters).
- Can't run the browser here? Say so in the report; don't call it green.

### Writing tests that can fail
- Expected values come from the spec or are worked out independently (on paper, closed-form physics, geometry). Never recompute them with the code's own formula.
- Check every tick when it matters, not just the end state: a crash followed by a recovery looks fine at the end.
- "Nothing happens" tests pass on a missing feature. Pair them with tests that something does happen.
- Prove tests can fail: break the rule on purpose (flip a sign, remove a limit) and see at least one test go red.
- E2E: open the page with `?test` (frozen clock), drive real keyboard/mouse, step exactly with `window.__game.advance(ticks)`, read `window.__game.state()`. No sleeps.
- E2E always builds and serves fresh (`reuseExistingServer: false`): a leftover server once made tests check stale code.

## Reporting

After each feature is done, give user a report of what has been done in different stages.

Report is in following format
```
# Planning
notes about how things were planned and what needed clarifying from the user

# Implementation
notes about how everything was implemented

# Testing
notes how test cases were planned
```
