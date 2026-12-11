---
id: 0462
title: The title's Daily line names today's best score on the board, a number to beat
status: ready
priority: P1
size: M
lens: engagement
created: 2026-12-11
pr:
by: scout
---

## Why
The Daily line on the title reads only "DAILY · DEC 11 · THE SHOW". A newcomer cannot tell that other pilots exist or
what a good score is, and the board at `GET /coldgas/api/scores?board=today` already has a leader (all-time "CUR 90.3
Stuck it"). The funnel (12 days: 6 new visits, 7 runs, 1 retry, 1 board-open) shows almost no one reaches the board.
A real, honest number on the first screen is the cheapest reason to press Jump and to come back tomorrow: a score to
beat, the way an arcade attract screen shows the high score. Never fake urgency: the line appears only if the board
returned a real row, says nothing about time left, and is absent offline or when today's board is empty (then it falls
back to the all-time best, labelled "Best".) Funnel number to move: `visit-new` → `run`.

## What
- `src/main.js` / the title module: after the title is up (never blocking Jump), one request to the existing scores
  endpoint (`board=today`, fall back once to `board=all`), 2 s deadline via `src/net.js`. Render
  "TODAY'S BEST 90.3 · CUR" (or "BEST 90.3 · CUR") appended to the Daily line, one line at 390 px, ellipsised, not wrapped.
- Cache the reply in memory for the session; never cache across days in storage; no personal data beyond the three initials already public on the board.

## Acceptance criteria
- [ ] With a stubbed board reply the line shows the leader's total and initials; with an empty `today` board it shows the all-time best labelled "BEST"; offline or a timeout shows the line exactly as today
- [ ] Jump is tappable and the title paints with the request still pending (e2e holds the reply open)
- [ ] The line fits at 390x844 and 320 px without wrapping or moving the Jump button; desktop 1280x720 unchanged otherwise
- [ ] No new host; no request before the title is up; the deterministic sims and the audits are untouched

## Test plan
e2e `title-board-line.spec.js` routes `/api/scores` (stub, empty, 500, never-answering) and screenshots the title at 390x844; unit test for the line's formatting.

## Out of scope
A new board UI, a live count of pilots, any countdown.
