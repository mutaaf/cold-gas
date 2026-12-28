---
id: 0501
title: A landing that is a new personal best gives Share the weight of a button, once, with no prompt
status: shipped
priority: P1
size: S
lens: engagement
created: 2026-12-26
pr: 849
by: scout
---

## Why
Players funnel (digest, 2026-12-12..25, `human` sessions): 6 new visitors, 12 runs, 8 landings, and **0 `share`, 0 `post`** events. The landed
card at 390×844 (play-tested this run) has Next jump and Beat as the two big buttons; Share is the first of three small chips in a third row
(Share · Replay · Home), the same weight as Home. A player who has just landed a new Gold gets no signal that the card is worth sending.
Sharing is the only way a new player reaches a second one. Apple's guidance for games is to surface the value of coming back and
of social features at the moment the player has just succeeded ([Onboarding for Games](https://developer.apple.com/app-store/onboarding-for-games/)).
This is not a nag: no popup, no animation loop, no text asking for anything, and nothing on a card that is not a new best.

## What
On the landed Jump card (`src/main.js` `cardLanded`, `src/comeback.js`, `src/styles.css`), when the run is a new personal best on its course
(the same condition that draws "New Gold" / "New best"), draw Share as a bordered 44 px-tall button with the Beat button's outline weight, placed
in the primary row's second line beside Replay/Home (or directly under the two big buttons), leaving Replay and Home as chips. Every other card
(not a best, a wreck, a Daily met on a repeat) is byte-for-byte as before. Share's behaviour and its `share` count are unchanged.

## Acceptance criteria
- [x] On a landed card that is a new personal best, the Share button's box is ≥ 44 px tall and ≥ 96 px wide at 390×844, wholly in the viewport above the fold with More closed, and not overlapped by anything.
- [x] On a landed card that is not a new best, the DOM of the button rows is identical to main's (a snapshot of the rows' class lists).
- [x] No timer, animation or toast is added; `prefers-reduced-motion` has nothing new to honour.
- [x] Share still fires the existing `share` event once per tap and opens the same share sheet.
- [x] Works at 390×844 touch, 360×640 and 1280×720 keyboard/mouse; the Next/Beat buttons do not move by more than 2 px on a best card versus a non-best one.
- [x] Moves the funnel number `share` per landed human session (0 of 8 today).

## Test plan
Extend `tests/e2e/first-landing.spec.js` (it already flies a reference landing via `liveStep`): first landing of a course is a new best → assert the
Share box ≥ 44 px, in view; fly the same course again with a lower score → assert the rows match the non-best snapshot. Unit: the "is new best" predicate
used for the card's line is the one that decides this (no second copy).

## Out of scope
Changing the share card's image or text, the Post flow, any prompt, reminder or "share to unlock".
