---
id: 0494
title: A first run-up nobody has touched pulses the pad after four seconds and says "Hold the pad"
status: ready
priority: P1
size: S
lens: engagement
created: 2026-12-22
pr:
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
reversible nudge, not a redesign. 0492 (the split of this quit into "never touched" vs "touched, then left") will say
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
- [ ] First-visit Show on one thumb, thumb never down: at ≈4 s of live run-up the pad pulses once and the cue reads
      "Hold the pad" for 2 s; no second pulse in that run.
- [ ] A thumb down before 4 s, a returning player's Jump (guide skipped or done) and a Daily/Wall start with the
      guide off: no pulse, no extra cue.
- [ ] Pausing during the 4 s does not advance it.
- [ ] The run's input log and scores are byte-identical with and without the nudge (a replay test).
- [ ] 390×844 touch and 1280×720 keys: the cue never overlaps the HUD (`npm run audit` stays green).

## Test plan
Unit: the pure idle-timer predicate (live seconds, held, guide state, once per run). e2e (`tests/e2e/`, phone): a
`coldgas_howto = 'new'` Jump, `skipCountdown()`, step the live clock 4 s without touching, assert `data-nudge` and the
cue text; a second case with a touch at 2 s asserts neither. Report the funnel number it should move in the PR:
`quit-runup` per `run` among `visit-new` sessions.

## Out of scope
Auto-driving the car; changing the guide's words; the quit split (0492); any new obs name.
