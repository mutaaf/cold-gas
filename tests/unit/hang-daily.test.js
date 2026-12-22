// 0491: on a hang Daily the ledge counts the Daily's wait ("Daily: wait · 2", "· 1") before it calls for the tap. The count
// ends where a tap meets 7 s: the run's upside-down seconds so far plus what the car still hangs after the tap (src/hang-daily.js).
// Here: the words over a flown ledge, the post-tap hang the count assumes against the model, the careful one-thumb
// population tapping when the count ends (n 150, seed 12345) on the Show and the Wall, and an early tap still missing.
import { describe, it, expect } from 'vitest';
import { createRun, stepRun } from '../../src/sim/run.js';
import { newInput } from '../../src/sim/vehicle.js';
import { scoreRun } from '../../src/sim/judge.js';
import { createOneThumb, thumbStage } from '../../src/onethumb.js';
import { OBJECTIVES, evaluate, HANG } from '../../src/daily.js';
import { hangCount } from '../../src/hang.js';
import { hangDay, dailyWaitLeft, dailyWaitCue, dailyWaiting, AFTER_THUMB, AFTER_HAND, HANG_DAYS, ON_LEDGE } from '../../src/hang-daily.js';
import { padState, padWords } from '../../src/thumb-words.js';
import { flyThumb, stream } from '../../scripts/lib/daily-reach.mjs';

const obj = (id) => OBJECTIVES.find((o) => o.id === id);

// The Show or the Wall on one thumb held up the curl, stopped on the ledge, then tapped `tapWhen(run, ledgeTicks)` (true =
// tap now); `each(run)` sees every tick before the step.
function flyLedge(course, tapWhen, each = () => {}) {
  const run = createRun(course), th = createOneThumb();
  let released = false, ledgeT = -1, tapT = -1;
  th.down();
  while (run.phase !== 'done') {
    const c = run.car, inp = newInput();
    each(run, released);
    if (tapT < 0 && thumbStage(run, released) === 'ledge' && Math.hypot(c.vel.x, c.vel.y, c.vel.z) < 0.3) {
      if (ledgeT < 0) { ledgeT = run.tick; th.up(); }
      if (tapWhen(run, run.tick - ledgeT)) { th.down(); tapT = run.tick; }
    }
    th.sample(run, released, inp);
    if ((run.phase === 'ramp' && inp.lift > 0) || run.phase === 'air') released = true;
    inp.fan = !released && (run.phase === 'ramp' || (run.phase === 'drive' && c.pos.z > -16)) ? 1 : 0;
    stepRun(run, inp);
  }
  return run;
}

describe('which runs count the wait (0491)', () => {
  it('only today\'s hang Daily, not met yet, on its own course', () => {
    expect(HANG_DAYS).toEqual(['hang-show', 'hang-wall']);
    expect(hangDay(obj('hang-show'), 'show', false)).toBe('hang-show');
    expect(hangDay(obj('hang-wall'), 'wall', false)).toBe('hang-wall');
    expect(hangDay(obj('hang-show'), 'show', true)).toBe(null);    // met today: the ledge as it is
    expect(hangDay(obj('hang-show'), 'wall', false)).toBe(null);   // another course
    expect(hangDay(obj('hang-wall'), 'show', false)).toBe(null);
    for (const o of OBJECTIVES.filter((x) => !HANG_DAYS.includes(x.id))) expect(hangDay(o, o.course, false)).toBe(null);
    expect(hangDay({ id: 'starter', course: 'show' }, 'show', false)).toBe(null);   // 0477's starter
    expect(hangDay(null, 'show', false)).toBe(null);
  });

  it('nothing before the ledge or in the air; on the ledge from its first frame, still rolling or stopped (review)', () => {
    expect(dailyWaitCue({ phase: 'ramp', hang: false, offTicks: 0, t: { invertedTime: 2, progress: 0.9 } }, true)).toBe(null);
    expect(dailyWaitCue({ phase: 'ramp', hang: false, offTicks: 0, t: { invertedTime: 4, progress: ON_LEDGE } }, true)).toBe('Daily: wait · 3');
    expect(dailyWaitCue({ phase: 'air', hang: true, offTicks: 5, t: { invertedTime: 2, progress: 1 } }, true)).toBe(null);
    expect(dailyWaitCue(null, true)).toBe(null);
  });
});

