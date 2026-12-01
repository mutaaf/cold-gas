---
id: 0380
title: The funnel says which Daily objective a finished run missed, so reach is calibrated on people, not on the model
status: ready
priority: P1
size: S
lens: engagement
created: 2026-12-01
pr:
by: scout
---

## Why
The players' digest (14 days, `human` only) shows `daily-done` 2 against `daily-miss` 12: real players meet the Daily one
time in seven. `scripts/daily-reach.mjs` says its careful thumb meets `gas-show` 97 % and `stick-wall` 100 % (0200), so the
model and the field disagree by a wide margin and no ticket can say which objectives to fix. A Daily nobody meets is not a
reason to return. Funnel number to move: none directly; it makes `daily-done / (done + miss)` readable per objective, so the
next ticket re-sets bars on people. Counts only, no ids.

## What
- `src/comeback.js` (where `daily-miss` is counted): also count `daily-miss-<objective id>` (the ids in `src/daily.js`: e.g.
  `daily-miss-gas-show`) and `daily-done-<id>` on a met one.
- Add the 2×N names to `PLAY_EVENTS` in `src/obs/signature.js` (generated from the Daily list so a new objective is
  counted without a second edit). Do not touch `src/worker/`.
- `scripts/obs-report.mjs` prints a done/miss table per objective.

## Acceptance criteria
- [ ] A missed `stick-wall` counts `daily-miss` and `daily-miss-stick-wall` once; a met one `daily-done` and `daily-done-stick-wall`.
- [ ] Every objective id in `src/daily.js` has both names in `PLAY_EVENTS` (unit test walks the list).
- [ ] A wreck still counts neither (0294). No personal data, no new host.

## Test plan
Unit over `src/comeback.js` with a stubbed `obs.play`; unit that the Daily ids and `PLAY_EVENTS` agree.

## Out of scope
Changing any bar (that follows once the field's numbers exist); the Worker.
