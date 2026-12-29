// 0502: a first visit's Jump says how long a run takes ("About 20 seconds a run"), so a visitor from a link knows the
// first tap costs half a minute, not ten. The number is the reference's own run, never typed by feel:
// tests/unit/run-length.test.js flies the Show autopilot from the tap (a newcomer's countdown, the run to its end, then
// the longer of the landing's beat and the car settling) to the results card, and fails unless RUN_SECONDS is that time
// rounded up to the next 5. A physics change that moves the run past it turns the check red, so the claim cannot go stale.
export const FIRST_COUNT = 0.6;   // s: a newcomer's countdown, one beat of GO (src/main.js startRun)
export const RUN_SECONDS = 20;    // s from the tap to the results card, the Show reference, rounded up to the next 5

/** Seconds from the Jump tap to the results card: the countdown, the run's ticks, then the beat or the settle (longer). */
export const cardSeconds = ({ countLen, runTicks, afterTicks, beatLen, hz }) => countLen + runTicks / hz + Math.max(beatLen, afterTicks / hz);
/** Rounded up to the next 5 s: an honest "about" that never undersells the wait. */
export const roundUp5 = (s) => Math.ceil(s / 5) * 5;
export const runLengthLine = (s = RUN_SECONDS) => `About ${s} seconds a run`;
