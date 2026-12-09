---
id: 0455
title: LIFT held from Go on the Show or the Wall never rockets the car 176 m straight up off the pad
status: shipped
priority: P0
size: M
lens: authenticity
created: 2026-12-08
pr: 639
by: critic
---

## Why
On production, at 1440×900 on keys, a player who taps Jump and then holds **Space** leaves the pad straight up. The HUD
says **01 RUN-UP** the whole time (`docs/critique/2026-12-08-2140/desk/`):
- **0.6 s:** 3.2 g, 10.2 ft (`01-live-drive.jpg`)
- **2.0 s:** 116 ft at 77 mph (`03-live-drive.jpg`)
- **7.6 s:** **562 ft (171 m)**, with N₂ down from 518 lb to 26 lb (`11-live-drive.jpg`)
- **13.9 s:** falling at 124 mph (`20-live-drive.jpg`)
- **18.3 s:** on the pad, 77 % WRECKED (`28-live-drive.jpg`)

The sim alone, deterministic (`lift-from-go.mjs.txt` → `lift-from-go.out.txt`), gives the same result on all 8 Show
and Wall combinations (Assist off/on × throttle off/on):
- The car peaks at **176.1–176.5 m at t ≈ 7.9 s**, still in phase `drive`, at z ≈ −6, before the Wall.
- It hits the pad at **57.4 m/s (207 km/h)**.
- It dumps the tank: 297 kg at Go, 2.9 kg left.
- It scores **Wrecked, 2.7–11**.
- The Lineup does the same from the line: 176 m.

The sheet's coach then says **"Stopped on the climb · You stopped before the Wall · Keep holding ↑…"**. The player was
579 ft above the Wall, and the coach doesn't name the one thing they did.

Space is the first key a desktop newcomer presses after a button that says **Jump**. A gamepad's A/RT is the same input
(`src/input.js:395,410,418`). The thumb pad isn't affected: a held pad on the run-up is the throttle (`follow/out.txt`,
"HOLD TO ACCELERATE").

The real car never did this. On the Show it left the pad only by the Wall: it released from the inverted ledge, and
"No ramp momentum was involved" (docs/REVEAL_RESEARCH.md:179). Its only lift-off from flat ground was the kickflip, which
rolled at **about 4–7 m** (ESTIMATE, :208). The research also says **"No drift and no sustained hover demo. Hovering only
happened during landings"** (:210). A one-key, 579 ft vertical climb on the run-up isn't a stunt from the reveal. It's
a rocket. The game already caps the Lineup's own lift-off in Assist at the kickflip's height (0362, `src/lift-off.js`
`LIFT_OFF_APEX` 7.25 m). On the Show and the Wall, the courses whose stunt starts on the Wall, nothing caps it.

Funnel: `run-wrecked` / `run` on `ctl-keys` and pad sessions. Every human session in the window decided its runs on keys
or a pad (0275's 11-18 count). A first run that ends 579 ft up and wrecked, with "Stopped on the climb", is the run a
newcomer quits after.

## What
`src/input.js` with `src/lift-off.js` (or the sim's Assist in `src/sim/run.js`, whichever owns it cleanly). On the Show
and the Wall, LIFT pressed on the run-up (phase `drive`, before the Wall) doesn't climb the car off the pad:
- **Assist:** LIFT does nothing until the car is on the Wall, where Space is RELEASE.
- **Pro:** reuse 0362's lift-off burn. Capped at `LIFT_OFF_APEX`, it is the most the real car ever lifted off flat ground.

The Builder picks which, and says why in the PR. Either way, `src/sim/coach.js` names a run whose car left the pad before
the Wall ("You lifted off the pad before the Wall: LIFT is for the ledge"), never "Stopped on the climb". If the cap
lives in the sim, it changes scores: bump `SIM_VERSION`/vectors per AGENTS.md, and keep the reference runs (Show 97.3,
Wall 94.3, Lineup 91.7) to the tick.

## Acceptance criteria
- [ ] `node docs/critique/2026-12-08-2140/lift-from-go.mjs.txt` (copied to `.mjs`), driven through the same input path a
      held Space takes (or as a unit test with the input layer): on the Show and the Wall, Assist on, LIFT held from Go
      peaks at **≤ 7.25 m** before the Wall in every combination (it's 176 m today). It never reads phase `drive` above
      10 m.
- [ ] Production or preview, 1440×900 keys: Jump, then hold Space from Go. The HUD's ALT never reads over 24 ft
      (7.25 m) on 01 RUN-UP. The run reaches the Wall, or ends with a sheet whose first coach line names the lift-off,
      not "Stopped on the climb". Screenshots.
- [ ] A held pad A/RT from Go behaves the same (unit test on the input layer).
- [ ] The phone at 390×844 is unchanged: the first-visit pad-follower still sticks the Show
      (`docs/critique/2026-12-08-2140/follow.mjs.txt`).
- [ ] Gates: `naive-players` 32/32, `naive-show` 54/54, and the Lineup's 0362 lift-off is unchanged.

## Test plan
- A unit test in the input/lift-off layer: Space (and pad A) held from tick 0 on `show` and `wall`, Assist on and off,
  shows max height ≤ 7.25 m before the Wall.
- A coach unit test: that run's first item isn't `stopped-climb`.

## Out of scope
The Lineup, which has its own lift-off (0362). Free Drive and the Sandbox, where flying anywhere is the point. The
thruster model and the gas budget: the sim's 3.3 T/W braking peak is right for landings, and what's wrong is when the
game lets it fire.
