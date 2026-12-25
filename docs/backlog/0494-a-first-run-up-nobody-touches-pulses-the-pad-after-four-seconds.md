---
id: 0494
title: A first run-up nobody has touched pulses the pad after four seconds and says "Hold the pad"
status: shipped
priority: P1
size: S
lens: engagement
created: 2026-12-22
pr: 810
by: scout
---

## Why
Funnel, `human` sessions, 14 days to 2026-12-22 (`/obs/digest` → players): 8 `visit-new`, 8 `jump-tap`, 14 `run`,
8 `run-landed`, **6 `run-quit`, 5 of them `quit-runup`** (the car never left the ramp), 0 `retry`, 0 `post`, 0 `share`.
The run-up is the biggest drop between a tap on Jump and a landing. Played at 390×844 touch with
`coldgas_howto = 'new'` this run: the car sits at SPEED 0 mph under "HOLD TO GO · SKIP", the pad breathes
(0248's guide) and says "Hold to · Accelerate", and at 9 s nothing has changed. The only extra help, 0123's
pulse and "Hold the pad" cue, fires on a touch that lands *off* the pad (src/main.js `pointerdown`), so a visitor who
looks, doesn't know what to do, and leaves never gets it. The sample is small (5 quits), so this is a cheap,
reversible nudge, not a redesign. 0499 (the split of this quit into "never touched" vs "touched, then left") will say
later whether it was the right bar; this ticket does not depend on it.

## What
- `src/main.js` (beside 0123's nudge, same `S.nudge` state): on a first-visit guided Jump on one thumb (`guideCue`'s
  `step === 'go'`, `S.guideFrom === 0`), when 4 s of the run-up's live clock pass with the thumb never down, fire the
  existing pulse once (`data-nudge`, 400 ms; a still outline under reduced motion) and set the cue line to
  "Hold the pad" for 2 s. Once per run; never again once the thumb has been down or the guide is skipped.
- Live clock (the run's ticks / `performance.now()` while `S.mode === 'live'`, not paused), not a countdown timer, so a
  pause or a hidden tab does not trigger it. No sim input, no press, nothing recorded in the log.
- Keys and pad: the same 4 s idle shows the cue line the guide already has for `go` (`Hold ↑` / `Hold RT`) once,
  at the same moment, in the same place.

## Acceptance criteria
- [x] First-visit Show on one thumb, thumb never down: at ≈4 s of live run-up the pad pulses once and the cue reads
      "Hold the pad" for 2 s; no second pulse in that run.
- [x] A thumb down before 4 s, a returning player's Jump (guide skipped or done) and a Daily/Wall start with the
      guide off: no pulse, no extra cue.
- [x] Pausing during the 4 s does not advance it.
- [x] The run's input log and scores are byte-identical with and without the nudge (a replay test).
- [x] 390×844 touch and 1280×720 keys: the cue never overlaps the HUD (`npm run audit` stays green).

## Test plan
Unit: the pure idle-timer predicate (live seconds, held, guide state, once per run). e2e (`tests/e2e/`, phone): a
`coldgas_howto = 'new'` Jump, `skipCountdown()`, step the live clock 4 s without touching, assert `data-nudge` and the
cue text; a second case with a touch at 2 s asserts neither. Report the funnel number it should move in the PR:
`quit-runup` per `run` among `visit-new` sessions.

## Out of scope
Auto-driving the car; changing the guide's words; the quit split (0499); any new obs name.

## Shipped (2026-12-25, builder)
- `src/idle-nudge.js` (pure): `idleStep(state, ticks, held, guided)` counts the run's own sim ticks from its start (S.startTick), so a
  pause, a hidden tab or the countdown can't advance it; it fires once at 960 ticks (4 s) and cues for 480 ticks (2 s); a thumb down
  at any point ends it for the run. `tests/unit/idle-nudge.test.js`.
- `src/main.js` `guideCue`: on the guide's `go` step of a first attempt on one thumb, `fire` reuses 0123's pulse (now `pulsePad()`,
  `data-nudge`, reduced motion keeps its still outline) and the line reads "Hold the pad" with the Skip chip still on it. Nothing
  reaches the sim: the e2e asserts the input log's length is unchanged through the idle, the pulse and the cue.
- Keys and pad: the guide's own `go` line ("Hold ↑ to go" / "Hold RT…") already stays on the cue line for as long as the step is
  due (`guideCue` asks for it every frame), so there is nothing extra to show at 4 s; no change there.
- `tests/e2e/idle-runup.spec.js`: the untouched run-up (no pulse at 3.8 s, one at 4.1 s, "Hold the pad" read, the guide's line back
  by 9 s, no second pulse), and a thumb down at 2 s / a skipped guide (neither). Both fail without the change.
- Screenshots at 390×844 and 1280×720 touch: the line takes "Hold to go"'s slot at the same width (≈198 px).
- Self-review fix: the pulse fires while the pad already breathes (`data-guide`), and `.thumb[data-guide]` sits later in
  styles.css at the same specificity, so the breath hid it (and under reduced motion both drew the same outline).
  `.thumb[data-guide][data-nudge]` now lets the pulse win for its 400 ms, with a brighter, wider still outline under reduced
  motion; the e2e reads the computed `animationName` the frame it fires (`thumbnudge`; it read `guide-breathe` before the fix).
  The idle pulse also waits out 0123's 3 s gap, so a tap off the pad just before 4 s can't make it pulse twice in a row.
