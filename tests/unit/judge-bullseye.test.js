// 0360 (critique 2026-11-23-0400): the pad's 2 m bullseye pays. SHOW_PRECISION gave full marks out to 3.5 m, so the
// innermost painted ring (2 m, courses.js `pad.rings[0]`) was decoration: a careful one-thumb touchdown inside it scored a
// lower median (93.7) than one between 2 and 3.5 m (94.7), and a sloppy thumb's best beat a careful one's. Precision is
// now full only inside the 2 m ring and falls across the 2–4 m band, on the Show and the Wall alike. Scores only: the
// flights are the same bits, and a run flown before is a version behind (MARK_VERSION, src/sim/run.js).
import { describe, it, expect } from 'vitest';
import { createRun, stepRun, simVersionOf, replayable, WRECK_VERSION, MARK_VERSION, SURFACE_VERSION, SIM_VERSION, GRADE_VERSION, CENTRE_VERSION } from '../../src/sim/run.js';
import { createAutopilot } from '../../src/sim/autopilot.js';
import { scoreRun, SHOW_PRECISION, SHOW_CENTRE_PRECISION, SHOW_MARK_RING } from '../../src/sim/judge.js';
import { COURSES } from '../../src/sim/courses.js';

function fly(course) {
  const run = createRun(course), ap = createAutopilot(course);
  while (run.phase !== 'done') stepRun(run, ap(run));
  return run;
}

describe('the 2 m bullseye pays (0360)', () => {
  for (const course of ['show', 'wall']) {
    const ref = fly(course).t, pad = COURSES[course].pad;
    // The reference's own flight, moved so it touches down `miss` m short of the mark along the approach (only landZ).
    const at = (miss) => scoreRun({ ...ref, lateral: 0, landZ: pad.z + miss });

    // 0482: inside the ring the mark is graded too (tests/unit/judge-grade.test.js); the ring's own edge holds: 0.9 out to
    // 2.15 m, where 0360's step landed, so a card that reads 2.0 m is never marked below one that reads 2.1 m.
    it(`${course}: the painted 2 m ring is the curve's edge (2.05 m, where the card still reads 2.0), not 3.5 m`, () => {
      expect(SHOW_MARK_RING).toBe(pad.rings[0]);
      for (const P of [SHOW_PRECISION, SHOW_CENTRE_PRECISION]) expect(P.find(([, v]) => v === 0.9)[0]).toBe(pad.rings[0] + 0.05);
      // 0488: the Show reads full marks within 0.5 m (the centre graded), the Wall within 1 m.
      expect(at(course === 'show' ? 0.5 : 1.0).categories.precision).toBe(10);
      expect(at(2.049).facts.padMiss).toBe(2.0);
      expect(at(2.1).facts.padMiss).toBe(2.1);
      expect(at(2.049).categories.precision).toBeGreaterThanOrEqual(at(2.1).categories.precision);
      expect(at(2.1).categories.precision).toBeLessThan(10);
      expect(at(3.0).categories.precision).toBeLessThan(at(2.15).categories.precision);
    });

    it(`${course}: inside the ring outscores the 2–4 m band, and no step out ever pays`, () => {
      const t = (m) => at(m).total;
      // 0482: the 2.4–2.9 points 0360 put at the painted line are now spread across the ring (1 → 2.05 m), so its edge
      // never steps down: a card that reads 2.0 m is never marked below one that reads 2.1 m.
      expect(t(2.05)).toBeGreaterThanOrEqual(t(2.15));
      // 0488: on the Show 1 m already gives up a little of the centre, so the band is measured from its full-marks 0.5 m.
      expect(t(course === 'show' ? 0.5 : 1.0) - t(3.0)).toBeGreaterThanOrEqual(2.5);
      for (let m = 0; m < 20; m += 0.25) expect(t(m + 0.25), `${m} → ${m + 0.25} m`).toBeLessThanOrEqual(t(m));
      expect(at(3.0).categories.precision).toBeLessThan(at(2.0).categories.precision);
    });
  }

  // 0482: the reference lands 1.5 m off, inside the ring but not within 1 m, so it gives up a little of the mark now; it
  // still outscores every thumb's ceiling (careful 94.7 on #717's production build).
  it('the Show reference (1.5 m off the mark) is inside the ring, graded for it, and scores ≥ 95', () => {
    const card = scoreRun(fly('show').t);
    expect(card.facts.padMiss).toBeLessThanOrEqual(2);
    expect(card.categories.precision).toBeLessThan(10);
    expect(card.categories.precision).toBeGreaterThanOrEqual(9);
    expect(card.total).toBeGreaterThanOrEqual(95);
  });

  it('the Show and the Wall are scored at a version past MARK_VERSION; a run from before is stale; the Lineup is untouched', () => {
    expect(MARK_VERSION).toBeGreaterThan(SURFACE_VERSION);
    // 0361: every course flew at WRECK_VERSION since (a wreck shuts its valves); 0482: the Show and the Wall at GRADE_VERSION,
    // and a MARK_VERSION run of theirs reads another curve, so it is stale now.
    // 0488: the Show at CENTRE_VERSION (the centre graded), so its GRADE_VERSION runs are stale too; the Wall stays.
    expect(simVersionOf('show')).toBe(CENTRE_VERSION);
    expect(simVersionOf('wall')).toBe(GRADE_VERSION);
    expect(simVersionOf('lineup')).toBe(WRECK_VERSION);
    for (const v of [SIM_VERSION, SURFACE_VERSION]) {
      expect(replayable('show', v), `show v${v}`).toBe(false);
      expect(replayable('wall', v), `wall v${v}`).toBe(false);
      expect(replayable('lineup', v), `lineup v${v}`).toBe(true);
    }
    expect(replayable('show', MARK_VERSION) || replayable('wall', MARK_VERSION)).toBe(false);
    expect(replayable('show', CENTRE_VERSION) && replayable('wall', GRADE_VERSION)).toBe(true);
    expect(replayable('show', GRADE_VERSION) || replayable('wall', CENTRE_VERSION)).toBe(false);
    expect(replayable('lineup', MARK_VERSION)).toBe(false);
  });
});
