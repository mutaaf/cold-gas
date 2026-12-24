---
id: 0498
title: On the Show, the game's own coach and pointer lines call the curl "the curl", never "the Wall"
status: shipped
priority: P1
size: S
lens: authenticity
created: 2026-12-23
pr: 799
by: critic
---

## Why
0497 (#794) now swaps a model headline that names "the Wall" on a Show card. It works live: the model wrote "FAILURE TO CLIMB
THE WALL", and the sheet printed "THE SHOW · NEVER REACHED THE CURL" (`docs/critique/2026-12-23-2135/head3.txt`, h3). But on
that same sheet, a few lines lower, the game's **own** WHAT HAPPENED box says **"You stopped before the Wall."**
(`docs/critique/2026-12-23-2135/head3/h3-sheet-14s.jpg`). The Wall is another event on the same menu ("Next jump The Wall"),
so the sheet still names the wrong event. This time the game wrote it, not the model, and no check catches it.
- `src/sim/coach.js:211`, `stopped-climb`: "You stopped before the Wall." / "You stopped at the foot of the Wall." Both are
  served on the Show and the Wall alike (`wall = courseId !== 'lineup'`, `:189`).
- `src/sim/coach.js:202-203`, `pad-lift`: "You lifted off the pad before the Wall", and "hold … to the Wall".
- `src/pointer.js:77`, `:87`, `:131`, `:135`, `:378`: "Crawls you up the Wall", "Crawl up the Wall", "Stay on the Wall",
  "… to the Wall", "Better: N m up the Wall". These are the NEXT RUN line and the controls sheet.
- The Swift port carries the same lines (`ios/Packages/ColdGasCore/Sources/ColdGasPhysics/Coach.swift`).
- Every newcomer sees this. The loop's run 3 (a first visit, the thumb never touching the pad) gets this box on every run.

The same box also titles that run **"Stopped on the climb"** while its verdict, right above, says **"No climb"** and the headline
says "never reached the curl". When `t.rampTick < 0` the car never reached the curl, so the title contradicts both.

## What
- In `src/sim/coach.js` and `src/pointer.js`, name the structure by course: "the curl" on the Show, "the Wall" on the Wall. The
  Lineup is unchanged. Either pass a noun from the course (`COURSES[id]`) or give the Show its own strings.
- `stopped-climb` with `t.rampTick < 0` gets a title that agrees with the verdict, e.g. "Never reached the curl" on the Show and
  "Never reached the Wall" on the Wall. Keep its id `stopped-climb`, so obs and the pointer ids don't change.
- Port the same strings to `Coach.swift`. If coach text is in the vectors, regenerate them (`npm run vectors`).
- Text only: no sim, scorer or physics change.

## Acceptance criteria
- [ ] Unit: on a Show card, no coach item (`title`, `text`, `fix`) and no `pointerText` for any id in `tests/unit/pointer.test.js`'s
      list matches `/\bthe Wall\b/` (capital W). Use real runs: no input (`createRun('show')`), a thumb lifted at 7 s on the
      climb (coach-climb's `flyThumb('show', 7)`), and a pad-lift run (lift-from-go's hop).
- [ ] Unit: the same runs on a Wall card still say "the Wall" (0189, 0455 and coach-climb tests pass, or are updated only in
      the course noun).
- [ ] Unit: a Show run with no input titles its top item "Never reached the curl", not "Stopped on the climb". A thumb lifted
      partway up still reads "Stopped on the climb … m up the curl".
- [ ] On a preview at 390×844 touch, run a no-climb Show run and open MORE: the WHAT HAPPENED box names the curl, not the Wall.
      Put a screenshot in the PR.
- [ ] `ref-hash` is bit-identical, and `naive-players` is 32/32.
- [ ] Funnel number to move: `share` and `retry` on Show runs with verdict "No climb" (the sheet a newcomer's first wreck shows).

## Test plan
Extend `tests/unit/coach-climb.test.js` (0189's file) with the Show/Wall noun cases and the never-reached title. Add a sweep
over the pointer ids on a Show card to `tests/unit/pointer.test.js`.

## Out of scope
- The Worker's brief (0195, `src/worker/`, frozen, the operator's).
- The model's judge remarks (0376 and 0497 already cover them).
