---
id: 0384
title: The funnel says which Daily goal was missed, so a 12-in-14 miss rate can be read as one hard goal or all of them
status: shipped
priority: P1
size: S
lens: engagement
created: 2026-12-01
pr: 596
by: scout
---

## Why
Players' funnel, 14 days to 2026-12-01 (`human` sessions, digest `players`): 22 people, 13 `visit-new`, 50 `run`, 20
`run-landed`, 19 `run-wrecked`, 20 `retry`, **12 `daily-miss` against 2 `daily-done`**, and 0 `post` / 0 `share`. The Daily is
the game's one reason to come back tomorrow (AGENTS.md pillar on return), and a player who lands and is told "not met" 6 times
in 7 does not return. 0136 counts miss vs done, 0200 and 0176 argue from a modelled thumb that the goals are reachable, but
the real numbers cannot say whether one goal (mark, 90+, skim) drives the misses or every goal does. Tomorrow's tuning has to
pick a target from data, not from a model. Counts only, nothing about the player.

## What
In `src/comeback.js` where `daily-miss` / `daily-done` are played (~line 281), also play `daily-miss-<id>` / `daily-done-<id>`
with `obj.id` (the Daily's id in `src/daily.js`, e.g. `mark-show`, `gas-show`). Add the ids to `PLAY_EVENTS` in
`src/obs/signature.js` (derived from the objective list, not retyped, so a new Daily needs no second edit) and read them in
the digest's `players` block the way `COURSE_EVENTS` are (check what the Worker's allow-list reads; do not edit `src/worker/`,
frozen: if it must change, say so in the PR and stop at the `src/` side).

## Acceptance criteria
- [x] A landed run on the Daily's course counts exactly one of `daily-done-<id>` / `daily-miss-<id>`, beside the existing `daily-done` / `daily-miss`.
- [x] A wreck counts neither (0294 stands: `daily-wreck`).
- [x] The id set is derived from `src/daily.js`; a unit test fails if a Daily id is not a counted event.
  (Builder: the ids are listed in `src/obs/signature.js` (`DAILY_IDS`), not imported: that file is the Worker's allow-list and in
  the boot chunk, and `src/daily.js` brings the judge and the coach's words with it. `tests/unit/comeback.test.js` fails CI the
  moment the two lists differ, so a new Daily can't go uncounted, but it is a second edit.)
- [x] No new network call or host; counts only; existing funnel events unchanged.

## Test plan
Unit: for each objective, a met card and a missed card play the right pair of events and a wreck plays `daily-wreck` only
(extend the existing comeback/obs test). `npm run check:fast`.

## Out of scope
Changing any Daily's goal or threshold (0176, 0200); the Worker.
