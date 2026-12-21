// 0491: on a hang Daily (hang-show, hang-wall: upside down HANG s), the ledge counts the Daily's wait before it calls for the
// tap. The Daily is decided by one choice, how long the car waits on the ledge, and the cue line used to say "tap to let go"
// the instant the car stopped: doing what it said was the one sure way to miss. Read-only on the live run (no sim, judge or
// score change); the pad's tap stays live the whole time, so an early tap is still the player's choice.
//
// The count ends where a tap meets the bar, read from the run itself (its upside-down seconds so far, run.t.invertedTime)
// plus what the car still hangs after the tap:
//   one thumb  the computer drives the car out along the ledge to the lip and rolls it upright, the same on every flight:
//              0.696–0.700 s on the Show and 0.696 s on the Wall (the careful population, n 60, seed 12345; pinned against
//              the model by tests/unit/hang-daily.test.js). AFTER_THUMB is the smallest, so a tap the tick the count ends meets.
//   by hand    RELEASE lets go at once and the roll-out is the player's own (a hand can roll upright quickly), so nothing is
//              counted after it: the count asks for the whole HANG on the ledge (≈ 0.7 s longer than a thumb's).
import { hangLeft, hangCount, withCount } from './hang.js';
import { HANG } from './daily.js';

export const HANG_DAYS = ['hang-show', 'hang-wall'];
export const AFTER_THUMB = 0.69;
export const AFTER_HAND = 0;

// Today's hang Daily for this run, or null: `obj` is the device's objective (deviceObjective), `done` whether it is met today.
export const hangDay = (obj, course, done) => (!done && obj && HANG_DAYS.includes(obj.id) && obj.course === course ? obj.id : null);

// Seconds of the Daily's wait left for a car stopped on the ledge, or null (not stopped and hanging, or the wait is over).
export function dailyWaitLeft(run, thumb) {
  if (hangLeft(run) === null) return null;
  const left = HANG - (thumb ? AFTER_THUMB : AFTER_HAND) - run.t.invertedTime;
  return left > 1e-9 ? left : null;   // (the sum of DT ticks lands a hair under a whole second)
}

// The cue line's words while the wait runs ("Daily: wait · 2", then "· 1"; made once per n, §3.6), or null: then the
// ledge's usual words. The hang's stall count (0472) wins when both apply.
export function dailyWaitCue(run, thumb) {
  if (hangCount(run) !== null) return null;
  const left = dailyWaitLeft(run, thumb);
  return left === null ? null : withCount('Daily: wait', Math.ceil(left - 1e-9));
}
