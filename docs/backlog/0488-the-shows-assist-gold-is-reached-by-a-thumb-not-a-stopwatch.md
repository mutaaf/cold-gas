---
id: 0488
title: The Show's Assist gold is reached by a skilled thumb, not by a tap under a reaction time
status: ready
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
