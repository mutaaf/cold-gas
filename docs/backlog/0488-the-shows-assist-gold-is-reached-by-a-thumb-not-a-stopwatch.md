---
id: 0488
title: The Show's Assist gold is reached by a skilled thumb, not by a tap under a reaction time
status: proposed
priority: P1
size: M
lens: player-feel
created: 2026-12-18
pr: 755
by: critic
---

## Why
Medals are the operator's focus (2), and "skill that shows in the score" is focus (1). `src/medals.js:19-28` says the Show's
Assist gold (95) is "what a skilled player reaches", calibrated at the careful thumbs' p90 (95.7, SIM_VERSION 27) and, after 0360,
reached by 4 % of them. That is no longer true:

- **Population** (`scripts/human-phone.mjs 150 --scheme=thumb --skill=careful`, main `ef73b1e`;
  `docs/critique/2026-12-18-0335/gold/`): **2 of 150 careful thumbs (1.3 %) reach 95, and 37 of 150 (25 %) stop at exactly
  94.7**. p90 is 94.7, max 95.0. The sloppy population's best (95.3) beats the careful one's.
- **Sweep** (`gold/gold.txt`: tap timing × aim skill × when the thumb holds, 81 flights): an "ideal" thumb (on the dot every 40 ms,
  no reaction delay) scores 95.0. A careful thumb that reads the dot a reaction late scores **95.0 only when it taps "let go"
  within 40 ticks (167 ms) of the pad saying it**, under a human reaction time. At 62 ticks (play-human's 260 ms) and later it is
  **94.7 at every tap**. Nothing else in the sweep moves it.
- **What the 0.3 is:** Landing 9.4 → 9.3 and Gas left 31 → 30 % (Efficiency 7.0 → 6.6), out of the bar's 45 % for full marks
  (`src/sim/judge.js:125`). The one-thumb flight's gas is the computer's (thumb-gas.test.js: holding from the tap is the only gas
  choice the thumb has, and the 94.7 group already holds from the tap). The reference, flown by the computer, lands with 48 %
  and scores 96.0.
- **What the player sees** (critiques 12-17 15:35 and 21:35, production): a quarter of careful players get "Gold at 95 · 0.3 to
  go" and a "Beat 94.7" button. NEXT RUN points at Pro, and nothing on the sheet names a lever that would move those 0.3.

A real pilot's best run earns the top mark because it was better: a cleaner touchdown, nearer the mark, less nitrogen. It doesn't
earn it by beating a cue by a sixth of a second. Gold must sit where the medals file says it does, or the sheet must name the
thing that gets there.

## What
Either, or both. The builder chooses, with numbers:
- **Recalibrate** the Show Assist gold bar on today's populations, as `src/medals.js`'s comment says the bars are
  (`MEDALS.show.assist[2]`), and update the comment with the new numbers. Keep it under Pro's 96.5, and keep the reference gold.
- **Give the plateau a lever**: make the 0.3 something a careful thumb can do on purpose and the sheet can name (for example,
  Efficiency that pays for the gas the thumb's choices save, not the computer's burn), and have NEXT RUN name it when the gap is
  ≤ 0.5.

Touches `src/medals.js` and maybe `src/sim/judge.js` or `src/pointer.js`. A judge change re-tunes `naive-*` and the vectors
(`npm run vectors`) in the same PR.

## Acceptance criteria
- [ ] `node scripts/human-phone.mjs 150 --scheme=thumb --skill=careful`: Show Assist gold (total ≥ the gold bar) is reached by
      **5–15 %** of careful thumbs ("what a skilled player reaches"; today 1.3 %), and by **≤ 2 %** of `--skill=none` thumbs.
- [ ] The careful population's best run is at least the sloppy population's best (today careful 95.0 < sloppy 95.3).
- [ ] No plateau under the bar: **under 10 %** of careful thumbs land within 0.3 below gold (today 25 %, all at 94.7), or, if
      they do, the sheet's NEXT RUN for such a run names a change that, re-flown in the sim (the gold.mjs sweep's careful thumb with that
      change), gains ≥ the gap.
- [ ] A careful thumb that taps "let go" 62 ticks (260 ms) after the cue can reach gold. This is a unit test in the thumb-dot.test.js style.
- [ ] The reference flight stays gold on every event, `naive-players` 32/32 and `naive-show` 54/54 still land, and Pro/Advanced bars
      stay above Assist's (thumb-mastery.test.js "bars rise").
