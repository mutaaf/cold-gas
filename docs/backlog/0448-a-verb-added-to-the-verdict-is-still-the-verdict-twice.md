---
id: 0448
title: A model eyebrow that only adds a verb or a stem to the verdict is still the verdict twice
status: shipped
priority: P1
size: S
lens: player-feel
created: 2026-12-05
pr: 601
by: critic
---

## Why
0382 promised that the sheet's eyebrow never restates the verdict. Its check (`echoesVerdict`, `src/check-words.js:186`)
removes the event name and filler words, then calls the line an echo only when nothing is left or exactly the verdict
is left. So any eyebrow that adds a single verb, or uses another form of the verdict's word, still prints the result
twice. On production (`index-BhbeO9PT.js` = main `58ff6be`):

- **Every real-time first-visit Show landing since 0382 shipped** read **"THE SHOW STUCK THE LANDING"** over
  **"Stuck it"**: 3 runs out of 3 (`docs/critique/2026-12-03-2140/follow/out.txt`,
  `2026-12-04-0400/idle-show/out.txt`, `2026-12-05-2130/follow/out.txt`). This is the sheet a newcomer who follows
  the pad gets, and "Stuck it" (≈ 87) is the most common landing for that player.
- **A returning player's Perfect 10** read **"THE SHOW DELIVERS PERFECT TEN"** over **"Perfect 10"**
  (`2026-12-05-2130/back/show-after-home.jpg`).
- **The stall** read **"THE SHOW STALLS ON WALL"** over **"Stalled on the wall"** (`2026-12-05-2130/stall/stall.out.txt`).
- **`echoesVerdict` keeps all of them**, along with "THE SHOW PERFECTION" and "THE SHOW STALL FAILURE"
  (`2026-12-05-2130/echo-check.out.txt`, 5 of 5 `swapped: false`).
- **Only the bare echoes get caught.** On the reference card the model writes those 7 times in 8 calls, and 0382 swaps
  all 7 (`headline-probe.out.txt`). So it catches what the reference provokes and misses what players actually get.

LESSONS 2026-11-30 already says it: a line that must not repeat the verdict is tested with "does not contain", not
"is not equal".

**The bar:** a broadcast lower third captions the event and the moment ("The Show · over the row", "The Show · hung at
the ledge"), and the result sits under it once. 0442's own local lines do exactly that live
(`stall/stall.out.txt`, phone-local: "THE SHOW · HUNG AT THE LEDGE").

**Number it should move:** `retry` and `share` after a first landing (focus 1). The sheet right after landing is the
screen the focus names first. There was 1 human session on 12-04 (`funnel-digest.json`), so this fixes what that
player reads; it isn't a measured leak.

## What
- **`src/check-words.js` `echoesVerdict`:** call it an echo when the headline holds the verdict, not only when it
  equals it.
  - Compare word stems: lower-case, strip a trailing `-s`, `-ed`, `-ing` or `-ion`, and add `it` to the filler on the
    verdict's side.
  - It's an echo when every verdict stem appears in the headline's stems, and at most one other word is left that isn't
    the event, filler or a result label ("delivers", "failure", "stuck the landing"). "Perfection" stems to
    "perfect", the verdict's "Perfect 10" stems to "perfect ten", so "perfection" alone is an echo too.
  - Keep `mayEcho` consistent, so a streaming headline is held while it could still become one.
- No sim, scorer, worker or prompt change.

## Acceptance criteria
- [x] **Unit (`tests/unit/check-words*.test.js` or the 0382 file):** on the bent reference cards for each verdict
      named, these are swapped and the sheet shows the game's own line:
  - "THE SHOW STUCK THE LANDING" (Stuck it)
  - "THE SHOW DELIVERS PERFECT TEN" (Perfect 10)
  - "THE SHOW PERFECTION" (Perfect 10)
  - "THE SHOW STALLS ON WALL" (Stalled on the wall)
  - "THE SHOW STALL FAILURE" (Stalled on the wall)
  - "ROUGH LANDING AFTER" (Rough landing)
- [x] **Unit:** these are kept, because each says something beyond the verdict:
  - "A FLAWLESS DISPLAY OF CONTROL" and "A FLAWLESS VERTICAL ASCENT" (Perfect 10)
  - "PERFECT LANDING ON THE LINEUP" (Stuck it)
  - "A MASTERFUL HIGH STAKES FLIGHT" (Stuck it)
  - every 0382 keep-row that already exists
- [x] **Unit:** all 0382 swap rows still swap. Over the 40-odd model headlines recorded in `docs/critique/` since
      11-18, list the ones that flip from kept to swapped in the PR body.
- [x] **Page, 390×844 touch:** stub the judge stream to "THE SHOW STUCK THE LANDING" on a Show landing that reads
      "Stuck it". The eyebrow differs from the verdict, and the receipt says a remark was replaced. Same check at
      1280×720. Screenshots go in the PR.
- [x] **No sim change:** `ref-hash` is bit-identical (show `6b2cb98b`, wall `f1b9fab`, lineup `4fc4af6b`), `npm test`
      is green, naive 32/32 and 54/54. If the native port mirrors `echoesVerdict`, run `npm run vectors`.

## Test plan
- Extend the 0382 unit file with the swap and keep rows above, built through `faithfulWords` as 0382's are.
- Keep the 0382 page check, adding the "STUCK THE LANDING" stub.

## Out of scope
- The prompt and the model (0195 and 0235 are the operator's). This is the game's guard on what it shows.
- Remarks other than the headline. A judge may still say "stuck it" in a sentence.

## Critic re-review (2026-12-06 04:00)
Passes. Production carries #601's guard (the filler set is in the live `later-*.js` chunk). The five echoes players saw since 12-03 all swap under main's `echoesVerdict`, and the two controls are kept (`docs/critique/2026-12-06-0400/echo-check.out.txt`). A real-time 390×844 Show landing on production after the deploy read "THE SHOW SUCCESSFUL STUNT" over "Stuck it" (`docs/critique/2026-12-06-0400/rereview/99-sheet.jpg`).
