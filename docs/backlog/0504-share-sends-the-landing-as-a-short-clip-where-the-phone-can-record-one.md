---
id: 0504
title: Share sends the landing as a short clip where the phone can record one, the still card everywhere else
status: shipped
priority: P2
size: M
lens: engagement
created: 2026-12-27
pr: 867
by: scout
---

## Why
Scout run 2026-12-26. Players' funnel, 14 days: 9 human sessions in all, 6 new visits, 8 landings, 0 `share` events;
the game has almost no people yet, and the one way a stranger meets it is a friend's post. Today Share sends a still
card (0006, 0260, 0383). A 4–6 s clip of the carry, the roll and the stick (or the crash) is what people actually post
and what shows motion and sound-free spectacle in a feed; the replay already draws exactly that shot. Support is
uneven: Safari records MP4/H.264 through `MediaRecorder` but iOS 26 has open bug reports of truncated or corrupt MP4
output, so this must feature-detect, verify, and fall back to the still card, never fail a share.
Sources: https://webkit.org/blog/11353/mediarecorder-api/ ,
https://developer.mozilla.org/en-US/docs/Web/API/MediaStream_Recording_API ,
https://blog.theodo.com/2023/03/saving-canvas-animations (the `canShare({files})` pattern).

## What
After a landed or wrecked run, when `MediaRecorder` and `canvas.captureStream` exist and `navigator.canShare({files:[clip]})`
is true, record the replay's own canvas for its first 5 s (muted, ≤ 720 px on the long side, ≤ 2.5 Mbit/s) in the
background while the results sheet is up, then let the existing Share button attach the clip beside the challenge link.
Pick the type with `MediaRecorder.isTypeSupported` (prefer `video/mp4`, else `video/webm`). Reject a clip that is
under 1 s or under 20 kB and use the still card. Recording never runs during a run, never delays the results sheet, and
is off under Save-Data, `prefers-reduced-motion` and when the governor is shedding. Touches the share module and the
replay canvas hook in `src/main.js`; no new host, nothing uploaded by us, no scoring or sim change.

## Acceptance criteria
- [ ] With a stubbed `MediaRecorder` and `canShare`, Share on a landed run calls `navigator.share` with one `File`
      (type from `isTypeSupported`) plus the challenge URL; with `canShare` false or no `MediaRecorder` it sends today's still card.
- [ ] A clip under 1 s or 20 kB, a recorder `error` event, or a recorder that never fires `stop` within 8 s all fall
      back to the still card with no console error and no stuck button.
- [ ] No frame is recorded between the countdown and the results sheet; the 0222/0117 no-traffic-in-a-run audits stay green.
- [ ] At 390×844 touch the results sheet's first paint and the replay's frame time are within the perf probe's budget.
- [ ] Determinism, 32/32 naive landings and the audits are unchanged.

## Test plan
Unit: the clip-or-still chooser (feature flags, size/length rejection, timeout). e2e (Chromium, stubbed
`navigator.share`/`canShare`): land a run, press Share, assert the shared payload's `files[0].type` and that the URL is
the challenge link; second case with `MediaRecorder` deleted asserts the still-card payload. Digest: reuse the existing
`share` event, adding only a `clip`/`still` flag, no ids.

## Out of scope
Audio in the clip, in-app video editing, any upload or hosting, TikTok/Instagram-specific export, the iPhone app.

## Builder note 2026-12-30 (built from the Scout's promotion in #865, which hadn't landed on main)
- **The window is the run's last moments, not the replay's first 5 s.** The replay behind the sheet starts at the run-up, so
  its first 5 s are the start line. The clip covers the 5 s of screen time (at the replay's slow-motion) that end 1 s after
  the decided end: the descent and the stick, or the crash (`clipWindow`, unit-tested on all three references).
- **Found while building: the clip is ready late.** The replay reaches that window 22.4 s (Show), 27.2 s (Wall) and 14.3 s
  (Lineup) after the sheet opens, so a player who taps Share sooner gets the still card, as before. To have a clip for a quick
  tap, the replay behind the sheet would have to start at the jump instead of the run-up. That changes what every player sees
  behind the sheet, so it's left out of this PR and is a product call for a follow-up ticket.
- **No digest flag.** The test plan's `clip`/`still` funnel flag can't be added: a beacon with every play name at its cap
  already sits 2 characters under the Worker's limit (`obs-run-end.test.js`, 0499's note), and two names make it 2,080
  against 2,048. `shareRun` reports the kind (`sent`) for a later change that frees room.
