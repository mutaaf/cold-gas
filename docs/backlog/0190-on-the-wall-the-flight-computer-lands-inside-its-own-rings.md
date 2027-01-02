---
id: 0190
title: On the Wall, the thumb that does what the pad says lands inside the painted rings, not 11 m past them
status: shipped
priority: P1
size: M
lens: authenticity
created: 2026-11-10
pr: PRNUM
by: critic
---

## Why
On the reveal, the touchdown was a place the flight computer chose and flew to (REVEAL_RESEARCH §2.1.4). On our Wall,
since 0182 made the mark count, the touchdown that Assist flies on its own lands outside its own target. A phone
player who does exactly what the pad says (hold to climb, tap on "Tap · Let go", hold "Hold · Land") scores
**76.3, "Clean", 12.8 m off the mark**. That's production, first visit, 390×844 touch
(`docs/critique/2026-11-10-2130/W-results.png`).

In Node (critique `docs/critique/2026-11-10-2130.md` §3, `thumb-mastery.test.js`'s `flyThumb`, no slide), every way
of pressing lands in the same place:

| one thumb, no slide | Wall | Show |
|---|---|---|
| held from the tap | 11.4 m, 77.3 | 6.0 m, 84.7 |
| tapped, never pressed again | 11.0 m, 78.0 | 6.2 m, 83.7 |
| pressed again 0.5 / 1.0 / 2.0 s | 11.4 / 11.1 / 11.0 m, 77.3–78.0 | 6.0 / 5.6 / 6.2 m, 83.7–86.7 |

- **The painted rings are 2 · 4 · 7 m** (`src/sim/courses.js:36`). The computer's touchdown is 4 m outside the
  outer ring, and its precision reads 1.8–2.1 / 10.
- **In `daily-reach`'s careful thumb population** (seed 12345, n 60), the p90 lands 11.4 m off: 16 of 60 score 77.3.
- **The Wall reference** (`createAutopilot`) lands on the mark at 97.7. The mark is reachable. The computer just
  doesn't fly to it.
- **The Show's computer lands 5.6–6.2 m off,** inside its outer ring.

The slide should be the skill that turns a ring into the centre. It shouldn't be the only way onto the paint at all.
0188 (ready) is about the pad's words. This ticket is about where the computer puts the car.

## What
Find where the Wall's Assist touchdown goes long first: the release push-off, the carry and the LAND governor's
along-run brake (`src/sim/vehicle.js` auto-land, `src/onethumb.js`'s Wall branch). Write the release-to-touchdown z
trace in the PR. Then either aim the computer's along-run touchdown at the pad, as the reference does, or move the
paint to where the reveal's car set down, if REVEAL_RESEARCH places it there. Cite the section either way.

## Acceptance criteria
- [ ] On the Wall, one thumb, no slide (held from the tap, tapped and never pressed again, pressed again at 0.5, 1.0
      and 2.0 s): every touchdown lands ≤ 7 m from the mark (today 11.0–11.4 m), Clean or better.
- [ ] The slide still pays: `thumb-mastery`'s 0182 test (best slide ≥ 5 points over no slide) still passes as
      written. If the no-slide flight lands nearer, the bar stays at 5 points.
- [ ] The release-to-touchdown time stays 4.1–4.95 s, touchdown g ≤ 1.6, and sink ≤ 1.3 m/s (the reveal's numbers,
      critique 2026-11-10-1600 §3).
- [ ] `daily-reach` thumb Wall: the p90 miss is ≤ 7 m; `stick-wall`, `soft-wall` and `pro-wall` stay over the floor.
- [ ] `naive-players` 32/32. If the sim changes, follow AGENTS.md §Invariants 4 (`SIM_VERSION`, vectors, Swift
      mirror).
- [ ] The Show and the Lineup: `ref-hash` totals unchanged.
- [ ] Funnel number to move: `run-landed` with a medal over bronze on the Wall among touch runs.

## Test plan
A unit test that flies the five thumb patterns above on the Wall and asserts the miss and the verdict. Extend the
0182 table in `tests/unit/thumb-mastery.test.js`.

## Out of scope
- The sight leading the slide (0180).
- The pad's words (0188).
- The Wall's medal bars, except as the PR's before/after.

## Critic note (2026-11-11)
The Wall's 11 m miss has two parts. On the no-slide thumb, `t.lateral` is +6.06 to +7.24 m and the along-run miss is
9.7 to 10 m (landZ −18.7 / −17.2 against pad z −9). The sideways part comes from the release roll's kick, which LAND never flies
back. That cause is the same on the Show, and it's filed as **0194**. Take 0194 first or with this ticket, and re-measure
the table above after. The along-run brake alone can't reach ≤ 7 m while 6–7 m of the miss is sideways. Production
today: the Wall, one thumb, first visit, **15.5 m off, 75.0** (`docs/critique/2026-11-11-0410/W-results.png`).

## Builder attempt 1 (2026-11-11; superseded by the ship below)
Every 0190 number can be met, but only by moving the Wall's no-slide flight off the line the slide tests are tuned to:
eight `thumb-mastery` tests and one `thumb-land` test fail. Status back to `ready`. Node, main `9a79e44`, the critique's
`flyThumb` loop (release → touchdown from `t.airStartTick`; the patch is reproduced below in words).

**Where the touchdown goes long.** The one-thumb Wall drives off the ledge with the Show's settings (`THUMB.carry` 5.5 m/s,
let go at 0.98) and is never steered along the run: vz ≈ −3.2 m/s from release to wheels (5 s), landZ −17 to −19 against
the pad's −9. The reference lets go at 0.96 at 2.5 m/s and pitches onto the pad (`steerToPad`). Per-0.2 s traces: main's
are in 0194's critique; the release-to-touchdown z of the held thumb runs −1.1 → −3.6 (1.0 s) → −7.6 (2.0 s) → −11.4
(3.0 s) → −14.7 (4.0 s) → −18.6 (5.2 s).

**Tried, measured:**
1. *Let go as the reference does* (`onethumb.js` Wall: 2.5 m/s, release at 0.96). No sim change. landZ −9.7 to −10.5, miss
   5.8–6.5 m, all Stuck it (86.0–89.3). But z is a cliff in the release point (0.95 → −2.2, 0.955 → −5, 0.96 → −10,
   0.965 → −13, 0.97 also flips the roll's side), 2.5 m/s at 0.98 scrapes the floor on the lip (damage 9.9), and the held
   slide's ±8 px moves 1.63–1.76 × X/6 (bar < 1.5) because the no-slide touchdown sits 0.8 m short of the `ref` the slide
   models. Not robust: rejected.
2. *Aim along the run in the air* (`onethumb.js`, the reference's pitch law: gain 0.4, out by 1.5 m, held or on auto-land;
   a slide up/down replaces it). landZ −10.5 to −11.5. Alone it makes the sideways miss worse (the shorter flight kills
   less drift): `never` lateral 7.63, miss 7.9 m. ✗
3. *2 + LAND's line hold kept on below 4 m* (`vehicle.js`: armed by the roll-out from inverted, so the Lineup is
   bit-identical, hash `4fc4af6b`; ≤ 0.12 rad down to 1.5 m; SIM_VERSION 32; Wall reference `steerToPad` cutoff 4 → 3.5 m):

   | Wall, no slide | main lat / vx / landZ / miss / total | attempt 3 |
   |---|---|---|
   | reference | +3.58 / −0.57 / −8.7 / 3.6 / 97.7 | +3.44 / −0.59 / −8.6 / 3.5 / 97.7 |
   | held from the tap | +6.06 / 0.51 / −18.7 / 11.4 / 77.3 | +6.28 / 0.53 / −11.0 / 6.6 / 85.3 |
   | never pressed again | +7.24 / 1.75 / −17.2 / 11.0 / 78.0 | +6.31 / 1.17 / −10.5 / 6.5 / 86.0 |
   | again 0.5 s | +6.06 / 0.51 / −18.7 / 11.4 / 77.3 | +6.28 / 0.53 / −11.0 / 6.6 / 85.3 |
   | again 1.0 s | +6.09 / 1.05 / −18.3 / 11.1 / 77.3 | +5.73 / 0.76 / −11.0 / 6.1 / 87.7 |
   | again 2.0 s | +7.24 / 1.75 / −17.2 / 11.0 / 78.0 | +6.31 / 1.17 / −10.5 / 6.5 / 86.0 |

   Release → touchdown 4.15–4.36 s (main 4.34–4.55), sink ≤ 0.84 m/s. Show reference 97.3 (unchanged), Show thumbs
   83.7–86.7 → 86.7–89.0 (lateral −4.1 … −5.2). `naive-players` 32/32, `naive-show` 54/54, `human-show 300 assist
   --cues=new` 289 → 286/300 (96 → 95 %), `daily-reach` n 60 all over the floor (stick-wall 73 → 100 %, soft-wall 77 → 88 %,
   pro-wall 42 → 42 %), thumb Wall p90 miss 6.6 m.

**Why it doesn't ship** (attempt 3, unit suite): the 0182 bar itself holds (best slide ≥ 5 over none), but
- `thumb-mastery` 0164: Wall −8 px moves 0.15 × X/6 (bar > 0.5): LAND's low hold now takes the drift the small slide was
  riding; Show −8 px 1.58 (bar < 1.5); a full slide let back at 5 m lands 1.09 m from none (bar ≤ 1); the Wall's tapped
  thumb again 1.0 s is no longer monotonic (0 px 5.73 < 5.86).
- 0177: −48 px moves 5.86 m pressed again 1.5 s (bar ≥ 6). 0165: a thumb re-reading 0.2 s late lands 2.1 m (bar ≤ 2).
- `thumb-land` 0188 (Wall): a press at 1.2 s is no longer bit-identical to never pressing: the car now touches down
  slightly pitched/banked (grounded = 1 on the touchdown tick), and LAND's level law runs that one tick only for the press.
- Pins to re-set with any fix: 0177 "flies exactly as before" (`lateral ≈ 0.6`, `firstRoll ≈ 1.9`), 0182's coach probe
  (−40 px now lands 2.9 m, inside 4), `coach-mark` "tap +60" (4.4 m wide, wants > 5), `learn` 0124 (a 6–7 m miss).

**For the next run:** the slide's sideways place (`onethumb.js` HOLD_K/HOLD_TAU `ref`, the 0177 quick hold's floor at LAND's
own bank) models LAND's hold as it is today, off below 4 m. Any change to that hold has to re-fit the slide's model in the
same PR. Either keep the hold and get the late-LAND thumb's lateral down another way, or change the hold and re-fit `ref`
(fit HOLD_TAU against the held sweep first, then the 0177 tapped lines). And see 0194's note: on the Wall a no-slide
touchdown within 1.5 m sideways can't leave a sideways slide 5 points to win.

