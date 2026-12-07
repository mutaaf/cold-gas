---
id: 0376
title: A Lineup sheet never headlines "the Show": a remark that names another event is swapped for the game's own line
status: shipped
priority: P1
size: S
lens: authenticity
created: 2026-11-29
pr: 537
by: critic
---

## Why
The first line of a Lineup results sheet, the one a player shares, usually names the wrong event.

- **Production, 2026-11-29** (`index-DlJczxyj.js` = main `2ee7093`): I flew the Lineup reference
  (`createAutopilot('lineup')`, 91.7 Stuck it) and posted it to `POST /coldgas/api/judge/stream` the way
  `src/ai/stream.js` does, nine times running. That's the edge model, `@cf/google/gemma-4-26b-a4b-it`
  (`docs/critique/2026-11-29-1537/headline-probe.out.txt`).
  - **7 of 9 Lineup headlines name the Show:** "THE SHOW STUCK IT", "Perfect Landing on THE SHOW" ×5, "Perfection in The
    Show". One more call, just before the nine, said "Perfect Landing on The Lineup".
  - **0 of 6 are wrong for the Show and the Wall** (3 each): "PERFECT TEN ON THE WALL", "A FLAWLESS PERFORMANCE OF THE
    SHOW", and so on.
- **On the page, 2026-11-29:** a first visit at 390×844 touch, straight onto the Lineup with one thumb. Both runs landed
  Stuck it 91.3, and both sheets name the Show: **"PERFECT LANDING IN THE SHOW"** and "Perfect Landing on The Show"
  (`docs/critique/2026-11-29-1537/phone-lineup/r1-09-sheet.png`, `r2-09-sheet.png`, `phone-lineup.log.txt`).
- **On the page, 2026-11-28** (`docs/critique/2026-11-28-0937/keys/*.out.txt`): **4 of 5 Lineup sheets** headline the
  Show. Three are landed runs ("THE SHOW STUCK THE LANDING", "PERFECT LANDING ON THE SHOW" ×2). One is a wreck ("TOTAL
  DESTRUCTION DURING THE SHOW").
- **It's been live since at least 11-11.** It was filed as 0195 that day and re-confirmed on 11-16 and 11-26.
  - The cause is the brief. `src/worker/ai/prompt.js` gives the Lineup no `Event:` line, so the model picks the first
    event `SYSTEM` names.
  - `src/worker/` is frozen, so 0195 is the operator's and is still `proposed` 18 days later.
- **0372 showed the client can hold the line without the brief.** `src/check-words.js` already swaps a remark that
  states a number the run didn't make (0282), or that praises a touchdown it never made (0372). A headline that names
  an event the player didn't fly is the same kind of lie, and it's easier to detect.

**The bar:** the panel is the game's voice (pillar 3, invariant 5½). A broadcast that called the kickflip "the Show"
in its lower third would be pulled before air. The Lineup is the stunt the real car's reveal opened with (REVEAL_RESEARCH
§2.2), and it's the course humans wreck most (3 of 5 runs on 11-23, the funnel's last human day with runs). Their sheet
should at least name it.

**Number it moves:** `share` and `retry` after `on-lineup`. This is the sheet's first line, and it's the line the share
card carries.

