---
id: 0444
title: The title's tagline promises the crash as well as the landing ("Stick it. Or wreck it.")
status: shipped
priority: P1
size: S
lens: engagement
created: 2026-12-04
pr: 594
by: scout
---

## Why
Players, last 14 days (`/obs/digest → players`): 8 human sessions; of 3 new visits only 1 pressed Jump
(`jump-tap` 6 vs `visit-new` 3 + `visit-return` 3), and both title leaves with nothing waiting were
`left-title`: they looked and left. The first-visit title at 390×844 (screenshot, `coldgas_howto='new'`)
is clean, but its one sentence, "Ten thrusters. One roll. Stick the landing.", sells only half of what
AGENTS.md §1 calls the game: Wreck Club, where "the stunt is the setup and the crash is the punchline".
A visitor who expects a precision-landing sim has no hint that coming apart is scored, shared and fun,
which is the reason to retry and to post. Sentence-length copy on the one element every visitor reads is
the cheapest title change there is.

## What
Change the title tagline (`index.html` `.tagline`, and the same line in `src/share-card.js`, `README.md`,
`public/beta/index.html`, `store/lobby.json` only where they must agree; tests/unit/asc-store-prep.test.js
pins the store copy, so keep the store text unchanged unless the test is updated with it) to name both
outcomes in the game's restrained voice, e.g. "Ten thrusters. One roll. Stick it, or wreck it." One line at 320 px
and 390 px (no new wrap, no overlap with the mode cards), no brand names, no exclamation marks.

## Acceptance criteria
- [ ] The title tagline names both landing and wreck; it fits on at most the lines it uses today at 320, 390 and 1280 px
- [ ] `node scripts/title-audit.mjs` passes (no overlaps, CTA in view); `npm run audit` unchanged
- [ ] Any test pinning the old string is updated in the same PR; the store/App Store copy is not edited by this ticket
- [ ] The PR body names `jump-tap / visit-new` and `left-title` as the numbers it should move

## Test plan
e2e smoke: the tagline text contains "wreck". title-audit at the five viewports. No sim change.

## Out of scope
Store listings, the iPhone app's title, a new hero shot, any claim about scoring that the card doesn't make.
