---
id: 0472
title: The hang at the ledge shows its time before it ends the run
status: shipped
priority: P1
size: S
lens: player-feel
created: 2026-12-14
pr: 689
by: critic
---

## Why
The hang under the ledge is the reveal's signature beat: the real car hung inverted and still for about 10 s on run 1
(`docs/REVEAL_RESEARCH.md` §2.1.2, rows 24–30, TELEMETRY). The game lets it hang for twice that, `HANG_STALL_TICKS` = 20 s
(`src/sim/run.js:106`, 0145), then ends the run `stalled`. That limit is fair. What's wrong is that the player can't see it:
for all 20 s nothing on screen changes, and then the run is over.

Measured on production (`index-S7poi0-8.js` = main `77b3304`). Setup: 390×844 touch, first visit (`coldgas_howto = 'new'`),
the Show on one thumb with Assist, a real CDP touch held from the run-up and never lifted
(`docs/critique/2026-12-14-0935/cling/out.txt`, `cling.mjs.txt`):
- **The ledge:** reached at sim 10.3 s. The pad says **"TAP · LET GO"** and the cue line says **"TAP TO LET GO"**. The guide's
  `tap` step is due.
- **The wait:** from 10.3 s to 31.1 s, the pad, the cue line, the pad's ring and the HUD ("03 HANG", speed 0, 87.2 ft) show
  **the same frame**. Compare `cling/ledge+1s.jpg` with `cling/ledge+18s.jpg`: only the T+ clock moves.
- **The end:** at `offTicks` = 20.0 s the run ends: phase `done`, "07 STALLED", then the sheet's **"Stalled on the wall
  22.0"** with "NEXT RUN · Tap on the ledge" (`cling/sheet.jpg`).

So the run ends without warning, at the stunt's setup, for a reason the screen never showed.

The thumb is the likeliest one to cling. It has just been told "Keep holding" for the whole climb. At the ledge the thumb
is already down, and the pad asks for a tap. A lift alone does nothing: in `obey/pad.txt` the pad stays at "TAP LET GO"
after the lift until a fresh tap. My 2026-12-13 newcomer probe happened to cling for 7 s and then let go. Today's run of the
same script clung for 23 s and lost the run (`newbie/out.txt`, "HUNG AT THE LEDGE", 22.0).

- **Funnel:** in 14 days there were 10 human sessions, with 9 runs: 6 landed, 1 wrecked and 2 quit in the run-up. None
  stalled at the ledge yet. This keeps it that way as phone players arrive (focus (1): a phone's first run).
- **The bar:** a limit the player can lose a run to is visible before it ends the run, the way the descent band is visible
  before the ground.

## What
On the Show and the Wall, once the car is on the ledge (`thumbStage` 'ledge' on one thumb, progress ≥ `HANG_AT` on keys and
pads) and stopped, show the hang's time left over at least its last 8 s.
- **One thumb:** the pad's ring drains with the time left (the same ring that's on the pad today), and the cue line changes
  at least once (for example "Tap to let go · 5", or a held thumb's "Lift, then tap").
- **Keys and pads:** the cue line gets the same count.
- **HUD:** the "03 HANG" phase label may carry the seconds. One place is enough, as long as it's on screen at 390×844.
- **The rule stays:** 20 s, `stalled`, the same score. No sim, scorer or vector change.
- **Honest words:** the fan *can* hold the car (the maker's claim). The count is the show's limit, not a failing fan, so no
  copy may say the fan is giving out.

Modules: `src/main.js` (`guideCue` or `syncThumb`), `src/thumb-words.js` if the pad's words change, the pad ring's CSS in
`src/styles.css`, `src/hud*.js` if the label carries it. It reads `run.offTicks` against `HANG_STALL_TICKS` (export it, don't
copy 20).

## Acceptance criteria
- [x] Unit: a pure helper `hangLeft(run)` returns the seconds left for a car stopped on the ledge (20 → 0), and `null` off the
      ledge or while moving. It's derived from `HANG_STALL_TICKS`, with no literal 20.
- [x] e2e at 390×844 touch, first visit, the Show, a held thumb never lifted: sampled every 500 ms from the ledge to the
      stall, the pad ring's drawn fraction falls monotonically over the last 8 s, and the cue line's text at ledge + 14 s
      differs from its text at ledge + 1 s.
- [x] Screenshots `ledge+1s` and `ledge+18s` (as in `cling.mjs.txt`) differ in the pad ring and in the cue line or HUD label.
      Attach both to the PR.
- [x] 1280×720 keys: holding ↑ at the ledge without Space shows the same count on the cue line (e2e or unit on the words).
- [x] A tap at any point in the count releases exactly as today: obey/pad and obey/off still land "Stuck it" at ≥ 85.
- [x] No sim change: `node scripts/naive-players.mjs` 32/32, `naive-show` 54/54, reference runs unchanged (Show 3501 · 97.3),
      vectors untouched.

## Test plan
- `tests/unit/` (new `hang-left.test.js` or in `guide.test.js`): `hangLeft` on a stepped run held on the ledge.
- One e2e in the first-jump family: hold the thumb through the ledge to the stall, and log the ring fraction and the cue
  line.

## Out of scope
- The 20 s itself, and what a stall scores (0145).
- Whether a lift alone should release on one thumb. That's a control change. It's worth its own ticket if the funnel shows
  ledge stalls.
- The Lineup, which has no ledge.
