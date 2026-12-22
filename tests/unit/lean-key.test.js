// 0496: on keys the first jump's lean names its one key, and that key is the one that brings the touchdown to the pad. The
// keys newcomer (scripts/keys-literal.mjs's player who does what the line says: ↑ up the curl, Space on the ledge, ↑ let go)
// is flown through src/input.js's own mapping on Assist, the guide reading the run as main.js guideCue does, the side read off
// the HUD's prediction (src/sim/predict.js, as src/hud-landing.js runs it). A reaction (0.3 s) after the line shows, one 0.3 s
// press of the key the line names; against no press and against the other key.
import { describe, it, expect } from 'vitest';
import { createRun, stepRun, wallProgress } from '../../src/sim/run.js';
import { newInput } from '../../src/sim/vehicle.js';
import { scoreRun } from '../../src/sim/judge.js';
import { predict, newPrediction } from '../../src/sim/predict.js';
import { SPEC } from '../../src/sim/spec.js';
import { SHOW } from '../../src/sim/courses.js';
import { sample, keyDown, keyUp, freshRun } from '../../src/input.js';
import { newGuide, guideStep, guideWords, leanPress, LEAN_FLOOR, LEAN_RING } from '../../src/guide.js';

const REACT = 72, PRESS = 72;   // ticks: 0.3 s each (the critic's real-time driver, docs/critique/2026-12-22-1535)
const KEY_OF = { '↓': 'ArrowDown', '↑': 'ArrowUp' };

export function flyNewcomer(press, { releaseAt = 0.95 } = {}) {
  freshRun();
  const run = createRun('show'), inp = newInput(), g = newGuide('show'), pr = newPrediction(), pad = SHOW.pad;
  const s = { aimable: false, sight: false, aimRoom: false, slid: false, computerRolls: false, nearLine: false, rolled: false, rolledOut: false };
  let released = false, spaceT = -1, aimAt = -1, words = '', code = '', downAt = -1, sides = new Set();
  keyDown('ArrowUp');
  while (run.phase !== 'done') {
    const c = run.car;
    if (!released && run.phase === 'ramp' && wallProgress(c.pos) >= releaseAt && spaceT < 0) { keyDown('Space'); spaceT = 0; keyUp('ArrowUp'); }
    if (spaceT >= 0 && ++spaceT > 36) { keyUp('Space'); spaceT = -2; }
    if (aimAt >= 0 && press !== 'none' && downAt < 0 && run.tick >= aimAt + REACT) {
      const named = KEY_OF[words[0]];
      code = press === 'named' ? named : named === 'ArrowDown' ? 'ArrowUp' : 'ArrowDown';
      keyDown(code); downAt = run.tick;
    }
    if (downAt >= 0 && code && run.tick >= downAt + PRESS) { keyUp(code); code = ''; }
    const o = sample(run.phase, 'assist', inp, released, c);
    if (!released && ((run.phase === 'ramp' && o.lift > 0) || run.phase === 'air')) released = true;
    o.fan = !released && (run.phase === 'ramp' || (run.phase === 'drive' && c.pos.z > -16)) ? 1 : 0;
    stepRun(run, o);
    // The guide's situation, as main.js guideCue reads it.
    const upY = 1 - 2 * (c.quat.x * c.quat.x + c.quat.z * c.quat.z);
    s.phase = run.phase; s.held = o.throttle > 0; s.released = released;
    s.ledge = run.phase === 'ramp' && run.t.progress >= 0.92; s.rising = c.vel.y > 0; s.tilted = upY < 0.85;
    s.landHeld = o.level > 0; s.landOn = s.landHeld || c.autoLand > 0;
    s.leanable = true; s.leanRoom = c.pos.y - SPEC.comHeight > LEAN_FLOOR;
    predict(c, c.pos.y - SPEC.comHeight, pr, s.landOn);
    if (run.phase === 'air') {
      const dx = pr.landX - pad.x, dz = pr.landZ - pad.z, along = dx * c.vel.x + dz * c.vel.z;
      s.offRing = dx * dx + dz * dz > LEAN_RING * LEAN_RING;
      s.leanLong = c.vel.x * c.vel.x + c.vel.z * c.vel.z > 0.25 && along !== 0 ? along > 0 : null;
      s.leaned = leanPress(g, !s.tilted, o.pitch !== 0);
    } else { s.offRing = false; s.leanLong = null; s.leaned = false; }
    const step = guideStep(g, s);
    if (step === 'aim') {
      sides.add(s.leanLong);
      if (aimAt < 0) { aimAt = run.tick; words = guideWords('aim', 'key', 'show', g.lean); }
      else expect(guideWords('aim', 'key', 'show', g.lean)).toBe(words);   // never swapped while it's up
    }
  }
  for (const k of ['ArrowUp', 'ArrowDown', 'Space']) keyUp(k);
  const card = scoreRun(run.t);
  return { words, lean: g.lean, aimAt, miss: card.facts.padMiss, total: card.total, verdict: card.verdict, crashed: !!card.facts.crashed };
}

// Node's press lands a little longer than the critic's in-page driver (8.7 m / 78.0 here at Space 0.95 against 7.1 m / 81.3 live):
// the page's frames and the cue line's hold move the press by a few ticks. The live bar (≤ 8 m, ≥ 80) is the e2e's and the
// critic's; here the claim is the direction: the named key never lands worse than no press, and the other key always does.
describe('the lean names the key that brings the touchdown to the pad (0496)', () => {
  for (const releaseAt of [0.9, 0.95, 1.0]) {
    it(`keys newcomer on the Show, Space at ${releaseAt} of the curl: the named key beats no press, the other key loses to both`, () => {
      const none = flyNewcomer('none', { releaseAt }), named = flyNewcomer('named', { releaseAt }), other = flyNewcomer('opposite', { releaseAt });
      const label = JSON.stringify({ none, named, other });
      expect(none.aimAt, label).toBeGreaterThan(0);
      expect(named.words, label).toBe(none.words);
      expect(['↓: nose up to pad', '↑: nose down to pad'], label).toContain(named.words);
      expect(named.crashed, label).toBe(false);
      expect(named.miss, label).toBeLessThan(none.miss - 2);
      expect(named.total, label).toBeGreaterThan(none.total);
      expect(other.miss, label).toBeGreaterThan(none.miss);
      expect(named.miss, label).toBeLessThan(10);
    });
  }
});
