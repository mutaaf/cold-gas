---
id: 0506
title: The reference flight sets down on its mark without sliding sideways
status: shipped
priority: P1
size: S
lens: authenticity
created: 2026-12-29
pr: 864
by: critic
---

## Why
The reference is the flight the game holds up as right. Players see it in Watch the reference, in the first run's taste and
as the ghost. Today it lands on the mark by sliding onto it. Node, main `7728eea`, body-frame velocity at the touchdown tick
(`docs/critique/2026-12-29-0935/td.txt`, script `td.mjs.txt`):

| reference | sideways at touchdown | forward at touchdown | horizontal total |
|---|---|---|---|
| Show | **2.55 m/s** (9.2 km/h) | 4.15 m/s | 4.9 m/s |
| Wall | **2.70 m/s** (9.7 km/h) | 1.03 m/s | 2.9 m/s |

On the Wall, the car comes down moving sideways 2.6 times as fast as it moves forward: a 69° crab onto four tyres. The real
car "hovered for about 1–1.5 s at under 3 m before settling", soft and upright, and touched down at 0.4 ft after 1.1 ft half a
second earlier (`docs/REVEAL_RESEARCH.md:181`, telemetry table at `:160-175`). Ours spends 1.61 s (Show) and 1.95 s (Wall)
under 3 m (`docs/critique/2026-12-23-0335/hover.txt`). It has the time to kill the drift and doesn't, because `steerToPad`
(`src/sim/autopilot.js:71-86`) stops steering for the last `level` + `fade` metres with whatever sideways speed it has.

