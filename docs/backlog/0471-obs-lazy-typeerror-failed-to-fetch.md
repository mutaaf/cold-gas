---
id: 0471
title: New in 5a0f005: lazy lazy "TypeError: Failed to fetch"
status: shipped
priority: P0
size: M
lens: tech-health
created: 2026-12-13
pr: PRNUM
by: operator
obs: 88e64f6a0a8f@5a0f005
---

## Why
Production's observability digest (`GET /coldgas/api/obs/digest`, filed by `scripts/heal.mjs`) flags this as **new** against the previous build. Players hit it in the field; nobody reported it.

- Signature key `88e64f6a0a8f` (sig `163c94bee9db` in 5a0f005), module **lazy**, kind **lazy**.
- Message: `TypeError: Failed to fetch`
- Top frame: `n@obs-B-_JUnRv.js:5:13372`
- Build 5a0f005: 3 occurrences in 3 session(s), 10 % of sessions' worth.
- Not seen in any earlier build in the 14-day window.
- Stack (5a0f005): `n@obs-B-_JUnRv.js:5:13372 < Ys.load@three.core.js:5:26828 < Pe.load@forged.js:1:2594 < <anon>@three.core.js:5:25636 < Pe.loadAsync@three.core.js:5:25608 < <anon>@forged.js:1:74667`

## What
Reproduce from the stack and fix the cause in the dynamic import named in the stack (vite chunking). The self-heal layer (src/obs/heal.js) already contains it in the page; the fix removes it. It is new in 5a0f005: `git log -5 5a0f005` names the suspects.

## Acceptance criteria
- [x] A unit or e2e test reproduces `TypeError: Failed to fetch` and passes after the fix
- [ ] Key `88e64f6a0a8f` is absent from the next build's digest regressions
- [x] Works at 390x844 touch and 1280x720 keyboard/mouse
- [x] No frame-time regression (e2e perf probe within budget)

## Test plan
Add the failing test first (tests/unit for logic, tests/e2e for a flow), fix, then confirm the next digest no longer lists the key.

## Out of scope
Silencing the error or widening the self-heal: the point is to remove the cause.

## Resolution
The stack is the forge's meshes (`GLTFLoader.loadAsync` → `fetch`), not a chunk. Vite folded `.then((m) => m.loadForged())`, written straight onto `import('./render/forged.js')`, into its preload wrapper (`__vitePreload(() => import(…).then(…))`), so a `.glb` dropped by the network rejected inside the wrapper, fired `vite:preloadError`, and obs recorded it as `lazy`/`lazy` (and the self-heal went looking for a new build): the opposite of main.js's own note that a failed forge fetch is cosmetic (0057). The import now stands alone; only a missing chunk is a lazy failure. `tests/e2e/forge.spec.js` aborts every `.glb` and asserts no lazy error, no `vite:preloadError`, no stale mark, and the procedural row stays (red before: lazy 1, preload 1). Nothing a player sees changes at any size; the run loop is untouched. Key `88e64f6a0a8f` should leave the next build's regressions.
