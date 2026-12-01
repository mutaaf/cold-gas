// 0383: the share card's photo is the run's own moment, not whatever the results camera shows when Share is tapped. A
// pure picker (src/card-moment.js) reads the run's frames and telemetry and names the replay frame the card is drawn
// from: the car airborne at its most inverted (the Show and the Wall: off the ledge upside down; the Lineup: the roll's
// wheels-up over the row), the apex when it never rolled, and the moment of impact on a wreck. Deterministic: the same
// run always gets the same frame.
import { describe, it, expect, beforeAll } from 'vitest';
import { createRun, stepRun, FRAME_EVERY } from '../../src/sim/run.js';
import { createAutopilot } from '../../src/sim/autopilot.js';
import { newInput } from '../../src/sim/vehicle.js';
import { scoreRun } from '../../src/sim/judge.js';
import { LINEUP_LINE } from '../../src/sim/coach.js';
import { cardFrame, frameTick } from '../../src/card-moment.js';

const fly = (course, pilot) => {
  const run = createRun(course);
  while (run.phase !== 'done') stepRun(run, pilot(run));
  return run;
};
const upY = (f) => 1 - 2 * (f[3] * f[3] + f[5] * f[5]);   // body-up · world-up from the frame's quaternion
// Airborne on the run's own record: after the take-off and before the touchdown, every wheel unloaded.
const airborne = (run, i) => {
  const tick = frameTick(i), f = run.frames[i];
  return tick > run.t.airStartTick && (run.t.touchTick < 0 || tick < run.t.touchTick) && [7, 8, 9, 10].every((k) => f[k] === 0);
};
// A keys player on Assist who presses LIFT 1.5 m past the line: the nose meets the first parked car on the way up (the
// 0370 vector, scripts/vectors-lib.mjs lateLiftLineup).
function lateLift(late = 1.5, speed = 7.6) {
  let from = -1;
  return (run) => {
    const c = run.car, inp = newInput(); inp.assist = 1;
    if (from < 0 && c.pos.z >= LINEUP_LINE + late) from = run.tick;
    inp.throttle = from < 0 && Math.hypot(c.vel.x, c.vel.z) < speed ? 1 : 0;
    if (from >= 0 && run.tick < from + 120) inp.lift = 1;
    if (from >= 0 && run.tick >= from + 120 && run.tick < from + 312) inp.roll = -1;
    if (from >= 0 && run.tick >= from + 312 && run.phase === 'air') inp.level = 1;
    if (run.phase === 'landed') inp.brake = 1;
    return inp;
  };
}

describe('0383: the card is drawn from the run\'s own moment', () => {
  const refs = {};
  let wreck, wreckCard;
  beforeAll(() => {
    for (const c of ['show', 'wall', 'lineup']) refs[c] = fly(c, createAutopilot(c));
    wreck = fly('lineup', lateLift());
    wreckCard = scoreRun(wreck.t, { assist: true });
  }, 120000);

  for (const course of ['show', 'wall', 'lineup']) {
    it(`${course}: the reference's card frame is airborne and wheels-up`, () => {
      const run = refs[course], card = scoreRun(run.t);
      const i = cardFrame(run.frames, run.t, { crashed: card.facts.crashed, impacts: run.impacts });
      expect(i).toBeGreaterThan(0);
      expect(airborne(run, i)).toBe(true);
      expect(upY(run.frames[i])).toBeLessThan(-0.85);   // past ≈ 150° from upright: the reveal's picture
      // the same run, the same frame (the tap's timing never enters)
      expect(cardFrame(run.frames, run.t, { crashed: card.facts.crashed, impacts: run.impacts })).toBe(i);
    });
  }

  it('the Lineup\'s frame is high over the row, near the roll\'s apex', () => {
    const run = refs.lineup, i = cardFrame(run.frames, run.t, {}), f = run.frames[i];
    expect(f[1]).toBeGreaterThan(run.t.apex - 2);
  });

  it('a run that never rolls is shot at its apex', () => {
    const run = refs.lineup;
    // the same frames with every attitude upright: no inverted stretch, so the highest airborne frame
    const flat = run.frames.map((f) => { const g = Float32Array.from(f); g[3] = 0; g[4] = 0; g[5] = 0; g[6] = 1; return g; });
    const i = cardFrame(flat, run.t, {});
    expect(airborne(run, i)).toBe(true);
    let best = 0;
    for (let k = 0; k < flat.length; k++) if (airborne(run, k)) best = Math.max(best, flat[k][1]);
    expect(flat[i][1]).toBe(best);
  });

  it('a wreck is shot at the moment of impact', () => {
    expect(wreckCard.facts.crashed).toBe(true);
    const run = wreck, i = cardFrame(run.frames, run.t, { crashed: true, impacts: run.impacts });
    const hit = run.t.contactTick >= 0 ? run.t.contactTick : run.impacts.tick[0];
    expect(hit).toBeGreaterThan(0);
    expect(Math.abs(frameTick(i) - hit)).toBeLessThanOrEqual(FRAME_EVERY);
  });

  it('no frames, no moment', () => {
    expect(cardFrame([], refs.show.t, {})).toBe(-1);
  });
});
