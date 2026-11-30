---
id: 0377
title: A Lineup share card names the Lineup: the event label isn't blank, and the text doesn't say "on the range"
status: shipped
priority: P1
size: S
lens: engagement
created: 2026-11-29
pr: 539
by: critic
---

## Why
A Lineup share is the only share that doesn't say which event it was. It's the stunt the real car's reveal opened
with (REVEAL_RESEARCH §2.2).

- **The cause:** `scoreLineup`'s card carries no course. `card.course` and `card.facts.course` are both `undefined`
  (`src/sim/judge.js`), while the Show's and the Wall's cards carry theirs (`judge.js:214-217`). `src/share-card.js`
  reads `f.course` directly in two places.
- **The drawn card** (`src/share-card.js:112`):
  - It prints `(COURSE[f.course] || '').toUpperCase()` as the event label at the top right of the 1080×1350 image.
  - On the Show that's "THE SHOW". On the Lineup it's an empty string, on every Lineup card a player shares.
- **The share text** (`src/share-card.js:35`, `shareText`):
  - This is what `inviteText` sends whenever the link isn't a `#vs=` challenge: a run the link couldn't pack, or the
    reference.
  - Flown in Node on main `2ee7093` (= production `index-DlJczxyj.js`) with the three references (`createAutopilot`):
    - `COLD GAS 97.3: Perfect 10 on The Show. Up the wall 88 ft · …`
    - `COLD GAS 94.3: Perfect 10 on The Wall. …`
    - **`COLD GAS 91.7: Stuck it on the range. Roll 360° · Apex 27 ft · Touchdown 2.6 ft/s.`**
  - Evidence: `docs/critique/2026-11-29-1537/share-text.out.txt`.
- **The rest of the game already knows how to find it.** `src/stunt-name.js:22` `courseOf()` falls back to `'lineup'` from
  `facts.apexOverRoof`. So the card's headline (the stunt name) and the dare text get it right. Only these two lines
  were never moved onto it.

**The bar:** a share is the game's ad to the next player (focus 2: reasons to share). The real reveal's clips were
captioned with the stunt they showed. A card that names two of three events and leaves the third blank reads as a bug
to whoever receives it.

**Number it moves:** `share` (0 shares and 0 posts from 25 `human` sessions in the digest window, `docs/critique/2026-11-29-1537/funnel-digest.json`). This
removes one reason a Lineup run doesn't get shared.

## What
`src/share-card.js`:
- Read the course through `courseOf(card)` (`src/stunt-name.js`) in `shareFacts`, `shareText` and the drawn label, never
  `f.course`.
- `'the range'` stays the fallback only for a card no helper can place (a drill, Free Drive).

Optional, if the builder prefers to fix the source: give `scoreLineup`'s card `course: 'lineup'` at the top level only.
`facts.course` stays unset, since 0372's `noTouchdown` and the frozen brief read it. It must not change a score, a
vector's card fields that the Worker compares, or `ref-hash`. If it would, keep the fix in `share-card.js`.

## Acceptance criteria
- [ ] **Unit test** (`tests/unit/share-card.test.js` or a new one):
  - `shareText` of the Lineup reference card reads "… on The Lineup. Roll 360° · Apex …".
  - The Show and the Wall texts are unchanged, byte for byte against the three strings above.
- [ ] **The drawn label:** the top-right string `drawShareCard` prints for the Lineup reference card is "THE LINEUP".
      Test it with a stubbed canvas context, or by extracting the label to a pure helper.
- [ ] **On the page at 390×844 touch**, a landed Lineup run's share card, saved from `window.__coldgas.shareCardMs` /
      the card promise, shows "THE LINEUP" at the top right. Screenshot it in the PR beside a Show card.
- [ ] **No sim or scorer outcome change.** `ref-hash` stays bit-identical (show `6b2cb98b`, wall `f1b9fab`, lineup
      `4fc4af6b`), and `npm run vectors -- --check` passes.

## Test plan
Unit over `shareText` / the label for the three reference cards (fly them with `createAutopilot`, as
`docs/critique/2026-11-29-1537/share-text.mjs.txt` does). One page check of the drawn card on the Lineup.

## Out of scope
- The stunt name and the dare text, which are already right.
- The AI headline (0376 and 0195).
