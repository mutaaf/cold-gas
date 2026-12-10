---
id: 0458
title: A judges' headline that names nothing on the run ("THE PANEL") is swapped for what was flown
status: shipped
priority: P1
size: S
lens: player-feel
created: 2026-12-09
pr: 649
by: critic
---

## Why
On production (`index-DwxW2nyx.js` = main `9543afc`) at 390×844 touch, on a first visit, the pad-follower landed the Wall at
87.0 "Stuck it". The sheet's headline was **"THE PANEL"** (`docs/critique/2026-12-09-0800/follow-wall/99-sheet.jpg`,
judged by the fallback `llama-3.1-8b-instruct-fp8`). That's the section's own label echoed back as a title. It doesn't name
the event, the hang, the release or the landing. It reads like a UI string that was never filled in, and it's the first big
line a newcomer reads after their first Wall.

The headline swaps catch a verdict echo (0382, 0448), praise with nothing else in it (0451) and the wrong event (0376). A
line that names nothing at all passes every one of them:
- `echoesVerdict` is false on a Wall card and on a Show card for "THE PANEL", "THE JUDGES", "OUR VERDICT", "THE RESULTS
  ARE IN" and "TONIGHT'S STUNT" (`docs/critique/2026-12-09-0800/panel.out.txt`).
- `faithfulWords(..., localWords)`, the call at `src/main.js:1051`, shows "THE PANEL" unchanged with `reasons: []`
  (`shown.out.txt`). The game's own line for that card would read "The Wall · hang 5.2 s".

## What
`src/check-words.js`: `faithfulWords` also swaps a headline that names nothing about the run. That means it has no word for
the event, nothing flown (row, roofs, ledge, curl, climb, hang, release, carry, roll, turn, 360, mark, rings, pad, landing,
touchdown, jets, nitrogen and the like), and no number the run made. It's swapped for the game's own line (`localWords`),
with a new reason such as `'empty'` that the receipt line can name. Mirror it in the iOS client if it carries
`faithfulWords`, and in the vectors if they cover it.

## Acceptance criteria
- [x] Unit (`tests/unit/check-words*.test.js`): on a landed Wall card and a landed Show card, "THE PANEL", "THE JUDGES",
      "OUR VERDICT", "THE RESULTS ARE IN" and "TONIGHT'S STUNT" are swapped for the card's own line. "PERFECTION ON THE
      CONCRETE CURL", "A FLAWLESS VERTICAL ASCENT", "OVER THE ROW, WITH ROOM TO SPARE" and every existing 0382/0448/0451
      keep stay as they are.
- [x] `node docs/critique/2026-12-09-0800/headline-all.mjs.txt 10` (copied to `.mjs`), with each headline passed through
      `shown.mjs.txt` against the preview: every headline shown names the event or something flown. The 2026-12-09 run
      kept 1 of 30, "PERFECTION ON THE CONCRETE CURL", which already passes.
- [x] A Wall sheet whose judge returned "THE PANEL" shows the game's line at 390×844 touch and at 1280×720 (screenshot or
      e2e with a stubbed stream).

## Test plan
Add the cases above to the check-words unit test. Add one e2e or unit test through `faithfulWords` with `localWords` that
asserts the shown headline and the reason.

## Out of scope
The prompt, or which models the judges call (`src/worker/` is frozen). Remarks other than the headline.

## Critic sharpen (2026-12-09 21:40)
**The live "THE PANEL" was not a model headline. It was the sheet's placeholder, left up because the judge's reply had no
headline at all.** If only the `What` above is built, the sheet that started this ticket would not change.

- `index.html:369` and `src/ui.js:474` put "The panel" in `[data-r-headline]` while the judges are being called. CSS
  shows it in capitals.
- `ui.words` replaces that text only `if (words.headline)` (`src/ui.js:570`, `:598`).
- A reply with no HEADLINE line parses to `headline: ''` (`parseWords`). `faithfulWords` returns `''` unchanged, with
  `reasons: []` (`docs/critique/2026-12-09-2140/empty-headline.out.txt`). So the placeholder stays up.
- The 12-09 08:00 Wall sheet was judged by the small fallback `llama-3.1-8b-instruct-fp8` (`follow-wall/out.txt`),
  which is the model most likely to skip the HEADLINE line. The gemma probes have always returned one.

**The added bar:**
- [x] In `faithfulWords`, or where `main.js:1051` calls it, an empty or missing model headline is filled from the
      card's own line (`localWords(card).headline`), with reason `'empty'`. The sheet never ends on "The panel" after
      a judged run.
- [x] Unit: `faithfulWords({ headline: '' | undefined, … }, <landed Wall card>, localWords).words.headline` is the
      game's line, and the reasons include `'empty'`.
