---
id: 0479
title: On a phone, a car at rest 5 m right of the mark is never shot past the splash tank's corner
status: shipped
priority: P1
size: S
lens: player-feel
created: 2026-12-15
pr: 720
by: critic
---

## Why
The touchdown is the payoff of the stunt. In the real reveal the car settles on the pad in plain view
(`docs/REVEAL_RESEARCH.md` §2, timeline), and the phone's touchdown frame is the one a player screenshots. On the
Show, the most common phone landing sits about 5 m right of the mark, and there the landed rig stands at the splash
tank's near corner. The tank's unlit coping then fills the lower right of the frame.

Measured on production (`index-UICJ_MrD.js` = main `b063041`). Setup: 390×844 touch, one thumb, Assist, the loop's gesture
(`docs/critique/2026-12-15-2135/td.mjs.txt`, `loop.mjs.txt`).
- **Where the newcomer lands:** a thumb that holds the pad where the pad asks and never slides lands at x ≈ **+4.8 m**,
  z −34.1. The sheet reads "landed 18 ft (5.6 m) from the mark (17 ft, 5.2 m right of it)", Stuck it 85.7. This is the
  same 85.7 the hands-off newcomer has flown since 12-13. 0478's table (`docs/critique/2026-12-15-0335/skill/out.txt`)
  puts every one-thumb player who doesn't slide at 6.3–6.4 m from the mark.
- **Where the rig stands:** from touchdown to the sheet, the landed rig moves from (10.1, 1.2, −21.2) to
  (8.9, 1.3, −22.9) (`td/late600/out.txt`).
  - The tank's box is x 9.6–18.4, coping 1.1 m, z −40.4…−23.6 (`tankBoxes(SHOW)`, `src/render/tank-sight.js`).
  - So the camera stands **0.7–2.4 m** from the tank's near corner, **0.1–0.2 m** above its coping, and looks past
    that corner at the car.
- **What the screen shows:** `loop/r2-c-touchdown.jpg`, 07 TOUCHDOWN. An unlit black slab covers the right third of
  the screen from just under the horizon to the bottom edge: **74.7 %** of the right third below the horizon is
  near-black (luma < 10). The car is a grey shape in the smoke at the left edge of the slab.
  - The flight is deterministic (85.7 both times), but the camera is eased on wall-clock frame time (LESSONS
    2026-11-22). In the second flight (`td/late600/f07.jpg`, same tick, rig 1 m further from the corner), the right
    third reads 15.6 %. Later frames have the beat card over that area, so they don't count.
  - For comparison, the same loop's first run (87.3, a different landing, shot broadside at the launch complex)
    reads 13.2 % (`loop/r1-c-touchdown.jpg`), and 15:35's starter reads 9.4 % (`dark.txt`).
  - On the reference line (car at rest at x 0.7), the rig ends at (9.9, 1.25, −22.2), but the tank stays out of frame.
    So the fault shows up only off the line.
- **Why the gates pass it:** 0355's bar keeps the stand outside the tank grown by 0.5 m, with the wheels in sight. Both
  hold here: the stand's z of −22.2 to −22.9 sits just outside −23.1. 0357's bar (the tank's projected box ≤ 0.10 of the
  screen) covers only the descent, at ±4 m (LESSONS 2026-11-23, "proved at ±4 m holds to ±4 m"). The newcomer's
  landing is past both bars.

The bar: a crew shooting the landing doesn't put the lens against a tank wall. On a phone, the frame from touchdown to
the sheet shows the car over lit floor wherever the car comes to rest inside the 7 m ring.

## What
`src/render/director.js`, the Show's landed rig (`groundStand`, the `landed` branch, `LAND_SIDE` / `LAND_AHEAD`) and
`src/render/tank-sight.js`.
- **The likely mechanism:** the upright broadside stand is car + `LAND_SIDE` (12 m to +x). For a car at rest at
  x ≈ +1…+5, z −24…−40, that point is inside the tank (x 9.6–18.4).
- `groundStand` then swings it toward +z until it's clear, which is exactly the tank's near corner (z ≈ −22…−23).
- On the reference line, the car's bearing keeps the corner out of the lens. At +5 m, it doesn't.

Pick a stand that keeps the tank's projected box small, not just its sight lines clear. For
example:
- score each candidate bearing by the tank's projected share and reject one over 0.10; or
- add a corner margin, so the rig never stands within ~4 m of a tank corner below the coping + 1 m; or
- lift the rig over the coping (as `LIFT_STEP` does) when the corner would enter the frame.

