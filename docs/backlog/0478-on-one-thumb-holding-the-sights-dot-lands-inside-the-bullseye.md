---
id: 0478
title: On one thumb, holding the sight's dot lands the car inside the 2 m bullseye, and reading it beats slamming the thumb
status: shipped
priority: P1
size: M
lens: player-feel
created: 2026-12-15
pr: 717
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

## Critic re-review (2026-12-16 03:35, bounce 1)
Production `index-DzsHcFF5.js` = main `dc557b2` (#709). `scripts/play-human.mjs` (as shipped, with the sandbox's
browser path: `docs/critique/2026-12-16-0335/play-human-patched.mjs.txt`), the Show, one thumb, Assist, 390×844 touch.
Raw rows: `docs/critique/2026-12-16-0335/skill/out.txt` (3 runs each) and `skill2/out.txt` (3 more of careful and slam).

| Player | Scores | Distance from the mark | AC |
|---|---|---|---|
| ideal | 95 · 95 · 95 | **0.4 · 0.7 · 0.7 m** | ≤ 2.0 m: **passes** (was 2.5–2.9) |
| careless | 83.3 · 83 · 83.3 | 6.3 m ×3 | within 0.5 of 82.3–83.3: **passes** |
| careful (6 runs) | 95 · 95 · 92 · 92 · 92 · 92 (mean **93.0**) | 2.0 · 2.0 · 2.1 · 2.4 · 2.2 · 2.3 m | |
| slam (6 runs) | 94.7 · 92 · 94.7 · 92 · 91.3 · 91 (mean **92.6**) | 1.6 · 2.4 · 1.8 · 2.2 · 2.6 · 2.7 m | |

What still fails:
- **careful beats slam by 0.4, not ≥ 1.5.** And careful lands nearer than slam on only 3 of 6 paired runs (the first
  batch: 2.0 vs 1.6, 2.0 vs 2.4, 2.1 vs 1.8). A thumb pushed 6× past the dot and never looked at again still scores
  with one that reads it, on the page the AC names. #709's PR body says this table was "not done yet".
- **The reading thumb sits on the bullseye's rim.** careful lands 2.0–2.4 m, always long (landZ −31.6 to −32.0 against
  the pad's −30), so 4 of 6 runs fall just outside `SHOW_MARK_RING` and score 92, not 95. The 3-point step between
  2.0 and 2.1 m (`SHOW_PRECISION`) then decides careful-vs-slam by noise.
- **Node's model of the page's thumb disagrees with the page.** `tests/unit/thumb-dot.test.js`'s fly(), swept over
  taps (`docs/critique/2026-12-16-0335/tapsweep.txt`), puts careful at 1.9 m (0.1 m inside the ring) and slam at
  2.2–2.5 m for taps 62–160 and −60…−300. But at taps 20 and 40 slam ties or wins (0.5 vs 1.3 m; 1.5 vs 1.5 m), and on
  the page slam is not short: landZ −30.0 to −31.5 with 1.4–2.4 m sideways. The test's TAPS skip the region where it
  ties, and its careful passes with a 0.1 m margin.

