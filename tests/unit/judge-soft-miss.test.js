// 0486 (critique 2026-12-17-1535): a landed run's headline came from the total alone, so a soft touchdown 15 m past the
// mark (sink 0.9 m/s, Landing 9.7) read "Rough landing" 69.3. In the 55–72 band a soft touchdown (SOFT_TOUCHDOWN: the
// Landing category ≥ 8.5 and sink ≤ 1.5 m/s, so no bottom-out or body strike) is headlined for what did cost the points:
// "Off the mark" outside the pad's outer ring, else "Soft landing". A hard one is still "Rough landing". Words only: the
// totals are the same, run for run.
import { describe, it, expect } from 'vitest';
import { createRun, stepRun } from '../../src/sim/run.js';
import { createAutopilot } from '../../src/sim/autopilot.js';
import { scoreRun, SOFT_TOUCHDOWN } from '../../src/sim/judge.js';
import { COURSES } from '../../src/sim/courses.js';
import { CAR } from '../../src/sim/vehicle.js';
import { dhypot } from '../../src/sim/dmath.js';
import { landedCard } from '../../src/stunt-name.js';

function fly(course) {
  const run = createRun(course), ap = createAutopilot(course);
  while (run.phase !== 'done') stepRun(run, ap(run));
  return run.t;
}

// Every bend of the reference's touchdown that lands the total in 55–72: a miss along the approach or sideways, gas left,
// a lower apex (the Lineup's Height), and a touchdown from feather-soft to hard.
function inBand(ref, pad, touch) {
  const out = [];
  for (let miss = 0; miss <= 30; miss += 1.5) {
    for (const side of [false, true]) {
      for (let g = 0; g <= 60; g += 6) for (const low of [0, 1.5, 3]) {
        const t = { ...ref, ...touch, apex: ref.apex - low, airEnd: (g / 100) * CAR.airMass, lateral: side ? miss : 0, landZ: side ? pad.z : pad.z - miss };
        const card = scoreRun(t);
        if (card.total >= 55 && card.total < 72 && card.facts.jumped && !card.facts.crashed) out.push({ t, card, miss });
      }
    }
  }
  return out;
}

const SOFT = [{ sink: 0.8, tiltDeg: 0 }, { sink: 1.0, tiltDeg: 1.5 }, { sink: 1.3, tiltDeg: 3, wheelSpreadMs: 30 }];
const HARD = [{ sink: 3.2 }, { sink: 4.5, tiltDeg: 6 }, { sink: 1.0, bottomOut: true }, { sink: 0.9, bodyStrike: true }];

describe('a soft touchdown is never headlined "Rough landing" (0486)', () => {
  for (const course of ['show', 'wall', 'lineup']) {
    const ref = fly(course), pad = COURSES[course].pad;
    const outer = pad.rings[pad.rings.length - 1];

    it(`${course}: soft touchdowns in 55–72 name the miss, not the landing`, () => {
      let n = 0, off = 0;
      for (const touch of SOFT) {
        for (const { t, card, miss } of inBand(ref, pad, { bottomOut: false, bodyStrike: false, wheelSpreadMs: 20, headingDeg: 0, ...touch })) {
          n++;
          expect(card.verdict, `${JSON.stringify(touch)} ${miss} m → ${card.total}`).not.toBe('Rough landing');
          expect(card.verdict).toBe(dhypot(t.lateral, t.landZ - pad.z) > outer ? 'Off the mark' : 'Soft landing');   // the raw miss, as the judge reads it
          if (card.verdict === 'Off the mark') off++;
          // Still a landing everywhere the verdict is read as one (the beat, the stunt's name, the share card).
          expect(landedCard(card)).toBe(true);
        }
      }
      expect(n, 'the sweep reaches the band').toBeGreaterThan(5);
      expect(off, 'some of them far off the mark').toBeGreaterThan(0);
    });

    it(`${course}: hard touchdowns in 55–72 are still "Rough landing"`, () => {
      let n = 0;
      for (const touch of HARD) {
        for (const { card } of inBand(ref, pad, { bottomOut: false, bodyStrike: false, wheelSpreadMs: 20, headingDeg: 0, tiltDeg: 0, ...touch })) {
          n++;
          expect(card.verdict, `${JSON.stringify(touch)} → ${card.total}`).toBe('Rough landing');
        }
      }
      expect(n).toBeGreaterThan(5);
    });

    it(`${course}: the reference keeps its word`, () => {
      expect(['Perfect 10', 'Stuck it', 'Clean']).toContain(scoreRun(ref).verdict);
    });
  }

  it('the soft line is the reveal\'s band, inside the scorer\'s full marks', () => {
    expect(SOFT_TOUCHDOWN.sink).toBeLessThanOrEqual(1.5);
    expect(SOFT_TOUCHDOWN.landing).toBeGreaterThanOrEqual(8.5);
  });
});
