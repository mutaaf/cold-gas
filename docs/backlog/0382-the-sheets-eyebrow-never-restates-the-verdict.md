---
id: 0382
title: The sheet's eyebrow never restates the verdict, whoever wrote it
status: shipped
priority: P1
size: S
lens: player-feel
created: 2026-12-01
pr: 562
by: critic
---

## Why
The results sheet opens with two lines: the eyebrow (`[data-r-headline]`) and the verdict under it (`[data-r-verdict]`).
0379 fixed the game's own line. On the Lineup a swapped headline now reads "The Lineup · 360 · over five · on the mark"
over "Stuck it". But when the edge model writes the eyebrow, the Show and the Wall still print the result twice.

This was first filed as 0380 in #546 (critique 2026-11-30 15:30). That PR never merged, and #551 has since taken 0380
for another ticket. This ticket refiles it with production numbers from 2026-12-01 (main `e1b835f`,
`index-oUwvJZNE.js`).

- **On the page:** a first-visit phone (390×844 touch, `coldgas_howto='new'`, the real judge call) flew the Show
  reference. The sheet opened **"A PERFECT TEN PERFORMANCE"** over **"Perfect 10"**
  (`docs/critique/2026-12-01-0337/phone/show-07-sheet.png`). On 11-30 the same probe read "THE SHOW PERFECT TEN" over
  "Perfect 10".
- **Over the edge model:** each reference was flown in Node and POSTed to `/api/judge/stream` 3 times, then passed
  through `faithfulWords` as `src/main.js:1030` does (`docs/critique/2026-12-01-0337/headline-guard.out.txt`).
  - **5 of 6** Show and Wall headlines only restate the verdict, and no guard touches them:
    - "THE SHOW PERFECT TEN" (twice)
    - "THE SHOW PERFECT TEN VERDICT"
    - "PERFECT TEN ON THE WALL"
    - "A PERFECT TEN ON THE WALL"
  - On 11-30 this was 3 of 6.
- **So it's now the common case on the Show and the Wall.** The Show is the default course.

**The bar:** a broadcast lower third never prints the result twice. The real reveal captioned the stunt, then gave the
result. The game already writes that caption. Since 0379, `localWords(card).headline` (`ownHeadline`, `src/panel.js`)
is the event and the trick: "The Show · over the row · on the mark". The share card and the landing beat lead with the
same line.

**Number it moves:** none directly, since there have been 0 human runs since 11-23 (`funnel-digest.json`). It's the
first line of every sheet a returning player reads (focus 1, the score right after landing).

## What
- In `src/check-words.js` `faithfulWords` (it already swaps a wrong-event headline for the game's own line), add one
  more reason: **the headline adds nothing to the verdict.** Normalise the headline: drop case and punctuation, read
  "10" and "ten" as the same, and drop the card's own event name, filler words (the, a, on, in, for, at, of) and
  "performance", "verdict" and "landing". If what's left is empty, or the same as the normalised `card.verdict`, swap
  the headline for `localWords(card).headline`.
- **Invariant 5½:** the model's text stays one tap away. Use the receipt's existing path, with a reason such as "it only
  repeated the verdict". The call's Response already shows the model's line.
- No change to the brief (`src/worker/`, frozen), the sim or the scorer.

## Acceptance criteria
- [x] **Unit test:** on the three reference cards (`createAutopilot`, Assist), each of these headlines is swapped. The
      eyebrow that's left contains the event's name, and isn't the verdict (case-insensitive).
      - Show: "THE SHOW PERFECT TEN", "THE SHOW PERFECT TEN VERDICT", "A PERFECT TEN PERFORMANCE", "PERFECT TEN FOR THE
        SHOW", "Perfect 10!".
      - Wall: "THE WALL PERFECT TEN", "PERFECT TEN ON THE WALL", "A PERFECT TEN ON THE WALL".
      - Lineup: "Stuck it on The Lineup", "THE LINEUP STUCK IT".
- [x] **Unit test:** these are kept unchanged on their cards. They're today's model lines that say something:
      - "A FLAWLESS VERTICAL ASCENT" (Wall).
      - "A Flawless Display of Control" (Show).
      - "Perfect Landing On The Lineup" (Lineup).
- [x] **Unit test:** the receipt (`replacedLine`) names the new reason.
- [x] **On the page at 390×844 touch and 1280×720 keys,** with the judge stream stubbed to "A PERFECT TEN PERFORMANCE"
      on the Show:
      - The eyebrow and the verdict differ.
      - The receipt says a remark was replaced.
      - Inspect the call still shows the model's line.
      - Screenshots go in the PR.
- [x] **No sim or scorer change:** `ref-hash` is bit-identical (show `6b2cb98b`, wall `f1b9fab`, lineup `4fc4af6b`),
      `npm test` is green, and naive 32/32 and 54/54. If the native port mirrors `faithfulWords`, regenerate the vectors
      in the same PR (`npm run vectors`).

## Test plan
- Extend `tests/unit/local-headline.test.js` (or the check-words tests) with the two headline tables above.
- The page check reuses 0376's stubbed-stream probe (`docs/critique/2026-11-29-build-0376/`).

## Out of scope
- The brief and the model's wording (0195, the operator's).
- When the model is called at all (0235, proposed).
- The judges' three remarks.