describe('the ledge\'s count on one thumb (0491)', () => {
  for (const course of ['show', 'wall']) {
    it(`${course}: from the ledge's first frame "Daily: wait · n" down to "· 1", then the usual words; one string per number; a tap at its end meets ${HANG} s`, () => {
      const said = [];
      let afterTap = null, gap = 0;
      const run = flyLedge(course, (r) => dailyWaitLeft(r, true) === null, (r, released) => {
        if (released) return;
        const w = dailyWaitCue(r, true);
        // Never a frame on the ledge that says "tap" before the count is done (the car still rolling to its stop included).
        if (r.phase === 'ramp' && r.t.progress >= ON_LEDGE && afterTap === null && w === null && !said.length) gap++;
        expect(dailyWaiting(r, true)).toBe(w !== null);
        if (w !== null && said.at(-1)?.[0] !== w) said.push([w, r.tick]);
        if (w !== null) expect(w).toBe(said.at(-1)[0]);   // the same string object, frame after frame (§3.6)
        if (w === null && said.length && afterTap === null) afterTap = r.t.invertedTime;
      });
      expect(gap).toBe(0);
      expect(said.map(([w]) => w).slice(-2)).toEqual(['Daily: wait · 2', 'Daily: wait · 1']);
      expect(['Daily: wait · 2', 'Daily: wait · 3']).toContain(said[0][0]);
      // The count is the wait the ticket measured (≈ 1.6 s from the stop on the Show, ≈ 0.8 s more from the ledge's first
      // frame), from the run, not a constant.
      const waitS = (run.t.airStartTick - said[0][1]) / 240;
      expect(waitS).toBeGreaterThan(1.8);
      expect(waitS).toBeLessThan(3.5);
      const s = scoreRun(run.t);
      expect(s.facts.crashed).toBe(false);
      expect(s.facts.invertedS).toBeGreaterThanOrEqual(HANG);
      expect(evaluate(obj(`hang-${course}`), s, course).ok).toBe(true);
      // and no stall count in the way: the hang's limit is 20 s, its count the last 10 (0472)
      expect(afterTap).toBeGreaterThan(0);
    }, 60_000);
  }

  it('the post-tap hang the count assumes is the model\'s: every careful thumb hangs at least AFTER_THUMB after its tap', () => {
    for (const course of ['show', 'wall']) {
      const r = stream(12345);
      for (let i = 0; i < 20; i++) {
        let atTap = null;
        const run = flyThumb(course, r, { ledge: (x) => dailyWaitLeft(x, true) !== null, onTap: (x) => { atTap = x.t.invertedTime; } });
        expect(atTap, `${course} #${i}`).not.toBe(null);
        const after = run.t.invertedTime - atTap;
        expect(after, `${course} #${i}`).toBeGreaterThanOrEqual(AFTER_THUMB);
        expect(after, `${course} #${i}`).toBeLessThan(AFTER_THUMB + 0.05);   // tight: the count isn't padding the wait
      }
    }
    expect(AFTER_HAND).toBe(0);   // by hand the roll-out is the player's: the whole hang on the ledge
  }, 120_000);

  it('a thumb that taps on the first "tap" still misses: the choice stays a choice', () => {
    for (const course of ['show', 'wall']) {
      const s = scoreRun(flyLedge(course, () => true).t);
      expect(s.facts.crashed, course).toBe(false);
      expect(s.facts.invertedS, course).toBeLessThan(HANG);
      expect(evaluate(obj(`hang-${course}`), s, course).ok, course).toBe(false);
    }
  }, 60_000);

  it('by hand the count asks for the whole hang on the ledge', () => {
    const run = { phase: 'ramp', hang: true, offTicks: 10, t: { progress: 1, invertedTime: HANG - AFTER_THUMB - 0.01 } };
    expect(dailyWaitLeft(run, true)).toBeCloseTo(0.01, 6);
    expect(dailyWaitCue(run, false)).toBe('Daily: wait · 1');
    run.t.invertedTime = HANG + 0.01;
    expect(dailyWaitCue(run, false)).toBe(null);
  });

  it('the stall count (0472) wins when both apply', () => {
    const run = { phase: 'ramp', hang: true, offTicks: 240 * 15, t: { progress: 1, invertedTime: 1 } };   // 5 s of the limit left
    expect(hangCount(run)).toBe(5);
    expect(dailyWaitCue(run, true)).toBe(null);
    expect(dailyWaiting(run, true)).toBe(false);   // nor does the pad say Wait
  });
});

describe('the pad during the wait (0491)', () => {
  it('says Wait · Daily on the ledge while the count runs, Tap · Let go otherwise; a taken tap still says Letting go', () => {
    const out = { word: '', stage: '', warn: false };
    expect(padState({ stage: 'ledge', wait: true }, out).word).toBe('wait');
    expect(out.stage).toBe('ledge');
    expect(padWords('wait')).toEqual(['Wait', 'Daily']);
    expect(padState({ stage: 'ledge' }, out).word).toBe('ledge');
    expect(padState({ stage: 'ledge', wait: true, going: true }, out).word).toBe('going');
    expect(padState({ stage: 'climb', wait: true }, out).word).toBe('climb');
    expect(padState({ stage: 'ledge', wait: true, wrecked: true }, out).word).toBe('wrecked');
  });
});

describe('the careful thumbs who tap when the count ends meet the Daily (0491)', () => {
  for (const course of ['show', 'wall']) {
    it(`hang-${course}: at least 95 % of n 150 (seed 12345)`, () => {
      const r = stream(12345), o = obj(`hang-${course}`);
      let met = 0, minAfter = Infinity;
      for (let i = 0; i < 150; i++) {
        let atTap = 0;
        const run = flyThumb(course, r, { ledge: (x) => dailyWaitLeft(x, true) !== null, onTap: (x) => { atTap = x.t.invertedTime; } });
        minAfter = Math.min(minAfter, run.t.invertedTime - atTap);
        if (evaluate(o, scoreRun(run.t), course).ok) met++;
      }
      expect(met / 150).toBeGreaterThanOrEqual(0.95);
      expect(minAfter).toBeGreaterThanOrEqual(AFTER_THUMB);   // the model's post-tap hang, pinned over the whole population
    }, 300_000);
  }
});
