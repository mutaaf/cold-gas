---
id: 0445
title: The funnel says how long a visit sat on the title before it left (under 3 s, 3 to 10 s, over 10 s)
status: shipped
priority: P2
size: S
lens: engagement
created: 2026-12-04
pr: 637
by: scout
---

## Why
`title-left` / `left-title` (0143) says a visitor looked and left but not whether it was a bounce (a slow
load, a wrong click) or a read (they took in the title and chose not to play). Those need different
fixes: load time (0053) versus the title's copy or hierarchy (0444). With about 3 new human visits a
fortnight the Scout cannot tell them apart today. A dwell bucket in the same beacon, counts only, answers it.

## What
In `src/obs/title-leave.js` add one dwell event beside the reason on the single leave: `dwell-fast` (< 3 s
visible), `dwell-mid` (3 to 10 s), `dwell-long` (> 10 s), measured from the title being drawn on the page's
visible clock. Register them in `PLAY_EVENTS` (`src/obs/signature.js`). Do NOT edit `src/worker/` (frozen): first
check that `cleanObs` accepts new names from that shared list; if it does not, stop and write a
`proposal/` PR touching docs only. Update AGENTS.md §2's funnel sentence and the privacy test if it lists events.

## Acceptance criteria
- [x] One dwell event per page load that leaves the title never played, none for a load that played
- [x] Counts only: no timestamps, ids or text leave the device; automation still counts as `auto`
- [x] `tests/unit` for title-leave covers each bucket edge (2.9 s, 3 s, 10 s) with a fake clock
- [x] `npm run check:fast` green; no per-frame allocation

## Test plan
Unit test on the pure `titleLeave` module with an injected clock; e2e unchanged.

## Out of scope
Any change to the title UI, the Worker, or per-visitor identifiers.
