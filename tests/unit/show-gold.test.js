// 0488 (critique 2026-12-18 03:35): the Show's Assist gold is reached by a careful thumb, not by a tap under a reaction
// time. At gold 95 a careful thumb held from the tap scored 95.0 only when it tapped "let go" within 40 ticks (167 ms) of
// the pad saying it; from a human 62 ticks (260 ms) on it was 94.7 at every tap, a quarter of the careful population
// stopped there, and nothing on the sheet could name the 0.3. A total is three judges' 0.1s × 10 / 3, so it moves in
// steps of 1/3: 94.7 and 95 are one Designer rounding apart (raw 9.42–9.45 against 9.45), not one skill apart. The
// thumbs are thumb-dot.test.js's, flown the same way in Node through the pad's own markOffset.
import { describe, it, expect } from 'vitest';
import { createRun, stepRun } from '../../src/sim/run.js';
import { newInput } from '../../src/sim/vehicle.js';
import { scoreRun } from '../../src/sim/judge.js';
import { predict, newPrediction } from '../../src/sim/predict.js';
import { SPEC } from '../../src/sim/spec.js';
import { createOneThumb, thumbStage, markOffset } from '../../src/onethumb.js';
import { createAutopilot } from '../../src/sim/autopilot.js';
import { medalFor, thresholds } from '../../src/medals.js';

const REACT = 62;   // ticks: play-human.mjs's 260 ms
// Held up the curl, lifted `tap` ticks after the pad first says "on the ledge" (negative: after the car stopped there)
// and pressed again, then held to the ground. careful slides onto the sight's dot a reaction late every 0.34 s;
// careless never slides.
function fly(skill, tap) {
  const run = createRun('show'), th = createOneThumb(), pr = newPrediction(), off = { x: 0, y: 0, m: 0 };
  let released = false, ledgeT = -1, stopT = -1, tapT = -1, next = 0;
  const pend = [];
  th.down();
  while (run.phase !== 'done') {
    const c = run.car, inp = newInput();
    if (tapT < 0 && thumbStage(run, released) === 'ledge') {
      if (ledgeT < 0) ledgeT = run.tick;
      if (stopT < 0 && Math.hypot(c.vel.x, c.vel.y, c.vel.z) < 0.3) stopT = run.tick;
      const from = tap >= 0 ? ledgeT : stopT;
      if (from >= 0) {
        if (run.tick === from) th.up();
        if (run.tick === from + Math.abs(tap)) { th.down(); tapT = run.tick; }
      }
    }
    if (released && run.phase === 'air' && th.held && skill === 'careful') {
      predict(c, Math.max(0, c.pos.y - SPEC.comHeight), pr, th.landing);
      markOffset(c, pr, 'show', off, th.ref, th.refA, th.canA, th.refF);
      if (run.tick >= next) { pend.push([run.tick + REACT, off.x, -off.y]); next = run.tick + 82; }
      while (pend.length && pend[0][0] <= run.tick) { const [, x, y] = pend.shift(); th.move(x, y); }
    }
    th.sample(run, released, inp);
    if ((run.phase === 'ramp' && inp.lift > 0) || run.phase === 'air') released = true;
    inp.fan = !released && (run.phase === 'ramp' || (run.phase === 'drive' && c.pos.z > -16)) ? 1 : 0;
    stepRun(run, inp);
  }
  return scoreRun(run.t, { assist: true });
}
// The critic's sweep (docs/critique/2026-12-18-0335/gold/gold.txt): a reaction-late tap and every later one.
const TAPS = [20, 40, REACT, 80, 100, 150, 200, 240, -120];

describe("the Show's Assist gold is a careful thumb's, not a stopwatch's (0488)", () => {
  const careful = TAPS.map((t) => fly('careful', t));
  const careless = TAPS.map((t) => fly('careless', t));

  it('a careful thumb that taps "let go" a human reaction (62 ticks) after the cue reaches gold', () => {
    const card = careful[TAPS.indexOf(REACT)];
    expect(card.facts.crashed).toBe(false);
    expect(medalFor('show', 'assist', card.total)).toBe('gold');
  });

  it('every tap time reaches gold when the thumb reads the dot, and none does when it never slides', () => {
    for (const [i, card] of careful.entries()) expect(medalFor('show', 'assist', card.total), `careful tap ${TAPS[i]}`).toBe('gold');
    for (const [i, card] of careless.entries()) expect(medalFor('show', 'assist', card.total), `careless tap ${TAPS[i]}`).not.toBe('gold');
  });

  it('the reference flight stays gold and above the bar, and gold stays under Pro\'s', () => {
    const run = createRun('show'), ap = createAutopilot('show');
    while (run.phase !== 'done' && run.tick < 240 * 120) stepRun(run, ap(run));
    const card = scoreRun(run.t, { assist: true });
    expect(medalFor('show', 'assist', card.total)).toBe('gold');
    expect(thresholds('show', 'assist').gold).toBeLessThan(thresholds('show', 'pro').gold);
  });
});
