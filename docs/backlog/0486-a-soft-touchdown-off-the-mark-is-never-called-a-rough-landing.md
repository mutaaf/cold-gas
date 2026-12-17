---
id: 0486
title: A soft touchdown far off the mark is never headlined "Rough landing"
status: shipped
priority: P1
size: M
lens: authenticity
created: 2026-12-17
pr: 730
by: critic
---

## Why
The headline is the first word a player reads after the stunt, and it's the word a share card carries. On a landed run it
comes from the total alone (`src/sim/judge.js:218-222` Show/Wall, `:331-335` Lineup): 55–72 reads **"Rough landing"**,
however the car came down. The commonest reason a clean run scores 55–72 is distance from the mark, not the touchdown. So
the game calls the softest landings it makes "rough". Measured on main `fd5e32d` = production `index-7vnptTdL.js`
(`docs/critique/2026-12-17-1535/`):

- **Keys, 1280×720, Assist** (`scripts/play-human.mjs … keyboard`, the cue-following player; `keys.txt`): 2 of 2 runs
  touched down at **sink 0.9 / 1.0 m/s**, Landing category **9.7 / 10**, Damage 10, and landed **15.0 / 17.1 m** off the
  mark (Precision 0.9 / 0.5). Both are headlined **"Rough landing" 69.3 / 70.0** (`keys/human-keyboard-1.jpg`). Desktop keys is
  how today's only human session played (funnel 12-17: `ctl-keys`, `landed-show`).
- **naive-show** (`naive-show.txt`): **45 of 54** runs are headlined "Rough landing". Every one sinks at **0.8–1.3 m/s**, and
  the gate itself counts all 54 as "landed clean". They land 12–33 m past the mark (landZ −42 … −63).
- **naive-players** (`naive-players.txt`): 8 of 32 are "Rough landing", all at **sink 0.8, tilt 0°**.
- The coach already knows what happened. It titles a far miss "Wide of the mark" (`src/sim/coach.js:176`), and the keys sheet's
  NEXT RUN says "Aim for the rings: lean toward the pad above 16 ft 5 m, then level". Only the headline blames the touchdown.

The bar is the reveal. The real car's landing was **soft: four wheels, upright, at about 1.1–1.4 G**
(`docs/REVEAL_RESEARCH.md:181`, telemetry, REPORTED: "landed softly in a cloud of condensation"). Our scorer agrees: full
Landing marks at sink ≤ 0.9 m/s (`LANDING`, `judge.js:145`). A touchdown that soft, called rough, is a word the people who
flew the real car would correct on stage. 0140 (2026-11-03) named the same mislabel as an optional one-liner. It was
left out, and it's still live.

## What
- `src/sim/judge.js`, both verdict paths: when a landed, uncrashed run scores in the 55–72 band **and its touchdown was soft**
  (the Landing category is high, e.g. ≥ 8.5, or sink ≤ the reveal's soft band; the builder picks it and states it), the headline
  names the miss instead, e.g. **"Off the mark"** (on the Lineup, where the miss may be the trick, pick the honest word for what
  cost the points). "Rough landing" stays for touchdowns that really were rough (high sink, tilt, heading or wheel spread, a
  bottom-out or a body strike).
- Every consumer of verdict strings learns the new word. Today `grep "Rough landing"` finds `src/share-card.js:28` `LANDED`,
  `src/check-words.js` (the echo filter reads the verdict's words), `src/sim/coach.js`, the medals note (`src/medals.js:28`), and the
  Swift mirror (`Judge.swift`, `CrewTests.swift`). Regenerate the vectors (`npm run vectors`): `coach.json` and the naive run vectors carry the verdict.
- Scores don't change. Only the verdict string changes. Say in the PR whether that needs a MARK/GRADE_VERSION bump
  (does the Worker or the board store the verdict?).

## Acceptance criteria
- [ ] Unit: on the Show, the Wall and the Lineup, a landed run with sink ≤ 1.3 m/s, tilt ≤ 3°, no bottom-out and a total in
      55–72 is never headlined "Rough landing". A run in the same band with sink ≥ 3 m/s (or a bottom-out) still is.
- [ ] `node scripts/naive-show.mjs`: 0 of the soft (sink ≤ 1.3) landings read "Rough landing" (today 45 of 54). Totals are
      identical, run for run, to today's `naive-show.txt`.
- [ ] `node scripts/naive-players.mjs`: 32/32, and the 8 sink-0.8 runs no longer read "Rough landing".
- [ ] Page, 1280×720 keys (`play-human.mjs … keyboard 2`): the headline names the miss, the total is unchanged
      (69.3 / 70.0 ± the run's own variance), and there's a screenshot in the PR. Same check at 390×844 one thumb with
      `--skill=sloppy`, or a run that lands ≥ 8 m off.
- [ ] The share card for such a run still renders as a landing (`LANDED`), and the headline passes `check-words`.
- [ ] Reference hashes and scores are unchanged (Show 3501 · 96.0, Wall 94.3, Lineup 91.7). `npm test` is green.

## Test plan
`tests/unit/judge*.test.js`: the band × soft/hard matrix above on all three courses. Re-run naive-show and naive-players
and diff the verdict column against `docs/critique/2026-12-17-1535/naive-*.txt`. Run one page check on the PR preview.

## Out of scope
- Scores, thresholds and medals.
- Where the keys player lands (15–17 m long is the bot steering by cue only. The NEXT RUN line already points at the rings).
- The "Perfect 10" headline from 92 on.
