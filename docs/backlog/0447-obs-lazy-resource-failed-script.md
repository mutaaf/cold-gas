---
id: 0447
title: New in 6c50b9d: lazy lazy "resource failed: SCRIPT"
status: shipped
priority: P0
size: M
lens: tech-health
created: 2026-12-04
pr: 587
by: operator
obs: e202591f6a07@6c50b9d
---

## Why
Production's observability digest (`GET /coldgas/api/obs/digest`, filed by `scripts/heal.mjs`) flags this as **new** against the previous build. Players hit it in the field; nobody reported it.

- Signature key `e202591f6a07` (sig `97543077bab5` in 6c50b9d), module **lazy**, kind **lazy**.
- Message: `resource failed: SCRIPT`
- Top frame: `leb<@obs.js:5:10591`
- Build 6c50b9d: 4 occurrences in 1 session(s), 400 % of sessions' worth.
- Not seen in any earlier build in the 14-day window.
- Stack (6c50b9d): `leb<@obs.js:5:10591`

## What
Reproduce from the stack and fix the cause in the dynamic import named in the stack (vite chunking). The self-heal layer (src/obs/heal.js) already contains it in the page; the fix removes it. It is new in 6c50b9d: `git log -5 6c50b9d` names the suspects.

## Acceptance criteria
- [ ] A unit or e2e test reproduces `resource failed: SCRIPT` and passes after the fix
- [ ] Key `e202591f6a07` is absent from the next build's digest regressions
- [ ] Works at 390x844 touch and 1280x720 keyboard/mouse
- [ ] No frame-time regression (e2e perf probe within budget)

## Test plan
Add the failing test first (tests/unit for logic, tests/e2e for a flow), fix, then confirm the next digest no longer lists the key.

## Out of scope
Silencing the error or widening the self-heal: the point is to remove the cause.
