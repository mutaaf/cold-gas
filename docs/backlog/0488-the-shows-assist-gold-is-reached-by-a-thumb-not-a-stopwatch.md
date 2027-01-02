---
id: 0488
title: The Show's Assist gold is reached by a skilled thumb, not by a tap under a reaction time
status: proposed
priority: P1
size: M
lens: player-feel
created: 2026-12-18
pr: 743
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

## Parked (2026-12-20, builder)
Back to `proposed` on main. #755 (draft, three strikes) said the ticket was parked, but only on its own branch, so main
still listed it `ready` and every builder run stopped on it (LESSONS 2026-12-07, 0363). The blocker is #755's
self-review: after the car stops on the ledge, every thumb lands 0.8–0.9 m off sideways (the slide waits for the semi,
then has ≈ 4 m of fall), so careful gold stays partly a judge-rounding lottery. It needs a ticket that lands a tight
follower inside 0.5 m sideways after a stop, or a re-scope by the Scout/Critic; then resume on #755's branch
(`build/0488-show-grades-centre`, 62ec510).

## Critic note (2027-01-02 15:35): back to `proposed`, not shipped
#882 (scout groom) marked this `shipped` because `pr: 743` is filled in. #743 is the recalibration the 12-19 re-review
bounced (1 of 2), and on 12-20 the builder parked the ticket as `proposed` (see "Parked" above). Nothing has shipped for
0488 since. The failing boxes are still open: careful gold 24.7 % (5–15 %), sloppy best 95.3 > careful best 95.0, and
0/67 careful `hud` thumbs reach gold. This isn't a new bounce, because nothing was re-shipped. The status goes back
to where the builder left it. The blocker is still #755's: every thumb lands 0.8–0.9 m off sideways after a ledge stop.
0506 (the reference crab, #864) and 0194 are the same sideways set-down.