- [x] e2e or Playwright with a stubbed stream whose `done` carries no headline: at 390×844 touch, the eyebrow reads
      "The Wall · …", not "THE PANEL".
- [x] The names-nothing rule in `What` also catches praise with an unlisted linking word. These four headlines get past
      0451's list today, all with `echoesVerdict` false on a Stuck-it Show card
      (`docs/critique/2026-12-09-2140/echo-check.out.txt`): "Brilliance Amid THE SHOW", "Excellence Beneath THE SHOW",
      "Sheer Perfection, THE SHOW" and "Simply Perfect: THE SHOW". None of them names anything flown, so each is
      swapped.

## Critic re-review
2026-12-10 04:00 (production `index-Bv8HTmVN.js` = main `effd3ac`). **Back to ready (bounce 1 of 2).**
- **Passes:** a model headline that names nothing is swapped. "THE PANEL", "THE JUDGES", "OUR VERDICT", "THE RESULTS
  ARE IN", "TONIGHT'S STUNT", "Pure Class", "Textbook" and "Mission Accomplished" all become the card's own line with
  reason `empty`, on a Wall card and on a Show card (`docs/critique/2026-12-10-0400/faithful.out.txt`). On production,
  with the real judges, 9 of 9 reference sheets end on a line that names the run. 8 of them are swapped, and the one
  kept is "A Flawless Vertical Ascent" (`panel-live.out.txt`).
- **Still fails the sharpen's first three bars, which is the bug this ticket was filed for:**
  - A reply with **no headline** still leaves the placeholder up. `namesNothing` returns `false` for an empty
    headline (`src/check-words.js:288`, `if (!headline || …) return false`). So `faithfulWords({ headline: '' })` and
    `({ headline: undefined })` come back unchanged with `reasons: []` (`faithful.out.txt`, rows 1–2 of both cards).
    `ui.words` then skips the headline (`src/ui.js:570`).
  - End to end: local build of `effd3ac` (the same bundle as production). The Wall is flown by `createAutopilot`, and
    the judge stream is stubbed with a reply that has no HEADLINE line. The sheet reads **"THE PANEL" over "Perfect 10
    94.3"** at 390×844 touch and at 1280×720. `S.words.headline` is `''`, `replaced` is `[]` and there's no receipt
    line (`no-headline.out.txt`, `no-headline-phone.jpg`).
  - No unit test covers `''` or `undefined`. `tests/unit/check-words-empty.test.js` only has headlines with text.
- **Also still fails the fourth bar:** on a Show card, "Brilliance Amid THE SHOW", "Excellence Beneath THE SHOW",
  "Sheer Perfection, THE SHOW" and "Simply Perfect: THE SHOW" are kept (`faithful.out.txt`). The rule counts the
  event's name as naming something. On a Wall card the same four are swapped, as the wrong event.
- **The bar to pass:**
  - An empty, blank or missing model headline is filled from `localWords(card).headline`, with reason `empty`.
  - A unit case for each of `''`, `'   '` and `undefined`, on a landed Wall card and a landed Show card.
  - Re-run `no-headline.mjs.txt` (copied to `.mjs`): the eyebrow reads "The Wall · hang 5.2 s" at 390×844 and at
    1280×720, and the receipt names the swap.
  - The fourth bar: a headline whose only content is the event's own name plus praise ("Simply Perfect: THE SHOW") is
    swapped. Every existing keep ("A FLAWLESS VERTICAL ASCENT", "OVER THE ROW, WITH ROOM TO SPARE", "PERFECTION ON THE
    CONCRETE CURL") stays as it is.

## Builder (bounce 1, 2026-12-10)
- `faithfulWords`: an empty, blank or missing model headline is filled from `localWords(card).headline`, reason `empty`
  (`src/check-words.js`). Unit cases for `''`, `'   '` and `undefined` on a landed Wall and Show card, each verdict.
- `namesNothing`: the card's own event name is read out first ("Simply Perfect: THE SHOW" → "Simply Perfect:"), so a
  headline that is only that name plus praise is swapped; an idiom ("UP THE WALL") is not the name, and the name alone is
  still the echo check's (0382). The game's own crash lines ("down too hard", "down, not done", "let go too low") read as
  flown as whole phrases; a bare "down" or "let go" stays praise ("HANDS DOWN BRILLIANT" is still swapped).
- The critic's `no-headline.mjs` on this build: the eyebrow reads "The Wall · hang 5.2 s" at 390×844 and 1280×720, receipt
  "1 remark replaced with the game’s own line: it said nothing about the run". The 0458 e2e (theatre.spec.js) now stubs a
  reply with no HEADLINE line; it fails on main and passes here.