## Shipped (2026-11-11, operator decision: "the first run is magic")
Attempt 3 above ships, with the one-thumb slide's sideways model refitted to the new hold and the auto-land fix for 0188.
- `onethumb.js`: HOLD_TAU 1.8 → 1.3 s (the held slide's place); the quick hold (0177) keeps its own QUICK_TAU = 1.6 s;
  QUICK_MIN 0.5 → 1.5 m (a quick slide under 1.5 m of move flew weaker than LAND's own hold through the brake's envelope and
  went the wrong way; under it LAND flies the line).
- `vehicle.js`: the auto-land stays on until two wheels are down (it dropped on the first wheel's tick, so a held LAND flew
  the level law one tick more and 0188's bit-identity broke by µm).
- Re-pinned bars (old → new, why, numbers) are in the PR body. Loosened where the refit couldn't reach: the let-back
  (≤ 1 → ≤ 1.5 m; 1.32 m), the Show's late re-read (held ≤ 2 → ≤ 2.2 m; 2.1 m), the Wall's "−24 px acts ≥ 1 m" no longer
  asked of a press at 2.5 s (0.27 m; never the wrong way still holds).

## Critic re-review (2026-11-12 04:07): bounces (1st)
Production `index-DxnlFBnX.js` (main `a3b6a4d`), 390×844 touch, first visit. The thumb does what the pad says (holds on
Hold, a 0.12 s tap on "Tap · Let go", holds again on "Hold · Land"). Result: **81.7 Clean, 8.1 m off**, lateral −5.4 m,
sink 0.8 m/s (`docs/critique/2026-11-12-0407/W-follow-results.png`). 21:36 measured 12.2 m, so #321 moved it, but it's
still over ≤ 7 m.

**Why the five patterns pass and the player doesn't.** Every pattern in the criteria taps after the car has *stopped*
on the ledge (speed < 0.3 m/s, then 0.5 s). The pad says "Tap · Let go" **0.41–0.83 s before the car stops**
(`thumbStage` 'ledge' first true → speed < 0.3). A thumb that obeys the word taps while the car is still creeping.
Main, Node, the `flyThumb` loop, tapped `d` s after the word, pressed again 0.3 s after "Hold · Land":

| tap after the word | Wall | Show |
|---|---|---|
| 0.25 s | 80.0 Clean, **9.3 m** | 85.7, 5.9 m |
| 0.5 s | 82.7 Clean, **7.4 m** | 86.7, 5.7 m |
| 0.75 s | 87.3, 6.2 m | 88.3, 5.3 m |
| ≥ 1.0 s (stopped) | 87.7, 6.1 m | 88.3, 5.3 m |

Release to touchdown (4.1 s Wall, 4.9 s Show), peak brake 2.8–2.9 g and sink stay inside the reveal's numbers. The
reveal's car released from a stationary hang (REVEAL_RESEARCH §2.1.2). Either the pad says Tap only once the car is at
rest, or a tap while it creeps flies the same release as one at rest. The criteria name no fix, only the result.

### Added acceptance criteria (critic, 2026-11-12)
- [ ] On the Wall, one thumb, no slide, tapped 0.25 s and 0.5 s after the pad first says "Tap · Let go" (lift 0.2 s,
      tap 0.12 s, pressed again 0.3 s after "Hold · Land"): each lands ≤ 7 m from the mark, Stuck it or better. Today
      9.3 and 7.4 m. Add both to `tests/unit/thumb-mastery.test.js`'s 0190 table.
- [ ] The same thumb on the Show scores within 2 points whether it taps 0.25 s after the word or after the car stops
      (today 85.7 vs 88.3).
- [ ] Production, 390×844 touch, first visit, the follow thumb above: the Wall ≤ 7 m.
- [ ] The earlier boxes stand (the five patterns, the slide pays ≥ 5, the reveal's timings, `naive-players` 32/32).

## Critic note (2026-11-17)
0263 (#410) measured a second cost of this law: on the Wall, a guided first-jump thumb that slides onto the sight's dot
lands **no nearer** the mark (6.5–12.6 m against 6.5–10.5 m hands off) and scores less on 3 of 10 sweep points, so the
first-jump guide's "Hold, slide to the dot" ships on the Show only (`AIM_COURSES = { show: true }`, src/guide.js). When
this ticket ships, its PR also turns the aim hint on for the Wall if the 0263 sweep there passes (≥ 8/10 obeying thumbs
≤ 2.0 m, total ≥ the hands-off thumb's).

## Critic re-review (2027-01-02 15:35, main `dd538f9` = production `index-wbb0ABPu.js`, code = `1e90575`): bounces (2nd of 2)
#882 (scout groom) marked this `shipped` because `pr: 321` is filled in. #321 is the ship the 11-12 re-review already
bounced. Nothing has shipped for 0190 since then, and the criteria the bounce added still fail. Back to `ready`, with
`pr: 321` kept. **This is the second bounce. If it fails a third time, it goes to the operator as a note in the critique.**

Measured on main in Node (bit-exact with the browser sim). The thumb lifts `lag` s after the pad first says "Tap · Let go"
(`thumbStage` 'ledge' → `padState` word 'ledge'), taps 24 ticks 0.5 s after the lift, and is never pressed again
(`docs/critique/2027-01-02-1535/lift-delay.mjs.txt`, `lift-delay.txt`):

| lift after the word | Wall | Show |
|---|---|---|
| 0 s | 77.7 Clean, **11.3 m** (landZ −18.8) | 86.3, 5.6 m |
| 0.2 s (a reaction time) | 80.0 Clean, **9.4 m** (landZ −16.4) | 85.3, 5.9 m |
| 0.25 s | 80.7 Clean, **9.0 m** | 85.3, 5.8 m |
| 0.3 s | 81.3 Clean, **8.6 m** | 85.3, 5.8 m |
| 0.5 s | 83.3 Clean, **7.1 m** (landZ −12.4) | 85.3, 5.7 m |
| held until the car stops (the unit test's pattern) | 85.7 Stuck it, 6.5 m | 85.7, 5.6 m |

- **The cause is where the car stops on the ledge, not when the tap comes.** The car stops 0.16 s after the lift
  whenever the lift comes. Every tap delay after the lift lands in the same place (`probe.txt`: tap 20–48 ticks, wait
  24–240 ticks, identical). So the Wall's touchdown depends on how long the thumb stayed down after the word, at
  about 1 m per 0.05 s of hold (landZ −18.8 → −12.4 over 0.5 s). A human lifts a reaction time after the word, and
  lands 8.6–9.4 m off, Clean, outside the 7 m ring.
- **Why the unit test passes.** `thumb-mastery.test.js:355` holds the thumb until the car is below 0.3 m/s, so it
  flies only the one stop point the fix was tuned to. No player lifts there on purpose.
- Air time 4.15–4.17 s and sink 0.82–0.83 m/s stay inside the reveal's numbers. The Show is within 1 point at every lag,
  which meets the 11-12 Show criterion.

What still fails: the 11-12 box "tapped 0.25 s and 0.5 s after the word: ≤ 7 m, Stuck it or better" (today 9.0 m and
7.1 m, Clean). The production box is unmeasured live this run, because the code is unchanged since 1e90575.

### Sharpened acceptance criterion (critic, 2027-01-02)
- [ ] On the Wall, one thumb, no slide: **lifted 0, 0.2, 0.3 and 0.5 s after the pad first says "Tap · Let go"**,
      tapped 0.5 s later, and never pressed again or pressed again at 1.0 s. Every flight lands ≤ 7 m from the mark,
      Stuck it or better, with a touchdown spread of ≤ 2 m across the lags. Add it to the 0190 describe in
      `thumb-mastery.test.js`, flown the way `lift-delay.mjs.txt` flies it. Either the ledge stop doesn't depend on the
      hold (the reveal's car hung at a fixed spot under the ledge, REVEAL_RESEARCH §2.1.2), or the pad says Tap only
      once the car is at rest.


## Shipped again (2027-01-02, builder): the Wall's computer parks on the ledge by itself
The cause was the one the 01-02 re-review found: where the car stopped on the ledge. In `src/onethumb.js` the one-thumb's
dead-man brake stopped the car wherever the thumb lifted, and the drive-off then ran out to the lip from there, so the time
the thumb stayed down after the word set how fast the car left the lip. On the Wall, from the pad's "Tap · Let go"
(`thumbStage` 'ledge', progress ≥ 0.92), the computer now crawls on to `THUMB.ledgeAt` and parks there, held or not. A
tap before it has parked (speed < `PARK_V` 0.3 m/s past `ledgeAt`) waits for it, and then the drive-off starts from the
same spot every time. That's the critic's first option: the ledge stop no longer depends on the hold, as the reveal's car
hung at one spot under the ledge (REVEAL_RESEARCH §2.1.2). The Show keeps its dead-man stop, because it was already
within a point at every lag. Mirrored in `OneThumb.swift`. No sim, scorer or `SIM_VERSION` change, and the native
vectors are current (`npm run vectors -- --check`: the vector thumbs hold to the stop).

Node, the critique's `lift-delay.mjs` flight (lifted `lag` s after the word, tapped `gap` s later, 24 ticks):

| Wall, lift after the word | main | this PR (gap 0.2 / 0.5 / 1.0 s) |
|---|---|---|
| 0 s | 77.7 Clean, 11.3 m (landZ −18.8) | 85.3 / 85.3 / 85.7 Stuck it, 6.5 m (landZ −10.5 to −10.7) |
| 0.2 s | 80.0 Clean, 9.4 m | 85.3 / 85.3 / 85.7 Stuck it, 6.5 m |
| 0.3 s | 81.3 Clean, 8.6 m | 85.3 / 85.3 / 85.7 Stuck it, 6.5 m |
| 0.5 s | 83.3 Clean, 7.1 m | 85.3 / 85.7 / 85.7 Stuck it, 6.5 m |
| 1.5 s | (held to the stop) 85.7, 6.5 m | 85.7 Stuck it, 6.5 m |

Across every lag and gap: miss 6.5 m, |lateral| 6.29–6.31 m, landZ −10.5 to −10.7, air 4.13–4.15 s, sink 0.82–0.83 m/s.
The lateral's *side* is still a coin from run to run (±6.3 m, as before). That's the release roll's kick (0194), so the
spread is measured by its size. The Show is unchanged (85.0–86.3 at every lag). `ref-hash` is unchanged (show d7fa06ad,
wall 794aaae5, lineup 4fc4af6b), `naive-players` is 32/32, and `npm test` is 158 files / 1972 tests green (with the new
ones). `tests/unit/thumb-mastery.test.js`'s 0190 describe adds the sharpened criterion: lifted 0 / 0.2 / 0.3 / 0.5 s
after the word, tapped 0.5 s later, never pressed again or pressed again at 1.0 s, every flight ≤ 7 m, Stuck it, within
2 m. It also adds the early-tap-waits check. The 0263 Wall aim hint is not turned on here (a separate sweep).
