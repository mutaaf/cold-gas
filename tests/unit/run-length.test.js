// 0502: the first-visit Jump's "About N seconds a run" is the Show reference's own run, from the tap to the results card.
import { describe, it, expect } from 'vitest';
import { createRun, stepRun, armAftermath, aftermath } from '../../src/sim/run.js';
import { createAutopilot } from '../../src/sim/autopilot.js';
import { DT } from '../../src/sim/vehicle.js';
import { BEAT } from '../../src/beat.js';
import { FIRST_COUNT, RUN_SECONDS, cardSeconds, roundUp5, runLengthLine } from '../../src/run-length.js';

describe('0502: the first visit is told how long a run is', () => {
  for (const course of ['show', 'wall', 'lineup']) {
    it(`${course}: RUN_SECONDS is the reference from the tap to the card, rounded up to the next 5`, () => {
      const run = createRun(course), pilot = createAutopilot(course);
      armAftermath(run);
      while (run.phase !== 'done') stepRun(run, pilot(run));
      const runTicks = run.tick;
      aftermath(run);
      const s = cardSeconds({ countLen: FIRST_COUNT, runTicks, afterTicks: run.tick - runTicks, beatLen: BEAT.len, hz: 1 / DT });
      expect(run.t.endReason).toBe('settled');   // the reference lands: a run a player sees through to the card
      expect(s).toBeGreaterThan(5);
      expect(s).toBeLessThanOrEqual(RUN_SECONDS[course]);   // never undersold
      expect(RUN_SECONDS[course]).toBe(roundUp5(s));        // and never padded past the next 5
    }, 120000);
  }

  it('the line reads as one short sentence', () => {
    expect(Object.keys(RUN_SECONDS).sort()).toEqual(['lineup', 'show', 'wall']);
    expect(runLengthLine('wall')).toBe(`About ${RUN_SECONDS.wall} seconds a run`);
    expect(runLengthLine('nope')).toBe(`About ${Math.max(...Object.values(RUN_SECONDS))} seconds a run`);
    expect(roundUp5(17.7)).toBe(20);
    expect(roundUp5(20)).toBe(20);
    expect(roundUp5(20.01)).toBe(25);
    expect(cardSeconds({ countLen: 1, runTicks: 240, afterTicks: 24, beatLen: 2, hz: 240 })).toBe(4);
    expect(cardSeconds({ countLen: 1, runTicks: 240, afterTicks: 720, beatLen: 2, hz: 240 })).toBe(5);
  });
});
