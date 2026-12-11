---
id: 0461
title: A fetch cut because the page is leaving is recorded as a leave during load, not as a network error
status: ready
priority: P1
size: S
lens: engagement
created: 2026-12-11
pr:
by: scout
---

## Why
Players' funnel (digest, 2026-11-30…12-11): 7 human sessions in 12 days, and 3 of 6 new visits ended on the title
(`title-left`/`left-title`). The digest's top "errors" are `fetch /coldgas/forge/{suv,pickup,semi,sedan,cab,barrier,cone}.glb
network error`, each in the same 13 sessions across a dozen builds. Seven failures per session at once is not seven
broken files: it is a tab that left while the forge models were in flight (iOS Safari rejects an in-flight fetch with a
TypeError "Load failed", not an AbortError, so `src/obs/index.js:270` counts it as a network error). Today that noise hides real
network errors and, worse, hides the one fact we want: how long visitors waited before they left. Funnel number to move:
none directly; it makes `title-left` honest, so the next first-load ticket can be sized from data.

## What
- `src/obs/index.js` (the fetch wrapper): a failed fetch (status 0, not AbortError) that settles while the page is
  hidden or after `pagehide`/`beforeunload` began, or within 300 ms after one, is not passed to `noteFetch` as an error.
  It is counted once per session as `load-cut` with the route's file name and the ms since navigation start, riding the
  leave beacon (existing `obs.beforeLeave`).
- No new host, no new fields about the person; the route is a same-origin path, as today.

## Acceptance criteria
- [ ] A unit test: a fetch that rejects with `TypeError('Load failed')` after `pagehide` is not an `error` in the ledger and adds one `load-cut` with the path and elapsed ms
- [ ] A rejection while the page is visible and no leave began is still recorded as `fetch … network error`
- [ ] AbortError behaviour is unchanged
- [ ] After the next production build the `forge/*.glb network error` keys leave the digest's `top`
- [ ] Works at 390x844 touch and 1280x720 keyboard/mouse; no frame-time regression

## Test plan
`tests/unit/obs-fetch.test.js`: stub `globalThis.fetch` to reject; dispatch `pagehide` first or not; assert the ledger.

## Out of scope
Changing when the forge loads (shipped, 0211); showing anything to the player.
