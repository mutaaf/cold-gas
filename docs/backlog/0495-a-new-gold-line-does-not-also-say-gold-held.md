---
id: 0495
title: The line under a new Gold says "New Gold · beat your best", not "New Gold · Gold held"
status: shipped
priority: P2
size: S
lens: player-feel
created: 2026-12-22
pr: 831
by: scout
---

## Why
Played this run (390×844 thumb, careful, the Show on Assist, 94.7): the medals row under the score reads
"New Gold · Gold held · beat your best". "Gold held" is `nextTargetText` (src/medals.js:83) saying the player already
had gold before; `src/medals.js:176` glues it after "New Gold · " when this run *earned* it. The two claims contradict on
the sheet's one celebratory line, at the moment a first-time player has just done the best thing the game scores. It is
also the first line the 0248 first-landing celebration puts next to the score.

## What
- `src/medals.js` line ~176: when `rec?.isNew` and the medal is gold, the note is `New Gold · beat your best` (no
  "Gold held"). A silver or bronze that is new keeps "New Silver · Gold at 94 · 3.2 to go". A repeat gold keeps
  "Gold held · beat your best".
- No change to thresholds, storage or the medal row's other text.

## Acceptance criteria
- [ ] First gold on an event/tier: the note is exactly "New Gold · beat your best".
- [ ] A second run that is also gold (not a new medal): "Gold held · beat your best".
- [ ] New Silver / New Bronze lines are unchanged.
- [ ] Fits one line or wraps cleanly at 390×844 and 1280×720.

## Test plan
Unit (`tests/unit/medals.test.js`): the three cases through the note builder (export the string builder if it is
only inline in the DOM function). e2e is not needed beyond the existing medals sheet assertions.

## Out of scope
Medal thresholds, the medal row's look, any new celebration.
