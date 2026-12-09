---
id: 0456
title: A newcomer who has not pressed the pad six seconds into the run-up sees it breathe once
status: ready
priority: P1
size: S
lens: engagement
created: 2026-12-09
pr:
by: scout
---

## Why
Players' funnel, 2026-11-25 … 12-08 (`/obs/digest` → players, `human` only): 6 human sessions, 5 new visits, 6 runs, 4 landed,
1 wrecked, **1 `run-quit` with `quit-runup`** (12-08: a new visit that tapped Jump and never got past the run-up), and 3 visits
that left the title (`title-left`). The run-up is the one place a first-timer can stand still: the car idles at 0 mph and the
only help is the words "HOLD TO GO" and "HOLD TO ACCELERATE" (0366), which are the same words at +1 s and at +11 s. Played
on a 390×844 touch context with `coldgas_howto = 'new'` and no thumb down for 20 s (Scout, 2026-12-09): the screen at +4 s,
+10 s and +20 s is identical. Someone who read the words and still did not press has not understood that the ring is a button.
A single, one-time motion cue on the control itself (not more text, not a modal) is the standard answer for an unnoticed
affordance (Nielsen Norman Group, "Signifiers", https://www.nngroup.com/articles/signifiers/); it must not nag.

## What
In the one-thumb pad's run-up state (src/onethumb.js, its CSS beside the existing `data-stage` styles) and in the Classic
touch scheme's gas button: if this device has never landed a Jump (the same test as `syncFirstTitle`), the run is a Jump
(not a drill, Free Drive or the Sandbox), the phase is the run-up and no press has landed for 6 s of the run's own clock, the
pad's ring takes one slow scale-and-glow "breath" (about 1.2 s, ≤ 6 % scale) and rests. Once per run, never again after a
press, never a second time after a retry that the player started. `prefers-reduced-motion`: no motion, the ring's outline
brightens to the ink colour for the same time instead. Counts `runup-idle-cue` once per run through the funnel
(src/obs/signature.js PLAY_EVENTS) so the next Scout can see whether `quit-runup` per `run` falls.

## Acceptance criteria
- [ ] With `coldgas_howto='new'` at 390×844 touch and no press, the ring breathes once at 6 s (±0.5 s of the run's clock) and
  not before; a press at any time cancels it and it never returns that run.
- [ ] A device that has landed a Jump, a drill, Free Drive and the Sandbox never see it.
- [ ] Reduced motion: no transform or animation on the ring; the outline change is the cue.
- [ ] The cue adds no DOM element and no per-frame work; no HUD overlap at 390×844 and 320 px (`npm run audit`).
- [ ] Moves: `quit-runup` per `run` in the players' funnel (today 1 of 6) and `run` per `visit-new`.

## Test plan
E2E (first-jump.spec.js): a first-visit context, no press, reads the cue class at 4 s (absent) and 7 s (present), presses and
asserts it is gone; a context with a stored medal asserts it never appears; a reduced-motion context asserts no animation
name on the ring. Unit: the obs event name is in PLAY_EVENTS.

## Out of scope
Any text, a modal, a tutorial or a sound; changing what the pad does; the title's cues (0366, 0445).