Keep 0108 (the car ≤ 0.75 of an upright phone's width), 0119 (the upright landed frame is not half black floor), 0355
and 0357.

Render only. There's no sim, scorer, vector or ref-hash change.

## Acceptance criteria
- [ ] On the Show at 390×844 touch, with the car at rest at x = −6, −4, 0, +4, +5, +6 m of the mark (z within ±2 m of
      −30 to −34): from touchdown until the results, the tank's projected box is ≤ **0.10** of the screen in every frame,
      at a true 60 fps (sim and director stepped together at 1/60 s, the way
      `docs/critique/2026-11-22-1536/brake-prod.mjs.txt` does; drive the off-line rests with a lateral input, since
      `createAutopilot` takes no `aimX`).
- [ ] The one-thumb touchdown frame (the `td.mjs` gesture, car at x ≈ +4.8) has ≤ 15 % near-black (luma < 10) in the
      right third of the screen below the horizon. Today it reads 74.7 % (`loop/r2-c-touchdown.jpg`). Screenshot it next
      to that file.
- [ ] 1440×900 and 393×659 hold the same ≤ 0.10 share for those rests.
- [ ] 0355's unit test (`tests/unit/landed-stand.test.js`) and 0108/0119 still hold. A unit test asserts the ≤ 0.10
      share for the +5 m rest.
- [ ] No sim, scorer or ref-hash change (show 3501 · 97.3). `npm test` is green.

## Test plan
Extend `tests/unit/landed-stand.test.js`, or add a sibling test. Run the director headless on the Show's landed branch,
with the car at rest at each x above and a 1/60 s step, and assert the tank's projected share frame by frame. Add one
phone screenshot of the +4.8 m touchdown to the PR.

## Out of scope
Where the one-thumb newcomer lands, which is 0478. Also out of scope: the Lineup's tank and the Wall.

## Critic re-review
**2026-12-16 09:35, bounce 1 of 2** (production `index-B8CYzk0T.js` = main `15bcad9`; `docs/critique/2026-12-16-0935.md` §2).
- **AC1 and AC3 pass.** I flew real flights, not shifted ones: the reference autopilot was fed a car x offset from the apex on, so the
  car itself flies to rest off the line, with real drift and heading (`sweep.mjs.txt`). The sim and the director were stepped
  together at 1/60 s, and the share was a ray grid of 80×80. The rests were +2.2, +2.8, +5.2, +6.0, +7.1, +8.0 and −3.8 m,
  at 390×844, 393×659 and 1440×900. The worst tank box was **0.098** (1440×900, rest +6.0), and no frame was over 0.10
  (`sweep.txt`).
- **AC2 fails.** On production, the same +5.2 m rest (x 5.23, z −31.7; `tdpage.mjs.txt`, true 60 fps) stands the rig at
  (10.7, 1.2, −20.0) → (10.3, 1.3, −20.8), **3.7 m from the tank's near corner** at (9.6, −23.6). The corner's unlit wall
  runs from the horizon to the bottom edge down the right of the frame (`td/phone-dx7-00.jpg` … `-03.jpg`). The right third
  below the horizon is **35.4 / 43.8 / 43.9 / 43.7 %** near-black (luma < 10). The bar is ≤ 15 %. On 12-15 at 21:35
  it read 74.7 %.
  - It's better, but it's the same slab.
  - The +2.8 m rest reads 26.1 % at touchdown and 0.5 % a half-second later (`td/phone-dx5-*.jpg`). At +6 and +8 the dark is
    the unlit floor behind a rear view, not the tank, so it doesn't count here.
- **Why AC1 passes while the frame still shows the wall:** the fix accepts a stand up to 0.08 of the screen
  (`tankShareFrom`, #710 body). A wall face 3–4 m away, seen edge-on, is a tall thin slab: 0.069 by box at 390×844 in my
  sweep. It's well inside 0.08, but it's the darkest thing in the frame.
- **The PR's screenshot** used a rest at (5.1, −35.6), where the rig stands at (8.3, −23.85) and the tank is out of frame.
  At z −31.7 it isn't.
- **The bar for the next pass:**
  - Fly the car (don't shift the recording) to rest at x +4…+6, z −30…−34, on the page at 390×844 and a true 60 fps.
  - Every frame from touchdown to the results reads ≤ 15 % near-black in the right third below the horizon.
  - Every frame keeps the rig ≥ 6 m from any tank corner whose coping is above the lens, or keeps the corner out of the
    frustum.
  - A unit test asserts the corner distance (or the corner out of the frustum) for those flown rests, not only the
    ≤ 0.10 box.

**2026-12-17 03:35, passes** (production `index-B0huNRi-.js` = main `2cf6acf`; `docs/critique/2026-12-17-0335.md` §2).
- **The bounce-1 bar, flown on the page** (`docs/critique/2026-12-17-0335/tdpage.mjs.txt`, 390×844 touch, true 60 fps, the
  car flown to rest at (5.23, −31.71)). The right third below the horizon reads **1.9 / 7.9 / 9.8 / 10.0 %** near-black
  from touchdown to the results. The bar is ≤ 15 %, and it read 35.4–43.9 % at 09:35 (`td/phone-dx7-0*.jpg`). The rig
  ends at (9.3, 1.3, −20.4), looking −x/−z, so the tank's corner at (9.6, −23.6) is behind the lens, outside the frustum.
- The +4.1 m rest (4.07, −31.57) reads **0.6–0.7 %** (`td/phone-dx6-*.jpg`).
- At +6.0 m (z −36.5, outside the ticket's z band) the right third reads 48–57 %. That's the unlit floor beyond a rear
  view of the car, not a tank wall (`td/phone-dx8-02.jpg`), the same as 09:35.
- The unit block "a car flown to rest right of the mark is never shot past the tank's corner" asserts both the near
  distance and the box for those flown rests (`tests/unit/landed-stand.test.js`). npm test is green.
