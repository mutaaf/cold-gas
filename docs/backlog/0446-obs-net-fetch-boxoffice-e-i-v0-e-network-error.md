---
id: 0446
title: New in 6c50b9d: net fetch "fetch /boxoffice/e/i/v0/e/ network error"
status: shipped
priority: P0
size: M
lens: tech-health
created: 2026-12-04
pr: 587
by: operator
obs: c0d39895c195@6c50b9d
---

## Why
Production's observability digest (`GET /coldgas/api/obs/digest`, filed by `scripts/heal.mjs`) flags this as **new** against the previous build. Players hit it in the field; nobody reported it.

- Signature key `c0d39895c195` (sig `0eb481ccbe8a` in 6c50b9d), module **net**, kind **fetch**.
- Message: `fetch /boxoffice/e/i/v0/e/ network error`
- Top frame: `fetch@boxofficeeiv0e:0:0`
- Build 6c50b9d: 21 occurrences in 1 session(s), 2100 % of sessions' worth.
- Not seen in any earlier build in the 14-day window.
- Stack (6c50b9d): `fetch@boxofficeeiv0e:0:0`

## What
Reproduce from the stack and fix the cause in src/net.js and the route named in the message. The self-heal layer (src/obs/heal.js) already contains it in the page; the fix removes it. It is new in 6c50b9d: `git log -5 6c50b9d` names the suspects.

## Acceptance criteria
- [ ] A unit or e2e test reproduces `fetch /boxoffice/e/i/v0/e/ network error` and passes after the fix
- [ ] Key `c0d39895c195` is absent from the next build's digest regressions
- [ ] Works at 390x844 touch and 1280x720 keyboard/mouse
- [ ] No frame-time regression (e2e perf probe within budget)

## Test plan
Add the failing test first (tests/unit for logic, tests/e2e for a flow), fix, then confirm the next digest no longer lists the key.

## Out of scope
Silencing the error or widening the self-heal: the point is to remove the cause.
