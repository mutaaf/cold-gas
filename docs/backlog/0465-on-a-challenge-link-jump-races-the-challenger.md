---
id: 0465
title: On a challenge link the title's Jump races the challenger, so the loudest button never drops the race in silence
status: shipped
priority: P1
size: S
lens: engagement
created: 2026-12-12
pr: 665
by: critic
---

## Why
A challenge link (`?play=jump&course=show#vs=…`) is the only way one player brings another in. The title it opens has two
buttons that start a run: the white, full-width **Jump · THE SHOW** at y 436–492 and the amber **Take the challenge** at
y 651–701 (390×844 touch, production `index-BaBViI7s.js`, `docs/critique/2026-12-12-0935/vs-follow/recv-01-card-ready.jpg`).
0264 made Jump the loudest button on a first visit, which is right for a plain visit. Only Take arms the race, though
(`src/comeback.js` `take()` sets `armed`; `ghost()` returns null otherwise).

On production, a first visit opened ABC's link and tapped Jump (`docs/critique/2026-12-12-0935/vs-jump/out.txt`):
- The run was on the Show, but `armed: false` and the challenger's ghost was hidden. The reference ghost rode instead.
- The sheet had no race line (`.xr-vs` absent) and never named ABC.
- The challenge card came back only after Home.

So a friend who taps the button the page tells them to tap flies alone, without knowing that a race was offered. The link
followed, and the rematch it exists for quietly didn't happen. Players have never opened a challenge yet (`challenge-open`
is 0 among the 7 human sessions in 14 days, `funnel-digest.json`), so the first ones have to work.

## What
While a ready challenge's card is on the title and the selected course is the challenge's course, the title's Jump starts
the same race Take starts: the challenger's ghost, the sender's tier for the race, and the sheet's vs line. Whether Jump
calls `take()` or the two become one button is the Builder's call. Either way, keep 0264's rule (one loud voice on a first
visit) and invariant 5½ (the score first).

"Not now" still drops the race, and so does picking another course chip. On a course with no challenge, Jump is a plain
run, as today. Touches `src/main.js` (the `[data-start]` handler and `jump()`) and `src/comeback.js`.

## Acceptance criteria
- [ ] 390×844 touch, first visit (`coldgas_howto='new'`): open a ready Show challenge link and tap `[data-start]`. Then
  `comeback.ghost('show')` is truthy at countdown, `ghostRoot.visible` is true once live, and the sheet shows
  `[data-vs-line]` with "You beat ABC by …" or "ABC still leads by …".
- [ ] The same at 1280×720 with the keyboard: Enter on the focused Jump, or the title's primary key.
- [ ] Tap "Not now", then Jump: a plain run, with no vs line (today's behaviour kept).
- [ ] Pick The Wall on a Show challenge, then Jump: a plain Wall run, with no vs line. Pick The Show again, then Jump: the
  race.
- [ ] A first-visit title with a challenge card still has exactly one filled button above the fold
  (`tests/e2e/first-title.spec.js`'s 0264 check passes, or is updated to name whichever button starts the race).
- [ ] `challenge_play` (`stale: 0`) is counted once for a race started by Jump, the same as for Take.

## Test plan
Extend `tests/e2e/challenge.spec.js`: after the existing Take path, open a second phone context on the same link, tap
`[data-start]`, and assert the ghost, the vs line and the metric. Add a case for Not now followed by Jump, and one for a
course switch followed by Jump.

## Out of scope
The copy on the card, Send it back, and a challenge on another device's app (0253).
