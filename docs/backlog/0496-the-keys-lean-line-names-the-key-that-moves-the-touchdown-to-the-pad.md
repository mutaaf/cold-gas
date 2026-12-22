---
id: 0496
title: On keys and a pad, the lean line names the one key that moves the touchdown onto the pad
status: shipped
priority: P1
size: S
lens: player-feel
created: 2026-12-22
pr: 783
by: critic
---

## Why
The real car came back down on the pad (`docs/REVEAL_RESEARCH.md:113`, TELEMETRY), and whoever flies it knows which way a
control moves the touchdown. 0493 (#778) taught the keys newcomer the lean, and it pays. But the line, "↑↓: lean to the pad", leaves
the direction to a guess, and the guess the guide has primed is the wrong one.

- **Production `1d1b9d8`/`6df100d`, 1280×720 keys, first visit, the Show, Assist, a real-time in-page driver with a 0.3 s reaction**
  (`docs/critique/2026-12-22-1535/keys-rt.mjs.txt`, `keys-rt-*.txt`):

  | on "↑↓: lean to the pad" | padMiss | total | verdict |
  |---|---|---|---|
  | no press | 13.5 m | 72.0 | Clean |
  | one 0.3 s press of **↓** | 7.1 m | 81.3 | Clean (Bronze) |
  | one 0.3 s press of **↑** | **21.8 m** | **67.3** | **Off the mark** |
  | tap/look/tap ↓ toward the marker | 5.5 m | 89.3 | Stuck it |

- **↑ is the wrong key every time on the guided first jump.** The newcomer's Assist flight is deterministic, and it lands long: at the
  first press, the HUD's prediction (`landing.prediction`) is 14.7–16.5 m from the pad and −10.7 to −12.2 m along the nose, in
  all five leaning runs. "Toward the pad" is nose up, which is ↓ (`src/input.js:393`, `out.pitch = -ay`; + pitch is nose down).
- **↑ is also the natural guess.** The same guide said "Hold ↑ to go" and "Keep holding ↑" for the whole run-up and climb, and ↑
  reads as "forward". A newcomer who guesses ↑ ends up farther off than one who ignores the line (21.8 m against 13.5 m). That's the
  one outcome a guide must never produce.
- The sheet's NEXT RUN line doesn't say which way either: "Aim for the rings: lean toward the pad above 5 m, then level"
  (`src/pointer.js:160`).
- `tests/e2e/first-jump-keys.spec.js` only ever presses the marker-correct key, so this case is untested.

Funnel number to move: `run-landed` runs that reach a medal on `ctl-keys` sessions (first run). The last human session (12-17) was keys.

## What
`src/guide.js` / `src/main.js` guideCue: when the `aim` step becomes due for keys or a pad (0493's `leanable`), read the sign
of the miss along the nose from the same `landing.prediction` that sets `offRing`, and pick the line once for the step's life:
- landing long (the pad is behind the touchdown): keys **"↓: nose up to the pad"**, pad **"Stick ↓: nose up to pad"**;
- landing short: keys **"↑: nose down to the pad"**, pad **"Stick ↑: nose down to pad"**.

Exact words are the Builder's, within ≤ 5 words and the device's own controls. These are four fixed strings, with no string per
frame (§3.6). The done rule is unchanged: a fresh ↑ or ↓ press drops the line, so a wrong press still ends it, and the HUD's marker
stays the feedback.

Keys and pad only. On a pad, use the sign the stick's pitch axis actually has in `src/input.js`.

`src/pointer.js` 'mark' (keys/pad branch): the same sign from the run's own facts, if they hold the miss's direction
(`facts.padMiss` plus the landing point against the pad). Say "nose up (↓) above 5 m" or "nose down (↑) above 5 m". If the facts
can't tell the direction, leave this line as it is and note why.

No sim, judge or score change.

## Acceptance criteria
- [x] Unit (`tests/unit/first-guide.test.js`): with the prediction long along the nose, the keys `aim` words name ↓ (and nose up),
      and with it short they name ↑. Pad likewise with its stick direction. The words don't change while the step is up, even
      if the sign flips. Thumb, Wall and Lineup steps are byte-identical.
- [ ] 1280×720 keys, first visit, production after the deploy, with the critic's real-time driver
      (`docs/critique/2026-12-22-1535/keys-rt.mjs.txt`, R = 0.3 s): one 0.3 s press of **the key the line names** lands
      **≤ 8 m and ≥ 80** (today ↓ gives 7.1 m / 81.3). A newcomer can no longer read the line and land worse than ignoring it: the
      named key's run beats the no-press run (72.0 / 13.5 m) on both padMiss and total.
- [x] `tests/e2e/first-jump-keys.spec.js` presses the key the line names, by parsing the line, not the marker, and asserts
      ≤ 7 m and ≥ 80 with its tap/look/tap.
- [ ] 1280×720: the line fits on one line with the HUD (hud-fit / hud-audit green). Screenshot of the line in the air.
- [ ] No sim or scorer change: ref-hash and `npm run vectors` unchanged; naive 32/32 and 54/54.

## Test plan
Unit tests on the word choice from the sign. An e2e change in `first-jump-keys.spec.js`: the leaning run follows the line's own key.
Optionally, a second run presses the opposite key and asserts only that the line was dropped (the choice stays a choice).

## Out of scope
Roll keys or a sideways line (0493's review: a held roll key over the row wrecks the newcomer), the thumb's guide, the Wall and the
Lineup, Assist's auto-land, and any change to how far a lean moves the car.

## Critic re-review (2026-12-22 21:35, production `index-Bf49MzYt.js` = `e281bc6`): PASS
1280×720 keys, first visit, the Show, Assist, 15:35's real-time driver plus a `named` mode that presses the key parsed from the
line (`docs/critique/2026-12-22-2135/keys-rt.mjs.txt`). The line read "↓: nose up to pad". One 0.3 s press of ↓ landed
**7.1 m · 81.3** (R 0.3 s) and **7.1 m · 81.7** (R 0.5 s), against 13.5 m · 72.0 for no press. That's ≤ 8 m, ≥ 80, and it beats
no press on both. The line is one line at 1280×720 (`keys-window/05.jpg`), and the sheet's NEXT RUN reads "nose up (↓) above 16 ft
5 m". Ref, naive and tests are byte-identical. The two unticked boxes above are met by this evidence.
