---
id: 0507
title: A first visit can watch the jump (20 s) before flying it, from the title's front row
status: ready
priority: P1
size: S
lens: engagement
created: 2026-12-29
pr:
by: scout
---

## Why
Scout run 2026-12-29. Players' funnel, 14 days (`/obs/digest → players`): 2 human sessions, 1 `visit-new` who left the
title (`title-left`, `dwell-mid`) and 1 who started a run and quit in the run-up (`quit-runup`, GO never pressed). Earlier
weeks: 3 of 6 new visitors left the title with no run. A stranger who has never seen the moment is asked to commit to
"Jump" blind. At 390×844 (play-tested, `coldgas_howto = 'new'`) the first title is one button, and the one thing that
shows the payoff without effort, "Watch the reference" (`[data-reveal]`, `startRun('reveal')`), sits in the `cta-row`
that the first-visit title folds under "More ways to play". Letting a stranger watch the 20 seconds first is the
cheapest way to show what the button does. Same logic as Apple's guidance to let players see the core loop at once:
https://developer.apple.com/app-store/onboarding-for-games/ . Not a dark pattern: one quiet link, no timer, no nag.

## What
On a first visit only (`:root[data-first-title]`, src/main.js `syncFirstTitle`), show a single text link under the Jump
button, "Watch it first · 20 s", that starts the existing reveal (`startRun('reveal')`) with no new code path. The link
reads its seconds from the same constant 0502 added for "About N seconds a run" (never typed). After the reveal's scorecard
the existing results sheet already offers Jump; do not add anything to it. Returning players' title DOM is unchanged.
Touches index.html / src/comeback.css (first-title block) and the first-title wiring in src/main.js. No sim, scorer, Worker or host change.

## Acceptance criteria
- [ ] First visit at 390×844: the link is visible, one line, under Jump, Jump's box moves ≤ 2 px versus main, and no title-audit overlap at any viewport.
- [ ] Tapping it starts the reveal; the run's end shows the normal results sheet with Jump reachable (e2e).
- [ ] A returning player's title DOM is identical to main's (test).
- [ ] The link is a real button with a keyboard path, visible focus, text ≥ 11 px and contrast ≥ 4.5:1 (`scripts/title-audit.mjs`).
- [ ] No ad, analytics or other third-party call starts during the reveal (the 0117/0222 no-traffic audits stay green).

## Test plan
- Unit: the seconds in the link come from the 0502 constant.
- e2e (first-visit phone project): `coldgas_howto = 'new'`, link present, tap, reveal runs, sheet shows; with `coldgas_howto` set, link absent.
- `npm run audit` (title shard) green.

## Out of scope
Any new obs event (`src/obs/signature.js` is shared with the frozen Worker); autoplaying video; changing the reveal itself.
