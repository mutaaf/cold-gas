---
id: 0458
title: A judges' headline that names nothing on the run ("THE PANEL") is swapped for what was flown
status: shipped
priority: P1
size: S
lens: player-feel
created: 2026-12-09
pr: 644
by: critic
---

## Why
On production (`index-DwxW2nyx.js` = main `9543afc`) at 390×844 touch, on a first visit, the pad-follower landed the Wall at
87.0 "Stuck it". The sheet's headline was **"THE PANEL"** (`docs/critique/2026-12-09-0800/follow-wall/99-sheet.jpg`,
judged by the fallback `llama-3.1-8b-instruct-fp8`). That's the section's own label echoed back as a title. It doesn't name
the event, the hang, the release or the landing. It reads like a UI string that was never filled in, and it's the first big
line a newcomer reads after their first Wall.

The headline swaps catch a verdict echo (0382, 0448), praise with nothing else in it (0451) and the wrong event (0376). A
line that names nothing at all passes every one of them:
- `echoesVerdict` is false on a Wall card and on a Show card for "THE PANEL", "THE JUDGES", "OUR VERDICT", "THE RESULTS
  ARE IN" and "TONIGHT'S STUNT" (`docs/critique/2026-12-09-0800/panel.out.txt`).
- `faithfulWords(..., localWords)`, the call at `src/main.js:1051`, shows "THE PANEL" unchanged with `reasons: []`
  (`shown.out.txt`). The game's own line for that card would read "The Wall · hang 5.2 s".

## What
`src/check-words.js`: `faithfulWords` also swaps a headline that names nothing about the run. That means it has no word for
the event, nothing flown (row, roofs, ledge, curl, climb, hang, release, carry, roll, turn, 360, mark, rings, pad, landing,
touchdown, jets, nitrogen and the like), and no number the run made. It's swapped for the game's own line (`localWords`),
with a new reason such as `'empty'` that the receipt line can name. Mirror it in the iOS client if it carries
`faithfulWords`, and in the vectors if they cover it.

## Acceptance criteria
- [x] Unit (`tests/unit/check-words*.test.js`): on a landed Wall card and a landed Show card, "THE PANEL", "THE JUDGES",
      "OUR VERDICT", "THE RESULTS ARE IN" and "TONIGHT'S STUNT" are swapped for the card's own line. "PERFECTION ON THE
      CONCRETE CURL", "A FLAWLESS VERTICAL ASCENT", "OVER THE ROW, WITH ROOM TO SPARE" and every existing 0382/0448/0451
      keep stay as they are.
- [x] `node docs/critique/2026-12-09-0800/headline-all.mjs.txt 10` (copied to `.mjs`), with each headline passed through
      `shown.mjs.txt` against the preview: every headline shown names the event or something flown. The 2026-12-09 run
      kept 1 of 30, "PERFECTION ON THE CONCRETE CURL", which already passes.
- [x] A Wall sheet whose judge returned "THE PANEL" shows the game's line at 390×844 touch and at 1280×720 (screenshot or
      e2e with a stubbed stream).

## Test plan
Add the cases above to the check-words unit test. Add one e2e or unit test through `faithfulWords` with `localWords` that
asserts the shown headline and the reason.

## Out of scope
The prompt, or which models the judges call (`src/worker/` is frozen). Remarks other than the headline.
