---
id: 0435
title: Game Mode is declared and the haptic engine starts off the main thread at launch
status: in-progress
priority: P2
size: S
lens: platform
created: 2026-11-30
pr: 554
by: operator
---

## Why
iOS 18's Game Mode lowers background work and Bluetooth latency (controllers, AirPods) while a game is frontmost; the
app is a racing game with controller support but never said it supports it. The haptic engine (owner: haptics are
required; testers loved them) was built and started on the main thread at scene connect, ahead of the first frame.

## What
- Info.plist: `GCSupportsGameMode` = YES (beside `LSApplicationCategoryType` racing-games and the existing
  `GCSupportsControllerUserInteraction` / `GCSupportedGameControllers`).
- `HapticPlayer.shared` is made on a user-initiated queue at scene connect: the engine and its players are still made once
  at launch and reused (no change to the haptics themselves); a first use waits for it once if it isn't ready.
- Audit (no change needed): the audio session is `.ambient` (the silent switch silences the game; other apps' audio plays
  on), GameController reads pads and keyboards, the touch deck is the app's own.

## Acceptance criteria
- [x] `plutil -lint` passes and `make rules` accepts the plist
- [x] The simulator launches and plays a run (haptics log on `-haptics-log`)
- [ ] On a phone: Game Mode's banner shows on launch; the landing's haptics are unchanged

## Test plan
- `make build`, `make rules`; on a phone, launch and watch for the Game Mode banner.
