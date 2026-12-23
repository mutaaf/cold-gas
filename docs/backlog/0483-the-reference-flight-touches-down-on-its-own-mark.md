---
id: 0483
title: The reference flight touches down on its own mark, on the Show and the Wall
status: shipped
priority: P1
size: M
lens: authenticity
created: 2026-12-17
pr: 785
by: critic
---

## Why
The reference flight is the game's own flight computer re-enacting the reveal. Players see it in three places:
- **Watch the reference** on the title (`index.html:120`, `startRun('reveal')`);
- the reveal "taste" on a first run (`src/main.js:2654`);
- the reference ghost that flies beside every live run (`refGhost`, `src/main.js:369`).

In the reveal, the car's computer brought it back down on the pad (`docs/REVEAL_RESEARCH.md:113`, telemetry row 40,
"back on the pad"). On our Show, since 0482 (#722) graded the mark inside the 2 m ring, the reference misses its own
centre and the game's own judge marks it down. Measured in Node on main `2cf6acf` = production
(`docs/critique/2026-12-17-0335/ref-mark.txt`, `ref-mark.mjs.txt`):

| course | touchdown (x, z) | rest | padMiss | Precision | total |
|---|---|---|---|---|---|
| Show (mark 0, −30) | (1.04, −28.95), t 14.23 s | (0.72, −29.82) | **1.50 m** | **9.5 / 10** | **96.0** (97.3 before #722) |
| Wall (mark 0, −9) | (3.44, −8.61), t 17.49 s | (3.43, −8.63) | **3.50 m** | **8.6 / 10** | 94.3 |

- On 2026-11-10 the Wall reference landed on the mark and scored 97.7 (0190's Why). It drifted to 3.5 m at some point
  since then, and no gate caught it.
- The careful one-thumb player now beats the ghost to the centre: careful lands 0.3–0.7 m from the mark on 11 of 12
  production runs, ideal 0.1–0.7 m (`docs/critique/2026-12-17-0335/skill/`). A player who flies the ghost's line is
  marked down for it.
- So "Watch the reference" shows the computer missing the paint, and the card it earns says it should land within 1 m.

The bar: the people who built the car would not show a flight computer that sets the car down off its own mark. The
research gives no sourced landing spread, so the number below is the game's own full-marks radius (`SHOW_MARK_FULL` =
1 m, judge.js), not a real-world one.

## What
Look in `src/sim/autopilot.js` (the Show and Wall descent and touchdown aim), not the judge.
- Find where the reference's along-run and sideways touchdown drift come from. On the Show it's +1.0 m x and +1.0 m z
  at touchdown, and on the Wall it's +3.4 m x. Put the release-to-touchdown x/z trace in the PR.
- Aim the touchdown at the pad's centre.
- It's an input generator, so the sim doesn't change (no `SIM_VERSION` bump), but the reference's bits do. Update
  `scripts/ref-hash.mjs`'s expected values, regenerate vectors if they carry the reference (`npm run vectors`), and
  update the reference pins (learn, judge-wall, worker, share-card, pause.spec, coach-onboarding.spec, per #722's list).
- Keep the flight's shape. The reference is the authenticity yardstick (release, carry, brake), so the
  numbers below must hold.

## Acceptance criteria
- [ ] Node: the Show reference's card reads padMiss ≤ **1.0 m** and full Precision. So does the Wall's. Today they read
      1.50 m / 9.5 and 3.50 m / 8.6. A unit test asserts both.
- [ ] The reveal numbers hold on the Show reference, measured the way `docs/critique/2026-12-16-2135.md` §Checks reports
      them. Release to touchdown is ≥ 4.0 s and no further from the reveal's ≈ 4.5 s than today's
      4.08 s. Peak braking stays ≥ 3.0 g
      (today 3.02 g; reveal 3.3 g, `REVEAL_RESEARCH.md:474`). Sink at touchdown stays ≤ 1.3 m/s (today 0.81 m/s).
      Put the before/after table in the PR.
- [ ] On the page (390×844 touch, the title's **Watch the reference** on the Show), the touchdown frame shows the car on the
      bullseye. Add a screenshot, and the results card reading ≥ 97.3.
- [ ] Player flights are untouched: `naive-players` 32/32, `naive-show` 54/54, and `thumb-dot.test.js` /
      `thumb-mastery.test.js` green as written (the sight's dot reads the player's own prediction, not the reference).
- [ ] The Lineup reference stays at 3444 ticks · 91.7.
- [ ] `npm test` is green.

## Test plan
Add `tests/unit/reference-mark.test.js`. Fly `createAutopilot('show')` and `createAutopilot('wall')` to done, then
assert padMiss ≤ 1.0, Precision full, release-to-touchdown in 4.0–4.95 s (Show), and sink ≤ 1.3 m/s.

## Out of scope
- Where Assist puts a thumb that doesn't slide (0190, the Wall; 0478, the Show).
- The judge's curve (0482 shipped it).
- The Lineup's reference.
