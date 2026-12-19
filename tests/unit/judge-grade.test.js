// 0482 (critique 2026-12-16-2135): inside the 2 m ring the mark is graded too. Since 0478 a careful thumb lands 0.2–0.9 m
// from the mark and a slam (6× past the dot) 1.7–2.1 m, and SHOW_PRECISION paid both full marks out to 2.05 m: careful
// 94.7 on 12 of 12 production runs, slam within 0.7 of it on 7. Precision now holds full marks to 1 m (no landing within
// 1 m scores below what it did), falls steadily to 0.9 at 2.05 m and holds 0.9 to 2.15 m (a card reading 2.0 m is never
// marked below one reading 2.1 m). From 2.15 m out the curve is as it was. Scores only: GRADE_VERSION (src/sim/run.js).
// 0488: the Show grades the centre too (SHOW_CENTRE_PRECISION: full marks to 0.5 m, 0.96 at 1 m, CENTRE_VERSION 37); the
// Wall keeps SHOW_PRECISION. Each course's full-marks distance is judge.js markFullOf.
import { describe, it, expect } from 'vitest';
import { createRun, stepRun } from '../../src/sim/run.js';
import { createAutopilot } from '../../src/sim/autopilot.js';
import { scoreRun, curve, SHOW_PRECISION, SHOW_CENTRE_PRECISION, SHOW_MARK_FULL, SHOW_CENTRE_FULL, SHOW_MARK_RING, markFullOf } from '../../src/sim/judge.js';
import { COURSES } from '../../src/sim/courses.js';
import { CAR } from '../../src/sim/vehicle.js';

function fly(course) {
  const run = createRun(course), ap = createAutopilot(course);
  while (run.phase !== 'done') stepRun(run, ap(run));
  return run;
}
// 0360's curve, to hold what the ticket keeps against it.
const BEFORE = [[2.05, 1], [2.15, 0.9], [4, 0.85], [5, 0.8], [7, 0.45], [12, 0.15], [20, 0]];

