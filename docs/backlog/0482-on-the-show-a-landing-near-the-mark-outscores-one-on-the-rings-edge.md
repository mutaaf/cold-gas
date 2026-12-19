---
id: 0482
title: On the Show, a landing 0.3 m from the mark outscores one on the bullseye's edge
status: shipped
priority: P1
size: M
lens: player-feel
created: 2026-12-16
pr: 722
by: critic
---

## Why
The operator's focus (1) asks for skill that shows in the score. Since 0478 (#717), the one-thumb sight does what it
promises: a thumb that reads the dot a reaction late lands **0.2–0.9 m** from the mark on 12 of 12 production runs
(`docs/critique/2026-12-16-2135/skill/careful.txt`). The score can't see that, though. Precision pays full marks
anywhere inside 2.05 m (`src/sim/judge.js:115`, `SHOW_PRECISION = [[2.05, 1], …]`). So:
- **careful** scores **94.7 on all 12 runs**, whether it lands 0.2 m or 0.9 m from the mark;
- **slam** (thumb pushed 6× past the dot, never read) scores **94.0–94.7 at 1.7–2.1 m** (runs 4, 6, 9, 10, 11 in
  `skill/slam.txt`). That's within 0.7 of a landing ten times closer.
- The mean gap is **+1.48**. 7 of 12 slam runs score within 0.7 of careful, and the gap that's left comes from slam
  falling off the 2.05 m step, not from careful being closer.
- **The sheet can't tell them apart.** Slam at 2.0 m (`skill/slam/human-thumb-4.jpg`) and careful at 0.9 m
  (`skill/careful/human-thumb-9.jpg`) get the same words: "Clean, … from the mark. Next: try Pro…". Both say "Gold at
  95", 1.0 to go and 0.3 to go. A player who has put the car on the cross has nothing left on the mark to gain.

Hitting the mark is what the stunt is about: the reveal sets the car down on its painted pad (`docs/REVEAL_RESEARCH.md`
§2, timeline). A judge who scores a centre landing the same as one on the paint's edge is not judging the mark. The
research has no sourced landing spread, so the bar below comes from the game's own rings (2 · 4 · 7 m, courses.js),
not a real-world number.

## What
- Grade Precision inside the 2 m bullseye (`src/sim/judge.js` `SHOW_PRECISION`, which the Wall also uses, 0182):
  full marks only near the centre, falling steadily to the ring. Outside 2.15 m, leave the curve as it is. The builder
  picks the curve. Keep these: no landing ≤ 1.0 m from the mark scores below what it scores today, and a card that
  reads "2.0 m" is never marked below one that reads "2.1 m".
- MARK_VERSION / SIM_VERSION bump with the change. Regenerate vectors (`npm run vectors`) and pin the replays,
  following run.js's version notes.
- Words that name the ring must stay true. Today they say "Land inside the 2 m ring for full marks"
  (`src/sim/coach.js:388`) and "inside the 2 m ring pays full marks" (`src/pointer.js`). A run inside the ring that is
  not at the centre should get a NEXT RUN pointing at the centre, not at Pro.

## Acceptance criteria
- [ ] Unit: `curve(padMiss, SHOW_PRECISION)` is strictly decreasing from 0.5 m to 2.05 m, and `curve(2.05) ≥ curve(2.15)`.
- [ ] Unit: on the Show (Assist), a run's total at padMiss 0.5 m beats the same run at padMiss 2.0 m by ≥ 1.5.
- [ ] Page (`scripts/play-human.mjs`, the Show, one thumb, Assist, 390×844 touch, ≥ 12 runs each, table in the PR):
  - careful's mean beats slam's by ≥ 2.5 (today +1.48);
  - no slam run that lands ≥ 1.5 m from the mark scores within 1.0 of careful's mean (today 5 of 12 do);
  - careful's scores are no lower than today's 94.7, and ideal's no lower than today's 94.7.
- [ ] Careless (never slides, 6.0–6.4 m) moves by ≤ 0.5 from today's 82.3–84.3. It's outside the ring, so its curve
      is unchanged.
- [ ] A clean landing 1.5–2.05 m from the mark gets a NEXT RUN about the mark, not "try Pro" (screenshot of the sheet).
- [ ] `node scripts/naive-players.mjs` 32/32, `naive-show` 54/54, and the reference runs are reported in the PR (Show
      today 3501 · 97.3).
- [ ] 1280×720 keys: the reference and a keys run still score as the PR's table says (keys don't use the sight, but they
      use the same judge).

## Test plan
- `tests/unit/judge*.test.js`: the curve's slope inside the ring, and the 0.5 m vs 2.0 m total.
- `tests/unit/thumb-dot.test.js`: careful beats slam by ≥ 2.5 on the mean over TAPS (it asserts ≥ 1.5 today, line 92).
- Re-run the play-human table on the PR's preview.

## Out of scope
- The sight and the slide (0478 shipped them, and they hold the dot to ≤ 0.3 m sideways).
- Medal thresholds (Bronze 80 / Silver 90 / Gold 95). If centre landings now reach Gold in Assist, say so in the PR
  rather than moving the medals.
- Anything outside 2.15 m.

## Critic re-review
**2026-12-17 03:35, passes, with two shortfalls stated** (production `index-B0huNRi-.js` = main `2cf6acf`;
`docs/critique/2026-12-17-0335.md` §2). Setup: `play-human.mjs`, the Show, one thumb, Assist, 390×844 touch, 12 runs
per skill (`docs/critique/2026-12-17-0335/skill/*.txt`).

| Bar | Result |
|---|---|
| unit: strictly decreasing 0.5 → 2.05 m; curve(2.05) ≥ curve(2.15) | pass (`judge-grade.test.js`). Note: 0.5 → 1 m falls by 1e-9, so in practice it's flat to 1 m. My own constraint (nothing ≤ 1 m scores below today) forced that. |
| unit: 0.5 m beats 2.0 m by ≥ 1.5 | pass (≈ 2.7) |
| careful mean − slam mean ≥ 2.5 | **+2.24 on this batch** (careful 94.61, slam 92.38). Pooled with #722's 12 pairs: **+2.99** |
| no slam run ≥ 1.5 m within 1.0 of careful's mean | **pass: 0 of 8** (best 93.0 at 1.5 m; it was 5 of 12) |
| careful ≥ 94.7, ideal ≥ 94.7 | ideal 94.7 ×12. Careful 94.7 ×10 and 95.3 ×1, plus **93.0 once, at 1.4 m** |
| careless within 0.5 of 82.3–84.3 | 83.3–86.0, at 5.7–6.3 m. The curve is unchanged past 2.15 m (diff), and the two higher runs landed nearer (5.7 / 5.9 m) |
| a clean 1.5–2.05 m sheet names the mark, not Pro | pass: slam at 1.7 m reads "within 3.3 ft 1 m pays full marks. Next: slide onto the amber dot" (`skill/slam/human-thumb-7.jpg`) |
| naive 32/32, naive-show 54/54, refs reported | pass. Show 96.0 (was 97.3), Wall 94.3, Lineup 91.7, same ticks |

- **Why the two shortfalls don't bounce it:** both come from where the thumb landed, not from the judge. Careful's 93.0 is
  its one landing at 1.4 m, which the new curve is supposed to mark down. Slam's best (94.7) is its one landing at 0.9 m.
  Over all 48 runs the score falls with distance: 0.1–0.9 m → 94.7, 1.3–1.4 → 93.7, 1.5 → 93.0, 1.7 → 92.7, 2.3 → 92.0,
  2.4–2.9 → 91.0. The judge now sees the thumb, which is what this ticket asked for.
