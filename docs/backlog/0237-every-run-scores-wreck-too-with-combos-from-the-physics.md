---
id: 0237
title: Every scored run gets a Wreck score too, with destruction combos that come from the physics
status: in-progress
priority: P1
size: M
lens: player-feel
created: 2026-11-13
pr: 728
by: operator
---

## Why
The operator's call, 2026-11-13: Wreck Club (docs/proposals/creative-direction.md, Direction 2; AGENTS.md §1 and
invariant 5). Wrecks outnumber landings 2:1 in production's funnel, and today a wreck ends with "write-off". A second score
turns the most common outcome into a payoff, from the crash physics players already praise.

## What
- A pure scorer beside `scoreRun`, e.g. `src/sim/wreck.js` `wreckRun(run)`, reading only what the sim already records:
  impact energy and parts from `run.impacts`, damage zones (src/sim/damage.js), parts torn off, parked bodies displaced or
  toppled, distance tumbled, time airborne after the first hit. dmath only; no `Math.random`, wall clock or DOM.
- A combo detector: events chained within a window (roof-scrape → topple → tumble → part off = ×4), each step with its tick
  so the HUD can show it live and the replay can show it again.
- Output: a Wreck card (total, categories, the combo chain), separate from the Style card. Never blended.
- No sim change: outcomes and replays are bit-identical, so no `SIM_VERSION` bump. The vectors carry the Wreck card so the
  iPhone (0239) is held to it.
- A wreck counterpart to the naive-players gate (scripts/naive-players.mjs or a sibling): simple strategies (hold GO, mash,
  nothing) can't score near the top of the Wreck range; set the bar from a few hand-flown and autopilot wrecks.

## Acceptance criteria
- [x] Unit: the same log gives the same Wreck card; a clean landing scores ~0 Wreck; a combo needs each step inside its window;
      a toppled parked body counts once.
- [x] `node scripts/ref-hash.mjs` and the determinism check are unchanged (no sim change).
- [ ] The naive-wreck gate passes and is documented in AGENTS.md §5. (Documented; it **fails**: see Found while building.)
- [x] `npm run vectors` regenerated; `npm run check` green.

## Test plan
New `tests/unit/wreck.test.js` over recorded wreck logs from each course; vectors test; the new gate script.

## Out of scope
Showing it (0238, 0239). A server board (0244). Any change to `scoreRun` or the sim.

## Found while building (builder, 2026-12-17, PR #728)
Shipped: `src/sim/wreck.js` (the iPhone's 0239 design, WreckTracker.swift + Wreck.swift, ported line for line, so there is
one Wreck design), `tests/unit/wreck.test.js`, the vectors' `wreck.json` (every run vector's card and events; every run
vector is byte-identical, ref-hash unchanged), and `scripts/naive-wrecks.mjs`. Not shipped: a passing naive gate. Measured
(`node scripts/naive-wrecks.mjs`):

| wreck | best total |
|---|---|
| designed: crash recipes + seeded Pro tricks (crash-*, pro-fuzz-*, replayed at v32 as recorded) | 78.4 (pro-fuzz-0) |
| designed: flown on purpose (Show reference into a pitch-and-roll tumble off the ledge; Pro into the Lineup's row) | 87.9 / 85.4 |
| naive: mash on Pro, Lineup (seed 2) | **84.8** (×7) |
| naive: hold GO on Pro, Show | 77.2 (×7) |
| naive: hold everything on Assist, Show | 76.6 (×7) |

Why: the multiplier counts *kinds*, and any tumbling crash holds seven of the nine (slam, roof, swipe, grind, crush,
airborne, rollover) with no aim; the total saturates (100·raw/(raw+400)), so aim buys ≈ 3 points at the top. No wreck,
recorded or naive, toppled a parked car; the row-ram flown on purpose toppled one and shoved one. The gate's bar is
min(60, 0.85 × 87.9) = 60, so naive runs miss it by up to 25 points, not 3. Options for the Scout or the operator (each changes the
iPhone's Wreck.swift too, held by wreck.json):
1. Count only the *physics-of-the-set* kinds toward the multiplier (shove, topple, roof, rollover, crush) and let the car's
   own tumble (slam, swipe, grind, airborne) pay points without raising it.
2. Pay carnage more (topple 40 → 80, shove 15 → 30) and lower the tumble kinds, so the top needs the row.
3. Keep the design (a mashed crash *is* a wreck) and restate the gate's bar: naive ≤ 0.85 × the best designed **raw** score.
Then re-run the gate and set this ticket to shipped. Also still open: a Swift test that reads wreck.json (the operator's Mac;
WreckTests.swift checks bounds only today), and a vector case that topples a parked car (none of the 59 does). 0238 (showing it) can build on wreck.js meanwhile.
