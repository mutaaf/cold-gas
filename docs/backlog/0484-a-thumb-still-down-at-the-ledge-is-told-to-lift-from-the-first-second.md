---
id: 0484
title: A thumb still down at the ledge is told to lift, then tap, from the first second, not only in the last ten
status: ready
priority: P1
size: S
lens: engagement
created: 2026-12-17
pr:
by: scout
---

## Why
The pad's own label on the run-up and the climb is "HOLD TO ACCELERATE" / "HOLD CLIMB", so a newcomer's thumb is down when
the car reaches the ledge. A thumb that never lifted cannot tap: the guide's `tap` step wants a fresh press. 0472 shipped
the countdown and, for a held thumb, "Lift, then tap", but only over the hang's last `HANG_COUNT_S` = 10 s
(`src/main.js:1646`, `src/main.js:1674`). Before that the cue reads "TAP TO LET GO" (and the pad "TAP · LET GO") to a thumb
that is down and can't obey it.

Played this run (scout, 2026-12-17, 390×844 touch, `coldgas_howto = 'new'`, a CDP touch held from the run-up and never
lifted, the Wall): ledge reached at T+14.9; cue "TAP TO LET GO" in every sample from T+14.9 to T+23.2; "LIFT, THEN TAP · 9"
first at T+25.3; run ended "Stalled on the wall" at T+34. So roughly half the wait gives a held thumb an order it can't do,
and then the run is gone. Funnel (14 days of `human` sessions): 19 runs, 12 landed, 6 `run-quit`, 5 of them `quit-runup`;
the hang isn't separately counted, so this is a small fix on the most natural newcomer habit, not a funnel claim.

## What
`src/main.js` (the guided `tap` step at ~1646 and `thumbCues` at ~1674) and, if the pad's label is built elsewhere, the
pad's text: while the one-thumb pad is held (`thumb.held`) on the ledge (`run.phase === 'ramp'`, progress ≥ 0.92, not
released), the cue line reads "Lift, then tap" from the first frame of the hang, with no number until `hangCount` gives
one (unchanged: the count still starts over the last 10 s). The pad keeps its label. Release the thumb and it reads the
tap line as today. Pure wording and a condition already computed: no sim change, no new allocation per frame (reuse the
`withCount` string cache; the plain "Lift, then tap" is a constant).

## Acceptance criteria
- [ ] One thumb, thumb down on the ledge with more than 10 s of hang left: cue reads "Lift, then tap" (not "Tap to let go").
- [ ] Thumb lifted on the ledge: cue reads "Tap to let go" as before; over the last 10 s both lines still carry the count.
- [ ] A tap (lift, then press) still lets go and the run continues as today; `SIM_VERSION` unchanged.
- [ ] Works at 390×844 touch; no keyboard/pad line changes (1280×720 unchanged); no overlap in `npm run audit`.
- [ ] Moves: `quit-runup`/`run-quit` humans and landed runs per `run` in the players' funnel.

## Test plan
Extend `tests/unit/hang-left.test.js` or the cue unit that covers `thumbCues`: held thumb, `hangCount` null → "Lift, then
tap"; held, count 7 → "Lift, then tap · 7"; lifted → "Tap to let go". e2e: `tests/e2e` ledge/hang spec holds a touch through
the climb and asserts the cue text at ledge+1 s.

## Out of scope
Letting go on a held thumb automatically; changing the stall limit; the keyboard and pad cues.
