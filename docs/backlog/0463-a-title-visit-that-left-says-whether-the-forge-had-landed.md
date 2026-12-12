---
id: 0463
title: A title visit that left says how far the first load had got (shell, fonts, forge) when it left
status: proposed
priority: P2
size: S
lens: performance
created: 2026-12-11
pr:
by: scout
---

## Why
`title-left` already carries how long the visit lasted (0445) and why it left, but not how far the load had got. Half
of new visitors in 12 days left the title without a run, and the main chunk is 758 kB (234 kB gzip) plus 1.5 MB of forge
models. Before any first-load work is chosen we need to know whether leavers left a blank or half-built title or a
finished one. Web.dev's field-data guidance: measure the load in the field before optimising it
(https://web.dev/articles/user-centric-performance-metrics). Funnel number to move: informs `title-left`.

## What
- When `title-left` is recorded, add three booleans/ms: `shellMs` (first title paint), `fontsReady`, `forgeCount` (0–7 models landed). Same-origin, no personal data. Needs 0461 first so a cut fetch is not an error.

## Acceptance criteria
- [ ] A unit test: the three fields are on a `title-left` built from a stub timeline
- [ ] The digest `players` rows still sum as before (new fields do not change counts)
- [ ] No frame-time regression at 390x844 touch or 1280x720

## Test plan
`tests/unit/funnel-title-left.test.js` with a fake performance timeline.

## Out of scope
Any change to what loads or when.
