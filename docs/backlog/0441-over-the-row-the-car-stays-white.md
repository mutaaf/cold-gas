---
id: 0441
title: Over the row the car stays a lit white car, not a black silhouette
status: ready
priority: P1
size: M
lens: authenticity
created: 2026-12-01
pr:
by: critic
---

## Why
The real car is **"Ano White"**, matte/satin, and the stunt cars wore the same white (`docs/REVEAL_RESEARCH.md` §4,
line 415, REPORTED). On the stage, white floodlight pools and light-beam arrays lit the set (§1, line 46), and the
car read white through the whole stunt. Its landing cloud was white as well (§2.1, line 181).

In the game, the Show's car is white on the climb and on the ledge. **From the release to the brake, the stunt's
climax, it turns into a dark grey-to-black shape.** That's the 1.6 s carry over the parked row, the frame a player
remembers and the one a recipient sees in a clip.

**Production `index-BZuJCVCQ.js` (main `50f272c`), 390×844 touch, Assist, the Show reference stepped at 1/60 s**
(`docs/critique/2026-12-01-2045/carlum.mjs.txt`, output in `carlum/carlum.out.txt`):
- **How car pixels were found:** each frame was shot twice, as drawn and with `carRoot` hidden. Car pixels are the ones
  that differ, inside the car's projected mesh box. "Lit white" means Rec.709 luma > 140.

| Beat | Car px | Median luma | Lit white share |
|---|---|---|---|
| climb (3.7 m up) | 6257 | 66 | **0.22** |
| on the ledge, inverted | 5411 | 79 | **0.35** |
| release + 0.2 s | 1171 | 33 | 0.01 |
| release + 0.6 s | 1794 | 61 | 0.04 |
| release + 1.0 s | 901 | **10** | 0.01 |
| carry over the row | 1018 | **16** | **0.00** |
| brake (2 m up) | 9675 | 98 | 0.17 |

- **Frames:** `carlum/show-carry.png` shows a 74 px charcoal car over a lit floor and a lit rocket. The parked cars
  below it read lighter than the hero. `carlum/show-release+1.0.png` shows the same.
- **The Lineup does it less** (inverted 0.00, upright 0.01, against 0.18 on the run-up and 0.21 landed). Part of that
  is honest, because the underbody faces the lens at the roll. **The Wall doesn't do it** (0.15 at release + 0.3 s,
  0.24 at the brake). So this isn't a rule of the car's material; it's how the Show's carry is lit and shot.
- 0187 fixed the opposite fault (a red room on the climb), and 0118 fixed the car's size over the row. Neither
  measured whether the car is lit there.

**The bar:** someone who saw the reveal would call a black car over the row fake. The real car was a white car under
floods the whole way. At 390×844, the car must read white over the row the way it does on the climb.

**Number it moves:** none in the funnel directly, since there's been 1 human visit since 11-25 (`funnel-digest.json`).
It's the core loop's money shot on a phone (focus 1), and the frame a shared clip shows (focus 2).

**Re-measured 2026-12-02 04:00 on production `index-DTRzh_xa.js` (main `8e55181`, after 0383 shipped),** with the same
probe (`docs/critique/2026-12-02-0400/carlum/carlum.out.txt`). Nothing has moved:
- **Show:** climb 0.22 and ledge 0.35, then release + 0.2 s 0.01, release + 0.6 s 0.04, release + 1.0 s **0.01** (median
  luma **10**), carry **0.00** (median luma **16**), brake 0.17.
- **Wall:** ledge 0.13, release + 0.3 s 0.15, brake 0.23. **Lineup:** inverted 0.00, upright 0.01.
- `carlum/show-carry.png`: a 74 px charcoal car beside the lit rocket, darker than the parked cars under it.

This ticket was first filed in #564 (critique 2026-12-01 20:45), which stranded on a cancelled e2e 3/4. It's carried
here so `docs/backlog/` has it (LESSONS 2026-11-24).

