---
id: 0473
title: The title's backing panel has no visible edge behind the wordmark on a phone
status: ready
priority: P2
size: S
lens: player-feel
created: 2026-12-14
pr:
by: scout
---

## Why
Played as a first-time visitor at 390×844 touch (`localStorage.coldgas_howto = 'new'`), 15 s on the title: the
feathered scrim behind the title text (`.title::before`, src/styles.css:122) reads as a dark rounded rectangle whose
top-right corner and top edge are visible against the lit hero scene, just above the wordmark. The scrim exists to hold
text contrast (0069); the brief is "restraint on a working backlot", and a visible box on the first screen is the one
thing on the title that looks unfinished. The title is where 4 of the 9 human title leaves in the last two weeks ended
(digest `players`: `title-left` 5 vs `visit-new` + `visit-return` 9).

## What
Make the backing's boundary vanish without lowering any label's contrast: grade the scrim with a vertical gradient
mask (opaque behind the text block, fading to 0 over its top ~48 px) in place of a flat fill plus a hard rounded corner.
`.title::before` only (and its `data-car-band` variants); no change to text, layout or the scene.

## Acceptance criteria
- [ ] On a 390×844 screenshot of the title at 15 s, the luminance step across the scrim's top edge is under 6 % of
      full scale at any x (measured on the screenshot columns), where today the edge is a visible rounded corner.
- [ ] `node scripts/title-audit.mjs` still passes (every title label ≥ 4.5:1, no overlaps) at every viewport it covers.
- [ ] Works at 390×844 touch and 1280×720 keyboard; reduced motion unchanged.
- [ ] No new request, no per-frame cost (CSS only).

## Test plan
Extend the title audit (or a small Playwright check) to sample a column of the 390×844 title screenshot above the
wordmark and assert no step larger than the bound; title-audit stays green.

## Out of scope
The scene's grade (0086), the title's copy and the buttons.
