// 0483: the reference flight (Watch the reference, the first run's taste, the ghost) touches down on its own mark on the
// Show and the Wall, and keeps the reveal's shape: release to touchdown 4.0–4.95 s (the reveal ≈ 4.5 s), peak braking
// ≥ 3.0 g (the reveal 3.3 g), and a soft sink. The Lineup's reference is pinned as it was.
import { describe, it, expect, beforeAll } from 'vitest';
import { createRun, stepRun } from '../../src/sim/run.js';
import { createAutopilot } from '../../src/sim/autopilot.js';
import { scoreRun, SHOW_MARK_FULL } from '../../src/sim/judge.js';
import { initPhysics } from '../../src/sim/engine.js';

beforeAll(async () => { await initPhysics(); });

function fly(course) {
  const run = createRun(course), ap = createAutopilot(course);
  let release = -1, touch = -1, vh = 0;
  while (run.phase !== 'done' && run.tick < 240 * 120) {
    const was = run.phase;
    stepRun(run, ap(run));
    if (release < 0 && run.phase === 'air') release = run.tick;
    if (touch < 0 && was === 'air' && run.phase !== 'air') { touch = run.tick; vh = Math.hypot(run.car.vel.x, run.car.vel.z); }
  }
  return { run, card: scoreRun(run.t, { assist: true }), airborne: (touch - release) / 240, vh };
}

describe('the reference flight lands on its own mark (0483)', () => {
  for (const course of ['show', 'wall']) {
    it(`${course}: inside the full-marks radius, full Precision, the reveal's shape`, () => {
      const { run, card, airborne, vh } = fly(course);
      expect(run.phase).toBe('done');
      expect(card.facts.padMiss).toBeLessThanOrEqual(SHOW_MARK_FULL);
      expect(card.categories.precision).toBe(10);
      expect(card.total).toBeGreaterThanOrEqual(97.3);
      expect(airborne).toBeGreaterThanOrEqual(4.0);
      expect(airborne).toBeLessThanOrEqual(4.95);
      expect(run.t.brakePeakG).toBeGreaterThanOrEqual(3.0);
      expect(run.t.sink).toBeLessThanOrEqual(1.3);
      // Reaching the mark costs some slide at touchdown: the Show carries 4.9 m/s onto the pad (4.35 before), the Wall 2.7
      // (1.0 before, when it stopped steering at 3.5 m and LAND's line hold stopped the drift short of the mark). Bound it.
      expect(vh).toBeLessThanOrEqual(course === 'show' ? 5.5 : 3.2);
      expect(run.t.tiltDeg).toBeLessThanOrEqual(2);
    });
  }

  it('lineup: the kickflip reference is unchanged (3444 ticks, 91.7)', () => {
    const { run, card } = fly('lineup');
    expect(run.tick).toBe(3444);
    expect(card.total).toBe(91.7);
  });
});
