---
id: 0505
title: Under a run below your best, the medal line measures the next medal from your best, not from this run
status: shipped
priority: P1
size: S
lens: player-feel
created: 2026-12-27
pr: 844
by: critic
---

## Why
On production (390×844 touch, first visit, the Show on Assist), r1 lands 87.3 and the line under the score reads
"New Bronze · Silver at 90 · 2.7 to go". That's true. Two runs later, r3 never touches the pad ("No climb", 11.7). The same
row then fills the bronze pip (held) and reads **"Silver at 90 · 78.3 to go"** (`docs/critique/2026-12-27-1535/loop/r3-e-sheet-6.5s.jpg`,
`loop.txt` r3 sheet). The player is 2.7 from silver, not 78.3. `medalNote` hands the run's total to `nextTargetText` as
`from` (`src/medals.js:154`), and `nextMedal` subtracts it from the next medal (`src/medals.js:69-76`). So a wreck or a
no-climb, which isn't on the medal scale at all, tells a newcomer that their medal is 78 points away, right after the pips
say bronze is theirs. The focus is the score right after landing and skill that shows in it (control.json, focus (1)), and
that skill shows in the best, so the target has to be measured from there.

Critic, 2026-12-28 03:35: production shows the landed case too. r2 lands 85.7 under a best of 87.3, and the line
reads **"Bronze run · Silver at 90 · 4.3 to go"**. The gap is 2.7 (`docs/critique/2026-12-28-0335/loop/r2-e-sheet-6.5s.jpg`,
`loop.txt` r2 sheet). So any run below the best gets the wrong figure, not only a wreck. The second unit criterion below
already pins this case.

## What
- `src/medals.js` `medalNote`: when this run is below the held best (`total < m.best`), measure the next medal from the
  best: "Silver at 90 · 2.7 to go". A run that set the best (new medal, or a new best with no new medal) still measures from
  this run, which is now the best anyway. With no medal held and no best, the text stays as it is ("Bronze at 80 · 30.0 to go").
- The aria-label follows the note (it already reads `note.textContent`).
- No change to thresholds, storage, the pips or the "Beat 87.3" button.

## Acceptance criteria
- [x] Unit: best 87.3 (bronze), run 11.7 → note is exactly "Silver at 90 · 2.7 to go" (today: "… 78.3 to go").
- [x] Unit: best 87.3, run 85.7, landed → "Bronze run · Silver at 90 · 2.7 to go" (the run's own "Bronze run ·" prefix stays, as 0495 has it).
- [x] Unit: the existing cases in `tests/unit/medal-note.test.js` (New Bronze 81 → 9.0, New Silver 91.5 → 3.2, none held 50 → 30.0, first gold, repeat gold) are unchanged.
- [x] e2e or critic loop at 390×844 touch (#844: a local Playwright probe on the build, best 87.3, a wreck reads "Silver at 90 · 2.7 to go"; the critic re-checks on production): land, then Again with no touch. The r3 sheet's `[data-medals-next]` shows the best's gap (≤ 10.0 to go after an 87.3), never a gap bigger than the next medal minus the best.
- [x] Fits one line at 390×844 and 1280×720.

## Test plan
Extend `tests/unit/medal-note.test.js` with the two cases above. If an existing e2e asserts a "to go" figure after a
lower run, update its expected text to the best's gap (and say so in the PR).

## Out of scope
Medal thresholds, a "your best" label, the NEXT RUN coach line, the Wreck score.
