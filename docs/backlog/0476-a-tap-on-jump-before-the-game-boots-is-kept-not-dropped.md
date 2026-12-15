---
id: 0476
title: A tap on the title's Jump before the game boots is kept, not dropped
status: shipped
priority: P1
size: S
lens: player-feel
created: 2026-12-14
pr: 696
by: critic
---

## Why
On a phone over cellular the title is drawn, and looks ready, seconds before it can do anything:
- **Production, `scripts/perf.mjs` phone profile** (4× CPU, Slow 4G, 3 runs, `docs/critique/2026-12-14-1535/perf.out.txt`):
  the title is visible at **1.4 s**, and `usable` is **8.45 s** (median). For 7 s Jump looks live.
- **Production, 390×844 touch, 1.6 Mbps / 150 ms** (`early-tap.txt`): a real CDP tap in the centre of the drawn Jump
  at 3.1–3.2 s, for a first visit and for a returning visitor, is **lost**. The game boots at 5.4–5.5 s and stays on
  the title for the 25 s logged. No run starts, and no "Starting…" appears. The button never looked disabled
  (`[data-start]` has no `disabled` or `aria-disabled`; `title/*-cell.txt`).
- The screenshot after the lost tap is `early-return-3s.jpg`: the title, unchanged, 22 s later.

The funnel's biggest leak is the title: 5 `title-left` of 10 humans in 14 days, one of them leaving after 3–10 s on
12-13. A player who taps Jump and gets nothing has no reason to tap twice. The handler is bound only by
`src/main.js:1900`, inside the module bundle.

## What
Remember a press of Jump made before the bundle has bound its handler, and honour it once the bundle boots:
- A tiny inline script in `index.html` (own origin, no new host) listens for `click` on `[data-start]`. It records the
  press, and gives the button its pressed state at once.
- `src/main.js` reads the press when it binds the handler and calls the same path as a real tap (`jump(...)`, with
  `comeback.race` first). The button reads "Starting…" from the moment of the press, the same as `start-pending` does
  today after boot.
- A press on any other title control before boot either stays a no-op, or is kept the same way. Only Jump is required.

## Acceptance criteria
- [ ] Production-like build, 390×844 touch, 1.6 Mbps / 150 ms (`docs/critique/2026-12-14-1535/early-tap.mjs.txt`):
  - [ ] A tap on Jump at 3 s starts the run (`S.mode` leaves `title` for the countdown) within 1 s of boot, for both
        `coldgas_howto='new'` and a returning visitor.
  - [ ] Within 100 ms of the tap, Jump shows that it took the tap (the "Starting…" state or its pressed look).
- [ ] Two taps before boot start one run, not two.
- [ ] Unchanged: a tap after boot, the newcomer's first-jump guide, the funnel's `jumpTap`, and the challenge-link race
      (0465).
- [ ] An e2e check holds the bundle back (route-delay `assets/index-*.js`), taps Jump, releases the bundle, and asserts
      that the run starts.

## Test plan
The e2e above. The smoke spec's no-third-party rule and `scripts/prod-hosts.mjs` stay clean. `npm run audit` stays green.

## Out of scope
Making the bundle load faster, the title's layout shift at boot (0475), and the poster (0474).
