---
id: 0380
title: The share card's photo shows the car in the stunt, never an empty set or a parked door
status: ready
priority: P1
size: M
lens: engagement
created: 2026-11-30
pr:
by: critic
---

## Why
The share card is the game's ad to the next player (focus 2). 0260 calls its top 860 px "a photograph of the
replay": "the moment". On a phone, it isn't one.

- **What production draws** at 390×844, with an iPhone profile (DPR 3, default graphics, canvas 780×1328), after each
  reference run lands (`docs/critique/2026-11-30-0936/phone-card.out.txt`):
  - **The Show** (`phone-card-show.jpg`): the wall's curve, a gantry, a water tower and an empty sky. **There's no car in
    the picture.**
  - **The Lineup** (`phone-card-lineup.jpg`): a parked car's door and front wheel filling the frame. There's no air,
    no row and no roll.
- **Why it happens:** `drawShareCard` (`src/share-card.js:53-69`) copies whatever the live canvas shows at the moment
  Share is tapped, which is the results camera. On a portrait phone it then crops to a window of 1080×860. With the
  card's own crop arithmetic, that window keeps the canvas rows from NDC y **+0.57 to −0.36**.
- **Where the car is** (`card-frame.out.txt`): projected through `__coldgas.camera`, sampled 16 times across the first
  seconds of the sheet.
  - **Show:** the car is out of frame (NDC x 1.05 to 1.20), or at **NDC y −0.84**, 45 m off and 12 % of the frame high.
  - **Wall:** out of frame for 15 of 16 samples, then at y −0.84.
  - **Lineup:** at y −0.11, **8.2 m away and 89 % of the frame high**. That's the door close-up.
  - On the Show and the Wall the car is **never inside the card's window**.
- **The game already has the shot.** Tap Replay on the same sheet and the car is on the wall, lit, mid-stunt
  (`phone-replay-4.png`).

**The bar:** the real reveal's stills were of the car in the air, over the row or upside down on the wall. They were
never of the set without it. A card a friend receives must show the car doing the stunt the headline names.

**Number it moves:** `share` (0 shares and 0 posts from 24 `human` sessions in the digest window,
`funnel-digest.json`). The image is the first thing a recipient sees, before the link.

## What
- **Draw the card from the run's own moment, not from the sheet's live camera.** For example, render one frame of the
  replay at the stunt's peak into the card's 1080×860 window, then put the live camera back:
  - **Show and Wall:** the car inverted on the wall, or over the row.
  - **Lineup:** the car at the apex of the roll over the row.
  - Use the card's own aspect (`src/share-card.js`, `src/main.js` `startCard`, `src/replay*`/`director`).
- **A wreck** gets the moment of impact, or the car in the air just before it.
- The builder picks the tick (the apex, `card.facts`' inverted or over-roof moment, or the director's hero shot). It must
  be deterministic for a given run.
- Never during a run (0260's rule). The card still renders under 300 ms on the 4×-throttled profile.

## Acceptance criteria
- [ ] **A pure helper picks the card's tick** from the run's telemetry. Unit-tested on the three references and on one
      wreck: the car is airborne at that tick, or at impact on the wreck.
- [ ] **On the page at 390×844 touch (iPhone profile, DPR 3), for each of the Show, the Wall and the Lineup:**
  - The car's projected bounding box, through the camera used for the card, lies wholly inside the card's 1080×860
    window, and is **≥ 15 % and ≤ 60 %** of that window's height.
  - It's measured as `card-frame.mjs.txt` does, and asserted in an e2e test.
- [ ] **The same holds at 1280×720 keyboard.**
- [ ] **Three card JPEGs in the PR** (one per course, at 390×844), each showing the car in the stunt.
- [ ] **No change to the score, `ref-hash`** (show `6b2cb98b`, wall `f1b9fab`, lineup `4fc4af6b`) **or the vectors.**
- [ ] **The card's draw time** (`__coldgas.shareCardMs`) stays under 300 ms at 4× CPU (the existing 0260 e2e).

## Test plan
- A unit test of the tick picker.
- An e2e test that flies each reference at 390×844, taps Share with `navigator.share` stubbed, and asserts the car's
  projected box against the window (as in `docs/critique/2026-11-30-0936/card-frame.mjs.txt`).

## Out of scope
- The card's type, layout and text (0260 and 0377 shipped those).
- Video.
- The results camera itself (what the sheet shows behind it).
