// 0478 (critique 2026-12-15 03:35): on one thumb, a thumb held on the sight's dot lands inside the 2 m bullseye, and
// reading the dot beats slamming the thumb to the rim. Before: from a tap on the ledge as the pad says it (the car still
// rolling onto it), the frame-perfect thumb landed 2.3–2.6 m long and the slam scored the same as the careful thumb,
// because the along-run slide opened ≈ 5 m up beside the semi and was out 1 m lower (src/onethumb.js PITCH_ACC,
// PITCH_FLOOR, SHORT_PAD). The players are play-human.mjs's, flown in Node through the pad's own markOffset.
import { describe, it, expect } from 'vitest';
import { createRun, stepRun, simulate } from '../../src/sim/run.js';
import { newInput } from '../../src/sim/vehicle.js';
import { scoreRun, SHOW_MARK_RING } from '../../src/sim/judge.js';
import { predict, newPrediction } from '../../src/sim/predict.js';
import { SPEC } from '../../src/sim/spec.js';
import { createOneThumb, thumbStage, markOffset, ON_DOT_TICKS } from '../../src/onethumb.js';
import { pointerText, pickPointer } from '../../src/pointer.js';

const REACT = 62;   // ticks: play-human.mjs's 260 ms
// The Show as play-human.mjs's thumb flies it: held up the curl; `tap` ticks after the pad first says "on the ledge"
// (negative: after the car has stopped there, as thumb-mastery.test.js's flyThumb), lifted and pressed again, then held
// to the ground. In the air the skill reads the sight (markOffset, as src/thumb-aim.js draws it) and slides:
//   careless  never;  ideal  onto the dot every 10 ticks (40 ms), no delay;
//   careful   onto the dot a reaction late, every 0.34 s;  slam  6× past it, a reaction late.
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
    if (released && run.phase === 'air' && th.held && skill !== 'careless') {
      predict(c, Math.max(0, c.pos.y - SPEC.comHeight), pr, th.landing);
      markOffset(c, pr, 'show', off, th.ref, th.refA, th.canA, th.refF);
      if (run.tick >= next) {
        if (skill === 'ideal') { th.move(off.x, -off.y); next = run.tick + 10; }
        else { const k = skill === 'slam' ? 6 : 1; pend.push([run.tick + REACT, k * off.x, -k * off.y]); next = run.tick + 82; }
      }
      while (pend.length && pend[0][0] <= run.tick) { const [, x, y] = pend.shift(); th.move(x, y); }
    }
    th.sample(run, released, inp);
    if ((run.phase === 'ramp' && inp.lift > 0) || run.phase === 'air') released = true;
    inp.fan = !released && (run.phase === 'ramp' || (run.phase === 'drive' && c.pos.z > -16)) ? 1 : 0;
    stepRun(run, inp);
  }
  return { run, card: scoreRun(run.t), onDot: th.onDot, lateral: run.t.lateral };
}
// A tap a reaction after the pad says "on the ledge" (the critic's production thumb, the car still rolling), later ones,
// and a tap half a second after the car has stopped there. 0478 bounce 1: plus 20 and 40 (where the slam used to tie or
// win) and 150, the page's own tap (scripts/play-human.mjs logs it: 124–180 ticks after the pad said "let go" in 15 runs).
// 0478 bounce 2: plus 200 and 240 (the page's taps ran to 240 in this PR's runs).
const TAPS = [20, 40, REACT, 80, 100, 150, 200, 240, -120];
// 0478 bounce 1: the reading thumb's miss stays this far inside the 2 m bullseye (the critic's margin), not on its rim.
const CAREFUL_MAX = 1.8;
// 0478 bounce 2 (critique 2026-12-16 15:35): the reading thumb's sideways miss (the axis that still failed: a late thumb
// overshot right 1.5–1.9 m on the page), on every tap.
const CAREFUL_LATERAL = 1.0;

