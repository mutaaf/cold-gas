---
id: 0412
title: The reactive mask for what has no depth, and every cut starts the history clean
status: in-progress
priority: P1
size: S
lens: authenticity
created: 2026-11-30
by: operator
---

## Why
A temporal resolve trusts last frame where the motion says so. Jets, sparks, dust, spray and the crash's flash draw no depth
and change every frame, so a resolve would trail them; and on a cut, last frame is another shot entirely.

## What
- **Reactive mask** (r8, the objects pass's second target): each transparent effect drawn again with its own vertex function
  and a one-line fragment: the jets, the dust and a set's splash spray at 0.75 (how much of this frame the resolve takes
  there), the sparks and the flash at 1. The mist (up to 3 screens of overdraw) isn't: it's soft enough that a resolve can't
  trail it visibly. MetalFX gets it as `reactiveMaskTexture`; the own TAA takes `max(its share, the mask)`.
- **Cuts** void the history (`reset`, and MetalFX's `reset`): a new run or track, a new look, a new render or display size (a
  fold's posture, the governor's scale, the temporal switch), and any frame where the eye jumps more than 6 m (after the
  origin's shift) or turns more than ≈ 20°: the director's cuts, a replay's, a mode's.

## Acceptance criteria
- [x] The effects are in the mask (`-ss-debug reactive`).
- [x] A cut shows the new shot alone, with no ghost of the last.

## Test plan
Shots with `-ss-debug reactive` and `-ss-debug motion`; the Show's replay across its cuts.
