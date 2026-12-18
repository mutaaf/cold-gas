---
id: 0487
title: "Better: …" is said only when this run's number beats last run's
status: shipped
priority: P1
size: S
lens: player-feel
created: 2026-12-17
pr: 741
by: critic
---

## Why
The sheet's green "Better: …" line is the one place the game tells a player their last fix worked, right above the
Retry. Today it is a lie whenever the run never got far enough to be judged on that fix.
`pickPointer` (`src/pointer.js:384`) calls last run's pointer "fixed" when its id is merely **absent** from this run's
coach list and the run didn't crash. It never compares the number.
- **Production, phone 390×844 touch, 2026-12-17 21:35:** run 2 landed "Stuck it" 85.7 with NEXT RUN "Aim for the
  rings". Run 3 never touched the pad. The car sat at the start until the 90 s timeout, and the sheet reads
  **"No climb 11.7 · Better: 98 ft 30 m from the mark"** in green (`docs/critique/2026-12-17-2135/loop/r3-e-sheet-6.5s.jpg`).
- **Sim, Show, Assist, phone words** (`docs/critique/2026-12-17-2135/better.txt`): **44 of 64** (failed or
  off run × last pointer) pairs print a "Better" line. Examples:
  - The idle No climb gets "Better: 100% gas left", "Better: sink 0 m/s", "Better: 0° at touchdown" and "Better: over the row".
  - A run judged **"Short of the row" (50) is told "Better: over the row"** after a `short` or `row` pointer. The
    coach files that run under `early-release`, so `short` reads as fixed.

A coach that praises a run that never left the start, or calls a short carry "over the row", teaches the player to
ignore the line. It works against focus (1) "skill that shows in the score". Funnel: 1 retry in 19 human runs since 12-03
(`docs/critique/2026-12-17-2135/funnel-digest.json`). This should move `retry` per `run`.

## What
`src/pointer.js` `pickPointer` / `betterText` (and the history entry in `src/main.js:821`, which may need last run's
card facts).
- "Better" needs last run's number for that fix and this run's number. It is shown only when the number moved the right way:
  - sink lower
  - tilt lower
  - padMiss lower
  - airPct higher
  - clearance inside the band, or now over the row when last run wasn't
  - launchHeight closer to the ledge
  - roll closer to the turn
  - height higher
- It also needs the run to have reached the phase the fix is about:
  - a release fix needs a release
  - a sink, tilt or mark fix needs a touchdown (`touchTick > 0`)
  - a row fix needs the carry to have cleared the row (`facts.jumped`, and not judged "Short of the row")
- Otherwise no "Better" line. The NEXT RUN line is unchanged.

## Acceptance criteria
- [ ] Unit: replaying `better.mjs.txt`'s eight runs × eight last pointers prints **0** "Better" lines for:
  - idle and slow-climb (No climb)
  - release@0.7 ("Short of the row") with last `short`/`row`
  - any pair where this run's number is equal to or worse than last run's (fed in from a fixture card)
- [ ] Unit: a genuine fix still says it. Last run sink 2.4 m/s with pointer `late-land`, then this run lands at sink 0.8 →
  "Better: sink 0.8 m/s". Last run padMiss 4.0 with pointer `mark`, then this run 1.2 → "Better: 1.2 m from the mark".
- [ ] Production phone 390×844: land a run, then let the next one sit idle to the timeout. The "No climb" sheet carries no green "Better" line.
- [ ] Works at 390×844 touch and 1280×720 keyboard (keys wording unchanged).
- [ ] No sim or scorer change: ref-hash and vectors byte-identical; naive gates 32/32 and 54/54.

## Test plan
Extend `tests/unit/pointer.test.js` (or the file that covers `pickPointer`) with the fixture pairs above. The e2e
results spec covers the idle-after-landed sheet if cheap; otherwise the critic re-checks it live.

## Out of scope
Wording of the NEXT RUN pointer; which fix the coach ranks first (e.g. `short` vs `early-release` for a short carry).
