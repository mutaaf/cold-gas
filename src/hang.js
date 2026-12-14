// 0472: the hang under the ledge may last HANG_STALL_TICKS (0145, src/sim/run.js), then the run ends `stalled`. A limit the
// player can lose a run to is shown before it ends the run: over the hang's last HANG_COUNT_S seconds the pad's ring
// drains and the cue line carries the seconds left. Read-only on the live run: the rule, the score and the sim don't change.
// The count is the show's limit, not a failing fan (the fan can hold the car): no word here says otherwise.
import { HANG_STALL_TICKS } from './sim/run.js';
import { DT } from './sim/vehicle.js';

export const HANG_COUNT_S = 10;   // the reveal's own hang was ≈ 10 s; the count covers the time past it

// Seconds left for a car stopped and hanging on the ledge (the limit → 0); null off the ledge, moving, or once it ended.
export function hangLeft(run) {
  if (!run || run.phase !== 'ramp' || !run.hang || !(run.offTicks > 0)) return null;
  return Math.max(0, (HANG_STALL_TICKS - run.offTicks) * DT);
}

// The whole seconds shown (ceil, so the last second reads 1), only over the last HANG_COUNT_S; null otherwise.
export function hangCount(run) {
  const left = hangLeft(run);
  return left === null || left > HANG_COUNT_S ? null : Math.max(1, Math.ceil(left - 1e-9));
}

// "words · n", made once per (words, n): the cue line asks every frame and must not get a new string each time (§3.6).
const made = new Map();
export function withCount(words, n) {
  if (n === null || n === undefined) return words;
  let row = made.get(words);
  if (!row) { row = []; made.set(words, row); }
  return (row[n] ??= `${words} · ${n}`);
}
