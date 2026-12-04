---
id: 0442
title: A run that hangs at the ledge and never lets go is told what it did, once
status: shipped
priority: P1
size: S
lens: player-feel
created: 2026-12-03
pr: 583
by: critic
---

## Why
The simplest thing a first-time phone player can do is hold the pad and keep holding. On production (main `b98f55a`,
`index-BVVB9uvf.js`) that thumb climbs the Show's wall to the ledge in 11 s. It then hangs under it for 20 s with
"TAP TO LET GO" on screen, and the run ends there (`docs/critique/2026-12-03-0345/play/play.out.txt`; probe
`play.mjs.txt`, real time, CDP touch, first visit).

The sheet it gets is wrong twice:

- **It prints the result twice.** The eyebrow reads **"STALLED ON THE WALL"** over the verdict **"Stalled on the wall"**
  (`play/90-sheet.png`, `stall/stall.out.txt`). 0382 was titled "never restates the verdict, whoever wrote it", but its
  fix swaps only the model's headline for the game's own (`localWords(card).headline`). When the run never left the
  wall, the game's own line *is* the verdict: `src/panel.js:181` returns `headline: 'Stalled on the wall'` or
  `'No climb'`, and `tests/unit/local-headline.test.js:80-85` pins the same echo for four verdicts:
  - "Stalled on the wall"
  - "No climb"
  - "Came down on the deck"
  - "Short of the row"
- **The judges blame the wrong thing.** The stall's facts are `progressPct 95`, `entryKmh 20`, `height 26.6` and
  `jumped false` (`stall/stall.out.txt`). That's a car that climbed the whole curl and sat at the ledge. The game's own
  words for it (`src/panel.js:181`, whenever `!f.jumped`) are:
  - "95% of the curl at 20 km/h entry. The fan holds you; the motors have to lift you." (They did.)
  - "Commit to the climb. Hold GO all the way to the ledge." (The player did exactly that.)
  - "Hesitation reads from the grandstand."
  
  Only the NEXT RUN line ("Tap on the ledge") names what actually went wrong.

**The bar:** a broadcast lower third captions the event, then gives the result, and the crew's call names the actual
mistake. The real car hung under the ledge for about 10 s on run 1 and released on cue (REVEAL_RESEARCH §2.1.4,
"Hang time"). A hang that never releases is a run that never let go, not a climb that hesitated.

**Number it moves:** `retry` after `wreck-climb` and stalls, the first-run loop (focus 1). A newcomer who holds is told
the one thing to change. The funnel has 1 `wreck-climb` in 14 days and 0 human runs since 11-23
(`funnel-digest.json`), so this is a first-run fix, not a measured leak.

## What
- **`src/panel.js` `wallWords`, `!f.jumped`:** split on how far the climb got.
  - At the ledge (`progressPct` ≥ 90, or whatever the sim already uses for "on the ledge"): the line names the hang. For
    example, the engineer gives the hang's length and the height, the coordinator says "Tap at the ledge to let go", and
    the designer talks about the hang.
  - Below it: today's "Commit to the climb" words stay. They're true there.
- **The eyebrow never equals the verdict** on any local headline. When the run's own line would only repeat the
  verdict, the eyebrow is the event plus what happened, in the same form as `ownHeadline` ("The Show · stalled at the
  ledge", "The Wall · no climb", "The Show · short of the row").
  - Update the four echo rows in `tests/unit/local-headline.test.js:80-85` to the new lines. That's a spec change, not a
    weakened test: the new rows assert the eyebrow differs from the verdict.
- No sim, scorer or `src/worker/` change.

## Acceptance criteria
- [ ] **Unit:** for every `localWords` branch, on all three courses' bent reference cards
      (`local-headline.test.js`), the normalised eyebrow is not equal to the normalised verdict and contains the event
      name. Use 0382's normalisation (case, punctuation, filler, 10/ten).
- [ ] **Unit:** a Show stall card with `progressPct: 95` gets local words that name the ledge or the hang. None of the
      three words contains "Commit to the climb", "Hold GO all the way" or "Hesitation". A card with `progressPct: 40`
      keeps today's climb words.
- [ ] **`check-words` passes the new lines.** Every number they print comes from the card's facts.
- [ ] **Page, 390×844 touch, first visit:** a thumb held from GO and never lifted, as in
      `docs/critique/2026-12-03-0345/stall.mjs.txt`. The sheet's `[data-r-headline]` and `[data-r-verdict]` differ, and
      What happened names the ledge. Same check at 1280×720 with ↑ held. Screenshots go in the PR.
- [ ] **No sim or scorer change:** `ref-hash` is bit-identical (show `6b2cb98b`, wall `f1b9fab`, lineup `4fc4af6b`),
      `npm test` is green, and naive 32/32 and 54/54. If the native port mirrors `localWords`, run `npm run vectors`.

## Test plan
- Extend `tests/unit/local-headline.test.js`: the eyebrow-is-not-the-verdict sweep, plus the 95 % and 40 % stall cards.
- Optionally, an e2e page check in `results-header.spec.js`, with the stall card injected the way that spec already does.

## Out of scope
- How long the hang lasts before the run ends, and whether a held thumb should let go by itself.
- The model's words (0195 and 0235 are the operator's).
