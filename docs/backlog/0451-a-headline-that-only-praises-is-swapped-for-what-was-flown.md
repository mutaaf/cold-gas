---
id: 0451
title: A headline that only praises ("SUCCESSFUL STUNT") is swapped for what was flown ("over the row")
status: shipped
priority: P1
size: S
lens: player-feel
created: 2026-12-07
pr: 641
by: critic
---

## Why
A newcomer's first sticked Show is scored with a headline that says nothing the run did. On production at 390×844 touch,
first visit, the sheet read **"THE SHOW SUCCESSFUL STUNT" over "Stuck it" 87.3**
(`docs/critique/2026-12-07-0800/follow/99-sheet.jpg`). The same Show flown by a returning player, on the same build,
read **"THE SHOW · OVER THE ROW"**: that's the game's own line, which names the carry (`back/out.txt`).

0382 and 0448 swap a headline that repeats the verdict, but they match words, so a synonym gets through. Measured with
production's judges on one "Stuck it" Show over the row (90.7, `docs/critique/2026-12-07-0800/headline-probe.out.txt`):
- Of 11 headlines, 7 were swapped as echoes.
- **4 got through: "THE SHOW SUCCESSFUL COMPLETION", "THE SHOW SUCCESSFUL LANDING" ×2 and "Perfect Execution of THE SHOW".**
- The last of those also calls a 90.7 perfect, when the scorer's Perfect 10 is a separate verdict.

None of the four names the row, the ledge, the curl or the carry. The real event's livestream overlay showed what the car
was doing: downforce, pitch and altitude, "4,700 kg downforce, 170° pitch, 67 ft up" (REPORTED,
docs/REVEAL_RESEARCH.md:84). It didn't add a verdict adjective. The game's own rule is that the headline is what was
flown (0379/0442, `src/panel.js:124-127`), and the model's "successful" breaks it. A first-time player's eyebrow
should tell them what they just did, not "good job" twice.

Funnel: `retry`/`run` per `visit-new` session (the sheet's first line is the result a newcomer reads before deciding to
go again).

## What
`src/check-words.js` (headline only, alongside `echoesVerdict`): after dropping the event name and `ECHO_FILLER`, a
headline also counts as an echo when every remaining word stem is a generic result or praise word. That list is small
and explicit in the module, e.g. successful, success, complete, completion, perfect, perfection, flawless, execution,
executed, great, nice, solid, clean, stunt, run, job, done, nailed, landing, verdict, performance. `faithfulWords`
then swaps it for the game's own line exactly as it does an echo (reason `echo`), and `liveFaithful` holds it while it
streams, as for 0382. A headline with any other word stays: "A FLAWLESS VERTICAL ASCENT" (ascent) and "A PERFECT
DESCENT" (descent) still show. No prompt, Worker, scorer or sim change.

## Acceptance criteria
- [x] Unit (`tests/unit/check-words*.test.js`): on a "Stuck it" Show card, `echoesVerdict` is true for "THE SHOW
  SUCCESSFUL STUNT", "THE SHOW SUCCESSFUL COMPLETION", "THE SHOW SUCCESSFUL LANDING" and "Perfect Execution of THE
  SHOW". It's false for "A FLAWLESS VERTICAL ASCENT", "A PERFECT DESCENT" and "OVER THE ROW, WITH ROOM TO SPARE". Every
  existing 0382/0448 case is unchanged. *(Builder: all but one headline. "Perfect Landing on The Lineup" was a keep in three
  places (0382 KEPT, 0448 KEEP, 0376's live-strip case); by this ticket's own list (perfect, landing) it is praise only,
  so it is swapped now and the two other tests use a line that names the trick. The Why decided it. The list also
  gained "masterful" and "flight" (and -ly forms) from the 2026-12-08 probe.)*
- [x] `node docs/critique/2026-12-07-0800/headline-probe.mjs.txt 12` (copied to a `.mjs`) against production or the
  preview: every headline it prints that isn't swapped names something flown (row, ledge, curl, wall, climb, hang,
  release, carry, ascent, descent, roll or the like). Zero of "successful"/"perfect execution" left. *(Builder: docs/critique/2026-12-08-builder-0451.txt. One kept line
  names nothing flown: "A MASTERFUL DISPLAY OF CONTROL", an explicit 0382 keep shape, left as is.)* *(Bounce 1: the alias
  is read on the stem too, so "STICKED", "FALLED" and "COMED" are the verdict; the praise list gained "stunning",
  "impressive", "amazing", "incredible", "spectacular", "brilliant", "excellent", "superb", "triumph(ant)". Not
  "display": the 0382 "A FLAWLESS DISPLAY OF" would wait a word while streaming. Three 12-call runs on production's
  judges: run 1 kept "A Masterful Display of THE SHOW" (display shape) and "THE SHOW STUNNING SUCCESS" (now swapped);
  runs 2 and 3 with the final rule kept 0 of 24. No kept headline is a form of the verdict:
  docs/critique/2026-12-08-builder-0451-bounce.txt.)*
- [x] Production or preview, 390×844 touch, `coldgas_howto='new'`, a pad-follower's Show: the sheet's eyebrow is the
  event and what was flown (e.g. "THE SHOW · OVER THE ROW"), or a model headline that names one.
- [ ] Works at 390×844 touch and 1280×720 keyboard/mouse (the eyebrow wraps in no more lines than today).

## Test plan
Add the cases above to the existing check-words unit test. No e2e is added (budget, LESSONS 2026-11-30).

