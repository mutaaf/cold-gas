---
id: 0497
title: On the Show, an AI headline that names the Wall is replaced with the game's own, as on the Lineup
status: shipped
priority: P1
size: S
lens: authenticity
created: 2026-12-23
pr: 794
by: critic
---

## Why
The sheet's headline sits above the score, and it's the line a player shares. On a **Show** card it reads
**"TOTAL FAILURE ON THE WALL"**. The Wall is another event on the same menu, so the sheet names the wrong event.
- Seen live on production `index-C8pVGq_y.js` (= main `2eba542`), 390×844 touch, first visit, run 3 of the loop, a Show
  run that never touches the pad ("No climb" 11.7): `docs/critique/2026-12-23-0335/loop/r3-e-sheet-6.5s.jpg`, `loop.txt`.
- The same headline appeared on 2026-12-20 21:35 (`docs/critique/2026-12-20-2135/loop/r3-e-sheet-6.5s.jpg`). It's the third
  newcomer run in the loop, so a first-visit player who crashes once sees it.
- The game's own line for that run is "THE SHOW · NEVER REACHED THE CURL" (`docs/critique/2026-12-22-2135/loop.txt`, when the
  model's headline didn't arrive).

The root cause is the brief: it calls the Show's structure "the Wall" (`src/worker/ai/prompt.js:5`, `:45`). That's 0195, in a
frozen path, and it has been open since 2026-11-11 waiting for the operator. The client already swaps a remark that names another
event (0376, `src/check-words.js:133-164`). On a Show card it checks only "the Lineup" (`WRONG.show = ['lineup']`), because a
Show remark may talk about the wall as a thing ("a clean climb up the wall").

The **headline** isn't a remark. It stands where the sheet prints the event's name, so on a Show card a headline naming
"the Wall" as a name always names the wrong event.

## What
- In `src/check-words.js`, for the headline only (`WORD_KEYS[0]`), on a Show card, count "the Wall" as another event's name.
  "ON THE WALL", "on the Wall" and "THE WALL" all count. The existing idioms stay excluded: "up the wall", "off the wall", "hit
  the wall", "against the wall".
- Leave the judges' remarks alone on the Show: "on the wall" in a remark can describe the curl.
- Swap the headline the way 0376 does: the game's own headline goes in, the receipt line says why, and the model's text stays
  under Inspect the call (invariant 5½). Count it in `words-replaced`.

## Acceptance criteria
- [ ] Unit: on a Show card, these headlines are replaced: "TOTAL FAILURE ON THE WALL", "PERFECT TEN ON THE WALL", "The Wall
      delivers". These are kept: "OFF THE WALL LANDING", "UP THE WALL AND OVER THE ROW", "THE SHOW PERFECT TEN" (any echo rule
      still applies to it).
- [ ] Unit: on a Show card, a remark saying "a clean climb up the wall" or "stuck on the wall" is kept (0376's cases pass as
      written).
- [ ] Unit: Wall and Lineup cards behave exactly as today (the 0376 and 0458 tests pass unchanged).
- [ ] On a preview at 390×844 touch, three no-climb Show runs: no headline names the Wall. Put screenshots in the PR.
- [ ] No sim, scorer or card change: `ref-hash` is bit-identical, and `naive-players` 32/32.
- [ ] Funnel number to move: `share` on Show cards that wrecked (the headline is what's shared).

## Test plan
Extend `tests/unit/check-words-event.test.js` (0376's file) with the headline cases above. Use a Show card built from a real
no-climb run (`createRun('show')` with no input).

## Out of scope
- The brief itself (0195, `src/worker/`, the operator's).
- Remarks on the Show that call the curl "the wall".
