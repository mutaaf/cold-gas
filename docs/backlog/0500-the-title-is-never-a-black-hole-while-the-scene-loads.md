---
id: 0500
title: The title never shows a black upper half while the 3D scene loads
status: shipped
priority: P1
size: S
lens: performance
created: 2026-12-25
pr: 823
by: scout
---

## Why
Scout run 2026-12-25, a first-time visitor on a 390×844 touch phone (software GL, so slower than a real phone but
the same order of wait on a cold cellular load): at 1.5 s after load the title's top ~60 % is pure black (peak luma 8 of
255, the roadster and the night scene absent), and only at ~6 s does the scene appear. The title's text and Jump are up
sooner, so the visit reads as an empty, broken page for the first seconds. Players funnel (digest, 14 days): 6 new
visits and 3 `title-left` (a visit that left from the title without a jump). First paint is where "bring players" is won.

## What
Give the title a same-origin static backdrop (CSS gradient in the night-blue palette, optionally the existing
`public/og.png` or a ≤20 kB WebP crop of it, no new host) that sits behind the WebGL canvas and fades out (≈300 ms) when
the first title frame has drawn. Touches `index.html`/CSS and the title-ready hook in `src/main.js`. Must not delay
Jump, must not hold a frame, must respect `prefers-reduced-motion` (no fade, just swap) and Save-Data (gradient only).

## Acceptance criteria
- [x] At 390×844 touch, 1.5 s after load on a throttled CPU, the title's top 60 % is not near-black (mean luma above
      a stated floor); once the scene has drawn the backdrop is gone (opacity 0, not in the way of taps).
- [x] Same at 1280×720 keyboard/mouse; no layout shift (CLS 0); Jump position unchanged (0475 stays true).
- [x] No new network host; backdrop ≤20 kB or pure CSS; the audits and determinism gates stay green.
- [x] No frame-time regression in the e2e perf probe; the run itself never shows the backdrop.

## Test plan
e2e: load title with the scene's first frame blocked (delay `title-ready`), screenshot the top region and assert luma
above the floor; release, assert the backdrop is hidden. Unit check of the reduced-motion path.

## Out of scope
Faster scene boot (0053 shipped), the iPhone app, new art for the title.
