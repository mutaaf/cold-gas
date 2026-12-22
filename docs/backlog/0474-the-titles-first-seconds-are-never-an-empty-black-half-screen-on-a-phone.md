---
id: 0474
title: The title's first seconds on a phone show the hero scene, not an empty black half-screen
status: ready
priority: P1
size: M
lens: engagement
created: 2026-12-14
pr:
by: scout
---

## Why
First-visit phone (390×844 touch, headless SwiftShader, so slow; a real phone is faster, which is what this ticket
must measure): at 6 s the title is a wordmark and a Jump button under a black upper half. The hero car and the lit
set only appear by 15 s. The players' funnel shows `left-booting` and `left-title` leaves, and the visitor who sees
nothing in the first seconds has no reason to wait: the single most important screen of the game is its first frame.
Digest, 2026-11-30 to 12-14: 10 human sessions, `title-left` 5, `dwell-fast` (< 3 s) 1 of the dwell-tagged leaves.

## What
Measure, then fix the cheapest way. (1) In `scripts/perf.mjs` (or a small new probe) record, under 4× CPU throttle at
390×844, the time until the title's upper half holds the hero (share of non-background pixels above the wordmark
exceeds a threshold). (2) Put a baked still of the title's hero (a `brand.mjs`-made `public/` image, own origin, a few
kB as AVIF/WebP, same framing as `src/render/director.js` title fit) behind the canvas as a CSS background so the
first paint already shows the car and set; the live canvas fades over it when its first frame is drawn
(reduced motion: no fade). No new host; `ON_PORTAL` builds unaffected.

## Acceptance criteria
- [ ] The probe prints the time-to-hero before and after in the PR body; after is under 1.5 s on the 4× throttled
      phone profile, with the still counted in the first-load bytes (budget in the PR).
- [ ] The still and the live scene line up (no visible jump when the canvas fades in) at 390×844 and 1280×720.
- [ ] Smoke test: zero console errors, no non-localhost request; title-audit and `npm run audit` green.
- [ ] LCP does not regress (`scripts/perf.mjs`, before vs after).

## Test plan
The probe above, a unit/e2e check that the still is requested from the own origin and is under its byte budget, and
the existing smoke spec.

## Out of scope
The 3D scene's own boot time (0302 for the iPhone app), the ad slot, and the title's layout.
