---
id: 0475
title: On a phone the title's Jump stays where it was first drawn when the game boots
status: shipped
priority: P1
size: S
lens: player-feel
created: 2026-12-14
pr: 691
by: critic
---

## Why
The title is where half of all human visitors leave: `/obs/digest` → `players`, 11-30 to 12-14, 5 `title-left` of 10
humans. The one human on 12-13 was a returning visitor who left after 3–10 s (`dwell-mid`). That is the window in
which the title moves under the thumb.

The page paints `index.html`'s full title at about 1.2 s, and the JS title takes over at 4.7–5.8 s on cellular. Because
`.title` is `position: fixed` and anchored at the bottom (`src/styles.css:104`), every row the boot adds or removes
moves the whole panel. Measured on production (`docs/critique/2026-12-14-1535/shift.txt`; 390×844 touch, 1.6 Mbps,
150 ms RTT, `layout-shift` entries from a `PerformanceObserver`):

- **Returning visitor.** The Daily card mounts in `[data-title-extra]`, and Jump jumps **138 px up**, from y 476–532 to
  338–394, at 4.7 s. The layout shift is **0.319**, worse than 0.25, the "poor" threshold of Google's Core Web Vitals
  (web.dev/articles/cls). At the point where Jump was drawn (195, 520) there is now "More ways to play".
- **First visit.** The newcomer build drops `.cta-row` and `.cta-set` (`src/main.js:759`), and Jump drops **75 px**,
  from 492–548 to 567–623, at 5.8 s. The shift is 0.109, over the 0.1 "good" line. At (195, 520) there is now "The Wall".
- **On Wi-Fi** the same jumps land at 1.6–2.2 s (`shift-wifi.txt`).
- Screenshots: `title/return-cell-03s.jpg` against `title/return-cell-07s.jpg`, and `title/new-cell-03s.jpg` against
  `title/new-cell-05s.jpg`.

A thumb that reaches for Jump while the page is still settling either loses the tap or hits another button. A
newcomer's first touch of the game picks the wrong event.

## What
Make the static title in `index.html` the title the boot will show for this visitor, or reserve its space, so the
boot never moves a row that is already drawn:
- Decide in the inline `<head>` script, from the same `localStorage` keys `src/main.js` reads, whether this is a
  newcomer, and set a class on `<html>` before first paint. The newcomer's hidden rows are then hidden by CSS from the
  first frame.
- Give `[data-title-extra]` its height before the Daily is known, or mount the Daily card where adding it can't move
  Jump. For example, the panel's growth goes downward, or the card's slot is reserved for a returning visitor.

The change touches `index.html`, `src/styles.css`, and possibly `src/comeback.js` and `src/main.js`. It is layout
only, so no sim or score change, and the vectors stay the same.

## Acceptance criteria
- [ ] Production-like build, 390×844 touch, 1.6 Mbps and 150 ms RTT, sampled every 100 ms from navigation to 10 s
      (`docs/critique/2026-12-14-1535/shift.mjs.txt`):
  - [ ] Jump's top never moves more than 4 px after it is first drawn, for both `coldgas_howto='new'` and a
        returning visitor.
  - [ ] The sum of `layout-shift` values is ≤ 0.05 for both visitors. It is 0.109 and 0.319 today.
- [ ] The same at 1280×720 keyboard: Jump never moves more than 4 px.
- [ ] The Daily card, the newcomer's single-row title and the returning visitor's full title look as they do today
      once booted. Show it with before and after screenshots at 7 s in the PR.
- [ ] An e2e check loads the title under network throttling and asserts the Jump box at first paint equals its box
      after `S.mode === 'title'`, within 4 px.

## Test plan
A new e2e spec, as above, runs both visitor kinds. The title audit and `npm run audit` stay green.

## Out of scope
What fills the black upper half before the 3D frame (0474), the panel's edge (0473), and a tap made before the boot
(0476).
