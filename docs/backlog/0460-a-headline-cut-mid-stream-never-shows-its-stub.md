---
id: 0460
title: A judges' headline cut mid-stream never leaves its stub on the eyebrow ("Perfect Landing On")
status: shipped
priority: P1
size: S
lens: player-feel
created: 2026-12-10
pr: 657
by: critic
---

## Why
The score right after landing is the first thing a player reads (focus, priority 1). On production
(`index-DhZ1t76o.js` = main `73451f7`) at 390×844 touch, a Lineup flown by `createAutopilot` landed "Stuck it 91.7". The
judges' real reply opened with `HEADLINE: Perfect Landing On THE SHOW`. Over the next 2.1 s, the eyebrow above the score
read **"Perfect Landing On"**: a half-sentence that ends on a preposition. Then it swapped to "The Lineup · 360 · over
five · on the mark" (`docs/critique/2026-12-10-1540/eyebrow-timeline.out.txt`, lineup 1: spans 1158 ms "The panel",
2128 ms "Perfect Landing On", then the game's line).

The same thing happened once in the run's other probe: "Perfection on" on a Lineup, on its way to "Perfection on The
Show" (`panel-live.out.txt`, lineup 1, `seen`). That's 2 of the 15 production sheets this run, and both were Lineups. 3 of
the 5 Lineup replies opened by naming THE SHOW.

The cause is `liveFaithful` (`src/check-words.js:363-383`):
- It holds a trailing "the" (0376) and cuts a headline at the first untrue word (`untrue`, line 373).
- So "Perfect Landing On THE SHOW" streams as "Perfect Landing On". The wrong event is cut, but the stub before it is
  typed onto the eyebrow (`ui.liveWords`, `src/ui.js:598`).
- `holdUnnamed` doesn't hold it, because "landing" counts as naming something flown.

A real broadcast never puts a caption up that stops mid-phrase. On the sheet a newcomer reads first, it looks broken.

The same stub shows on a Wall card for "Soft landing on the Show": the eyebrow reads "Soft landing on", and the final
line is "The Wall · hang 5.2 s" (`live-stub.out.txt`).

## What
`src/check-words.js` `liveFaithful`: once any part of the headline has been cut as untrue (`bad` is set for the
`headline` key), hold the whole headline (`out.headline = ''`). The eyebrow then stays "The panel" until `faithfulWords`
puts the final line there. Optionally, a live headline that ends on a bare preposition or article (on, of, over, for,
to, at, in, the, a) is also held until its next word lands. No change to remarks, the final check or the receipt.

## Acceptance criteria
- [ ] Unit: streaming "Perfect Landing On THE SHOW" and "Perfection on The Show" word by word into `liveFaithful` on a
      landed Lineup card, and "Soft landing on the Show" on a landed Wall card, gives `headline === ''` at every step,
      with the call open and once a remark has begun.
- [ ] Unit: every live headline `liveFaithful` returns for a kept line ("A flawless vertical ascent" on the Wall, "A
      clean roll over the five" on the Lineup, "Over the row and down" on the Show) is a prefix of the line
      `faithfulWords` finally shows. `node docs/critique/2026-12-10-1540/live-stub.mjs.txt` (copied to `.mjs`) prints
      `strayFragments: []` on all 11 rows.
- [ ] Production or preview, 390×844 touch: `eyebrow-timeline.mjs.txt` with N ≥ 5 shows the eyebrow only ever as "The
      panel", the final line, or a prefix of the final line, on every sheet.
- [ ] Same at 1280×720.

## Test plan
Add the streaming cases to `tests/unit/check-words*.test.js` (a loop over word prefixes, asserting `''` or a prefix of
the final). Optionally, extend the 0458 e2e in `theatre.spec.js` with a stubbed stream whose headline names the wrong
event, and assert the eyebrow's MutationObserver log.

## Out of scope
The prompt and which model judges (`src/worker/` is frozen). How the final line is picked (0376, 0382, 0448, 0451,
0458). The remarks' own live cuts.
