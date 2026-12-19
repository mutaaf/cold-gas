// 0454: the Show's choice day is the hang (it was the gas day, 0134–0478). On one thumb the computer flies the climb and the
// carry; the gas the flight lands with split the careful thumbs on a rounding (n 150 on 840f98e: the let-go thumbs at 27, 28
// and 29 %, the bar "more than 28 %" cut between 28 and 29, 61 flights within a point of it), so the day was luck. How long
// the car hangs upside down on the ledge is the thumb's own: the wait before the tap. A two-second wait meets 7 s and the
// tap as soon as it stops doesn't, wherever the thumb is in the air afterwards (held from the tap or let go and pressed again).
import { describe, it, expect } from 'vitest';
import { createRun, stepRun, simulate } from '../../src/sim/run.js';
import { newInput } from '../../src/sim/vehicle.js';
import { scoreRun } from '../../src/sim/judge.js';
import { createOneThumb, thumbStage } from '../../src/onethumb.js';
import { OBJECTIVES, evaluate, missLine, titleHint } from '../../src/daily.js';

// The Show the way main.js flies it on one thumb (as thumb-mastery.test.js): hold up the curl, stop on the ledge, wait
// `wait` s, a tap to let go, then hold in the air from the tap (`holdAt: 'tap'`) or let go and press again below a height.
function flyThumb(wait, holdAt = 'tap') {
  const run = createRun('show'), th = createOneThumb();
  let released = false, ledgeT = -1, tapT = -1;
  th.down();
  while (run.phase !== 'done') {
    const c = run.car, inp = newInput();
    if (tapT < 0 && thumbStage(run, released) === 'ledge' && Math.hypot(c.vel.x, c.vel.y, c.vel.z) < 0.3) {
      if (ledgeT < 0) { ledgeT = run.tick; th.up(); }
      if (run.tick === ledgeT + Math.round(wait * 240)) { th.down(); tapT = run.tick; }
    }
    if (tapT > 0 && run.tick === tapT + 24 && holdAt !== 'tap') th.up();
    if (released && holdAt !== 'tap' && !th.held && c.vel.y < 0 && c.pos.y < holdAt) th.down();
    th.sample(run, released, inp);
    if ((run.phase === 'ramp' && inp.lift > 0) || run.phase === 'air') released = true;
    inp.fan = !released && (run.phase === 'ramp' || (run.phase === 'drive' && c.pos.z > -16)) ? 1 : 0;
    stepRun(run, inp);
  }
  return run;
}
const hang = OBJECTIVES.find((o) => o.id === 'hang-show');
const thumb = { device: 'touch', scheme: 'thumb', tier: 'assist', course: 'show' };

describe('the Show\'s hang Daily on one thumb (0454)', () => {
  it('replaces the gas day in its slot, so the walk of days is unchanged', () => {
    expect(OBJECTIVES.map((o) => o.id)).toEqual(['mark-show', 'hang-show', 'hang-wall', 'pro-wall', 'skim-show', 'roll-lineup', 'stick-wall', 'ninety-show', 'mark-lineup', 'skim-mark-show']);
    expect(hang.course).toBe('show');
    expect(hang.goal()).toBe('Hang upside down 7 s, clear the row clean');
  });

  it('a thumb that waits two seconds on the ledge meets it, held from the tap or let go and pressed again; the run replays the same', () => {
    for (const holdAt of ['tap', 8]) {
      const run = flyThumb(2, holdAt), s = scoreRun(run.t);
      expect(s.facts.crashed, String(holdAt)).toBe(false);
      expect(s.facts.invertedS, String(holdAt)).toBeGreaterThanOrEqual(7);
      expect(evaluate(hang, s, 'show'), String(holdAt)).toEqual({ ok: true, miss: '' });
      expect(scoreRun(simulate(run.inputLog, 'show').t).facts.invertedS).toBe(s.facts.invertedS);   // the Worker's path
    }
  });

  it('a thumb that taps as soon as it stops misses, held or not, and is told the wait', () => {
    for (const holdAt of ['tap', 8]) {
      const s = scoreRun(flyThumb(0.3, holdAt).t), r = evaluate(hang, s, 'show');
      expect(s.facts.crashed, String(holdAt)).toBe(false);
      expect(s.facts.invertedS, String(holdAt)).toBeLessThan(7);
      expect(r).toEqual({ ok: false, miss: `${s.facts.invertedS.toFixed(1)} s upside down, need 7 s`, fix: true });
      expect(missLine(hang, r, thumb)).toBe(`Daily: ${s.facts.invertedS.toFixed(1)} s upside down, need 7 s · wait two seconds on the ledge before you tap`);
    }
  });

  it('a run that never cleared the row is told that first; by hand the hint names the release, not the pad', () => {
    expect(evaluate(hang, { facts: { jumped: true, crossedRow: false, invertedS: 8 } }, 'show')).toEqual({ ok: false, miss: 'clear the row and land clean first' });
    expect(evaluate(hang, { facts: { jumped: true, crossedRow: true, contact: true, invertedS: 8 } }, 'show').ok).toBe(false);
    const keys = { device: 'key', scheme: 'classic', tier: 'assist', course: 'show' };
    const r = evaluate(hang, { facts: { jumped: true, crossedRow: true, invertedS: 5.2 } }, 'show');
    expect(missLine(hang, r, keys)).toMatch(/^Daily: 5\.2 s upside down, need 7 s · stay longer on the ledge before /);
    expect(missLine(hang, r, keys)).not.toMatch(/pad/);
    expect(titleHint(hang, thumb)).toBe('Wait on the ledge, then tap');
    expect(titleHint(hang, thumb, true)).toBe('Wait two seconds on the ledge before you tap');
    expect(titleHint(hang, keys)).toBe('');
  });
});
