---
id: 0383
title: The share card's photo shows the car in the stunt, never an empty set or a parked door
status: shipped
priority: P1
size: M
lens: engagement
created: 2026-12-01
pr: 563
by: critic
---

## Why
The share card is the game's ad to the next player (focus 2, reasons to share). 0260 calls its top 860 px "a
photograph of the replay": the moment. On a phone, it isn't one.

This was first filed as 0380 in #542 (critique 2026-11-30 09:36). That PR never merged, and #551 has since taken 0380
for another ticket. This ticket refiles it with production numbers from 2026-12-01 (main `e1b835f`,
`index-oUwvJZNE.js`, `docs/critique/2026-12-01-0337/phone/`).

**What production draws** at 390×844 touch, after each reference run lands, with Share tapped on the sheet:
- **The Show** (`show-card.jpg`): the wall's curve, a gantry and an empty sky. **There's no car in the picture.**
- **The Lineup:**
  - `b-lineup-card.jpg`: a parked car's door and rear wheel fill the frame. There's no air, no row and no roll.
  - `lineup-card.jpg`: the car parked on flat ground under a lamp.
- **The Wall** (`wall-card.jpg`): the car is a small shape at the card's top edge, under the logo.

**Why it happens:** `drawShareCard` (`src/share-card.js:53-69`) copies whatever the live canvas shows when Share is
tapped. That's the results camera. On a portrait phone it then crops to a 1080×860 window. With the card's own crop
arithmetic at 390×844, that window keeps the canvas rows from NDC y **+0.50 to −0.24**.

**Where the car is when Share is tapped**, projected through `__coldgas.camera` (`phone/phone.out.txt`,
`phone/beats.out.txt`; height is the car's angular size over the vertical field of view):

| Course | Car at (NDC x, y) | Distance | Height | In the window? |
| --- | --- | --- | --- | --- |
| Show, run 1 | (−0.20, **−0.52**) | 49.5 m | 11 % | No |
| Show, run 2 | (0.24, **−0.72**) | 48.2 m | 11 % | No |
| Wall | (0.50, 0.35) | 45.6 m | 12 % | Yes, but tiny |
| Lineup, run 1 | (0.00, −0.03) | 33.9 m | 18 % | Yes, but parked |
| Lineup, run 2 | (0.00, 0.44) | **8.2 m** | **89 %** | The door close-up |

What the card gets depends on how long the sheet has been open. It's never the stunt.

**The game already has the shot.** The same runs, mid-flight:
- `b-lineup-03-inverted.png`: wheels-up over the row at the 8.1 m apex.
- `b-show-04-brake.png`: on the down-jets at 3.0 g over the pad.
- The 11-30 Replay frame of the car on the wall.

**The bar:** the moments the real reveal is remembered for are the car in the air: over the lineup, mid-roll, or
upside down on the ramp (REVEAL_RESEARCH §2.1–2.2). The set without the car isn't one of them. A card a friend receives must show the car doing the
stunt its headline names ("The Lineup · 360 · over five").

**Number it moves:** `share`. There have been 0 shares and 0 posts from `human` sessions in the digest window, and no
human run since 11-23 (`funnel-digest.json`). The image is the first thing a recipient sees, before the link.

## What
- **Draw the card from the run's own moment, not from the sheet's live camera.** For example, render one replay frame
  at the stunt's peak into the card's 1080×860 window, then put the live camera back:
  - **The Show and the Wall:** the car inverted under the ledge, or over the row.
  - **The Lineup:** the car at the apex of the roll, over the row.
  - Frame it for the card's own aspect (`src/share-card.js`, `src/main.js` `startCard`, the replay and the director).
- **A wreck** gets the moment of impact, or the car in the air just before it.
- The builder picks the tick. It could be the apex, `card.facts`' inverted or over-roof moment, or the director's hero
  shot. It must be deterministic for a given run.
- Never during a run (0260's rule). The card still renders in under 300 ms on the 4×-throttled profile.
- No change to the sim, the scorer or the card's type and text.

## Acceptance criteria
- [ ] **A pure helper picks the card's tick** from the run's telemetry. Unit-test it on the three references and on one
      wreck: the car is airborne at that tick, or at impact on the wreck.
- [ ] **On the page at 390×844 touch, for each of the Show, the Wall and the Lineup:**
  - The car's projected bounding box, through the camera used for the card, lies wholly inside the card's 1080×860
    window.
  - It's **≥ 15 % and ≤ 60 %** of that window's height.
  - Measure it as `docs/critique/2026-12-01-0337/phone.mjs.txt` does, and assert it in an e2e test.
  - It holds whether Share is tapped 1 s or 10 s after the sheet opens.
- [ ] **The same holds at 1280×720 keyboard.**
- [ ] **Three card JPEGs in the PR,** one per course at 390×844, each showing the car in the stunt.
- [ ] **No change to the score, `ref-hash`** (show `6b2cb98b`, wall `f1b9fab`, lineup `4fc4af6b`) **or the vectors.**
- [ ] **The card's draw time** (`__coldgas.shareCardMs`) stays under 300 ms at 4× CPU (the existing 0260 e2e test).

## Test plan
- A unit test of the tick picker.
- An e2e test that flies each reference at 390×844, taps Share with `navigator.share` stubbed, and asserts the car's
  projected box against the window at two tap delays.

## Out of scope
- The card's type, layout and text (0260, 0377 and 0379 shipped those).
- Video.
- The results camera itself (what the sheet shows behind it).
