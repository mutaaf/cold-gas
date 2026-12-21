---
id: 0363
title: On keys and a pad, a held ↑ runs up to the Lineup at the kickflip's speed, not 32 m/s into the row
status: proposed
priority: P1
size: S
lens: authenticity
created: 2026-11-23
pr:
by: critic
---

## Why
The reveal's kickflip came in "at normal speed" down a guide line. The research puts it at about **7–9 m/s**
horizontally, with an airborne distance of about 20–25 m (docs/REVEAL_RESEARCH.md §2.2 "Approach" and "Distance";
row 48: 8 m/s, range 6–10, ESTIMATE). The car lifted off just short of the first vehicle.

A keyboard player on the Lineup is told "Hold ↑ to go" (`src/guide.js:25`), then "Space at the line" (shown from
z −14, `src/main.js:1527`). Assist doesn't limit the run-up. From the start at z −70, a held ↑ reaches **29.8 m/s at
z −14 and 32.3 m/s at z −4**. That is 4× the reveal's speed. The line is 7 m short of the Cybercab, so the car is in
the row about 0.2 s after the press, before the jets can lift it. The critic's sweep
(`docs/critique/2026-11-23-2136/lineup-floored.mjs.txt` → `lineup-floored.txt`) holds ↑ to the press, then Space for
0.3–0.8 s, ← 0.8 s, then Shift:
- **Space at z −7…0 (at or near the line, as cued): 0 of 16 land.** All hit the row ("Wrecked" or "No jump" 4.0, end
  `contact`).
- **3 of 24** across every press from z −14 land at all, and those are pressed 10–14 m early with a 0.4–0.6 s hold.
- At 7.5 m/s the same presses and holds clear the row (`lineup-lift-sweep.txt`).

So the guide's literal instructions, followed exactly, wreck every time. On 11-23, 3 of 5 human Lineup runs wrecked,
all on keys (`/coldgas/api/obs/digest`, `wrecked-lineup` 3 / `on-lineup` 5, `wreck-other` 3). This and 0362 are the
two ways a keyboard player can do that.

Players: operator focus (1), the first run on an event. Number to move: `wrecked-lineup / on-lineup`.

## What
In Assist (not Pro), on the Lineup's run-up, a held ↑ (or RT, or the touch GO) eases off at the kickflip's run-up
speed (`REVEAL.lineup.speed` 7.5 m/s, `src/sim/autopilot.js:23`, already the reference's and one thumb's), like a
cruise limit. Releasing it and pressing again behaves the same. Pro keeps the full throttle. The HUD can show the
run-up speed against the kickflip's band.
- `src/sim/vehicle.js` or `src/sim/run.js`: an Assist run-up limit on the Lineup's `drive` phase before the line.
- This is a sim change, so bump the run version, regenerate the vectors and explain any ref-hash change. The Lineup
  reference drives at 7.5 m/s already and should be unchanged.

## Acceptance criteria
- [ ] Sim, Assist, Lineup: ↑ held from the start reaches the line (z 0) at **7–9 m/s** (§2.2). Today it reaches 33.2.
- [ ] With ↑ held to the press, Space at z −6…+1 held 0.4 s, ← 0.8 s, then Shift, **every** press clears the row and lands
      upright, unwrecked. Today 0 of 16 at z −7…0.
- [ ] Pro: ↑ held still reaches > 25 m/s at the line (a unit test pins it).
- [ ] The Lineup reference score is unchanged or explained. `naive-players` stays 32/32 and `naive-show` 54/54.
- [ ] 390×844 touch (the page's GO button) and 1440×900 keys both get the limit.

## Test plan
Add a unit test that drives `createRun('lineup')` with `assist: 1`, throttle 1 from the start, and asserts the speed at
z 0, plus the press grid above. Extend 0362's `scripts/naive-lineup.mjs` gate with a held-↑ run-up.

## Out of scope
- The held LIFT's height (0362).
- The Show's and the Wall's run-ups (they have ramps and their own speeds).

## Builder note 2026-12-07 (blocked by the Daily, not by its code; back to `proposed`)
The code is done and parked as draft PR #524 (an Assist run-up limit on the Lineup's lane: a held ↑ settles at
8.0 m/s at the line; 8 of 8 presses at z −6…+1 clear the row; Pro > 25 m/s; ref-hash bit-identical; vectors added).
Every acceptance box above is met there. It can't merge, because it turns a Daily into a gift:
- `node scripts/daily-reach.mjs 150` (seed 12345) on main `42e0495` today: the keys `hand` form of roll-lineup ("Roll a
  full turn over the row and land clean") is met by **109/150, 73 %**. 0218's "no gift" bar is 30–70 %, so main already
  breaches it (0362's one-burn lift-off took it from 51 %); the n 40 test's 0.75 cap still passes on main.
- With #524's eased run-up on top (measured 2026-11-29) it is **84 %**, and `tests/unit/daily-reach.test.js` (n 40:
  0.825 > 0.75) goes red. The gate isn't loosened.
- Same run, for whoever re-scopes: mark-lineup·hand keys 61/150 (41 %), roll-lineup·hand two thumbs 54/150 (36 %).

To unblock it, pick one (a Scout/Critic or operator call; then return this ticket to `ready` and #524 merges after
rebasing onto main, re-bumping its version above `WRECK_VERSION` 35 and regenerating its vectors):
- **(a)** A harder keys `hand` form of roll-lineup, measured at n 150 into 30–70 % with the eased run-up in: e.g. a clean
  full turn *and* a minimum score, or a clean turn with the touchdown within N m of the mark wider than mark-lineup's 5 m.
- **(b)** Give the keys population its own Lineup day that a run-up at the kickflip's speed doesn't trivialise (lift
  height, the second turn, the touchdown sink rate).
- **(c)** Raise 0218's keys ceiling, saying why a keyboard Lineup day may be easier than 70 %.

## Builder note 2026-12-20 (re-promoted in #757 without a decision; back to `proposed`)
The 2026-12-07 note stands: the code is parked in draft #524, and it waits on a call about the keys `hand` form of roll-lineup ((a), (b) or (c) there). Return it to `ready` with the choice written here.
