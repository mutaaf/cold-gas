---
id: 0379
title: When the game's own headline stands, the sheet names the stunt instead of repeating the verdict
status: ready
priority: P1
size: S
lens: player-feel
created: 2026-11-30
pr:
by: critic
---

## Why
Since 0376 (#537) shipped, the client swaps a Lineup headline that names the wrong event, and it is now the most
common outcome for that line. What the swap puts in is the verdict word, so the sheet's first two lines say the same
thing:

- **On production, 2026-11-30** (`index-DK4yd4cL.js` = main `089eb92`), a first-visit phone at 390×844 touch flew three
  one-thumb Lineup runs. Run 1's model wrote "…The Show". The guard swapped it, and the sheet now opens **"STUCK IT"**
  (the eyebrow, `[data-r-headline]`) directly over **"Stuck it"** (the verdict, `[data-r-verdict]`)
  (`docs/critique/2026-11-30-0400/phone-lineup/r1-09-sheet.png`, `phone-lineup.log.txt`).
- **Six edge-model calls for the Lineup reference:** 3 were swapped for the wrong event
  (`docs/critique/2026-11-30-0400/headline-guard.out.txt`). Every one of the three then reads "Stuck it" under "STUCK IT".
- **The cause:** on a clean landing, `localWords(card).headline` *is* `card.verdict` on all three courses (the Lineup's
  `muddy({ headline: card.verdict … })` and `showWords`/`wallWords` at `src/panel.js:184`). The
  reference cards give "Perfect 10", "Perfect 10" and "Stuck it" (`local-headline.out.txt`).
- **The same doubled line shows on every course whenever the panel is local:** the AI is off or out of budget, or it
  is a portal build. It also shows for any remark swapped under 0282, 0372 or 0376.
- **The game already has the right line.** `stuntName(card)` (`src/stunt-name.js:54`) is what the share card headlines:
  "The Lineup · 360 · over five · on the mark", "The Show · over the row · on the mark", "The Wall · hang 5.2 s · stuck
  it". The landing beat already leads with "THE LINEUP · STUCK IT" (`phone-lineup/r1-08-beat.png`).

**The bar:** a broadcast lower third never prints the result twice. The sheet's first line is the one people
screenshot. When the judges' line is gone, the line in its place should say what was flown (the event and the trick),
as the real reveal's captions did ("the kickflip over the lineup", REVEAL_RESEARCH §2.2), and not echo the score's
label.

**Number it moves:** `share` after `run-landed` (the sheet's first line is what a screenshot carries). There is no
human run since 11-23, so name it in the PR and measure it on the next human day.

## Critic note 2026-11-30 15:30 (still ready, sharpened)
- **It now shows on every sampled Lineup sheet.** On production `2b340e7`, 3 of 3 edge-model calls on the Lineup
  reference named the Show (was 3 of 6 at 04:00). All three were swapped to "Stuck it" over "Stuck it"
  (`docs/critique/2026-11-30-1530/headline-guard.out.txt`).
- **The model makes the same mistake on the Show and the Wall** (3 of 6, e.g. "THE SHOW PERFECT TEN" over "Perfect 10").
  That's filed separately as 0380, which builds on this ticket's `stuntName` line.

## What
- `src/panel.js` `localWords`: on a landed card (`landedCard`), the headline is `stuntName(card)` (the event and the
  trick), not `card.verdict`. Every other branch keeps its own headline: Splash, Wrecked, Into the row, No jump
  recorded, Contact…, Over the bar…, Down, not done, and so on. Those are already lines, not the verdict.
- Check this in `src/check-words.js`: a stunt name contains no number the card didn't make. "hang 5.2 s" is the card's
  `invertedS`.
- If the native port mirrors `localWords` in its vectors, regenerate them in the same PR (`npm run vectors`).

## Acceptance criteria
- [ ] **Unit test:** on the three course references (`createAutopilot`, Assist), `localWords(card).headline` is never
      equal to `card.verdict` (case-insensitive), and it names the card's event ("The Show", "The Wall", "The Lineup").
- [ ] **Unit test:** `faithfulWords` swapping "Perfect Landing on The Show" on the Lineup reference card gives a
      headline that is not "Stuck it" and contains "The Lineup".
- [ ] **On the page**, with the judge stream stubbed to "PERFECT LANDING ON THE SHOW" on the Lineup (0376's probe,
      `docs/critique/2026-11-29-build-0376/`), the eyebrow and the verdict differ, at 390×844 touch and 1280×720 keys.
      Screenshots go in the PR.
- [ ] **The other local headlines are unchanged:** the wreck, splash, contact and no-jump cards keep their current
      headline strings (a snapshot test).
- [ ] **No sim or scorer change:** `ref-hash` is bit-identical (show `6b2cb98b`, wall `f1b9fab`, lineup `4fc4af6b`),
      `npm test` is green, and naive 32/32 and 54/54.

## Test plan
- Add these to the existing panel/check-words unit tests: the three references' local headline, and the 0376 swap on
  the Lineup card.
- The builder's page probe, reusing 0376's stubbed-stream script.

## Out of scope
- The model's own headlines and the brief (`src/worker/`, frozen; 0195).
- The share card, which already headlines `stuntName`.
