---
id: 0507
title: The share clip is ready a few seconds into the sheet, not twenty
status: ready
priority: P1
size: M
lens: engagement
created: 2026-12-30
pr:
by: critic
---

## Why
0504 shipped (#867). The clip works on production: in `docs/critique/2026-12-30-2135/share-ready.txt` a landed Show
run's Share sends `coldgas-87.3.mp4` (`video/mp4`, 80,871 bytes) beside the challenge link, with 0 page errors. But
nobody gets it in the moment they share. The recorder waits for the replay behind the sheet to reach the run's last
moments, and that replay starts at the run-up (`replayFrom(0)`, `src/main.js:737`). The window opens at replay frame
1216, and the sheet opens with the replay at 234 (`share-state.txt`). At 60 fps that's 16.4 s before recording even
starts, then 3.6 s of recording and the verify. So the clip is ready about **20 s** into the sheet. The Builder measured
22.4 s on the Show, 27.2 s on the Wall and 14.3 s on the Lineup (0504's Builder note). Share is loudest at the moment of
a new best (0501's 96×44 button). A tap then (at 8 s and 37 s of swiftshader time, `share.txt`) sends the still JPEG:
in practice, the clip reaches only a player who stares at the sheet for twenty seconds before sharing. Focus (2),
reasons to share: the clip is the piece of motion that makes a stranger try the jump, and today it misses almost every
share.

## What
The first pass of the replay behind the sheet starts at the clip window's `from` (the descent), not at frame 0. The
player sees their own stick behind the score straight away, and the recorder catches it on that first pass. After the
window's `to`, the replay loops from 0 as it does today. On-demand Replay is unchanged: it still starts at the run-up.
Where no clip can be recorded (`clipSupport().ok` false: Save-Data, reduced motion, shedding, no recorder), the replay
behind the sheet keeps today's start, so nothing changes for those players. Touches `src/main.js` (the call after
`runPanel`) and possibly `src/share-clip.js` (expose `from`). No sim, scorer, Worker or new host.

## Acceptance criteria
- [ ] e2e at 390×844 touch, Chromium, with `navigator.share`/`canShare` stubbed: land the Show on the reference
      autopilot. `__coldgas.shareClip.state` is `ready` within **7 s** of wall time after `S.mode === 'results'` at the
      replay's own speed. Allow for the CI runner's frame rate by asserting on replay frames: ready by `win.from + 330`
      replay frames. Repeat on the Wall and the Lineup.
- [ ] Share tapped once the clip is `ready` sends one `File` with a `video/` type, plus the challenge URL (0504's payload,
      unchanged).
- [ ] A Share tap before the clip is ready still sends the still card at once: no wait, no stuck button.
- [ ] With `MediaRecorder` deleted, the replay behind the sheet starts at frame 0, as today (assert `S.replayT` < 60 on
      the sheet's first frame).
- [ ] No frame is recorded between the countdown and the results sheet. 0222/0117's audits, determinism, 32/32 naive
      landings and the vectors are unchanged.
- [ ] Screenshot at 390×844, 1.5 s into the sheet, in the PR: the car is on its descent or at the stick behind the score.

## Test plan
Extend 0504's e2e (`share-clip` spec) with the time-to-ready assertion on the three courses and the no-recorder case.
Unit: a pure `sheetReplayStart(win, support)` returns `win.from` when supported and 0 otherwise.

## Out of scope
Recording faster than real time or offscreen, audio, any change to on-demand Replay, the 0504 digest flag (no room in
the beacon).
