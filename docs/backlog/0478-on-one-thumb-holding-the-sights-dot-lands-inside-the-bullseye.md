---
id: 0478
title: On one thumb, holding the sight's dot lands the car inside the 2 m bullseye, and reading it beats slamming the thumb
status: shipped
priority: P1
size: M
lens: player-feel
created: 2026-12-15
pr: 709
by: critic
---

## Why
The operator's focus (1) asks for "skill that shows in the score" on a phone. On one thumb, the only skill left after the
release is the touchdown slide (0121): "Put your thumb on the dot and hold it: the touchdown walks onto the mark"
(`src/thumb-aim.js:8-10`). The judge pays the mark by the painted rings: full precision only inside the 2 m bullseye,
then 0.9 at 2.15 m and 0.85 at 4 m (`SHOW_PRECISION`, `src/sim/judge.js:115`, 0360).

Measured on production (`index-Cz3WIz1H.js` = main `9e2ac43`). Setup: `scripts/play-human.mjs` at 390×844 touch, one
thumb, Assist, the Show, 3 runs each. Two players were added to the script (`docs/critique/2026-12-15-0335/play-human-patched.mjs.txt`):
`slam` pushes the thumb 6× past the dot and never reads it again, and `ideal` tracks the dot with no reaction delay,
every 40 ms. Results are in `docs/critique/2026-12-15-0335/skill/out.txt`.

| Player | Scores | Distance from the mark | Slide used |
|---|---|---|---|
| careless (never slides) | 83.3 · 82.3 · 83.3 | 6.3–6.4 m | 0 |
| careful (on the dot, 260 ms late, every 0.3 s) | 90.7 · 91.0 · 91.0 | 3.6–4.2 m | 0.49–0.58 |
| sloppy (2.5× too far, wrong way for 1 s, shaky) | 89.7 · 91.0 · 91.0 | 3.4–4.8 m | 1.0 |
| slam (6× too far, never reads the dot) | 90.0 · 91.0 · 91.0 | 3.9–4.4 m | 1.0 |
| ideal (on the dot every frame, no delay) | 92.0 · 92.0 · 92.0 | **2.5–2.9 m** | 0.49–0.51 |

There are three faults:
- **The sight's promise is false.** A frame-perfect thumb on the dot lands 2.3–2.6 m *long* of the mark (landZ −32.3 to
  −32.6 against the pad's −30; lateral is within 1.2 m). That's outside the 2 m bullseye on every run.
- **Reading the dot is worth nothing.** A thumb slammed to the rim, or slid the wrong way first, scores the same as a
  careful one (90–91). On one thumb the skill is "slide", not "aim".
- **The coach repeats itself.** The ideal player's sheet (`skill/ideal/human-thumb-1.jpg`) says "Long of the mark · You
  landed 8.9 ft (2.7 m) from the mark (8.2 ft, 2.5 m past)". Then, as NEXT RUN, it says "Aim for the rings: holding the pad in the air, slide
  onto the amber dot", which is exactly what that player just did. Gold (95) is 3.0 away, and on one thumb no aim can
  close that gap.

The bar: what the sight shows is what the car does. A player who holds the dot gets the bullseye. A player who reads
the dot beats one who doesn't.

## What
Make the along-the-run part of the slide (`canA`, 0165) able to bring the touchdown onto the mark, and make the dot show
the slide that does it. Diagnose first: the along-run correction opens only once the brake has turned the fall
(`src/onethumb.js:359`), and its command saturates (`src/onethumb.js:444-445`, `AIM_PX_PER_M` / `AIM_RING`). Either
the window opens too late or the authority is too small to pull back 2.5 m. Then choose one of these fixes:
- open the along-run correction earlier, or give it more authority, inside what Assist's flight computer allows; or
- if the car can't physically get closer from that state, the dot must say so. It sits at the reachable limit, and the
  coach stops telling a thumb that held it to slide onto it.

Modules: `src/onethumb.js` (the slide → pitch/roll mapping; it's input, so the logged channels replay as before), and
`src/thumb-aim.js` / `markOffset` for the dot. Also NEXT RUN's "Aim for the rings" (`src/pointer.js:159`), so it isn't offered to a run
that already held the dot.
- **This is not a sim change.** `src/sim/*` stays the same, and so do the vectors and `SIM_VERSION`. If the fix turns
  out to need the flight computer (`src/sim/vehicle.js`), stop and write it up instead.

## Acceptance criteria
- [ ] `scripts/play-human.mjs` gains the `ideal` and `slam` skills (as in `play-human-patched.mjs.txt`), committed.
- [ ] On the Show, one thumb, Assist, 390×844, 3 runs each:
  - [ ] `ideal` lands with `padMiss` ≤ 2.0 m on all 3 runs (it's 2.5–2.9 m today).
  - [ ] `careful`'s mean score beats `slam`'s by ≥ 1.5, and `careful` lands closer than `slam` on all 3 runs (today
        they're equal: 90.9 and 90.7).
  - [ ] `careless` moves by ≤ 0.5 from today's 82.3–83.3. A player who doesn't slide isn't helped or hurt.
- [ ] Unit (`tests/unit/`): stepping a Show run with a thumb that holds the dot from the moment it appears (fed from
      `markOffset`) ends inside `SHOW_MARK_RING`.
- [ ] A run whose thumb held the dot, and still missed, never gets "slide onto the amber dot" as its NEXT RUN.
- [ ] No sim change: `node scripts/naive-players.mjs` 32/32, `naive-show` 54/54, the reference runs unchanged (Show
      3501 · 97.3), vectors untouched.
- [ ] 1280×720 keys and the classic pad are unaffected (they don't use the sight).

## Test plan
- The unit test above, plus the `play-human` table re-run on the PR's preview and pasted into the PR body.
- The existing thumb-aim e2e keeps passing. Its dot glide (0174) is unchanged.

## Out of scope
- `SHOW_PRECISION` itself (0360's rings), and what Assist's flight computer may do.
- The Wall and the Lineup (check them, but the Show is the bar).
- The model call on every run (0235, the operator's).