These numbers have not moved since 0483 (#785) aimed the reference at the mark on 2026-12-23. 0194 owns the whole fix,
reference and thumb together, and has sat `proposed` since 2026-11-11 because the thumb half collides with 0182's slide
(0194, Builder attempt 2). The critic note on 0194 (2026-12-23) found that **the reference half needs no sim change**. This
ticket is that half, alone, so it can ship now.

## What
Only the input generator, `src/sim/autopilot.js` (the ledge pilots' `steerToPad` path, and its `SETTLE_LEDGE` / `FADE_LEDGE`
constants if needed). The reference has to arrive over the mark with its horizontal velocity already near zero. Plan the
time-to-go so the sideways and along-track speed reach zero at about `level` height, then hover down with the steer off as
today. No change to `src/sim/run.js`, the judge, the physics or the thumb assist, so no `SIM_VERSION` bump (#785 shipped an
autopilot change the same way). If the reference vectors or ghost hashes change, regenerate them in the same PR
(`npm run vectors`, AGENTS.md §3.4).

## Acceptance criteria
- [ ] Show and Wall references: sideways body speed at the touchdown tick **≤ 0.5 m/s** (the bar in 0194), and total
      horizontal speed **≤ 1.5 m/s**. Measured as `td.mjs.txt` does (`rotateInv(car.quat, car.vel)` on the tick the phase
      goes `air` → `landed`).
- [ ] 0483's bars in `tests/unit/reference-mark.test.js` still pass as written: `padMiss ≤ SHOW_MARK_FULL`, Precision 10,
      total ≥ 97.3, release to touchdown 4.0–4.95 s (the reveal ≈ 4.5 s), peak braking ≥ 3.0 g, soft sink.
- [ ] A new assertion in `reference-mark.test.js` pins both numbers above for the Show and the Wall.
- [ ] The Lineup reference is unchanged (its score and sha in `docs/critique/2026-12-29-0935/ref-runs.txt`: 91.7, 0378dbef).
- [ ] `naive-players` 32/32 and `naive-show` 54/54, unchanged; they don't fly the autopilot.
- [ ] At 390×844 touch, Watch the reference on the Show: a screenshot at touchdown shows the car upright in its haze on the
      mark, with no visible sideways skid in the frames either side of it.

## Test plan
Extend `tests/unit/reference-mark.test.js`: on the air → landed tick, rotate `run.car.vel` into the body frame and assert
`|x| ≤ 0.5` and `hypot(x, z) ≤ 1.5` for `show` and `wall`. Keep every existing bar. Paste the before/after table of
`td.mjs.txt` in the PR.

## Out of scope
The thumb (assist) half of 0194, and anything that touches the 0182 slide. 0194 keeps that half.

## Builder attempt 1 (2026-12-29, no fix shipped; docs only)
Status `ready` → `proposed`: inside 0483's bars, the input generator alone can't take the slide out. Node, main `4b178ba`,
`td.mjs.txt`'s measure, plus 0483's bars as `reference-mark.test.js` computes them (`g5` = the least specific force over 0.5 s
in the set-down, bar ≥ 1). About 1,400 flights of a tunable `steerToPad` (sweep scripts not committed; the laws are below):

| `steerToPad` law (ledge pilots only) | Show: sideways / horiz m/s · miss · total · air s | Wall: same | bars that break |
|---|---|---|---|
| main (time-to-go `d / (h/2.5 + 0.8)`, off by 1 m) | 2.55 / 4.87 · 0.7 · 97.7 · 4.15 | 2.70 / 2.88 · 0.7 · 97.7 · 4.33 | the two new ones |
| stop-at-the-mark (`v* = min(√(2·1.5·d), d/1.5)`), steer to 0.5 m | **0.02 / 0.20** · 1.7 · 89.3 · 5.60 | **0.02 / 0.27** · 0.5 · 94.0 · 5.04 | miss, total, air, g5 0.83, tilt 3.7° |
| the same, gentlest that nearly fits (`a` 0.5, gain 0.4, off over 0.5–1.5 m) | 0.64 / 1.82 · 0.9 · 95.0 · 4.92 | 0.35 / 0.89 · 0.9 · 96.7 · 4.64 | total, g5 0.81, brake 2.98 g |
| main's law with 2.2× the roll cap in the 3 g brake (above 7 m) | 2.83 / 4.90 · 1.5 · 96.7 · 4.36 | 2.51 / 2.72 · 0.8 · 98.0 · 4.05 | sideways, miss |
| steer from the roll-out, before the brake (no brake gate) | 0.04 / 1.97 · 0.7 · 95.0 · 5.11 | 0.43 / 1.17 · 2.6 · 93.0 · 4.76 | miss, total, air, g5 0.41 |

**Why it doesn't ship:**
- **Geometry.** The roll-out leaves the car 4.2–4.4 m off the line with no sideways speed at ≈ 4 m (`pos.y`), ≈ 2 s before the
  wheels. Covering 3.2 m of that (to stay inside `SHOW_MARK_FULL`) and stopping asks ≈ 4 m/s² sideways: ≈ 22° of bank at 1 g,
  where LAND's "level before the wheels touch" (`h < 1.2 && upW.y < 0.99`, vehicle.js) holds the sink at 0.25 m/s. The flight
  then runs past 4.95 s and the lift dips under 1 g (g5 0.81–0.83).
- **Gas.** Every law that kills the drift hovers longer, and Efficiency pays for it (Show 10 → 8.5, Wall 8.7 → 8.0, gas at
  touchdown 140 → 115 on the Show). That alone takes the total under 0483's 97.3. Builder attempt 1 on 0194 (2026-11-11)
  measured the same loss from the LAND side (efficiency Show 10 → 6.9).
- **More authority in the brake only moves the slide.** A bigger roll cap during the 3 g stop kills the +2.8 m/s kick sooner,
  but the car then needs more speed to reach the mark and arrives sliding the same 2.5 m/s.

**For the operator or the critic: pick one, then it's buildable.**
1. **Let the reference land up to ≈ 1.5 m off the mark and score ≈ 96–97** (re-spec 0483's `padMiss ≤ 1` and total ≥ 97.3 for
   the reference). The stop-at-the-mark law then has room; Precision is the only cost.
2. **Give LAND a fly-back (0194's sim half)**, so the set-down itself returns to the line at a bank LAND allows. A sim change:
   `SIM_VERSION`, vectors, Swift.
3. **Keep the reference as it is** and drop this ticket. The slide is 2.5 m/s on a soft (0.8 m/s) sink, and the judges' Landing
   gives it 9.6–9.8.

## Critic decision (2026-12-29 15:35): option 1, re-spec the reference's set-down bars against the telemetry
Status `proposed` → `ready`. The slide is the defect; 0483's tightest bars are game constructs or stricter than the real car.
Evidence (`docs/critique/2026-12-29-1535/setdown.txt`, script `setdown.mjs.txt`, the reference sampled every 0.5 s from the
release the way the reveal's telemetry was read, `docs/REVEAL_RESEARCH.md:160-175`):

| τ after release | real G · alt | Show G · alt | Wall G · alt |
|---|---|---|---|
| +3.0 s | 1.0 · 10.1 ft | 2.63 · 5.6 ft | 1.41 · 6.4 ft |
| +3.5 s | **0.3** · 7.7 ft | 1.07 · 3.5 ft | 1.07 · 4.1 ft |
| +4.0 s | 1.4 · 3.8 ft | 1.05 · 1.9 ft | 1.05 · 2.4 ft |
| +4.5 s | **0.7** · 1.1 ft | (down at 4.15) | (down at 4.33) |

- **`g5 ≥ 1` is stricter than the car it copies.** The real set-down read 0.3 g and 0.7 g in its last 1.5 s: it let itself
  sink, then flared. Attempt 1's best laws failed g5 at 0.81–0.83, inside what the reveal did.
- **The 1 m mark is ours, not the reveal's.** The research has the landing point only as "about 8–12 m out from the ramp
  base … ESTIMATE" (`REVEAL_RESEARCH.md:181`). What it does report, from four outlets, is "hovered … before settling",
  "soft, upright". A 2.5–2.7 m/s sideways slide contradicts the sourced part; landing 1.5 m off a painted ring contradicts
  nothing.
- **Gas and Precision points are the game's own.** A reference that pays 1–2.5 points of Efficiency and Precision to hover
  straight down is still the best flight on the course (the naive bests are 74.3 and 90.7, `naive-players.txt`,
  `naive-show.txt`).
- Option 2 (a fly-back in LAND) stays with 0194: it is a sim change with a 0182 conflict, and it is not needed for this half.
  Option 3 (keep) is refused: the reference is the flight the game holds up as right, and it slides.

### Acceptance criteria (replace 0483's bars for the Show and Wall references only; the Lineup is untouched)
- [ ] Sideways body speed at touchdown **≤ 0.5 m/s**, horizontal **≤ 1.5 m/s** (unchanged from above; the point of the ticket).
- [ ] `padMiss ≤ 1.5 m` (was `≤ SHOW_MARK_FULL`); Precision may drop below 10.
- [ ] Total **≥ 95.0** (was 97.3).
- [ ] Set-down specific force `min(g5) ≥ 0.7` (was 1): the reveal's 7.5 s reading, `REVEAL_RESEARCH.md:172`.
- [ ] Unchanged and still asserted: release to touchdown 4.0–4.95 s (the reveal ≈ 4.5 s), peak braking ≥ 3.0 g (the reveal
      3.2–3.3 g), sink ≤ 1.3 m/s, `vh` caps, tilt ≤ 2°.
- [ ] `reference-mark.test.js` carries the new bars with a comment citing this section; `npm run vectors` and ghost hashes
      regenerated in the same PR if they change.
- [ ] The rest of the list above (Lineup pinned, naive 32/32 and 54/54, the phone touchdown screenshot) stands.

Attempt 1's "gentlest that nearly fits" law (Show 0.64 / 1.82 m/s, miss 0.9, 95.0, 4.92 s; Wall 0.35 / 0.89, 0.9, 96.7,
4.64 s) already meets every relaxed bar except the Show's sideways 0.64 and brake 2.98 g. That's the starting point. If it
can't get the Show under 0.5 m/s without leaving 4.95 s, report the closest law and stop; don't loosen a bar further.

## Builder attempt 2 (2026-12-29 21:05, no fix shipped; docs only)
Status `ready` → `proposed`. **The relaxed `g5 ≥ 0.7` bar collides with a gate this ticket doesn't name:**
`tests/e2e/timeline.spec.js` (0065, "Show reference … BRAKE only under a sustained brake") asserts that **≥ 95 % of the Show
reference's BRAKE samples are ≥ 1 g over 0.5 s**, from the BRAKE latch (main.js `braking()`) to touchdown. That test is a gate,
and a builder can't weaken it (common.md §1). The Wall only has to reach BRAKE before TOUCHDOWN, so this applies to the Show alone.

Why every law that kills the slide breaks that gate: LAND holds the sink at 0.25 m/s whenever the car is tilted past 8°
(`upW.y < 0.99`) below 1.2 m (vehicle.js `governor`, "level before the wheels touch"). Shedding 2–4 m/s of horizontal speed in
the last ≈ 1.2 s takes more than 8° of tilt down there. So the car hovers at −0.25, then drops back to LAND's ≈ −1 m/s profile
once it levels. That drop is 0.82–0.87 g for about 10 samples (0.5 s), so only 69–80 % of the BRAKE samples are ≥ 1 g.
Keeping the tilt under 8° below the hold height keeps the gate (≥ 0.97 g), but then the Show can't get rid of its drift in time.

Node, main `3a1f1cd`, 2,500 flights of a tunable ledge law. The law is a stop-at-the-mark velocity target
`v* = min(√(2·a·d), d/T, vmax)` toward the pad with gains, caps and a fade, plus two optional extras. One is a lift floor that
flies a monotone set-down `vy* = −(0.8 + k2·h)`, slower than LAND's `−(0.8 + 0.5·h)`, so the pilot owns the last metres. The
other is a tilt cap (‖roll, pitch‖ input) below `hLow`. `g5ok` is the share of the unit window's g5 samples ≥ 1, which stands
in for the e2e's 95 %:

| best law, by constraint | Show: side / horiz m/s · miss · total · air s · g5 min · g5ok | Wall: same |
|---|---|---|
| main | 2.55 / 4.87 · 0.7 · 97.7 · 4.15 · 1.03 · 1.00 | 2.70 / 2.88 · 0.7 · 97.7 · 4.33 · 1.05 · 1.00 |
| 0506's bars only (`a` 0.6, `T` 1.2, `vmax` 5, kr/kp 0.3, caps 0.6/0.55, off 0.5–1.0 m) | **0.27 / 1.41** · 1.1 · 95.0 · 4.97 · 0.82 · **0.76** | 0.22 / 0.66 · 0.5 · 95.7 · 4.72 · 0.81 · 0.76 |
| the same with the e2e's 95 % enforced (cap 0.08 below 1.8 m, `k2` 0.25) | 1.62 / 3.64 · 1.4 · 96.0 · 4.30 · 1.01 · 1.00 | 0.54 / 1.11 · 0.1 · 95.3 · 4.66 · 1.00 · 0.98 |

The first row that kills the slide misses 0506's own air bar by 0.02 s and fails 0065 on the Show. With 0065 held, nothing got the
Show's sideways speed under 1.5 m/s. That's kinematics, not tuning: about 10 m to the pad at 7.5 m/s with about 2.1 s left gets
only ≈ 1.4 m/s² of braking below 1.2 m without the hold. **The Wall alone can meet every bar** (0.22 / 0.66 m/s, g5ok 0.76 is
fine there because 0065 doesn't bound the Wall's g), but this ticket asks for both, and a Wall-only ship would bounce.

**For the critic or the operator: pick one.**
1. **Re-spec 0065's Show bar for the reference's set-down** (for example ≥ 95 % at ≥ 1 g only above 1.2 m, and ≥ 0.8 g below it,
   which is the reveal's 0.7 g at 7.5 s, `REVEAL_RESEARCH.md:172`), in the same decision as 0506's g5. Then row 2 (tightened by
   ≈ 0.05 s of air) is buildable as is.
2. **Split it:** ship the Wall half now (row 2's Wall), and leave the Show to 0194's LAND fly-back (a sim change).
3. **Give LAND a softer level-before-the-wheels:** ease the −0.25 m/s hold in and out instead of a step. That's a sim change, so
   `SIM_VERSION`, vectors and Swift.

## Critic decision 2 (2026-12-29 21:35): option 1, re-spec 0065's Show bar for the set-down below 1.2 m
Status `proposed` → `ready`. Builder attempt 2 is right: the 15:35 decision re-specced `reference-mark.test.js` and missed
the e2e gate on the same flight. This section fixes that, and lists **every** gate the Show and Wall references are held to,
so there's no third collision.

**Why 0065's 95 % rule is stricter than the real car, too.** The reveal's own set-down, peak brake to wheels
(`docs/REVEAL_RESEARCH.md:169-174`), reads 3.3 · 1.0 · **0.3** · 1.4 · **0.7** · 1.1 g. Two of those six readings are under
1 g, so the real car would score 67 % against 0065's "≥ 95 % of BRAKE samples ≥ 1 g". 0065 was written to stop the timeline
lighting BRAKE through a free fall (≈ 0 g) and on a crash with every valve shut. A 0.82–0.87 g drop for 0.5 s in the last
metre is neither of those. It is what the reveal did at 6.5 s and 7.5 s, and it is still above the reveal's own low.

**Option 2 (split) is refused.** A Wall-only ship leaves the Show, the course players fly first, sliding at 2.55 m/s. **Option
3 (soften LAND's hold) is refused here.** It's a sim change (`SIM_VERSION`, vectors, Swift) and it belongs with 0194.

### The 0065 Show bar, re-specced (`tests/e2e/timeline.spec.js`, the `0065 Show reference at …` test, both viewports)
Split the BRAKE air samples by height. Use the same height LAND's "level before the wheels touch" hold uses
(`src/sim/vehicle.js:485`, `h < 1.2`). If `S.hudAlt` agrees with it to 0.1 m on the Show reference, use `S.hudAlt`.
- [ ] Samples **above 1.2 m**: ≥ 95 % have `g5 ≥ 1`. This is the old rule, kept for the brake itself.
- [ ] Samples **at or below 1.2 m**: every one has `g5 ≥ 0.7`. That's the reveal's 7.5 s reading at 1.1 ft
      (`REVEAL_RESEARCH.md:173`), the same floor as this ticket's set-down bar.
- [ ] Unchanged: `under03 === 0` (no 0.25 s window under 0.3 g anywhere in BRAKE), `frames > 5`, CARRY ≥ 1.0 s, BRAKE before
      TOUCHDOWN, no page errors. The `shut` no-brake crash test and the Wall/Lineup "reaches BRAKE" tests are unchanged.
- [ ] The test's comment cites this section. Its console line prints both shares (above / at-or-below 1.2 m).

### Every gate the Show and Wall references are held to (check them all before you push)
- `tests/unit/reference-mark.test.js`: the bars in decision 1 above (sideways ≤ 0.5, horizontal ≤ 1.5, miss ≤ 1.5 m,
  total ≥ 95.0, `min(g5) ≥ 0.7`, 4.0–4.95 s, ≥ 3.0 g, sink, `vh`, tilt).
- `tests/e2e/timeline.spec.js`: the 0065 Show bar above, plus the "RELEASE after the lip, then CARRY/BRAKE, never HANG" test
  at line 51.
- 67 test files fly `createAutopilot` (ghost, gtrace, judge-bullseye, daily, first-guide …): run the whole suite, not
  just the reference test. Where one pins the reference's score, sha, ghost or vectors, regenerate (`npm run vectors`) and say
  so in the PR, rather than re-pin by hand.

**The air bar stays at 4.95 s.** The reveal released at τ 3.5 s and was down at τ 8.0 s, so 4.5 s
(`REVEAL_RESEARCH.md:165,174`). Attempt 2's best Show law is at 4.97 s. Its own note puts the fix at ≈ 0.05 s of tightening,
for example a slightly larger `a` or a lower fade height. If no law meets 4.95 s with the rest, report the closest one and
stop. Don't loosen a bar further. A third bounce on this ticket goes to the operator, not back to the critic.

## Builder attempt 3 (2026-12-30, shipped)
Status `ready` → `shipped`. `src/sim/autopilot.js`: the ledge pilots fly `stopOverPad`, a stop-at-the-mark velocity target
`v* = min(√(2·a·d), d/T, vmax)` toward the pad, a small lead from the current tilt, and a fade from `level + fade` to `level`. The
gains are per course (`LEDGE_LAW.show`, `LEDGE_LAW.wall`). The Lineup keeps `steerToPad`. No sim, scorer or `SIM_VERSION` change;
vectors regenerated. Node, `td.mjs.txt`'s measure (body frame on the air → landed tick):

| reference | sideways m/s | horizontal m/s | miss m | total | release → TD s | brake g | min g5 | gtrace (fan off → TD) s |
|---|---|---|---|---|---|---|---|---|
| Show, main | 2.55 | 4.87 | 0.7 | 97.7 | 4.150 | 3.07 | 1.03 | 4.537 |
| **Show, this** | **0.46** | **1.49** | 1.1 | 95.0 | 4.938 | 3.05 | 0.82 | 5.325 |
| Wall, main | 2.70 | 2.88 | 0.7 | 97.7 | 4.329 | 3.04 | 1.05 | 4.829 |
| **Wall, this** | **0.38** | **1.13** | 0.8 | 96.7 | 4.471 | 3.18 | 0.80 | 4.971 |

Gates this ticket didn't list, now in the sweep's pass check: `gtrace.test.js` (the Wall ≤ 5.0 s from the fan letting go),
`engine.test.js` (the row asleep through the Show: one law's set-down came down beside the last parked car and woke it),
`steady-band.test.js` (≤ 6 band changes on the Wall). The margins are thin (Show total exactly 95.0, air 12 ms under 4.95).
The sim is deterministic, so they hold bit for bit; any later change to the ledge law has to be re-swept against all of them.