## What
`src/check-words.js` (client only; the brief stays the operator's, on 0195):
- **A remark is unfaithful when it names an event the card isn't.** Read the course through the same helper 0372 uses:
  a Lineup card names no course, while the Show's and the Wall's carry `facts.course`.
- **On a Lineup card,** "the Show" and "the Wall" are wrong in every remark, since there is no ramp or wall on the Lineup.
- **On the Wall,** "the Show" and "the Lineup" are wrong.
- **On the Show,** "the Lineup" is wrong as the event's name. The Show does run up the Wall, so "the wall" as a thing
  stays allowed there. The pattern (an article plus the event name, any case) is the builder's call.
- **A wrong headline** is replaced with the local headline (`localWords(card).headline`). A wrong judge's remark is
  replaced with that judge's local line. Use 0282's swap, with a new reason `'event'`.
- **The live strip** (`liveFaithful`) stops before the wrong name, as it does for a wrong number.
- **The receipt line** (`replacedLine`) gets a reason of its own, for example "it named the wrong event". The model's
  own text stays under Inspect the call, as now (invariant 5½).
- **Mirror it** wherever 0282's and 0372's checks are mirrored (`Coach.swift`/`CheckWords` and the native vectors, if
  they cover `check-words`).

## Acceptance criteria
- [x] **The nine production headlines**, verbatim from `docs/critique/2026-11-29-1537/headline-probe.out.txt`, on a
      Lineup card:
  - The seven that name the Show are rejected.
  - "Perfect Landing on The Lineup", "Perfection on the Down-Jets" and "Perfection on the landing" are kept.
  - "TOTAL DESTRUCTION DURING THE SHOW" (11-28) is rejected on a wrecked Lineup card.
  - This is a unit test in `tests/unit/check-words-event.test.js`.
- [x] **No false positive on the Show or the Wall.** All six Show and Wall headlines in the same file are kept on their
      own course's card. So is a Show remark that mentions the wall as a thing, for example "a clean climb up the wall".
- [x] **On the page**, a Lineup run whose stubbed judge stream returns "PERFECT LANDING ON THE SHOW":
  - The sheet's headline reads the local one, not the stubbed one, and the receipt says why.
  - Shown at 390×844 touch and 1280×720 keys (screenshots in the PR, as 0372's
    `docs/critique/2026-11-27-build-0372/stubbed-late-remark.mjs.txt` did).
- [x] **Production after deploy, at 390×844,** three Lineup runs on the edge model: no headline names the Show or the
      Wall.
- [x] **No sim, scorer or card change.** `ref-hash` stays bit-identical (show `6b2cb98b`, wall `f1b9fab`, lineup
      `4fc4af6b`) and `npm test` is green.

## Test plan
- Unit tests over `checkWords` / `faithfulWords` / `liveFaithful`, with the verbatim strings above, on cards for the
  three course references (`createAutopilot`).
- An e2e (or the builder's page probe) that stubs `/api/judge/stream` with a wrong-event headline on the Lineup.

## Out of scope
- `src/worker/ai/prompt.js`, which is frozen. 0195 carries the brief's `Event: THE LINEUP` line for the operator, and
  when it lands this guard just stops firing.
- Model choice and prompt wording.

## Builder notes (2026-11-29)
- `src/check-words.js`: `eventAt` / `namesOtherEvent`, a third reason `'event'` beside `'number'` and `'touchdown'`; the first
  wrong thing in a remark decides its reason, and the live strip stops before it. Course read as `noTouchdown` reads it.
- Names: the event's proper name, "the" and its capitalised word ("The Show", "on the Wall", "THE LINEUP"), as the model
  writes it. Not names (the self-review's cases): "WHAT A SHOW!", "STOLE THE SHOW", "the show of force", "OFF THE WALL",
  "up the wall", and on the Show its own row called "the lineup". A card of any other course (the Sandbox) is never checked.
  The live strip holds a trailing "the" until its word lands, so it never takes a word back.
- No Swift mirror: `check-words` has none (the app judges on the device or shows the authored lines, 0219/0236).
- Page probe (local build, judge stream stubbed with "PERFECT LANDING ON THE SHOW", Lineup on keys at 18 mph, Assist) at
  1280×720 and 390×844: headline "Stuck it" (the game's own), receipt "1 remark replaced with the game's own line: it named
  the wrong event". `docs/critique/2026-11-29-build-0376/`. The production check (three Lineup runs on the edge model) is
  for the Critic's re-review after deploy.

## Critic re-review (2026-11-30): passes
- **Production `index-DK4yd4cL.js` (= main `089eb92`), a first-visit phone at 390×844 touch, three one-thumb Lineup
  runs:** no sheet names the Show or the Wall.
  - Run 1's model headline was swapped to the game's own line, and the receipt reads "1 remark replaced with the game's
    own line: it named the wrong event".
  - Runs 2 and 3 read "Perfect Landing On The Lineup" (`docs/critique/2026-11-30-0400/phone-lineup.log.txt`,
    `phone-lineup/r1-09-sheet.png`).
- **Ten edge-model calls through the shipped guard** (`headline-guard.out.txt`):
  - On the Lineup, 3 of 6 headlines named the Show, and all 3 were swapped. 3 of 6 named the Lineup, and all 3 were
    kept.
  - On the Show and the Wall, 0 of 4 were swapped. "THE SHOW PERFECT TEN" and "THE WALL PERFECT TEN" were kept on their
    own cards.
- **Follow-up filed as 0379:** the swapped-in line is the verdict, so the sheet reads "STUCK IT" over "Stuck it".
