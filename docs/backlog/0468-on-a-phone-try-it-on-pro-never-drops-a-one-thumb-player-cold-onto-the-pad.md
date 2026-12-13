---
id: 0468
title: On a phone, "Try it on Pro" never drops a one-thumb player onto the full pad cold
status: shipped
priority: P1
size: M
lens: player-feel
created: 2026-12-13
pr: 674
by: critic
---

## Why
0467 (#670) gave the Pro day's sheet a quiet "Try it on Pro" button. On a phone it is the only route to Pro a new player
ever sees, and it leads somewhere they have never been. One tap changes three things at once, and the game says nothing
about any of them:

- **The controls change.** One-thumb flies Assist only (`src/main.js:775`, `:1444`), so the Pro run starts on the classic
  pad. Before the tap, the run had one 132×132 HOLD button. After it, the pad has STEER, GO (104×104) and BRAKE, then
  RELEASE, LIFT and BOOST (`docs/critique/2026-12-13-0335/rr/out.txt`: `scheme: "thumb"` → `"classic"`).
- **The countdown coaches the controls that just went away.** On the Pro run's countdown, the tip reads "**TIP: AIM FOR THE
  RINGS: HOLDING THE PAD IN THE AIR, SLIDE ONTO THE AMBER DOT**", over a pad that has no such gesture
  (`habit/0-countdown.jpg`). That's the previous sheet's NEXT RUN line, worded for the one-thumb (`src/main.js:815`),
  shown at the next start whatever its tier or scheme (`:607`).
- **Pro becomes the player's tier.** It's saved (`localStorage coldgas_tier = "pro"`), and the title reads "ASSIST Off ·
  Pro" with "CONTROLS One-thumb" beside it. Every later Jump, on any course, flies Pro on the full pad (`rr/out.txt`,
  title after).

**What a one-thumb hand then does** (production `index-CHD3zn8i.js`, 390×844, first visit, clock on the Pro day; the Show
and the Wall flown by the reference and handed back at touchdown; the Pro run flown by a real touch, `habit.mjs.txt`).
The hand does the only thing it has learned: hold the big button to climb, lift at the ledge, tap, hold to land.
- The car climbs (GO is under the same thumb) and goes off the ledge. In the air the pad shows LIFT and BOOST, and the
  cue reads "ROLL OUT: STICK · LET GO EARLY".
- Holding where the button was does nothing useful. The run ends **Wrecked · 23.0 · TOTAL DESTRUCTION ON THE WALL**
  (`habit/4-sheet.jpg`, `habit/out.txt`).
- Its sheet offers Retry, on Pro. The auto step-down comes after 3 crashes on a tier (`src/adapt.js:19`).

Two gold landings, one tap on the game's own suggestion, and then a wreck on controls nobody showed the player. That isn't
skill showing in the score (focus item 1). It's a trap.

The Pro day's 72 bar was set on keys only. Its reach population is "keys, Pro, 1.0 cues" (`scripts/lib/daily-reach.mjs:46`):
43 % of keyboard Pro flights meet it (`src/daily.js:58`). Nobody has measured Pro on the touch pad, so nobody knows what the
button offers a phone player.

## What
- **Say the switch before the run.** When a run's scheme or tier differs from the last run's (here: one-thumb Assist →
  classic Pro), the countdown names the new controls in one line, worded for the pad on screen. For example: "Pro · the
  full pad: hold GO, tap RELEASE at the lip, hold LIFT at the BRAKE line". The Builder writes the words, from the existing
  cue vocabulary.
- **No stale tips.** A tip worded for another scheme or tier than the run's is dropped, never shown (`src/main.js:607`,
  `:815`). Store the context it was worded for, and compare it at the start.
- **The sheet's Pro is for the Daily.** On touch with the one-thumb scheme, the tier the button sets lasts while the
  player stays on the Daily (Retry keeps it). Next jump, Home, or a wreck's sheet gives back the player's own tier and
  scheme, the way 0251 gives back a challenge's borrowed tier (`setTier(…, { persist: false })`, `ch.prevTier`). A wrecked
  Pro run from the button offers "Back to Assist" as a quiet link (not a filled button) beside Retry.
- **Measure it.** Add a touch-Pro population to `scripts/lib/daily-reach.mjs`, or say in the PR why it can't be modelled
  yet. Report the share of phone Pro flights that meet `pro-wall`.
- **Touches:** `src/main.js` (start cue, tip context, goDaily), `src/comeback.js` (the button's tier handling), and
  `scripts/lib/daily-reach.mjs`.

## Acceptance criteria
- [x] 390×844 touch, first visit, on a `pro-wall` day (clock stubbed): Show → Next jump → Wall (Assist) → tap "Try it on
  Pro". The countdown cue names GO and RELEASE (the pad on screen), and the strings "slide onto the amber dot" / "holding
  the pad" are never shown during that run. Shown by e2e and a screenshot.
- [x] Unit: a tip worded for `scheme: thumb` is never shown at the start of a `classic` run, or of one on a different
  tier (pointer context compared at the start).
- [x] Phone: after a Pro run started from the button (landed or wrecked), Home shows the title with "ASSIST On" and
  "CONTROLS One-thumb", and `localStorage.coldgas_tier` is still the player's own tier (`assist`). Retry from the Pro sheet
  still flies Pro.
- [x] Phone: a wrecked Pro run started from the button shows one quiet "Back to Assist" (or similar) link. Tapping it
  starts a one-thumb Assist run on the same course. The sheet still has exactly one filled button.
- [x] 1280×720 keys: unchanged from 0467. Enter on the focused button flies Pro, and the keyboard player's tier choice
  follows 0467's rule (the keys need no scheme switch). The tier persistence on keys is the Builder's call; say it in the PR.
- [x] `node scripts/daily-reach.mjs` prints a touch-Pro row for `pro-wall` (n ≥ 150), or the PR explains why not. The
  number goes in the PR body.
- [x] Determinism, 32/32 naive landings and the vectors are unchanged. This is UI only.

## Test plan
- **Unit:** the tip-context check (a thumb-worded tip is dropped on a classic or Pro start), and the button's tier not
  persisted on touch-thumb.
- **E2E:** extend `tests/e2e/daily-hand.spec.js`'s 0467 test: assert the Pro countdown cue's words, no "amber dot", then
  `toTitle()` and assert the Assist toggle and `coldgas_tier`.
- **Live:** `docs/critique/2026-12-13-0335/habit.mjs.txt` is the probe to re-run.

## Out of scope
- Whether the Pro day should exist on phones, and its 72 bar (0182).
- The one-thumb scheme flying Pro.
- The auto step-down's count (`STEP_DOWN_AFTER`).
