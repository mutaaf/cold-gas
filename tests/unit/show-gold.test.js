// 0488 (critique 2026-12-18 03:35): the Show's Assist gold is reached by a careful thumb, not by a tap under a reaction
// time. At gold 95 a careful thumb held from the tap scored 95.0 only when it tapped "let go" within 40 ticks (167 ms) of
// the pad saying it; from a human 62 ticks (260 ms) on it was 94.7 at every tap, a quarter of the careful population
// stopped there, and nothing on the sheet could name the 0.3. A total is three judges' 0.1s × 10 / 3, so it moves in
// steps of 1/3: 94.7 and 95 are one Designer rounding apart (raw 9.42–9.45 against 9.45), not one skill apart. The
// thumbs are thumb-dot.test.js's, flown the same way in Node through the pad's own markOffset.
// Bounced (critique 2026-12-19): with the bar at 94.7 every careful thumb held from the tap got gold (25 %), and none that
// tapped "let go", lifted and held LAND again later could (0 of 111: 93.3 at best). Now (CENTRE_VERSION 37) the Show's
// Precision grades the centre (full marks within 0.5 m, judge.js SHOW_CENTRE_PRECISION), so gold is the held thumbs that land
// nearest the mark, and a thumb lifted at the let-go is told by NEXT RUN to keep it down, which, re-flown, earns gold.
import { describe, it, expect } from 'vitest';
import { createRun, stepRun } from '../../src/sim/run.js';
import { newInput } from '../../src/sim/vehicle.js';
import { scoreRun } from '../../src/sim/judge.js';
import { predict, newPrediction } from '../../src/sim/predict.js';
import { SPEC } from '../../src/sim/spec.js';
import { createOneThumb, thumbStage, markOffset } from '../../src/onethumb.js';
import { createAutopilot } from '../../src/sim/autopilot.js';
import { medalFor, thresholds } from '../../src/medals.js';
import { coach } from '../../src/sim/coach.js';
import { coachWords, pickPointer, LET_GO_HOLD } from '../../src/pointer.js';

const REACT = 62;   // ticks: play-human.mjs's 260 ms
// Held up the curl, lifted `tap` ticks after the pad first says "on the ledge" (negative: after the car stopped there)
// and pressed again, then held to the ground (`relift`: a number lifts the thumb 24 ticks after the tap, as a tap does, and
// holds it again once the car falls through that height, the critique's 16 and 10 m). careful slides onto the sight's dot a
// reaction late every 0.34 s; careless never slides. Returns the card and NEXT RUN's line as the sheet words it.
function fly(skill, tap, relift = null) {
  const run = createRun('show'), th = createOneThumb(), pr = newPrediction(), off = { x: 0, y: 0, m: 0 };
  let released = false, ledgeT = -1, stopT = -1, tapT = -1, next = 0, relet = 0;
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
    if (relift != null) {
      if (tapT > 0 && run.tick === tapT + 24 && th.held && !relet) { th.up(); relet = 1; }
      if (relet === 1 && released && c.vel.y < 0 && c.pos.y < relift) { th.down(); relet = 2; }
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
  const card = scoreRun(run.t, { assist: true });
  // As main.js showPointer builds it (ctx.upAtLetGo from the pad's own flag).
  const ctx = { device: 'touch', scheme: 'thumb', tier: 'assist', course: 'show', ...(th.upAtLetGo ? { upAtLetGo: true } : {}) };
  const c = coach(run.inputLog, 'show', card, 0, coachWords(ctx));
  card.next = pickPointer(c.items, ctx, { card, flight: c.flight }).text;
  card.upAtLetGo = th.upAtLetGo;
  return card;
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

  it('every tap on the cue or after it reaches gold when the thumb reads the dot, and none does when it never slides', () => {
    for (const [i, card] of careful.entries()) {
      // A tap half a second after the car has stopped on the ledge (-120) lands 1.0 m off: silver, and NEXT RUN names the centre.
      if (TAPS[i] < 0) {
        expect(medalFor('show', 'assist', card.total), `careful tap ${TAPS[i]}`).toBe('silver');
        expect(card.next).toMatch(/within 0\.5 m pays full marks/);
      } else expect(medalFor('show', 'assist', card.total), `careful tap ${TAPS[i]}`).toBe('gold');
      expect(card.upAtLetGo).toBe(false);
    }
    for (const [i, card] of careless.entries()) expect(medalFor('show', 'assist', card.total), `careless tap ${TAPS[i]}`).not.toBe('gold');
  });

  // The critique's added criterion: a careful thumb that reads "TAP" literally, lifts, and holds again when asked.
  it('a careful thumb lifted at the let-go misses gold, NEXT RUN names holding from the tap, and held from the tap it gains the gap', () => {
    const gold = thresholds('show', 'assist').gold;
    for (const tap of [REACT, 150]) for (const h of [16, 10]) {
      const lifted = fly('careful', tap, h), held = careful[TAPS.indexOf(tap)];
      expect(lifted.facts.crashed, `tap ${tap} relift ${h}`).toBe(false);
      expect(lifted.upAtLetGo, `tap ${tap} relift ${h}`).toBe(true);
      expect(lifted.total, `tap ${tap} relift ${h}`).toBeLessThan(gold);
      expect(lifted.total, `tap ${tap} relift ${h}`).toBeGreaterThanOrEqual(gold - 3);
      expect(lifted.next, `tap ${tap} relift ${h}`).toContain(LET_GO_HOLD);
      // The lever, re-flown: the same thumb and tap, held from the tap, gains at least the gap to gold.
      expect(held.total - lifted.total, `tap ${tap} relift ${h}`).toBeGreaterThanOrEqual(gold - lifted.total);
      expect(held.facts.sink).toBeLessThan(lifted.facts.sink + 0.05);
    }
  });

  it('a thumb that never slides is never told to hold from the tap (the slide is its step)', () => {
    const lifted = fly('careless', REACT, 10);
    expect(lifted.upAtLetGo).toBe(true);
    expect(lifted.next).not.toContain(LET_GO_HOLD);
  });

  it('the reference flight stays gold and above the bar, and gold stays under Pro\'s', () => {
    const run = createRun('show'), ap = createAutopilot('show');
    while (run.phase !== 'done' && run.tick < 240 * 120) stepRun(run, ap(run));
    const card = scoreRun(run.t, { assist: true });
    expect(medalFor('show', 'assist', card.total)).toBe('gold');
    expect(thresholds('show', 'assist').gold).toBeLessThan(thresholds('show', 'pro').gold);
  });
});
