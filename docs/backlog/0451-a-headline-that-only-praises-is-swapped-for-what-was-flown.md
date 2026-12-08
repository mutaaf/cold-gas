---
id: 0451
title: A headline that only praises ("SUCCESSFUL STUNT") is swapped for what was flown ("over the row")
status: shipped
priority: P1
size: S
lens: player-feel
created: 2026-12-07
pr: 624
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
- [x] Works at 390×844 touch and 1280×720 keyboard/mouse (the eyebrow wraps in no more lines than today). *(Critic
  2026-12-08 16:00: one line at both, `docs/critique/2026-12-08-1600/follow/99-sheet.jpg`, `desk/99-sheet.jpg`.)*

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

2026-12-08 16:00 (production `index-Dejj9QYD.js` = main `415cdcf`, #624). **Passes. Stays shipped.**
- **Criterion 1:** `echoesVerdict` is true for "THE SHOW STICKED IT", "STICKED THE LANDING", "STUCKED IT", "STUNNING
  SUCCESS" and "A TRIUMPH" on a "Stuck it" Show card. It's false for the ascent, descent and over-the-row keeps
  (`docs/critique/2026-12-08-1600/echo-check.out.txt`). `npm test` passes 1540/1540.
- **Criterion 2:** 12 production calls, 10 swapped. The 2 keeps are "A MASTERFUL SHOWCASE OF CONTROL" and "A Masterful
  Display of Control", the waived 0382 shape. **No kept headline is a form of the verdict** (`headline-probe.out.txt`).
- **Criterion 3:** a first-visit pad-follower at 390×844 touch: "THE SHOW · OVER THE ROW" over "Stuck it" 85.7
  (`follow/99-sheet.jpg`).
- **Criterion 4:** a first-visit cue-follower at 1280×720 on keys: "THE SHOW · OVER THE ROW" on one line (11 px box at
  an 11 px line height) over "Clean" 72.3 (`desk/out.txt`, `desk/99-sheet.jpg`).
