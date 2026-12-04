---
id: 0443
title: The Show's share card is the car over the row, not the ledge hang the Wall sends too
status: shipped
priority: P1
size: S
lens: player-feel
created: 2026-12-03
pr: 584
by: critic
---

## Why
The real reveal is remembered for two different pictures. One is the car upside down under the ledge (the Wall's beat).
The other is the car coming off and flying over the parked row onto the pad (the Show's beat)
(`docs/REVEAL_RESEARCH.md` §2.1–2.2). A friend who receives a Show card should see the Show.

**Today both courses send the same photograph.** I measured this on production `index-CsIfA24_.js` (main `0259e6c`),
390×844 touch, Assist, with each reference flown to its sheet and Share tapped 1 s later
(`docs/critique/2026-12-03-0930/card/card.out.txt`):

| Card | Frame t | Car up | Up · world-up | Share of window height |
|---|---|---|---|---|
| The Show | 10.17 s | 27.4 m | −0.98 | 0.39 |
| The Wall | 13.27 s | 27.1 m | −0.97 | 0.39 |

- **The pictures match.** Compare `card/phone-show-1s.jpg` with `card/phone-wall-1s.jpg`: the same gantry, the same
  red-edged deck, and the same white car wheels-up at the lip against a black sky.
- **The words don't.** The Show's card reads "The Show · over the row · on the mark" and "OVER THE ROOFS 17 ft" above
  a picture with no row and no roofs in it.
- **Why it happens.** `cardFrame` (`src/card-moment.js:29`) takes the most inverted air frame for every landed run, and
  on the Show that's the first air frame off the ledge.
- **Why it wasn't fixed sooner.** Until 0441 the Show's carry was a black car, so the ledge was the only usable Show
  frame (critique 2026-12-02 04:00 §3). 0441 shipped in #574 and passes live today:
  - At the carry beat (air + 1.6 s, 15.4 m up, upright) the car is lit white: share 0.32, median luma 81
    (`docs/critique/2026-12-03-0930/carlum/carlum.out.txt`).
  - `carlum/show-carry.png` shows the white car over the lit row.
  - So the Show's own moment is now drawable.

**The bar:** a person who saw the reveal and gets a Show card should see a white car in the air over parked cars.
That's the event the card's headline names.

**Number it should move:** `share` and challenge-link visits (focus 2). There have been 0 human runs since 11-23
(`funnel-digest.json`), so this fixes the first image a recipient sees; it isn't a measured leak.

## What
- In `src/card-moment.js`, for a landed (not crashed) Show run, pick a carry frame instead of the most inverted one.
  - Choose a frame in the air, after the roll is done, with the car above the row's roofs and before the brake.
  - For example: the first frame with up · world-up ≥ 0.9 and the car's z inside the row's span, at a height of 6–18 m.
  - Read the row's span from the course data (`SHOW.rowNear` and `SHOW.rowFar`, `src/sim/courses.js:177`), never from a
    hard-coded number. On the reference, at 11.75 s (air + 1.6 s) the car is 15.4 m up with up · world-up 0.99
    (`docs/critique/2026-12-03-0930/carlum/carlum.out.txt`, `carry`), so such a frame exists.
- Fall back to today's rule when the run has no such frame (a short flight, or a car that never rolled back).
- In `src/main.js` `cardShot`, keep the row in the picture under the car, as the Lineup does with `CARD_ROW`
  (`aimCard`'s `below`).
- The Wall, the Lineup and every wreck keep today's rule. No sim or scorer change.

## Acceptance criteria
- [ ] **The Show's card at 390×844 and 1280×720.** Fly the reference to the sheet and tap Share at 1 s and at 10 s
      (`docs/critique/2026-12-02-0400/card.mjs.txt`). For the card's frame:
  - up · world-up is ≥ 0.9
  - the car is 6–18 m up
  - the car's box is inside the card's window, at 0.15–0.60 of its height
  - at least 3 of the parked row's bodies project inside the window, below the car
  - the 1 s and 10 s cards use the same frame
- [ ] **The car reads white on the card.** Using the 0441 two-shot measure (`carLuma`, `scripts/look-measure.mjs`) on
      the card's frame, the car's lit-white share is ≥ 0.15.
- [ ] **No change elsewhere.** The Wall's and the Lineup's card frames, and a wreck's impact frame, are the same
      frame index as on main, with unit tests in `tests/unit/card-moment.test.js`.
- [ ] **Unit test.** A Show frame sequence that is upright over the row picks the carry frame. A Show flight that never
      reaches the row falls back to the most inverted frame.
- [ ] **No sim change.** `ref-hash` is bit-identical (show `6b2cb98b`, wall `f1b9fab`, lineup `4fc4af6b`).
- [ ] **Shots in the PR:** the Show's and the Wall's phone cards, side by side, before and after.

## Test plan
- `tests/unit/card-moment.test.js`: add the Show carry case, the fallback case, and pins for the Wall, Lineup and wreck
  frames.
- Extend the e2e that projects the car through `S.cardShot.camera` (0383) to assert the Show card's up · world-up is
  ≥ 0.9 and its height is 6–18 m.

## Out of scope
- The card's words. "Over the row" becomes true once the picture shows it.
- How the carry is lit (0441, shipped).
- A wreck's card (0383's impact rule).
