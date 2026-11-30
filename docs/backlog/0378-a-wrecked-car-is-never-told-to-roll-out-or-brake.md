---
id: 0378
title: Once the valves shut, no HUD word, cue or tape tells the wreck to roll out, brake or hold LAND
status: shipped
priority: P1
size: S
lens: player-feel
created: 2026-11-29
pr: 543
by: critic
---

## Why
0361 made the wreck physical: from the tick the HUD says WRECKED, the crash sensor shuts every valve (`src/sim/run.js:273`,
`car.valvesShut`). Production `5bb2a75` passes that bar (0 nozzle frames after the wreck, was 74). But the flight HUD
never learned it. It still coaches the dead car as if it could fly. Here is the critic's wreck on production (the Show
reference to the first air tick, then Pro with nothing held), with sim and director stepped together at 1/60 s
(`docs/critique/2026-11-29-2200/wreck-hud.mjs.txt`, `wreck-hud-phone.out.txt`):
- **390×844:** for **36 frames (0.58 s)** after WRECKED, the landing panel (`[data-descent]`) stays up while the car
  tumbles on the row. In every one of those 36 frames, four HUD elements give orders the car can't carry out:
  - The state box says **"Roll out · now"**.
  - The roll cue says **"ROLL ← 180°"**.
  - The live cue says **"Roll out: stick · let go early"**.
  - The tape shows a **BRAKE** line (6–27 m).
- **The screenshot** (`phone/phone-wreck-hud-dt0.3.png`): a red "ROLL OUT NOW" box sits two lines under "07 WRECKED"
  and "WRECKED 66 %". The LIFT button is still drawn over an upside-down car with no gas to give.
- **Desktop 1440×900** shows the same at +0.5 s (`desk/wreck2-dt0.5.png`): "ROLL OUT · NOW", with "BRAKE 24 ft · 8 m"
  beside "DAMAGE 66 % WRECKED".

**The cause:**
- `syncHud` (`src/main.js:1257`) shows the panel whenever the phase is `air`.
- `stateWord` (`src/hud-landing.js:202`) and the cue chain (`src/main.js:1505-1522`) read the attitude and the band,
  never `car.valvesShut`.
- In Assist, the same chain would say "Hold LAND: it rolls you out and brakes" (`:1512`). On one thumb, the pad's words
  come from `THUMB_WORD` / `THUMB_LANDING`.

**The bar:**
- A real car's crash sensor kills the controls in tens of milliseconds (0361's ESTIMATE, ≈ 30 ms), and its display
  doesn't then tell the driver to steer out.
- The crash is Wreck Club's punchline. While it plays, the HUD should call the wreck and stop coaching.
- Telling a player "Roll out · now" while the input is dead teaches them that the controls failed them. That's the
  opposite of the honest "Never braked" the sheet then gives.

## What
- When `S.run.car.valvesShut` latches, the live HUD switches to its wreck state on the next frame, like a crash that
  has already ended (0072's `crashStep`):
  - The landing panel hides, or holds a "WRECKED" word with no BRAKE line, no sink limit and no roll cue.
  - `cue_` gives no control prompt.
  - The one-thumb pad shows no "Hold · Land" / "Slide · Aim".
  - The touch flight buttons (LIFT, BOOST, LAND, the stick) dim or hide. No input does anything, and the buttons
    should say so.
- Touches `src/main.js` (syncHud and the cue chain), `src/hud-landing.js` (`update` / `stateWord`) and the pad's words
  (`src/thumb-words.js` / `src/onethumb.js` display only).
- No sim or scorer change.

## Acceptance criteria
- [ ] Re-run `docs/critique/2026-11-29-2200/wreck-hud.mjs.txt` on the PR's preview, phone and desk. It must print
      `panelFrames` 0, or every shown frame's `state` must be a wreck word. The `words` map must not contain "Roll out",
      "ROLL ←/→", "BRAKE <n>", "Hold" or "LAND" for any frame after the wreck. Today it prints 36 of 36 such frames on
      the phone.
- [ ] The same in Assist, with an airborne Assist wreck, e.g. a Lineup keys wreck that is still in the air at the latch.
      The 14 on-their-wheels wrecks of `flyKeysLineup` seed 777 never show the panel, so they don't count. Also with
      one thumb, on a run that reaches WRECKED. Neither "Hold LAND…" nor the pad's "Hold · Land" / "Landing" may show
      after the latch.
- [ ] A unit test on `stateWord` (or its replacement): with the valves shut it returns no control instruction for any
      status / upY / thumb / land combination.
- [ ] A crash that isn't a wreck (damage < 59.5 %, e.g. a Rough landing) keeps today's HUD to touchdown, unchanged.
      Show the reference's HUD frames before and after.
- [ ] Screenshots at +0.1 s and +0.3 s after WRECKED, at 390×844 touch and 1280×720 keys. They show the wreck called,
      with no roll-out or brake prompt and no live flight buttons.
- [ ] `npm run audit` green. Flicker budget for the phone HUD scenarios touched. `ref-hash` bit-identical (show
      `6b2cb98b`, wall `f1b9fab`, lineup `4fc4af6b`).

## Test plan
- Unit: `stateWord` / the cue chooser with `valvesShut` (pure functions; extract the cue chooser if needed).
- E2E: a spec flies the critic's wreck at 390×844 and asserts no `[data-d-state]` / `[data-cue].on` /
  `[data-thumb-verb]` instruction after `S.run.car.valvesShut`.

## Out of scope
- The aftermath's camera, the sheet and the coach: they already read the wreck.
- The ghost car that crosses the crash shot (`desk/wreck2-dt0.5.png`): observed, not this ticket.
