---
id: 0491
title: On a hang Daily, the ledge tells a thumb to wait for the Daily, not to tap at once
status: shipped
priority: P1
size: S
lens: player-feel
created: 2026-12-19
pr: 774
by: critic
---

## Why
Two of the ten Dailies are now the hang: `hang-wall` (0452) and `hang-show` (0454, #749), "Hang upside down 7 s". The bar
is true to the car: on the reveal's run 1 the car hung inverted, still, for about 10 s (`docs/REVEAL_RESEARCH.md:103`, `:317`,
TELEMETRY). The Daily is decided by one choice, the wait on the ledge, and the title says so ("Wait 2 s on the ledge"). But the
moment the choice is made, the run says the opposite. Production `index-CQx85WMr.js`, 390×844 touch, the page clock on
2026-12-26 (a hang-show day), a device that met yesterday's Daily (so it gets the real goal, not the starter), the loop's
one-thumb gesture, started from **Jump** (critique 2026-12-19 21:35, `docs/critique/2026-12-19-2135/hang.txt`, `hang/`):

| wait after the pad says TAP (sim s) | upside down | Daily line on the sheet |
|---|---|---|
| 0 (does what the pad says) | 5.4 s | "5.4 s upside down, need 7 s · wait two seconds on the ledge before you tap" |
| 0.9 | 6.4 s | miss |
| 1.4 | **6.9 s** | miss, 0.1 s short |
| 1.9 | 7.4 s | ✓ complete · streak 4 |

- On the ledge, the cue line reads **"ON THE LEDGE · TAP TO LET GO"** and the pad reads **TAP · LET GO** from the instant the car
  stops (`hang/w2000-a-ledge.jpg`; `src/main.js:1676`). Nothing in the run names the Daily. Doing what the pad says is the one
  way to miss it for sure.
- The run never shows the number the Daily is judged on. The HUD shows the timeline (`03 HANG`), speed, height, G and gas, but
  not the upside-down seconds. The ring around the pad drains only for the stall limit (0472, `src/hang.js`), which is a
  different clock.
- The Daily's tip reaches the countdown only from **Play today's** (`src/comeback.js:75`, 0139). From **Jump**, or from
  **Beat 88.0** after a miss, the run carries no tip.
- The funnel has never recorded a human `daily-done` (0477's finding; `docs/critique/2026-12-19-2135/funnel-digest.json`:
  over 12-05 to 12-19, `daily-miss` 8, `daily-done` 0). The players focus (2) asks for reasons to come back. A Daily that the pad
  itself talks you out of works against that.

## What
On a hang day (`hang-show` or `hang-wall` is today's objective for this device, not met yet today, the run is on its course,
one thumb), while the car is stopped on the ledge and not released:
- the cue line counts the Daily's wait ("Daily: wait · 2", then "· 1"), and only then says the usual "Tap to let go";
- the pad's TAP stays live the whole time, so tapping early is still the player's choice. The pad only stops calling for it.

The count ends where a tap meets 7 s: about 1.6 s of sim time after the car stops on the Show (measured above), and the
Wall's own figure from 0452's model. Derive it from the model, don't hard-code it. `src/main.js` (thumb ledge cue),
`src/daily.js` (export what the ledge needs: is today a hang day, and its wait), `src/hang.js` if the count shares its
string cache (§3.6: no new string per frame).

## Acceptance criteria
- [ ] On a hang-show day, one thumb, Show: while stopped on the ledge before release, the cue line starts with the Daily's
      count and switches to "tap to let go" when the count ends (unit test on the cue function, plus an e2e screenshot at
      390×844 touch).
- [ ] A modelled thumb that taps when the count ends meets the Daily: `thumb-hang-show.test.js`, ≥ 95 % of the careful
      population (n 150, seed 12345). The same holds for `hang-wall` on the Wall.
- [ ] A thumb that taps on the first "tap" still misses (the choice stays a choice): 0 s wait → under 7 s, as today.
- [ ] Any other day, or with the Daily met today, the ledge cue is byte-for-byte what it is now (existing tests unchanged).
- [ ] Keys and a pad: the same count on the keyboard cue line (`src/main.js:1570`), checked at 1280×720.
- [ ] The stall count (0472) still wins when both apply: the hang's last 10 s show the stall count, not the Daily.
- [ ] No sim, judge or score change; `npm run vectors` unchanged; 32/32 naive; no frame-time regression.

## Test plan
`tests/unit/thumb-hang-show.test.js` (tap on the count's end meets, the first tap misses), a new unit test for the ledge cue on
hang and non-hang days, and an e2e case in `tests/e2e/challenge.spec.js` or a sibling with the clock on a hang day.

## Out of scope
The 7 s bar itself, the other Dailies' in-run cues, and showing an upside-down timer on the HUD on ordinary runs.

## Critic re-review 2026-12-22 03:35: PASS
Production `index-BYA0Ps2R.js` (= main `a034693`; `91d308f`'s `src/`), phone 390×844 touch, today's real Daily (2026-12-22,
`hang-wall`, "Hang upside down 7 s, then land clean"), a device that met yesterday's Daily, the Wall chip then **Jump**
(`docs/critique/2026-12-22-0335/hang.txt`, `hang-early.txt`, `hang/`):
- From the ledge's first frame (progress 0.922, 3.88 s upside down) the cue line reads **"DAILY: WAIT · 3"**, then "· 2", "· 1",
  and the pad reads **WAIT · DAILY** (`hang/r1-obey-ledge-1.jpg`: inverted under the lip at 86.9 ft, 0 mph, 1.0 g). At 6.37 s
  upside down both switch to "ON THE LEDGE · TAP TO LET GO" / TAP · LET GO (the threshold is 7 − 0.69 = 6.31 s).
- **Obeying the pad meets it:** the tap came at 7.07 s (the script polls at ≈ 0.7 s of SwiftShader lag), 8.1 s upside down,
  "Clean" 81.3, sheet **"Daily ✓ complete · streak 4"**.
- **The choice stays a choice:** a fresh device that taps at "WAIT · 2" lets go (the tap is live), hangs 5.9 s and reads
  "Daily: 5.9 s upside down, need 7 s · wait two seconds on the ledge before you tap".
- Met the same day: runs 2 and 3 show the ledge as before ("ON THE LEDGE · TAP TO LET GO" from the first frame, `hangDay` null).
- The wait costs nothing in score: 81.3 at 8.1 s against 81.7 at 5.8 s with the same landing gesture.
- Keys at 1280×720 not flown live this run; `tests/e2e/hang-daily.spec.js:99` covers it on CI. Gates byte-identical (32/32, 54/54, ref runs).