It also blocks the best share card. 0383's Show card is the car inverted under the ledge, nearly the same picture as
the Wall's (`docs/critique/2026-12-02-0400/card/phone-show-1s.jpg`, `phone-wall-1s.jpg`). The Show's own moment is the
carry over the row, and a card of that today would be a black car.

## What
- Find why the hero goes unlit once it leaves the deck on the Show. Candidates, to be measured, not guessed:
  - The car's lights or env map are tied to the ramp or deck.
  - The carry camera looks into the floods, so the car is backlit.
  - Exposure is set for the lit floor.
  - A shadow-casting light's frustum ends at the Wall.
  
  Print the car's received light (direct terms and env) per beat before changing anything (LESSONS 2026-11-29, 0374).
- Fix it in `src/render/` (lights, the car's material or env intensity, or the director's carry framing), so the
  white paint reads under the set's light. That can be a set flood or a rim that follows the stage's real light
  positions. A glow on the car isn't the fix.
- No sim or scorer change.

## Acceptance criteria
- [ ] **Carry beats:** with the probe above at 390×844 touch, at release + 1.0 s, carry (air + 1.6 s) and release + 0.6 s,
      the car's lit white share is **≥ 0.15** and its median luma is **≥ 60**. Today they're 0.00–0.04 and 10–61.
      The climb and the ledge are the reference (0.22–0.35).
- [ ] **Other screens:** the same bars hold at 1440×900 and 844×390. Put the measured table for all three screens in the
      PR, before and after.
- [ ] **The Lineup:** the inverted and upright beats keep the tyres and underbody dark (0187's P10 ≤ 60 in the car box).
      The upright beat (air + 2.0 s, car about 7 m up) reaches a lit white share of **≥ 0.10**.
- [ ] **No new red room:** 0187's bars still hold. Red share is ≤ 12 % on the climb and the curl, and the car box's P10
      is ≤ 60.
- [ ] **Flicker:** `flicker.mjs --only=show-live-jets` (desktop and `--phone`) stays within `docs/flicker-budget.json`.
      `npm run audit` stays clean.
- [ ] **Screenshots:** before and after frames at release + 1.0 s and the carry, on the phone and the desktop, in the PR.
      Check on a real GPU too (bloom differs from SwiftShader, 0086), or say in the PR that you couldn't.
- [ ] **No sim change:** `ref-hash` is bit-identical (show `6b2cb98b`, wall `f1b9fab`, lineup `4fc4af6b`).

## Test plan
- Add the car-luma read to `scripts/look-measure.mjs` (`lumPercentile` already exists) as a share-over-threshold
  function, with a unit test on a synthetic image.
- Run the two-shot probe (car shown and hidden) on main and on the branch, and paste both tables in the PR.

## Out of scope
- The car's size over the row (0118).
- The share card's photo (0383).
- The Wall's and the Lineup's run-ups, which already read white.

## Builder note 2026-12-02 (parked: main went red mid-run, see #569)
Cause, measured on a local build at 390×844 (the same two-shot probe): the carry camera stands abeam at +x
(≈ 56, 14, −14) and sees the car's +x flank. The Show's key comes from −x (offset −18, 30, −22), and switching it
off changes nothing at the carry (luma 16 → 15). Nothing lit the side the camera sees.

This branch adds `src/render/stage-floods.js`: a +x flood over the Show's carry and one in the Lineup's +x pole head
beside the Semi. The cones are fitted to the references' flights and kept off the Wall's curl, deck and ledge and
off both pads. `tests/unit/stage-floods.test.js` is red on main.

Branch numbers, 390×844, SwiftShader (white share / median luma):
- **Show:** release+0.6 0.53 / 152, release+1.0 0.23 / 86, carry 0.33 / 93, brake 0.18 / 99, ledge 0.37 / 103.
- **Lineup:** inverted 0.02 / 93 (P10 19), upright **0.30** / 78 (P10 8), run-up 0.21, landed 0.19.
- **Wall:** ledge-hang 0.13, release+0.3 0.17, brake 0.23.

Still to do before a PR:
- 1440×900 and 844×390
- 0187's red-share bars
- flicker and `npm run audit`
- screenshots
- CHANGELOG
