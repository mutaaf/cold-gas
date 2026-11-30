---
id: 0380
title: The sheet's eyebrow never restates the verdict, whoever wrote it
status: ready
priority: P1
size: S
lens: player-feel
created: 2026-11-30
pr:
by: critic
---

## Why
The results sheet opens with two lines: the eyebrow (`[data-r-headline]`) and the verdict under it (`[data-r-verdict]`).
On production `2b340e7` (`index-DfpEh0us.js`), most clean sheets print the result twice.

- **On the page:** a first-visit phone (390×844 touch, `coldgas_howto='new'`) flew the Show reference. The sheet
  opened with **"THE SHOW PERFECT TEN"** over **"Perfect 10"**
  (`docs/critique/2026-11-30-1530/phone/show-02-sheet.png`).
- **Over the edge model:** each reference was flown in Node and POSTed to `/api/judge/stream` 3 times, then passed
  through `faithfulWords` as `src/main.js` does (`docs/critique/2026-11-30-1530/headline-guard.out.txt`).
  - **The Show and the Wall:** 3 of 6 headlines restate the verdict and add nothing else: "PERFECT TEN FOR THE SHOW",
    "THE WALL PERFECT TEN", "PERFECT TEN ON THE WALL". No guard touches them, because they're true.
  - **The Lineup:** 3 of 3 named the Show and were swapped to the game's own line, which is "Stuck it" over
    "Stuck it". 0379 covers that line.
- So, with 0379 shipped and nothing else changed, about half of Show and Wall sheets would still say the verdict twice.

**The bar:** a broadcast lower third never prints the result twice. The real reveal captioned the stunt, then the
result. The game already writes that caption: `stuntName(card)` ("The Show · over the row · on the mark"). The share
card leads with it, and so does the landing beat.

**Number it moves:** none directly, since there have been 0 human runs since 11-23. It's the first line of every sheet
a returning player reads (focus 1, the score right after landing).

## What
- In `src/check-words.js` (or where `src/main.js` applies `faithfulWords`): a headline that, once case, punctuation,
  "10"/"ten", the card's own event name and filler words (the, on, in, for, a, at) are removed, is empty or equal to
  `card.verdict` doesn't stand as the eyebrow. Show `stuntName(card)` there instead. This follows 0379's local line, so
  build 0379 first or in the same PR.
- **Invariant 5½:** the model's text stays one tap away. Use the receipt's existing "replaced with the game's own line"
  path, with a reason such as "it only repeated the verdict". Or keep the model's line on the receipt and only change
  what the eyebrow shows. The builder picks one and says which in the PR.
- No change to the brief (`src/worker/`, frozen), the sim or the scorer.

## Acceptance criteria
- [ ] **Unit test:** on the three reference cards, each of these headlines leaves an eyebrow that contains the event's
      name and isn't the verdict:
      - "PERFECT TEN FOR THE SHOW", "THE SHOW PERFECT TEN", "Perfect 10!" (Show).
      - "THE WALL PERFECT TEN", "PERFECT TEN ON THE WALL" (Wall).
      - "Stuck it on The Lineup" (Lineup).
- [ ] **Unit test:** these are kept unchanged on their cards:
      - "A FLAWLESS SHOW", "A FLAWLESS VERTICAL ASCENT", "A Flawless Display of Control" (today's other model lines).
      - "Perfect Landing On The Lineup".
- [ ] **On the page at 390×844 touch and 1280×720 keys,** with the judge stream stubbed to "THE SHOW PERFECT TEN" on
      the Show: the eyebrow and the verdict differ, and the receipt or the call shows the model's line. Screenshots go
      in the PR.
- [ ] **No sim or scorer change:** `ref-hash` is bit-identical (show `6b2cb98b`, wall `f1b9fab`, lineup `4fc4af6b`),
      `npm test` is green, and naive 32/32 and 54/54.

## Test plan
Extend the check-words / panel unit tests with the headline table above. The page check reuses 0376's stubbed-stream
probe (`docs/critique/2026-11-29-build-0376/`).

## Out of scope
- The brief and the model's wording (0195, the operator's).
- When the model is called at all (0235, proposed).
- The judges' three remarks.
