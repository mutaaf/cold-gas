---
id: 0485
title: The "iPhone beta" chip is offered to iPhones, iPads and computers, not to an Android phone that can't install it
status: ready
priority: P2
size: S
lens: engagement
created: 2026-12-17
pr:
by: scout
---

## Why
`index.html:82` puts an "iPhone beta" chip (green dot, TestFlight) in the title's top bar for every visitor, and
`.fp-beta` repeats it in the fine print. On an Android phone the chip is an invitation to something that visitor cannot
install, in the one row of the first screen that is already crowded at 390 px (iPhone beta · Judges · Free · Menu). The first
title was already quieted for newcomers (0264), which says the chips compete with Jump; for a visitor who cannot use the
app it is pure noise. A newcomer's first screen should carry only what that device can act on (Nielsen Norman Group,
"Visual Hierarchy", https://www.nngroup.com/articles/visual-hierarchy-ux-definition/). Seen in this run's first-visit
screenshot at 390×844 (an Android-class Chromium): the chip sits first in the bar.

## What
Show `.beta-chip` and `.fp-beta` only where the app can be used or passed on: iPhone/iPad (`isIOS` in `src/gfx-tier.js`) and
non-touch desktop (who may open the page on a phone). Hide them on an Android-class touch device (touch, not `isIOS`).
Decide once at boot (a `data-` attribute on `<html>` set where `howtoSeen` is read, `src/main.js`) and let
`src/styles.css` hide the two elements by that attribute. The `beta/` and `guide/` pages and the privacy page stay as they
are. No new request, no third party.

## Acceptance criteria
- [ ] Android-class UA with touch (390×844): no beta chip in the title's top bar and no beta link in the fine print.
- [ ] iPhone UA, iPad UA (including desktop-class iPad Safari with `maxTouchPoints > 1`) and a 1280×720 mouse desktop: both
  elements show as today.
- [ ] The title audit (`node scripts/title-audit.mjs`) and `npm run audit` stay green; the top bar re-flows with no overlap
  at 320, 390 and 430 px.
- [ ] Moves: `run` per `visit-new` on phones (a calmer first screen).

## Test plan
Unit: the pure predicate (a small exported function, e.g. `betaWanted({ ua, maxTouchPoints, coarse })`) over iPhone, iPad,
desktop Mac Safari (no touch), Android phone, desktop Chrome. e2e (`tests/e2e/title*.spec.js`): contexts with an Android UA
and an iPhone UA assert the chip's visibility.

## Out of scope
The beta page itself; the iPhone app; any Android build.
