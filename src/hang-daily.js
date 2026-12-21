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
import { hangCount, withCount } from './hang.js';
import { HANG } from './daily.js';

export const HANG_DAYS = ['hang-show', 'hang-wall'];
export const AFTER_THUMB = 0.69;
export const AFTER_HAND = 0;

// Today's hang Daily for this run, or null: `obj` is the device's objective (deviceObjective), `done` whether it is met today.
export const hangDay = (obj, course, done) => (!done && obj && HANG_DAYS.includes(obj.id) && obj.course === course ? obj.id : null);

// The ledge, as the cue line names it (main.js: thumbCues and cues() say "on the ledge" from this far up the curl, 0.92 =
// THUMB.tapAt), moving or stopped; the callers only ask before the release.
export const ON_LEDGE = 0.92;
// Seconds of the Daily's wait left for a car on the ledge (rolling to its stop or hanging), or null (not on the ledge, or the
// wait is over). From the ledge's first frame: the line never says "tap" while the car rolls to its stop (review).
export function dailyWaitLeft(run, thumb) {
  if (!run || run.phase !== 'ramp' || !(run.t.progress >= ON_LEDGE)) return null;
  const left = HANG - (thumb ? AFTER_THUMB : AFTER_HAND) - run.t.invertedTime;
  return left > 1e-9 ? left : null;   // (the sum of DT ticks lands a hair under a whole second)
}

// The pad, during the wait (main.js syncThumb): it stops asking for the tap ("Wait · Daily") but the tap stays live.
export const dailyWaiting = (run, thumb) => hangCount(run) === null && dailyWaitLeft(run, thumb) !== null;

// The cue line's words while the wait runs ("Daily: wait · 2", then "· 1"; made once per n, §3.6), or null: then the
// ledge's usual words. The hang's stall count (0472) wins when both apply.
export function dailyWaitCue(run, thumb) {
  if (hangCount(run) !== null) return null;
  const left = dailyWaitLeft(run, thumb);
  return left === null ? null : withCount('Daily: wait', Math.ceil(left - 1e-9));
}
