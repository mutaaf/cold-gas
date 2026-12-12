---
id: 0464
title: The HUD's last step names the same end the sheet does (a wreck on the row never drops to CONTACT, a splash never reads WRECKED)
status: ready
priority: P1
size: S
lens: player-feel
created: 2026-12-12
pr:
by: critic
---

## Why
A crash is part of the core loop: one of the seven human runs in the funnel so far ended wrecked
(`run-wrecked`, 2026-12-04), and every newcomer crashes before they stick one. Right after the hit, the
HUD's timeline and the results sheet name what happened. Today they say different things on 4 of 15
crash cases, and on a wreck the HUD *backs off* mid-beat. Measured 2026-12-12 on production
`index-BaBViI7s.js` (main `906fb00`), docs/critique/2026-12-12-0335.md:

- **Lineup jump too low (`createAutopilot('lineup', { apex: 2.5 })`), 390×844 touch.** The car lands on
  the row. The rail reads **`05 WRECKED`** at T+11.3 and T+11.6 (`docs/critique/2026-12-12-0335/crash-phone/crash-rollover-a-impact.jpg`,
  `-b-beat.jpg`). When the run is called it changes to **`05 CONTACT`**, under **WRECKED 73 %** in red
  (`-c-tumble.jpg`, `-d-after.jpg`). The sheet says **Wrecked 30.7**.
- **Lineup half roll into the water (`{ rolls: 0.5 }`).** The rail reads `05 WRECKED` all the way down
  (`crash-nose-in-*.jpg`). The sheet says **Splash 23**. The HUD never says SPLASH.
- In the sim (`crash-step.out.txt`, probe `crash-step.mjs.txt`): `crashStep(card)` disagrees with
  `card.verdict` for Lineup `apex 2` (Wrecked → step Contact), `apex 2.5` (same), `rolls 0.5` (Splash →
  step Wrecked) and full throttle (Wrecked → step Contact). The Show cases agree.

The cause is the order of the checks. `crashStep` (`src/ui.js:24`) tests flipped, then contact, then
damage ≥ `WRECK_PCT`, and has no splash at all. The judge decides the verdict with splash first, then
wrecked, then contact (`src/sim/judge.js:200-203` for the Show and the Wall, `:308` for the Lineup). The
live HUD (`src/main.js:1286`) already shows WRECKED at touchdown once damage passes 60 %, so the
called end goes backwards from it. The real stunt team calls one end, once. A rail that says WRECKED,
then CONTACT, over a card that says Wrecked reads as a game unsure what it saw.

## What
- `crashStep` (`src/ui.js`) names the end with the judge's own order: Fell off, Splash, Wrecked, then
  Flipped, then Contact, then Crash/Stalled. Or it derives the step from `card.verdict` for every crash
  verdict, which keeps one source of truth.
- The live step at touchdown (`src/main.js:1286`) and the called step never move to a gentler word once
  WRECKED has shown.
- Touches `src/ui.js` (and possibly `src/main.js`). No sim, scorer or vector change.

## Acceptance criteria
- [ ] For every crash card, `crashStep(card)` names the sheet's verdict. Splash → `Splash`, Wrecked →
      `Wrecked`, Contact → `Contact`, Fell off the wall → `Fell off`, Rolled over → `Flipped` (or
      `Rolled over`). Prove it on at least these runs: Lineup `{apex:2}`, `{apex:2.5}`, `{apex:3}`,
      `{rolls:0.5}`, `{rolls:1.25}`, Lineup full throttle, Show `{carry:3}`, `{carry:5}`, and the zeroed-input
      Show wreck from `tests/unit/crash-step.test.js`.
- [ ] On production at 390×844 touch, the Lineup `{apex:2.5}` run's rail reads `05 WRECKED` from the hit
      to the sheet, never `CONTACT`. The `{rolls:0.5}` run's rail ends on `SPLASH`. Screenshots in the PR.
- [ ] A clean end still reads TOUCHDOWN. `crashStep` returns `''` for the three reference runs.
- [ ] The same at 1280×720 keyboard (the full HUD's timeline).
- [ ] No frame-time regression (e2e perf probe within budget). Scores, vectors and `naive-players`
      32/32 unchanged.

## Test plan
Extend `tests/unit/crash-step.test.js` with the runs above. For each, assert that `crashStep(card)`
matches the verdict, and add a fact-only case with `contact: true, damagePct: WRECK_PCT` → `Wrecked` and
`splash: true` → `Splash`. Update the existing `contact: true` → `Contact` line only where damage stays
under `WRECK_PCT`.

## Out of scope
The verdict words themselves and the judge's order (`src/sim/judge.js` stays as it is). The damage
panel's percentage. The coach's crash lines (0378).