describe('one thumb on the Show: the dot is the touchdown (0478)', () => {
  const runs = {};
  for (const skill of ['careless', 'careful', 'slam', 'ideal']) runs[skill] = TAPS.map((t) => fly(skill, t));

  it('a thumb that holds the dot from the moment it shows lands inside the bullseye, clean, and replays bit-exactly', () => {
    for (const [i, { run, card }] of runs.ideal.entries()) {
      const label = `tap ${TAPS[i]}`;
      expect(card.facts.padMiss, label).toBeLessThanOrEqual(SHOW_MARK_RING);
      expect(card.facts.crashed, label).toBe(false);
      expect(card.facts.contact, label).toBe(false);
      expect(card.facts.clearance, label).toBeGreaterThan(0);
      expect(run.t.sink, label).toBeLessThanOrEqual(1.3);
    }
    const { run, card } = runs.ideal[0];
    const again = simulate(run.inputLog, 'show');   // the Worker's path
    expect(again.car.pos).toEqual(run.car.pos);
    expect(scoreRun(again.t).total).toBe(card.total);
  }, 120000);

  // 0482: the score sees it too: inside the 2 m ring the mark is graded (full within 1 m), so the mean gap is ≥ 2.5.
  it('reading the dot beats slamming the thumb: careful lands ≤ 1.8 m out, nearer on every tap, and scores ≥ 2.5 more on average', () => {
    const mean = (rs) => rs.reduce((s, r) => s + r.card.total, 0) / rs.length;
    for (let i = 0; i < TAPS.length; i++) {
      const careful = runs.careful[i].card, slam = runs.slam[i].card, label = `tap ${TAPS[i]}`;
      expect(careful.facts.padMiss, label).toBeLessThanOrEqual(CAREFUL_MAX);
      expect(Math.abs(runs.careful[i].lateral), label).toBeLessThanOrEqual(CAREFUL_LATERAL);
      // Strictly nearer, by half a metre, on every tap (0478 bounce 1: at taps 20 and 40 the slam tied or won).
      expect(careful.facts.padMiss, label).toBeLessThan(slam.facts.padMiss - 0.5);
      expect(careful.facts.crashed || slam.facts.crashed || careful.facts.contact || slam.facts.contact, label).toBe(false);
    }
    expect(mean(runs.careful)).toBeGreaterThanOrEqual(mean(runs.slam) + 2.5);
  }, 120000);

  it('a thumb that never slides flies as before: no pitch or roll in the log, ≈ 6 m off the mark', () => {
    for (const [i, { run, card }] of runs.careless.entries()) {
      expect(run.inputLog.some((e) => e[4] !== 0 || e[5] !== 0), `tap ${TAPS[i]}`).toBe(false);
      expect(card.facts.padMiss, `tap ${TAPS[i]}`).toBeGreaterThan(5);
    }
  }, 120000);

  it('the thumb that held the dot is counted (onDot), the slam and the careless thumb are not', () => {
    for (let i = 0; i < TAPS.length; i++) {
      expect(runs.ideal[i].onDot, `ideal tap ${TAPS[i]}`).toBeGreaterThanOrEqual(ON_DOT_TICKS);
      expect(runs.careful[i].onDot, `careful tap ${TAPS[i]}`).toBeGreaterThanOrEqual(ON_DOT_TICKS);
      expect(runs.slam[i].onDot, `slam tap ${TAPS[i]}`).toBeLessThan(ON_DOT_TICKS);
      expect(runs.careless[i].onDot, `careless tap ${TAPS[i]}`).toBe(0);
    }
    const th = createOneThumb();
    expect(th.onDot).toBe(0);
  });
});

describe('NEXT RUN never tells a thumb that held the dot to slide onto it (0478)', () => {
  const thumb = { device: 'touch', scheme: 'thumb', tier: 'assist', course: 'show' };
  const held = { ...thumb, heldDot: true };
  const SLIDE = /slide onto the amber dot/i;
  it('the mark: a thumb that held it is told to be on it sooner; one that didn\'t, to slide onto it', () => {
    expect(pointerText('mark', thumb)).toMatch(SLIDE);
    expect(pointerText('mark', held)).not.toMatch(SLIDE);
    expect(pointerText('mark', held)).toMatch(/sooner/);
    const p = pickPointer([{ id: 'mark', weight: 3 }], held, {});
    expect(p.id).toBe('mark');
    expect(p.text).not.toMatch(SLIDE);
  });
  it('a clean run off the ring, or inside 3.5 m but outside the bullseye, the same', () => {
    const far = { touch: { padMiss: 4.2 } }, near = { touch: { padMiss: 2.7 } };
    const ringCard = { tier: 'assist', course: 'show', facts: { padMiss: 2.7 }, categories: { precision: 9 } };
    expect(pointerText('clean', thumb, far)).toMatch(SLIDE);
    expect(pointerText('clean', held, far)).not.toMatch(SLIDE);
    expect(pointerText('clean', thumb, near, ringCard)).toMatch(SLIDE);
    expect(pointerText('clean', held, near, ringCard)).not.toMatch(SLIDE);
    // Keys and the classic pad don't use the sight: untouched.
    expect(pointerText('mark', { device: 'key', scheme: 'classic', tier: 'assist', course: 'show', heldDot: true })).toMatch(/lean toward the pad/);
  });
});
