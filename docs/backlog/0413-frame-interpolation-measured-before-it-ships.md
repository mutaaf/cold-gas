---
id: 0413
title: Frame interpolation (iOS 26+): not adopted until a phone shows 120 Hz without the latency
status: proposed
priority: P2
size: M
lens: performance
created: 2026-11-30
by: operator
---

## Why
MetalFX's frame interpolator (`MTLFXFrameInterpolator`, iOS 26+) could show 120 Hz on ProMotion from 60 rendered frames.
Track B was asked to adopt it only if it *measurably* gives 120 Hz with no input-latency regression for a game; otherwise to
say why not. This is the why-not, and what would change it.

## What
Not adopted in #556. The reasons, measured or structural:
- **It can't be measured here.** The simulator's SDK has no MetalFX at all (no framework, no headers), so neither its cost nor
  its pacing can be seen on the Mac; and the owner's phone is never used for runs (the rules). Shipping it unmeasured is
  against the brief.
- **Latency is structural.** An interpolated frame sits between two real ones, so the newest real frame is held back by half
  a real frame (8.3 ms at a 60 Hz base) plus the interpolator's own GPU time before it's shown. COLD GAS's core is a timed
  thumb (the release on the ledge, the touchdown's roll-out) at a 240 Hz sim: 8–10 ms of added glass-to-glass latency is
  exactly the regression the brief rules out.
- **The cadence governor already does the honest thing (0280).** 120 Hz while the frame fits at a sharp scale, else an even
  60, never a mix. Where 60 is held, the temporal scaler (0411) now buys the pixels back instead.
- **It depends on 0411 being right on a phone first**: it needs the temporal scaler as its `scaler` (an interpolatable
  scaler), the same motion and depth, and the jitter's sign confirmed.

What would change it: on a phone with 0411 verified, an A/B of `-freedrive -bench` at a forced 60 Hz base with and without the
interpolator, measuring the presented cadence and a touch-to-photon latency (a high-speed camera on the GO button, or
`-frame-latency`), and only for screens where nothing is timed (Free Drive cruising, the replay), never a live jump.

## Acceptance criteria
- [x] The decision and its reasons are in docs/NATIVE-FREEDRIVE.md §11.
- [ ] (Later, on a phone) the A/B above, before any code.

## Test plan
None until the phone A/B; the iOS 18 deployment target is unchanged.
