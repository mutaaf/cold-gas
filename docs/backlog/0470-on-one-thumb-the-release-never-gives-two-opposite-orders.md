---
id: 0470
title: On one thumb, the release never gives two opposite orders
status: shipped
priority: P1
size: S
lens: player-feel
created: 2026-12-13
pr: 684
by: critic
---

## Why
A newcomer's first air on a phone is the moment the game has to be clearest. As the car leaves the ledge on a first-visit
one-thumb Show (390×844 touch, Assist), the screen gives two opposite orders at once:
- The guide's cue line says **"LET IT ROLL"** (hands off).
- The big pad says **"HOLD · LAND"** in amber, and the landing ladder's amber box says **"HOLD · LAND"** too.

Evidence: `docs/critique/2026-12-13-2135/newbie/6-carry.jpg`, at 88 ft, falling 7.5 ft/s.

The guide's own rule is "One hint at a time, only when its input is due" (`src/guide.js:1-3`). A thumb that obeys the pad
is then told "LET IT ROLL" while it is already holding, for up to 600 ms:
- **What runs it:** the cue's 600 ms life (`src/main.js:1627`) and the cue line's 400 ms hold (`src/ui.js:91`) keep the
  line up after the press has turned LAND on.
- **Measured:** `obey/pad2.txt` holds "SLIDE AIM" on the pad with "LET IT ROLL" on the cue line from 88 to 73 ft.

Neither order is worth more than the other on one thumb. On production, obeying the pad (hold from the release) landed
**Stuck it 85.3** and **86.7**, and hands-off landed **86.3**. Sinks were 1.21, 1.22 and 1.30 m/s, all Bronze
(`obey/pad2.txt`, `obey/chip.txt`, `newbie/out.txt`). Assist's auto-land flies the roll-out either way
(`src/thumb-words.js:2-7`). So the clash teaches nothing and costs the newcomer a moment of doubt in the air: who do I obey?
- **Funnel:** 2 of the 14-day window's 9 human sessions quit in the run-up, and none has quit in the air yet
  (`funnel-digest.json`). This keeps `quit-air` at zero as phone players arrive.
- **Before this ticket:** the 12-03 critique saw the same pair ("HOLD LAND / LET IT ROLL") and didn't file it.

## What
On one-thumb touch (the only mode where the pad has words), from the release to the touchdown, the cue line and the pad
never ask for opposite things in the same frame. Pick one voice for the roll. Either is acceptable, and the PR says which and
why:
- **(a)** While the guide's `roll` step is due on one thumb, the pad doesn't say "Hold · Land". It is calm, as it is once
  LAND flies (`padState` gets the guide's step, or a `rolling` flag), and the landing ladder's HOLD · LAND box follows the pad.
- **(b)** On one thumb the guide skips `roll` (`guideWords('roll', 'thumb')` is `''`, as `line` already is), since a press
  there only starts LAND sooner. The pad's "Hold · Land" is then the one order.

Either way, a cue that the player's own input has just made stale is cleared on that input. It must not outlive the
press by its 600 ms (`ui.clearCue()` when a guide step goes done on a press, or a shorter life for `roll`).

Modules: `src/guide.js` and/or `src/thumb-words.js`, `src/main.js` (`guideCue`, `syncThumb`), `src/hud-landing.js` if the
box follows the pad. No sim, scorer or vector change.

## Acceptance criteria
- [ ] Unit: for every one-thumb situation in the Show's and the Wall's air (phase `air`, tilted or not, `landOn` false or true,
      held or not), the guide's due step and `padState` never combine "Let it roll" (or any hands-off line) with a pad word
      that starts with "Hold".
- [ ] Unit or e2e: a press that makes the shown guide step done clears that step's cue within one frame (≤ 50 ms of page
      time), never after its 600 ms.
- [ ] e2e at 390×844 touch, first visit (`coldgas_howto = 'new'`), the Show on one thumb, flown by touch: sampled every
      frame from the release to touchdown, no frame shows the cue line's "LET IT ROLL" together with a pad reading
      "HOLD · LAND" (or the ladder's HOLD · LAND box). The same holds when the thumb presses right after the tap.
- [ ] Screenshot at the release (the `6-carry.jpg` beat): one instruction on screen.
- [ ] 1280×720 keys and a pad are unchanged (their guide lines and no pad words): existing `guide` tests pass untouched.
- [ ] `node scripts/naive-players.mjs` 32/32, `node scripts/naive-show.mjs` unchanged, `human-show.mjs 300 assist --cues=new`
      ≥ 95 %; no sim change, so vectors are untouched.

## Test plan
- `tests/unit/guide.test.js` (or a new `guide-pad.test.js`): the situation grid above against `guideStep` + `padState`.
- One e2e in the first-jump spec family (the one that flies the guided Show by touch): per-frame cue line + pad words
  from release to touchdown, hands-off and press-at-release variants.

## Out of scope
- What Assist's auto-land flies, and when (`src/sim/vehicle.js`).
- The `aim` step and the sight (0263).
- Two-thumb touch, keys and pads, which have their own cue lines.