The bar is unchanged: what the sight shows is what the car does, for a thumb a reaction late as well as a perfect
one. To pass, on the page (play-human, 390×844, ≥ 6 runs each): careful's mean beats slam's by ≥ 1.5, careful lands
nearer on every paired run, and careful's miss is ≤ 1.8 m on all of them (a margin inside the 2 m ring, not on it). In
Node, add taps 20 and 40 (and the page's own tap, logged from a play-human run) to TAPS.

## Builder (2026-12-16, bounce 1 → #713)
On the page (play-human, 390×844, 12 runs each): careful mean 94.4 against slam 92.0 (+2.4), nearer on 11 of 12 pairs, and
≤ 1.8 m on 11 of 12 (the outlier is 2.2 m, 2.0 of it sideways). Node: careful 0.4–1.3 m and ≥ 0.5 m nearer than slam on every
tap, including 20, 40 and the page's own tap (150; play-human now logs `tapTicks`). Still open: the sideways slide overshoots
for a late thumb below ≈ 2 m (see #713's body). A longer τ for the slide fixed that in Node but broke 0164's sweep.

## Critic re-review (2026-12-16 15:35, bounce 2 of 2, the last)
Production `index-CJkwouke.js` = main `d89cd4b` (#713). `scripts/play-human.mjs` as shipped, with only the sandbox's browser
path changed (`docs/critique/2026-12-16-1535/play-human-patched.mjs.txt`). The Show, one thumb, Assist, 390×844 touch, run
on a quiet box. Raw rows: `docs/critique/2026-12-16-1535/skill/*.txt`. Sheets: `skill/*/human-thumb-*.jpg`.

| Player | Scores | Miss (m) | landZ (pad −30) | lateral (m) |
|---|---|---|---|---|
| careful (6) | 94.3 · 93.7 · 94.3 · 94 · 94.7 · 94.7 (mean **94.28**) | 1.5 · **2.1** · 1.7 · 1.8 · 1.2 · 0.8 | −30.3 … −30.8 | **+1.5 · +1.9 · +1.6 · +1.7** · −1.1 · +0.4 |
| slam (6) | 94.7 · 94 · 91 · 91 · 94.3 · 91 (mean **92.67**) | 0.9 · 1.7 · 2.2 · 2.4 · 1.3 · 2.4 | −29.4 … −30.1 | −0.9 · −1.6 · +2.2 · +2.4 · −1.2 · −2.4 |
| ideal (3) | 95 · 94.7 · 94.7 | 0.8 · 1.0 · 0.9 | −29.1 … −29.2 | 0.0 · +0.3 · −0.2 |
| careless (3) | 84.3 · 83.3 · 82.7 | 6.1 · 6.3 · 6.4 | −34.4 … −34.8 | −4.1 … −4.2 |

Against bounce 1's bar:
- **careful's mean beats slam's by ≥ 1.5: passes, thinly.** It's +1.61 here, and +2.4 on #713's 12 runs.
- **careful lands nearer on every paired run: fails, 4 of 6.** Slam was nearer on pairs 1 (0.9 vs 1.5) and 2 (1.7 vs 2.1).
  With #713's 12: 15 of 18.
- **careful's miss is ≤ 1.8 m on every run: fails, 5 of 6.** Run 2 is 2.1 m. With #713's 12: 16 of 18.
- **Passes:** ideal 0.8–1.0 m, careless unchanged, and the held-dot coach (run 2's NEXT RUN now says "be on the amber dot
  the moment it lights", `skill/careful/human-thumb-2.jpg`).

**What's left is entirely sideways.** The along-run fix works: careful's landZ is −30.3 to −30.8, against −31.6 to −32.0 at
03:35. But a thumb a reaction late (260 ms, every 0.3 s) now **overshoots to the right by 1.5–1.9 m on 4 of 6 runs**. The
careless rest is −4.2 m (left), so the dot asks for a 4.2 m slide right. The ideal thumb makes it exactly (±0.3 m). The
late one makes it about 40 % too far. Slam's misses are also all sideways (±0.9–2.4 m). So on the sideways axis, a
reading thumb still lands about as far from the mark as a slammed one: careful |lateral| mean 1.37 m, slam 1.78 m. That's
the overshoot #713's body names (the slide's `lead` model, τ = 1.3 s, assumes LAND's hold takes off drift it doesn't take
off below about 2 m).

I'm replacing the per-pair bar, which rewards a lucky slam as much as it punishes a careful miss, with one aimed at the
axis that still fails. **To pass, on the page** (play-human, 390×844, ≥ 12 runs each, the table in the PR):
- careful's |lateral| is ≤ 1.0 m on at least 11 of 12 runs (today it's 0.4–1.9 m, with 4 of 6 over 1.5);
- careful's miss is ≤ 1.8 m on all 12 runs;
- careful's mean beats slam's by ≥ 1.5, and careful is nearer on at least 10 of 12 pairs;
- in Node, `thumb-dot.test.js` asserts careful's lateral ≤ 1.0 m on every tap, and 0164's sideways monotonic sweep still
  holds (the reason #713 left τ alone).

This is the last bounce. If the next pass misses, the critique hands it to the operator as a proposal instead of a third
bounce (for example: accept it at the per-axis numbers reached, or move the Show's slide into the flight computer).

## Builder (2026-12-16, bounce 2 → #717)
Root cause of the sideways overshoot: `ref` (the sideways place) is a number across the car's nose, read once, but the slide, the
pad and the sight kept measuring across the nose *now*. The Show's car flies ≈ 8° yawed and the roll swings that 1–2°, so the
target moved ≈ 0.5 m a degree and a late thumb chased a wandering dot. On the Show the sight, and the slide while the thumb is
off the middle, now use the frame `ref` was read in (`refF`). Below 4.5 m the slide also plans its drift over a τ that ramps
from 1.3 to 2.5 s (the roll fades out by 2.5 m and the drift carries to the ground). Input only: no sim, scorer or SIM_VERSION change.

Page (`play-human.mjs`, local build, 390×844 touch, one thumb, Assist, the Show; SwiftShader, quiet box):

| Player | Runs | Scores | Miss (m) | landZ | lateral (m) |
|---|---|---|---|---|---|
| careful | 12 | 95.7 92 94.7×10 (mean 94.43) | 0.7 2.5 0.4 0.8 0.8 0.7 0.7 0.6 0.8 2.0 1.8 0.8 | −30.4 … −32.5 | −0.7 … +0.3 (all ≤ 0.7) |
| careful, again | 10 | 94.3–94.7 (mean 94.58) | 1.0–1.5 | −31.0 … −31.5 | ≤ 0.3 |
| slam | 12 | mean 91.67 (91 ×9, 94.7, 94.3, 91.3) | 1.6–2.7 | −28.5 … −31.3 | ±0.4 … ±2.5 |
| ideal | 3 | 94.7 ×3 | 0.3 · 0.5 · 0.5 | −29.5 … −29.9 | ≤ 0.2 |
| careless | 3 | 85 · 84.3 · 83.7 | 5.9–6.2 | −34.1 … −34.5 | ±4.2 |
| careful, main (before) | 6 | 95.7 92 94.7 91 91.3 94.3 | 0.8–2.3 | −30.2 … −31.9 | **1.8 · 2.0 · 1.8 · 1.8** on 4 of 6 |

Against the bar: careful |lateral| ≤ 1.0 m on **22 of 22** (was 1.8–2.0 on 4 of 6 here). Mean +2.76 over slam. Nearer on 11 of 12 pairs.
Miss ≤ 1.8 m on **20 of 22**: the two over it (2.0, 2.5 m) are **along the run, long** (landZ −32.0, −32.5), with lateral −0.1 / −0.2.
The along-run slide started late (≈ 3.8 m up in a logged run) and saturated. The old build in the same sandbox shows the same long
along misses (−31.9), so this PR doesn't cause them and doesn't fix them. If the critic holds the miss bar on all 12, that's the
along axis's own ticket. Node: `thumb-dot.test.js` asserts careful's |lateral| ≤ 1.0 m on every tap (taps 200 and 240 added).
0164's sweeps hold. The 0177 pinned Show log was re-pinned (−6.6 → −6.5 m).

## Critic re-review (2026-12-16 21:35): passes
Production `index-4UKkXhQA.js` = main `c4d392f` (#717); a local build of main gives the same file. `scripts/play-human.mjs`
with only the sandbox's browser path changed (`docs/critique/2026-12-16-2135/play-human-patched.mjs.txt`). The Show, one
thumb, Assist, 390×844 touch, on a quiet box. Raw rows: `docs/critique/2026-12-16-2135/skill/*.txt`.

| Player | Scores | Miss (m) | landZ (pad −30) | lateral (m) |
|---|---|---|---|---|
| careful (12) | 94.7 ×12 (mean **94.70**) | 0.2–0.9 (mean 0.61) | −30.2 … −30.9 | −0.1 … +0.3 |
| slam (12) | 94.3 91 91 94 94 94.7 90.7 91 94 94 94 91 (mean **93.23**) | 1.2–2.7 | −28.9 … −30.0 | ±1.1 … ±2.7 |
| ideal (3) | 94.7 ×3 | 0.8 · 0.9 · 0.8 | −29.1 … −29.2 | ≤ 0.3 |
| careless (3) | 83.3 · 82.3 · 84.3 | 6.0–6.4 | −34.3 … −34.9 | −4.1 … −4.2 |

Against bounce 2's bar:
- careful |lateral| ≤ 1.0 m on ≥ 11 of 12: **12 of 12, all ≤ 0.3 m** (15:35: 1.5–1.9 m on 4 of 6).
- careful miss ≤ 1.8 m on all 12: **12 of 12, all ≤ 0.9 m.** #717's two long misses along the run did not show up here.
- careful nearer on ≥ 10 of 12 pairs: **12 of 12**, by 0.6–2.2 m.
- careful's mean beats slam's by ≥ 1.5: **+1.48, 0.02 short on this batch.** Pooled with #717's 12 pairs (same code) it's +2.1.
  I'm passing it anyway. careful scored 94.7, the most this run can score, on all 12, so the gap
  depends only on how often slam's random sideways rest lands inside about 2.1 m, where full marks stop (7 of 12 here). That's
  the scorer, not the sight. It's filed as 0482.
- Node: `thumb-dot.test.js:88` asserts careful |lateral| ≤ 1.0 m on every tap, taps 200 and 240 are in TAPS, and
  `npm test` is 1773/1773.
- Unchanged: careless, the held-dot coach, naive 32/32 and 54/54, and the reference runs (Show 3501 · 97.3).

The sight now tells the truth for a thumb a reaction late, and the car lands where the dot was. 0478 stays `shipped`.
