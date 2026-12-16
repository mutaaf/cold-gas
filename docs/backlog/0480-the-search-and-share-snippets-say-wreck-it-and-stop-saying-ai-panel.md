---
id: 0480
title: The search and share snippets say "Stick it, or wreck it", and stop calling the game "judged by an AI panel"
status: ready
priority: P1
size: S
lens: engagement
created: 2026-12-16
pr:
by: scout
---

## Why
The title (0444) now promises "Ten thrusters. One roll. Stick it, or wreck it." but the first thing a new player meets, the
search result and the link preview a friend's share opens, still says `A minimal 3D stunt game judged by an AI panel`
(`index.html` line 7) and, for the og/twitter cards and the manifest, `Stick the landing` / `three judges score it`
(`index.html` lines 63 and 71, `public/manifest.webmanifest` line 5). Since the operator's Wreck Club call (2026-11-13,
AGENTS.md §1, §3.5½) the default voice is the game's own authored crew, and a model is called only when a player asks, so
"judged by an AI panel" is both the old pitch and no longer how the game works. Funnel (14 days to 2026-12-16): 9 `visit-new`
for 13 human sessions and 4 of 9 left the title without a run; every one of them read the snippet first. Number to move:
`visit-new` → `jump-tap` (and, with 0365, `visit-return`).

## What
- `index.html`: `<meta name="description">`, `og:description` and `twitter:description` become one line in the new voice
  (≤ 155 characters, e.g. `Ten cold-gas thrusters. One roll. Stick it, or wreck it. A free 3D stunt game on a backlot, scored by our own stunt crew.`). No
  brand, no real model name, no claim the game doesn't keep (nothing about an AI unless a player asks).
- `public/manifest.webmanifest` `description` says the same thing, shorter.
- `public/guide/`, `public/beta/`, `public/privacy/` descriptions: change only where they repeat "judged by an AI panel" as the
  default (grep first; leave the guide's explanation of the judges and the "Ask the AI panel" button alone).
- No change to the og image (`public/og.png` is rendered by `scripts/brand.mjs`).

## Acceptance criteria
- [ ] `grep -rn "judged by an AI panel" index.html public` finds nothing.
- [ ] `description`, `og:description` and `twitter:description` carry the same sentence and are ≤ 155 characters; the manifest
      description is ≤ 120.
- [ ] The text names "wreck" and no real brand or model name (`tests/unit/` already scans for brands: keep it green).
- [ ] The smoke test is unchanged and green (zero console errors, own-origin only).
- [ ] `tests/unit/privacy.test.js` still passes (the privacy page's analytics wording is untouched).

## Test plan
Add `tests/unit/meta-copy.test.js`: read `index.html` and `manifest.webmanifest`, assert the three descriptions are equal,
within the length limits, contain `wreck`, and do not contain `AI panel`.

## Out of scope
A new og image; sitemap, robots or structured data (0201 shipped those); changing the title's tagline.
