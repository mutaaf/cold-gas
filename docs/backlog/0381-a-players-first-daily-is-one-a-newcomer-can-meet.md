---
id: 0381
title: A player's first-ever Daily is a landing, not a stretch: the on-ramp objective until one Daily is met
status: proposed
priority: P2
size: M
lens: engagement
created: 2026-12-01
pr:
by: scout
---

## Why
Real players met 2 of 14 finished Dailies in the last 14 days (digest `daily-done` 2, `daily-miss` 12), and the first run
a visitor sees is often a Daily (the title card). A first Daily that is a near-certain miss teaches "this is too hard"
before the streak means anything. A gentle on-ramp is not a dark pattern: it is shown once, asks for nothing, and ends
the moment one Daily is met. Funnel number to move: `daily-done` per `daily-miss`, and `visit-return`.

## What
- `src/daily.js`: while this device's `coldgas_daily` has never recorded a met Daily, today's objective is the easiest one
  for the day's course (e.g. `Land clean on the Show`), named as "Your first Daily". After the first met Daily the normal
  rotation resumes; the date's objective for other players is unchanged (determinism of the rotation stays).
- The title card and the sheet say it in one line, no countdown, no guilt.

## Acceptance criteria
- [ ] A fresh profile's Daily is the on-ramp objective on each course; after one met Daily, the rotation's objective shows.
- [ ] `daily-reach` n 150: the on-ramp is met by at least 80 % of the thumb population.
- [ ] 390×844 title card shows the line without wrapping past two lines; storage blocked falls back to the rotation.

## Test plan
Unit over `src/daily.js` with empty and non-empty storage; `daily-reach` table in the PR; e2e title screenshot.

## Out of scope
Changing the rotation's bars; streak rules; any notification. Land after 0380 reads the field.