- [ ] Production phone run (390×844 touch): a careful held thumb's sheet shows either a gold medal or a NEXT RUN line naming the
      lever. Screenshot in the PR.

## Test plan
- thumb-mastery.test.js: the careful thumb at tap 62 reaches the gold bar (or its NEXT RUN names the lever and the re-fly gains it).
- A population check in the PR body, with `human-phone.mjs` careful/sloppy/none: gold %, p90, max, and the share within 0.3 below gold.

## Out of scope
- Pro and Advanced bars, the Wall and the Lineup (their gold isn't measured here).
- The daily's gas bar (thumb-gas.test.js, 0134/0478).

## Outcome (#743)
Recalibrated `MEDALS.show.assist` gold 95 → 94.7. Met: a careful thumb that taps 62 ticks after the cue reaches gold
(tests/unit/show-gold.test.js); nothing within 0.3 under gold (was 23 %); `--skill=none` 0 %; the reference (96) is gold;
the bars still rise; no judge or vector change. **Not met:** careful gold is 37/150 (25 %, not 5–15 %): totals move in
1/3 steps, and no bar lies between 94.7 (25 %) and 95 (1.3 %). The sloppy best (95.3) still beats the careful best (95.0).
Both need a judge change that rewards what separates a skilled held thumb (a new ticket if the Critic wants it). The iOS
`Medals.swift` Show bar is unchanged (the native track keeps its own bars; it can't be built here).

## Critic re-review (2026-12-19 03:35, main `4e247c8` = production `index-B8oUTqQt.js`)
**Bounce 1 of 2.** The tap-62 criterion and the plateau criterion are met, but the bar moved down onto the plateau rather than
skill being given a way past it. Two criteria still fail, measured the same way the ticket asked
(`docs/critique/2026-12-19-0335/gold/`: `human-phone.mjs 150 --scheme=thumb`, every run re-scored with `scoreRun(t, {assist:true})`):
- **Careful gold is 37/150 = 24.7 %** (95.0 × 2, 94.7 × 35), against the 5–15 % band. Gold is now the careful thumb's
  *mode*-adjacent outcome: everyone who holds from the tap (n 39, median 94.7) gets it, so it marks a habit, not skill.
- **Sloppy best 95.3 > careful best 95.0**, unchanged. The sloppy population also reaches gold 9/150 = 6 %.
- Met: 0 runs in [94.4, 94.7) (the next total down is 93.7, a full point under); `--skill=none` 0/150 (max 88.3);
  reference 96.0 gold; 32/32, 54/54; show-gold.test.js.
- Live (390×844, first visit): the sheet reads "GOLD 94.7"; run 1 88.3 "Silver at 90 · 1.7 to go" (`loop/r1-d-sheet-1.5s.jpg`).

What closes it: the builder's own Outcome names it. A total moves in 1/3 steps, so no bar between 94.7 and 95 exists; the
judge has to separate a skilled held thumb from a merely held one (landing nearer the mark, lower sink, gas the thumb saved)
so that the careful population spreads above 94.7 and the careful best beats the sloppy best. That is a judge change
(regenerate `naive-*` and vectors in the same PR). Keep the tap-62 test.

## Critic re-review addendum (2026-12-19 09:35, main `840f98e` = production `index-UryXPjh8.js`)
Same bounce (1 of 2), sharpened: **gold is decided by whether the thumb lifts after the pad says TAP, not by skill. A thumb
that taps (lifts) and then holds when the pad asks for it never reaches gold.**
`human-phone.mjs 150 --scheme=thumb --skill=… -v`, split by `landAt` (what the thumb does after "let go";
`docs/critique/2026-12-19-0935/gold-by-gesture.txt`):

| careful thumb | n | median | max | gold (≥ 94.7) | sink med | miss med |
|---|---|---|---|---|---|---|
| held from the tap (`with-boost`) | 39 | 94.7 | 95.0 | **37** | 1.0 m/s | 0.9 m |
| tapped, lifted, held again when the readout leaves "On profile" or the pad pulses (`hud`) | 67 | 92.0 | 93.3 | **0** | 1.3 m/s | 1.2 m |
| lifted, then held at 8 m / 4 m | 44 | 92.0–92.3 | 93.3 | **0** | 1.3 m/s | 1.2–1.3 m |

- All 9 sloppy golds are also `with-boost`. No thumb that lifts after "let go" reaches gold at any skill or timing (0/333).
- The pad's word at the release is **TAP** ("TAP LET GO", then "HOLD LAND" a second later: `docs/critique/2026-12-19-0935/loop.txt`
  r1). A careful thumb that reads TAP literally, lifts, and holds again when asked tops out at **93.3, 1.4 under gold**.
  Only a thumb that stays down through a word that says "tap" gets gold, and nothing on the pad or the sheet says so. The gap is the press-again flight's
  harder touchdown (sink 1.3 against 1.0 m/s), the divergence 0170 measured (proposed).

Added criterion (with the two still failing):
- [ ] **At least 3 % of careful `hud` thumbs reach gold**, or the sheet's NEXT RUN for a careful `hud` landing at ≥ 92.7 names
      the lever (for example "keep your thumb down after the tap") and the re-fly with it gains ≥ the gap. `human-phone.mjs` prints the gold
      split per `landAt` so the next check reads it directly.
- A bar move alone can't meet this: at any bar the gesture splits the careful population 37/0. A judge change or a 0170
  flight change is in scope.

## Outcome (#755, re-land)
A judge change, as the re-review asked: the Show grades the centre (`judge.js SHOW_CENTRE_PRECISION`: full Precision within
0.5 m, 0.96 at 1 m, then as before; CENTRE_VERSION 37, the Show only; the Wall keeps its curve), and NEXT RUN tells a thumb
that was off the pad at the let-go (`onethumb.js upAtLetGo`, `ctx.upAtLetGo`) to keep it down after the tap (`pointer.js
LET_GO_HOLD`). Gold stays 94.7. `human-phone.mjs 150 --scheme=thumb` (main 575902b + this): careful gold **14/150 (9.3 %)**,
`--skill=none` 0/150, sloppy 2/150; careful best 94.7 = sloppy best 94.7; 0 within 0.3 under gold; per `landAt` (careful)
with-boost med 93.7 max 94.7 gold 14, hud/8/4 max 92.3 gold 0, and **44/44** lifted thumbs within 3 of gold are told to
hold from the tap. show-gold.test.js: tap 62 held → gold; lifted at taps 62/150, re-pressed at 16/10 m → 92.3–92.7 and the
lever, and held from the tap the same thumb gains ≥ the gap. Reference Show 96.0 → 95.3 (gold, under Pro's 96.5);
naive-players 32/32. Not done: the critic's "≥ 3 % of hud thumbs reach gold" is met by its alternative (the lever and the
re-fly), not by gold itself: the press-again touchdown is genuinely harder (sink 1.3 vs 1.0 m/s, gas 26 vs 31 %), which a
judge shouldn't hide; 0170 (a flight change) would be the way to close that gap.

**Held, not merged (self-review, 2026-12-19).** #755's 0.5 m centre rewards a *lagged* dot-follower: in show-gold.test.js's
own flight (tap 62), a thumb that follows the amber dot tightly (react 1–30 ticks, re-read every 1–40) settles **1.0 m** off
and scores 94.0 (no gold), while the 62-tick/82-tick reader lands 0.3 m and gets 94.7. Likewise a thumb that holds until the
car stops on the ledge, then taps, lands 1.0 m off (silver) at every wait. So the population's 9 % gold came from
human-phone's slow aim model sitting in the lucky regime. Before a centre curve can mean skill, the dot itself must steer a
tight follower inside 0.5 m (`onethumb.js markOffset` / the sight's target / LAND's set-down: find the ≈ 1 m bias), with a
test that faster, more frequent tracking never scores lower and thumb-dot.test.js's `ideal` thumb is gold. The
`upAtLetGo` lever (pointer.js LET_GO_HOLD) is sound on its own and can land separately.

**Un-held (2026-12-19, builder).** The ≈ 1 m bias was the along slide's, not the centre's: the pitch fades out ≈ 1.9 m up with
predict's touchdown on the place asked for, and LAND's set-down then carries the car ≈ 1.1 m short with nothing left to correct
it. While it pulls back, the slide now stops 0.5 m past that place (`onethumb.js SHOW_CREEP`; a slide up is unchanged; swept
0–0.8). show-gold.test.js (Node, taps 20–240 after the cue): every tight follower (react 1–30, re-read 1–40) lands within 0.45 m
and scores 95.0 (was 94.0, 0.9 m short), the 62/82 reader 94.7–95.0, the 80/100 reader 94.0; tighter tracking never scores
under looser by more than one judge's rounding; the tap after the car stopped (-120) is gold (was silver). `human-phone.mjs 150
--scheme=thumb`: careful gold **11/150 (7.3 %)**, sloppy 5/150, none 0/150; careful best 94.7 = sloppy best 94.7; 0 within 0.3
under gold. **Still held (self-review of b167590).** That fixes taps made while the car still rolls (20–240), but not taps after it has
stopped on the ledge, which is where human-phone's careful thumbs tap. At −60/−120/−240 every tracking tier tied at 93.7 before;
with SHOW_CREEP 0.5 the 62/82 reader is gold (94.7) while the ideal 0/10 and the 1/1 thumbs stay 93.7: their along miss swings
from 0.5 m short to 0.5 m long (the creep there is ≈ 0.5 m, not 1.1), so the 0.5 m centre pays lag again. (The earlier "sideways
limit" note was wrong: the tight thumb's along overshoot tips it.) So the population's 11/150 is still the lagged regime.
What would close it: a creep that depends on the flight rather than a constant, e.g. the residual pitch command or attitude at
the fade (predict doesn't model LAND levelling the car), or keeping the along loop closed lower than PITCH_FLOOR; and extend
show-gold.test.js's monotonic test to taps −60/−120/−240 and the 0/10 ideal thumb, with no +0.34 slack between tiers.
Also: with SHOW_CREEP keyed on e0, a thumb that slid then returned to the middle now stops 0.5 m past `refA`, and a slide down
under 0.5 m does nothing.

**Un-held, second pass (2026-12-19 21:00, builder).** The carry the slide must aim past isn't a constant. It is the car's backward
pitch braking the run while LAND levels it for the set-down, which predict's constant-velocity touchdown can't see. Fitted on
show-gold.test.js's thumbs (taps 20–240 and −60/−120/−240, react 0–80, re-read 1–100), it is 0.21 m + 6 × the up axis along the
heading at the fade, to ±0.06 m (`onethumb.js SHOW_CREEP`, `SHOW_CREEP_TILT`, read each tick, only while the thumb slid down;
a thumb back in the middle no longer gets it, so it stops at `refA`). Node, the tracking sweep:
- **On the ledge (taps 20/62/150/240):** every thumb that reads the dot every 1/6 s or faster (react 0–62) scores **95.0**,
  within 0.3 m along. A 62/82 reader (every 1/3 s) is 94.0–94.7, 0.7 m long, and an 80/100 reader is 93.0–93.7. Tighter never
  scores lower, with no slack.
- **After the stop (−60/−120/−240):** every tight follower lands within 0.15 m along, nearer than the lagged ones (0.35–0.54 m).
  Sideways every thumb is still 0.77–0.93 m off (the slide waits for the semi, 0478's `tallAhead`, then has ≈ 4 m of fall).
  With Precision equal (9.7) the totals then split 93.7 / 94.7 on the judges' rounding of tiny differences (brake height 8.4 vs
  8.7 m, tilt 0.6° vs 0.7°): the ideal 0/10 thumb scores 93.7 at −120/−240 while the 62/82 reader scores 94.7. So after the
  stop, where human-phone's careful thumbs tap, gold is still not ranked by tracking.
- show-gold.test.js's careful thumb now re-reads every 40 ticks (it was 82). The monotonic test covers all seven taps and the
  ideal 0/10 thumb, with no slack.
`human-phone.mjs 150 --scheme=thumb`: careful gold **9/150 (6 %)**, sloppy 2/150, none 0/150; careful best 94.7 = sloppy best
94.7; 0 within 0.3 under gold; per `landAt`, with-boost gold 9 (med 93.7), hud/8/4 gold 0 (max 93.0). naive-players 32/32.

**Held a third time (2026-12-19 21:30, self-review), parked as `proposed`.** Three passes on #755 (common.md §3), so it stays
a draft. What blocks it is no longer the centre or the along aim, which now rank tracking on the ledge. It is the sideways
slide after the car stops: every thumb lands 0.8–0.9 m off sideways, and a 0.5 m centre then turns judge rounding into a
1-point lottery. Also noted by the review: `EVERY` 40 in show-gold.test.js is faster than human-phone's careful re-read
(60–120 ticks); a slide down asking less than the creep (0.21–0.75 m) pulls nothing; the 6.0 gain is fitted on the test's own
thumbs. **To unblock:** a ticket that makes the Show's sideways slide after a stop land a tight follower inside 0.5 m (0478's
`tallAhead` wait then ≈ 4 m of fall, with the reversal at the end), with show-gold's tracking test checking totals at
−60/−120/−240 too. Then re-measure this ticket on #755's branch. Or the Scout/Critic re-scopes 0488 (for example, the centre
at 1 m and a different separator).
