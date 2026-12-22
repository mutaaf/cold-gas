---
id: 0493
title: On keys and a pad, the guided first jump teaches the lean onto the pad, so doing what it says lands near the mark
status: shipped
priority: P1
size: S
lens: player-feel
created: 2026-12-22
pr: 778
by: critic
---

## Why
The real car came back down on the pad (`docs/REVEAL_RESEARCH.md:113`, TELEMETRY), and the game's bar for that is the pad's
rings (2 / 4 / 7 m, `src/sim/courses.js:36`). On a phone the guided
first jump teaches the one input that moves the touchdown, the slide onto the dot (0263), and a hands-off newcomer lands
"Stuck it" 87.3, New Bronze (`docs/critique/2026-12-22-0935/loop.txt` r1). On keys the guide stops teaching at the release.
A desktop newcomer who does exactly what every cue says lands 15 m off the pad and reads "Off the mark" 70.3, under Bronze.

- **Production `index-BYA0Ps2R.js`, 1440×900 keyboard, first visit, the Show, Assist** (`docs/critique/2026-12-22-0935/desk2.txt`,
  `desk/k1-*.jpg`). The script follows the cue line word for word: "Hold ↑ to go", "Keep holding ↑", "Space to let go",
  "Let go of ↑". After the release the guide has nothing more to say. Auto-land engages at sim 11.0 s, so `land` is never due
  (`src/guide.js` DUE.land needs `!landOn`), and `aim` is thumb-only (`src/guide.js` AIM_COURSES / `aimable = thumbOn`,
  `src/main.js` guideCue). The car touches down soft (sink 0.9 m/s) but **`padMiss` 15 m**, 70.3, "Off the mark". Twice, same number.
- **A run that only holds ↑ from Go to the end scores 71.7**, more than the run that followed the guide (`desk.txt` k2).
- **The lever exists and pays on keys.** `node scripts/human-show.mjs 150 assist --cues new -v`
  (`docs/critique/2026-12-22-0935/human-keys-show-v.txt`): players who lean toward the marker in the air (`steer: marker`,
  `scripts/human-show.mjs:130`) land a median **7.1 m** off and **34/76** reach Bronze. Players who don't (`steer: none`) land
  **15.4 m** off and only **4/74** reach Bronze. The newcomer is the `none` row, because nothing in the run names the lean.
  The NEXT RUN line names it after the fact ("Aim for the rings: lean toward the pad above 5 m, then level", `src/pointer.js:160`).
- **The funnel:** keys are not a corner case. The last human session (12-17) flew on keys (`ctl-keys`), and so did 2 of 12-12's.
  Focus (1) asks for "the score right after landing". A first sheet that marks a newcomer under Bronze for obeying every word is
  the opposite of that.

Funnel number to move: `run-landed` runs that reach a medal on `ctl-keys` sessions (first run).

## What
`src/guide.js`: give keys and a pad their own in-air step on the Show, the equivalent of the thumb's `aim`:
- **due:** in the air, after the roll-out (the car upright, `!tilted`), above 5 m (the NEXT RUN line's own height,
  `src/pointer.js:160`), while the projected touchdown is off the 7 m ring (`landing.prediction`, as the HUD's marker reads it);
- **done:** the first fresh pitch or roll key press (or stick move) in the air. A key carried from the climb (0275) doesn't count;
- **words** (≤ 5, the device's own controls): keys "Arrows: lean to the pad", pad "Stick: lean to the pad";
- auto-land keeps `landOn` true, so the new step must not depend on `!landOn` (that's why `land` never shows);
- the Wall and the Lineup are unchanged (0263's note: on the Wall a lean is a raw pitch, no place to aim yet).

`src/main.js` guideCue fills the situation it needs (the prediction's miss); no new string per frame (§3.6).
No sim, judge or score change.

## Acceptance criteria
- [ ] Unit (`tests/unit/guide*.test.js`): on the Show, keys and pad, the step is due upright in the air above 5 m with the
      prediction off the 7 m ring; it's not due while tilted, below 5 m, or with the prediction inside 7 m; it's done by a
      fresh arrow or stick input and stays done; a carried ↑ doesn't do it. Thumb, Wall and Lineup steps are byte-identical.
- [ ] 1440×900 keys, first visit, production after the deploy: a script that follows the cue line word for word, and leans
      toward the marker while the new step is up (the `steer: marker` rule of `scripts/human-show.mjs:130`), lands
      **≤ 7 m** from the mark and scores **≥ 80** (Bronze). Today it's 15 m and 70.3 (`desk2.txt`). Screenshot of the cue in the air.
- [ ] 1280×720 keyboard: the cue line fits on one line with the HUD (hud-fit / hud-audit green).
- [ ] A keys newcomer who ignores the cue still lands as today (70.3, the choice stays a choice).
- [ ] No sim or scorer change: ref-hash and `npm run vectors` unchanged; naive 32/32 and 54/54.

## Test plan
Unit tests on `guideStep` for the new step on keys and pad. An e2e in `tests/e2e/first-jump.spec.js` (or a sibling) at
1280×720 keys: start a first-visit Show, fly to the release, assert the cue reads the lean words in the air after the roll-out,
press ← or ↓, assert it goes.

## Out of scope
A sight or marker on keys (the HUD's landing marker exists already), any change to Assist's auto-land or the carry,
the Wall's lean, and the phone's guide.
