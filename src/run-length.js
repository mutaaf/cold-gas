// 0502: a first visit's Jump says how long a run takes ("About 20 seconds a run"), so a visitor from a link knows the
// first tap costs half a minute, not ten. The number is the reference's own run, never typed by feel:
// tests/unit/run-length.test.js flies the Show autopilot from the tap (a newcomer's countdown, the run to its end, then
// the longer of the landing's beat and the car settling) to the results card, and fails unless RUN_SECONDS is that time
// rounded up to the next 5. Each event's reference is flown (the first title still has the picker): the line follows the
// picked event. A physics change that moves a run past its number turns the check red, so the claim cannot go stale.
export const FIRST_COUNT = 0.6;   // s: a newcomer's countdown, one beat of GO (src/main.js startRun)
// s from the tap to the results card, each event's reference, rounded up to the next 5 (17.7 s, 20.9 s, 17.4 s)
export const RUN_SECONDS = { show: 20, wall: 25, lineup: 20 };

/** Seconds from the Jump tap to the results card: the countdown, the run's ticks, then the beat or the settle (longer). */
export const cardSeconds = ({ countLen, runTicks, afterTicks, beatLen, hz }) => countLen + runTicks / hz + Math.max(beatLen, afterTicks / hz);
/** Rounded up to the next 5 s: an honest "about" that never undersells the wait. */
export const roundUp5 = (s) => Math.ceil(s / 5) * 5;
/** The line for an event; an unknown one claims the longest, never undersold. */
export const runLengthLine = (course) => `About ${RUN_SECONDS[course] ?? Math.max(...Object.values(RUN_SECONDS))} seconds a run`;
