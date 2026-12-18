---
id: 0489
title: A wrecked run's sheet shows its Wreck score and best combo chain, so a wreck is a result and not a write-off
status: ready
priority: P1
size: M
lens: engagement
created: 2026-12-18
pr:
by: scout
---

## Why
Wreck Club is the product direction (AGENTS.md §1): the stunt is the setup and the crash is the punchline. #728 (0237) put
the Wreck scorer in the web sim (`src/sim/wreck.js`: `createWreckTracker`, `wreckCard`, `comboCalls`), but nothing on screen
reads it: `grep createWreckTracker src` finds only the module itself and tests. A player who wrecks today sees a sheet
that ends on "write-off". The funnel (`/obs/digest` players, 14 days, human sessions only) has 12 `run-landed` against
1 `run-wrecked` and 1 `retry`: wrecks are rare in the field, and the one we have ended on a dead-end card. A wreck that
pays out a number and names its best chain ("Slam → Roof → Rollover × 3") is the reason to retry on purpose, which is the
"retry after a wreck" step of the funnel (`run-wrecked` → `retry`). This is the smallest visible slice of 0238, which stays
proposed for the live HUD readout and the Fly | Wreck choice.

## What
- Run the tracker alongside the scored run on the web (as `wreckOf` does offline) and keep its card at the end of the
  aftermath, with no change to `scoreRun`, the sim, vectors or the Worker.
- On the results sheet for a wrecked run only (`run.car.valvesShut` or the existing wrecked path in `src/ui.js`): one
  "Wreck" block under the headline with the total (out of 100, 1 dp), the best chain's kinds in order with its multiplier,
  and the counts that exist (toppled, shoved, rollovers). Names come from `WRECK_NAMES`. A clean landing shows nothing new.
- Retry stays the primary button on a wreck. No Post (0204 still applies), no Daily line (0294).
- No per-frame allocation in the run; the card is built once at the end. Reduced motion needs nothing (the block is static).

## Acceptance criteria
- [ ] A wrecked run's sheet shows "Wreck NN.N" and its best chain, equal to `wreckCard` of the same events (a unit test over a
      recorded wreck log).
- [ ] A landed run's sheet is unchanged (screenshot or DOM assertion: no Wreck block).
- [ ] `scoreRun` totals, `npm run vectors` and the determinism tests are untouched (CI green without regenerating vectors).
- [ ] At 390×844 touch the block fits above the fold with Retry visible; at 1280×720 keyboard it does too; `npm run audit` passes.
- [ ] No frame-time regression in the e2e perf probe.

## Test plan
Unit: a fixed wreck log (use one `tests/` already replays for 0237) → the sheet model carries `wreckCard`'s total and best
chain. E2E: fly a wreck at 390×844 (the existing wreck helper) and assert the block's text and that Retry is in view; a landed
run asserts the block is absent.

## Out of scope
The live combo readout on the HUD and in the replay (0238). A Fly | Wreck choice, Wreck medals and bests (0238). Daily wreck
days (0241). A server board (0244). Any change to `src/worker/`. The naive-gate gap found in 0237 stays 0237's.