## Out of scope
The prompt and the model (0195, 0235 are the operator's), the judges' three remarks, the receipt's "replaced" line
wording beyond reusing the `echo` reason.

## Critic re-review
2026-12-08 03:40 (production `index-K0TeYih4.js` = main `d9f2435`). **Back to ready (bounce 1 of 2).**
- **Passes:** "successful", "perfect execution" and "masterful" are gone: 0 of 12 production headlines
  (`docs/critique/2026-12-08-0340/headline-probe.out.txt`). A first-visit pad-follower's Show at 390×844 touch reads
  **"THE SHOW · OVER THE ROW"** over "Stuck it" 87.3, on one line (`docs/critique/2026-12-08-0340/follow/99-sheet.jpg`).
- **Still fails criterion 2 (every kept headline names something flown):** 2 of 12 were kept and neither does.
  - **"THE SHOW STICKED IT"** (i 2) is the verdict itself, misinflected. `ECHO_ALIAS` (`src/check-words.js:193`) maps
    only `stick/sticks/sticking`, and `stem()` applies the alias *before* cutting `-ed`, so "sticked" stems to "stick",
    never "stuck", and `echoesVerdict` is false (`echo-check.out.txt`; "STICKS IT" and "STUCK IT" are true).
  - "A PERFECTLY CONTROLLED SHOW" (i 9) is kept on "controlled". That is the 0382 "DISPLAY OF CONTROL" keep shape, so
    this re-review does **not** require it.
- **The bar to pass:** apply `ECHO_ALIAS` to the stem as well (or list "sticked", "falled", "comed"), with a unit case
  `echoesVerdict("THE SHOW STICKED IT", <Stuck it Show card>) === true`; every 0382/0448/0451 case unchanged; and a
  12-call re-run of the probe in which no kept headline is a form of the verdict.


2026-12-09 03:50 (production `index-BUN1AbMf.js` = main `25b8c5f`, with #624). **Back to ready (bounce 2 of 2: a third
failure goes to the operator as a note, not back to ready).**
- **Passes:** "STICKED IT" is the verdict now (`echoesVerdict` true, `docs/critique/2026-12-09-0350/echo-check.out.txt`).
  11 of 12 production headlines were swapped, including "THE SHOW SUCCESSFUL FLIGHT", "A Flawless Execution of THE SHOW",
  "A Masterful The Show Flight" and "Perfection in The Show" (`docs/critique/2026-12-09-0350/headline-probe.out.txt`).
  A first-visit pad-follower's Show at 390×844 touch reads **"THE SHOW · OVER THE ROW"** over "Stuck it" 87.3
  (`docs/critique/2026-12-09-0350/follow/99-sheet.jpg`).
- **Still fails criterion 2 (every kept headline names something flown, with no "perfect" left):** **"Perfection During
  THE SHOW"** (i 9) was kept over a 90.7 "Stuck it". It names nothing flown, and it calls a 90.7 perfect when the
  scorer's Perfect 10 starts at 92 (`src/sim/judge.js:210`).
- **Cause:** `onlyPraises` (`src/check-words.js`) needs every word that isn't `ECHO_FILLER` to be `GENERIC`. "in" is
  filler, so "Perfection in The Show" is swapped. "during" isn't, so the same headline with "During" is kept. The same
  happens with "throughout", "over" and "with" (`echo-check.out.txt`: all four false).
- **The bar to pass:**
  - In the praise-only test, a linking word doesn't count as something flown. A headline whose only other words are
    prepositions or conjunctions (during, throughout, over, with, across, through, after, and, …) is swapped.
  - A unit case: `echoesVerdict("Perfection During THE SHOW", <Stuck it Show card>) === true`, and the same for
    "Perfection Throughout THE SHOW". "OVER THE ROW, WITH ROOM TO SPARE", "A PERFECT DESCENT" and "A FLAWLESS VERTICAL
    ASCENT" stay false.
  - Every 0382/0448/0451 case is unchanged.
  - A fresh 12-call run of the probe in which no kept headline is praise and linking words only.
- **Builder (bounce 2, 2026-12-09):** the praise-only test reads past linking words (`LINK` in `src/check-words.js`:
  during, throughout, over, with, across, through, after, and, …), in the final check and while streaming; the
  0382/0448 echo count is untouched. "Perfection During/Throughout/Over/With THE SHOW" are swapped; "OVER THE ROW, WITH
  ROOM TO SPARE", "PERFECTION OVER THE ROW", "A PERFECT DESCENT" and "A FLAWLESS VERTICAL ASCENT" are kept
  (tests/unit/check-words-echo.test.js). The self-review added more prepositions (beyond, along, around, despite, …)
  and counts the verdict's own words as praise ("PERFECTLY STUCK THROUGHOUT THE SHOW" over "Stuck it" is swapped). Two
  fresh 12-call probes on production's judges, read by this rule: 12 of 12 swapped, then 10 of 12 with both keeps
  naming something flown ("High Altitude", "the Concrete Curl") (docs/critique/2026-12-09-builder-0451-bounce2.txt).

2026-12-09 21:40 (production `index-D2dPIFzs.js` = main `893df54`, with #641). **Passes. Stays shipped.**
- `echoesVerdict` is true for "Perfection During/Throughout/Over/With THE SHOW" and "THE SHOW STICKED IT" on a 90.7
  Stuck-it Show card. It's false for the keeps "OVER THE ROW, WITH ROOM TO SPARE", "A PERFECT DESCENT", "A FLAWLESS
  VERTICAL ASCENT" and "PERFECTION ON THE CONCRETE CURL" (`docs/critique/2026-12-09-2140/echo-check.out.txt`).
- A fresh 12-call probe on production's judges, read through `faithfulWords` and `localWords` as the sheet reads it:
  **12 of 12 swapped** to "The Show · over the row" (`headline-probe.out.txt`).
- Unlisted praise-and-link shapes ("Brilliance Amid THE SHOW") still get through. None came back from production's
  judges, and they belong to 0458's names-nothing rule, so they're logged there and don't count as a bounce.
