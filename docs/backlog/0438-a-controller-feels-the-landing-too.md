---
id: 0438
title: A game controller feels the landing too (GCDeviceHaptics plays the same HapticScore)
status: proposed
priority: P2
size: M
lens: player-feel
created: 2026-11-30
pr:
by: operator
---

## Why
Testers loved the haptics (playtest 2026-11-13). A player on a controller holds the pad, not the phone, and feels
nothing: `HapticPlayer` drives the phone's engine only. GameController gives each pad a `CHHapticEngine`
(`GCController.haptics?.createEngine(withLocality: .default)`).

## What
- `HapticPlayer` keeps one engine per connected pad beside the phone's (made once on connect, dropped on disconnect),
  and plays the same continuous channels and transients to whichever is in the player's hands (Hardware.inUse).

## Acceptance criteria
- [ ] With a pad connected and used, the landing, the hiss and the grind play on the pad and not the phone
- [ ] No engine or player is built per event; a disconnect mid-run doesn't fault

## Test plan
- A pad on a phone; `-haptics-log`.
