---
id: 0477
title: Until this device has met a Daily, its Daily is the gentle one (land the day's course), then the day's goal
status: shipped
priority: P1
size: M
lens: engagement
created: 2026-12-15
pr: 700
by: scout
---

## Why
Players funnel, 14 days to 2026-12-14: 11 human sessions, 8 `visit-new`, 9 `run`, 6 `run-landed`, 3 `daily-miss`, **0
`daily-done`**, 0 posts, 0 shares, 1 retry. Every human who finished a Daily missed it (`daily-miss-skim-show`,
`daily-miss-pro-wall`, and one more), so the streak, the Daily's main reason to return, has never started for anyone. The
Daily's goals (OBJECTIVES in src/daily.js) are mastery stretches ("skim the roofs under 1.5 m", "Pro 90+"): good for the
fortieth day, discouraging on the first. A first win that is a landing costs nothing in the sim and gives the streak a
first day. Reference: onboarding "first win" design, e.g. Game Developer's "Designing the First-Time User Experience"
(https://www.gamedeveloper.com/design/the-first-time-user-experience-ftue-in-games). No dark pattern: no countdown, no
loss framing.

## What
- `src/daily.js`: a pure `starterFor(course)` objective `{ id: 'starter', goal: 'Land it on {course}', check: card landed }`
  and `objectiveForDevice(ms, hasMet)`: while `hasMet` is false the device's Daily is the starter on the day's course;
  `OBJECTIVES` and `objectiveIndex` stay untouched, so the shared daily and the native vectors do not move.
- `src/comeback.js` / `src/main.js`: pass the device's streak history (`coldgas_daily` has any completed day) as `hasMet`;
  the title card, the sheet's invite/met lines and the funnel use the objective returned. Meeting it counts `daily-done` and
  `daily-done-starter` and starts the streak at 1; the next day shows the real objective.
- `src/obs/signature.js`: add `daily-done-starter`, `daily-miss-starter` to PLAY_EVENTS.

## Acceptance criteria
- [ ] A fresh device's title Daily card reads "Land it on The Show"; a landed run completes it, shows the met line and streak 1.
- [ ] After one met Daily the device shows `objectiveFor(today)` unchanged; a device that has met one before never sees the starter.
- [ ] A wreck is not a miss for the starter either (0294); no streak guilt copy.
- [ ] Works at 390x844 touch and 1280x720 keyboard; Pro-only objectives never apply to the starter.
- [ ] `OBJECTIVES` order and `objectiveIndex` outputs identical (unit test pins them); native vectors unchanged.

## Test plan
Unit: `objectiveForDevice` with and without history, starter check over landed/wrecked cards. E2E: fresh phone lands the
Show, sees the met line and streak 1; reload next day (stubbed clock) shows the day's real goal.

## Out of scope
Changing the real objectives, the board, notifications, the iPhone app.