describe('inside the 2 m ring the mark is graded (0482)', () => {
  for (const [name, P] of [['the Wall\'s', SHOW_PRECISION], ['the Show\'s (0488)', SHOW_CENTRE_PRECISION]]) {
    it(`${name} curve falls strictly from 0.5 m to 2.05 m, and the ring's edge never steps up`, () => {
      for (let x = 0.5; x < 2.05 - 1e-9; x += 0.01) {
        expect(curve(x + 0.01, P), `${x.toFixed(2)} → ${(x + 0.01).toFixed(2)} m`).toBeLessThan(curve(x, P));
      }
      expect(curve(2.05, P)).toBeGreaterThanOrEqual(curve(2.15, P));
      // Nothing ever pays more further out.
      for (let x = 0; x < 25; x += 0.05) expect(curve(x + 0.05, P)).toBeLessThanOrEqual(curve(x, P));
    });
  }

  it('within the full-marks distance reads full marks on the card (1 m on the Wall, 0.5 m on the Show), and from 2.15 m out the curve is 0360\'s', () => {
    expect(SHOW_MARK_FULL).toBeLessThan(SHOW_MARK_RING);
    expect(markFullOf('wall')).toBe(SHOW_MARK_FULL);
    expect(markFullOf('show')).toBe(SHOW_CENTRE_FULL);
    expect(SHOW_CENTRE_FULL).toBeLessThan(SHOW_MARK_FULL);
    for (const [full, P] of [[SHOW_MARK_FULL, SHOW_PRECISION], [SHOW_CENTRE_FULL, SHOW_CENTRE_PRECISION]]) {
      for (let x = 0; x <= full + 1e-9; x += 0.05) expect(Math.round(10 * curve(x, P) * 10) / 10).toBe(10);
      for (let x = 2.15; x <= 25; x += 0.05) expect(curve(x, P), `${x.toFixed(2)} m`).toBeCloseTo(curve(x, BEFORE), 12);
    }
    // 0488: the Show's centre gives up at most 0.04 of Precision against the Wall's curve anywhere, and none within 0.5 m.
    for (let x = 0; x <= 25; x += 0.01) {
      expect(curve(x, SHOW_CENTRE_PRECISION)).toBeLessThanOrEqual(curve(x, SHOW_PRECISION) + 1e-12);
      expect(curve(x, SHOW_PRECISION) - curve(x, SHOW_CENTRE_PRECISION)).toBeLessThanOrEqual(0.04 + 1e-9);
    }
    expect(curve(1, SHOW_CENTRE_PRECISION)).toBeCloseTo(0.96, 12);
  });

  for (const course of ['show', 'wall']) {
    const ref = fly(course).t, pad = COURSES[course].pad;
    // The reference's own flight, moved to touch down `miss` m from the mark (short along the approach, or sideways).
    const at = (miss, side = false) => scoreRun(side ? { ...ref, lateral: miss, landZ: pad.z } : { ...ref, lateral: 0, landZ: pad.z + miss });

    const full = markFullOf(course);
    it(`${course}: no landing within ${full} m scores below 0360's curve, and the ring's edge isn't a cliff`, () => {
      for (let m = 0; m <= full + 1e-4; m += 0.05) {
        for (const side of [false, true]) {
          // Only Precision reads the miss, and 0360 paid full marks anywhere inside 2.05 m, so a landing within 1 m
          // scored exactly what one on the mark scores (curve(0) is 1 on both curves): it still does.
          const now = at(m, side);
          expect(now.categories.precision, `${m.toFixed(2)} m`).toBe(10);
          expect(now.total, `${m.toFixed(2)} m`).toBe(at(0, side).total);
        }
      }
      // Not only the reference: with any gas left (each judge rounds on its own, so a tiny loss could flip one), a landing
      // within the full-marks distance scores what one on the mark does (the self-review found 89.7 → 89.3 at 8.284 % with
      // 1e-4 given up).
      for (let g = 0; g <= 60; g += 0.173) {
        const airEnd = (g / 100) * CAR.airMass;
        for (const m of [0.6 * full, 0.8 * full, full]) {
          expect(scoreRun({ ...ref, airEnd, lateral: m, landZ: pad.z }).total, `${g.toFixed(3)} % at ${m} m`).toBe(scoreRun({ ...ref, airEnd, lateral: 0, landZ: pad.z }).total);
        }
      }
      // A card that reads 2.0 m is never below one that reads 2.1 m.
      expect(at(2.049).facts.padMiss).toBe(2.0);
      expect(at(2.1).facts.padMiss).toBe(2.1);
      expect(at(2.049).total).toBeGreaterThanOrEqual(at(2.1).total);
    });

    it(`${course}: on Assist, the same run 0.5 m from the mark beats it 2.0 m from the mark by ≥ 1.5`, () => {
      expect(at(0.5).tier).toBe('assist');
      expect(at(0.5).total - at(2.0).total).toBeGreaterThanOrEqual(1.5);
      expect(at(0.5, true).total - at(2.0, true).total).toBeGreaterThanOrEqual(1.5);
      // And it falls steadily across the ring: every 0.25 m from 1 m to 2 m costs something on the Wall; on the Show (0488,
      // whose curve starts falling at 0.5 m and is gentler past 1 m) every 0.5 m from 0.5 m does, and no 0.25 m step pays.
      if (course === 'wall') for (let m = 1.0; m < 2.0; m += 0.25) expect(at(m + 0.25).total, `${m} → ${m + 0.25} m`).toBeLessThan(at(m).total);
      else {
        for (let m = 0.5; m < 2.0; m += 0.5) expect(at(m + 0.5).total, `${m} → ${m + 0.5} m`).toBeLessThan(at(m).total);
        for (let m = 0.5; m < 2.0; m += 0.25) expect(at(m + 0.25).total, `${m} → ${m + 0.25} m`).toBeLessThanOrEqual(at(m).total);
      }
    });
  }
});
