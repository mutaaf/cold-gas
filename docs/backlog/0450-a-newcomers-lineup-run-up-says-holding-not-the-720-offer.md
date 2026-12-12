---
id: 0450
title: A newcomer's held pad on the Lineup run-up says "Holding", not the 720 offer
status: ready
priority: P1
size: S
lens: player-feel
created: 2026-12-07
pr:
by: critic
---

## Why
On a first visit the Lineup's held pad shows 0191's two-turn offer, **"↑ FOR 720 · DRIVE"**, for almost the whole
run-up. Measured on production at 390×844 touch, with `coldgas_howto='new'` and real time
(`docs/critique/2026-12-07-0300/lineup/out.txt`):

- **The offer was up from sim 1.7 s to 10.9 s, 9.2 s of the 11.1 s run-up.** "Holding" showed for 0.2 s before LIFTING.
- **The cue banner was empty the whole time.** The Lineup's guide has no `keep` step on the thumb (`src/guide.js:17`,
  and `line` is `''` at `:24`).

The Show's newcomer, at the same beat, gets "HOLDING · CLIMB" with "KEEP HOLDING" in the banner
(`docs/critique/2026-12-07-0300/follow/out.txt`).

A thumb that reads the pad's top line as the instruction (the same "do what the pad says" probe that lands the Show
at 87.3) lets go at the arrow. The Lineup then never gets flown. The car coasts to a stop, the pad flips back to
HOLD, and the next hold brings the offer back. After **60 s the car was still on the run-up at 2 mph, with no lift**
(`lineup-lift/out.txt`, `lineup-lift/31-live-drive.jpg`). Keeping the hold instead lands a 360 at 91.3, Silver
(`lineup/out.txt`).

That makes a first run's held pad an optional upsell, when it should confirm the one thing to keep doing. The
offer isn't needed on run 1: after a one-turn landing the sheet's NEXT RUN line already teaches it ("Next: slide up
on the run-up for two turns", `lineup/out.txt` sheet, `src/pointer.js:181`). Focus item (1): the first run on a
phone.

## What
`src/main.js` `syncThumb` (or `src/thumb-words.js` `padState`): while `firstRun()` is true (no landed Jump on this
device yet, the same newcomer rule 0247/0265 use), pass `offer: false` to the pad words (a slid-up call still reads "Two turns"). The
held run-up then reads `climbing` ("Holding · Drive"). The sim, `onethumb.js`'s call logic, the scorer and a
returning player's words don't change.

## Acceptance criteria
- [ ] Production or preview, 390×844 touch, `coldgas_howto='new'`, first Lineup Jump. Every 40 ms pad sample from the
  first hold to LIFTING reads "Holding · Drive". "↑ for 720" is never shown.
- [ ] The same probe as a returning player (any landed Jump on the device) still shows "↑ for 720" while the call is
  open, and "Two turns" after sliding up (0191 unchanged).
- [ ] The newcomer still lands the Lineup with the hold alone (score ≥ 84, the Silver line, as measured: 91.3).
- [ ] `npm test` and `naive-players` 32/32 unchanged, `ref-hash` bit-identical (words only).

## Test plan
Unit test in the pad-words suite: `padState({ stage: 'climb', held: true, lineup: true, offer: true, ... })` with
the newcomer gate gives `climbing`, and without it gives `offer`. Add no e2e test (budget, LESSONS 2026-11-30). The
critic's `follow-lineup.mjs.txt` probe re-checks it live.

## Out of scope
A thumb banner step on the Lineup, the sheet's NEXT RUN line, keys and pad words, the 720 itself.
