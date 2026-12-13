---
id: 0469
title: On a phone, the title's "Play today's" lends the day's tier to a one-thumb player, never saves it
status: shipped
priority: P1
size: S
lens: player-feel
created: 2026-12-13
pr: PRNUM
by: critic
---

## Why
0468 (#674) fixed the sheet's "Try it on Pro": on a one-thumb phone it now lends Pro for the Daily. Home gives Assist and
the one thumb back, and a wreck offers "Back to Assist". It passes live (`docs/critique/2026-12-13-1535/rr/out.txt`).

The title's own Daily card is the bigger door, and it still does what the sheet button did before #674. #674's PR body
says so ("The title's own 'Play today's' on a Pro day still saves Pro on a one-thumb phone … Worth a Scout ticket"). No
ticket was opened. Measured on production (`index-DCg8QjcB.js` = main `f62de69`). Setup: 390×844 touch, first visit,
clock on the pro-wall day (2026-12-12), the Show flown by the reference and handed back at touchdown, then Home, then the
card's "Play today's" (`docs/critique/2026-12-13-1535/title/out.txt`, `title.mjs.txt`):

- **Before the tap:** the title reads "CONTROLS One-thumb · ASSIST On", with `tier: assist`, `scheme: thumb` and
  `coldgas_tier: assist`. The card says "Score 72+ on Pro or Advanced". Nothing on it says the controls will change.
- **The tap:** the run starts at `tier: pro`, `scheme: classic`, and `coldgas_tier` is now **`pro`** with `lentTier: null`.
  The cause is `src/comeback.js:98`: `o.setTier(obj.tier)`, persisted, with no lend. The countdown does name the new pad
  ("Pro pad: hold GO · tap RELEASE · hold LIFT at the BRAKE line", from #674's switch line), and that part is right.
- **The one-thumb hand** (hold to climb, lift at the ledge, tap, hold to land, real CDP touch) wrecks: **Wrecked · 22.3**.
  The sheet has Retry and **no "Back to Assist"** (`lendBack: false`, `title/2-sheet.jpg`), because nothing was lent.
- **Home:** the title now reads "**CONTROLS One-thumb**" beside "**ASSIST Off · Pro**" (`title/3-title-after.jpg`). The
  plain Jump on any course then flies `tier: pro` on the `classic` pad (`plain jump after`). So the Controls row says
  One-thumb, and the next run flies the full pad. The player chose neither. The only ways back are the tier picker, or
  three wrecks before Adapt's step-down (`src/adapt.js:19`).

Same player, same day, two doors to the same Daily. The sheet's door lends Pro. The title's door, which a returning phone
player sees first, keeps the player on Pro for good. Pro days are rare (3 of the next 60: 2027-01-12, 01-20 and 01-22,
`docs/critique/2026-12-13-1535/tier-days.txt`). But on each one, every one-thumb phone player who taps the title's Daily
lands here. The funnel's phone players are the ones the focus is for.

## What
- **The title's Daily lends, the way the sheet's does.** In `comeback.js`'s `data-daily-play` handler, when the day's tier
  is set from Assist, call through to the same lend `goDaily` uses (`src/main.js:1969-1971`): touch with
  `touchSet.scheme === 'thumb'` and `S.tier === 'assist'` → `setTier(tier, { auto: true, persist: false })` and
  `S.lentTier = savedTier()`. Expose it to comeback as one option (e.g. `o.lendTier(tier)`, falling back to `o.setTier`).
  Don't duplicate the rule. Everything downstream already handles `S.lentTier`: Retry keeps it, `toTitle()` gives it back,
  a wreck shows "Back to Assist", and Adapt's step-down and its Undo respect it.
- **Keys unchanged.** On a keyboard, or on touch with the classic scheme, "Play today's" keeps today's rule (it saves the
  tier), as 0467 and 0468 left it for the keys.
- **Touches:** `src/comeback.js` (the Play today's handler), `src/main.js` (pass the lend in the `createComeback` options:
  factor `goDaily`'s two lines into a `lendOrSet(tier)` helper both use).

## Acceptance criteria
- [ ] 390×844 touch, first visit, on a `pro-wall` day (clock stubbed), the Show landed, then Home, then the title's "Play
  today's". The run flies `tier: pro`, `localStorage.coldgas_tier` stays `assist`, and `S.lentTier === 'assist'`. Shown by
  e2e.
- [ ] That run wrecked: the sheet shows one quiet "Back to Assist" link, and exactly one filled button. Retry flies Pro
  again.
- [ ] Then Home: the title reads "ASSIST On" and "CONTROLS One-thumb", and the next plain Jump flies `tier: assist` on the
  `thumb` scheme. A screenshot of the title goes in the PR.
- [ ] 1280×720 keys: "Play today's" on the Pro day still sets and saves Pro (`coldgas_tier: pro`), as before. Touch with
  the classic scheme does the same. Unit or e2e.
- [ ] Unit (`tests/unit/comeback.test.js`): on a tier day from Assist, the Play today's handler calls the lend option
  with the day's tier, not a persisted `setTier`.
- [ ] Determinism, 32/32 naive landings and the vectors are unchanged. This is UI only.

## Test plan
- **Unit:** the comeback handler's call (lend vs set) on a tier day, from Assist and from Pro.
- **E2E:** extend `tests/e2e/daily-hand.spec.js`'s 0468 test, or add a sibling (one page, its own timeout, per LESSONS
  2026-12-13). Title → Play today's on the pro-wall day → wreck (`card.facts.crashed`, as the 0468 test does) → Back to
  Assist visible → Home → assert the toggles and `coldgas_tier`.
- **Live:** re-run `docs/critique/2026-12-13-1535/title.mjs.txt` against production.

## Out of scope
- Whether the title's Daily card should say, before the tap, that the controls change. The countdown's switch line (0468)
  already names the pad.
- The one-thumb scheme flying Pro, and the 72 bar (0182).
- Challenge links' borrowed tier (0251), which already gives the tier back.
