// 0483: the reference flight (Watch the reference, the first run's taste, the ghost) touches down on its own mark on the
// Show and the Wall, and keeps the reveal's shape: release to touchdown 4.0–4.95 s (the reveal ≈ 4.5 s), peak braking
// ≥ 3.0 g (the reveal 3.3 g), and a soft sink. 0506: it stops over the mark instead of sliding onto it (sideways ≤ 0.5 m/s,
// horizontal ≤ 1.5 m/s at the wheels), with the bars Critic decision 1 re-specced. The Lineup's reference is pinned as it was.
import { describe, it, expect, beforeAll } from 'vitest';
import { createRun, stepRun } from '../../src/sim/run.js';
import { createAutopilot } from '../../src/sim/autopilot.js';
import { scoreRun } from '../../src/sim/judge.js';
import { rotateInv, v3 } from '../../src/sim/m3.js';
import { initPhysics } from '../../src/sim/engine.js';

beforeAll(async () => { await initPhysics(); });

function fly(course) {
  const run = createRun(course), ap = createAutopilot(course);
  let release = -1, touch = -1, vh = 0, side = 0, bodyVh = 0;
  const samples = [];   // every 0.05 s, as timeline.spec.js (0065) samples the page
  while (run.phase !== 'done' && run.tick < 240 * 120) {
    const was = run.phase;
    stepRun(run, ap(run));
    if (release < 0 && run.phase === 'air') release = run.tick;
    if (run.tick % 12 === 0) samples.push({ tick: run.tick, phase: run.phase, h: run.car.pos.y, v: { ...run.car.vel } });
    if (touch < 0 && was === 'air' && run.phase !== 'air') {
      touch = run.tick; vh = Math.hypot(run.car.vel.x, run.car.vel.z);
      const b = rotateInv(v3(), run.car.quat, run.car.vel);
      side = Math.abs(b.x); bodyVh = Math.hypot(b.x, b.z);
    }
  }
  // Specific force over the 0.5 s before each air sample from the brake on (2.2 s after the release, under 6 m): the set-down.
  const g5 = [];
  for (let i = 10; i < samples.length; i++) {
    const a = samples[i], b = samples[i - 10];
    if (a.phase !== 'air' || a.h > 6 || a.tick - release < 2.2 * 240) continue;
    g5.push(Math.hypot((a.v.x - b.v.x) / 0.5, (a.v.y - b.v.y) / 0.5 + 9.81, (a.v.z - b.v.z) / 0.5) / 9.81);
  }
  return { run, card: scoreRun(run.t, { assist: true }), airborne: (touch - release) / 240, vh, side, bodyVh, g5 };
}

describe('the reference flight lands on its own mark (0483) without sliding onto it (0506)', () => {
  for (const course of ['show', 'wall']) {
    it(`${course}: on the mark, no slide at touchdown, the reveal's shape`, () => {
      const { run, card, airborne, vh, side, bodyVh, g5 } = fly(course);
      expect(run.phase).toBe('done');
      // 0506: it sets down on the mark without sliding sideways (main slid on at 2.55 m/s on the Show, 2.70 on the Wall).
      // Body-frame velocity on the air → landed tick, as docs/critique/2026-12-29-0935/td.mjs.txt measures it.
      expect(side).toBeLessThanOrEqual(0.5);
      expect(bodyVh).toBeLessThanOrEqual(1.5);
      // 0506 Critic decision 1 (2026-12-29 15:35) re-specced 0483's tightest bars for the Show and Wall references: the
      // 1 m mark and the gas are the game's own; hovering straight down costs some Precision and Efficiency.
      expect(card.facts.padMiss).toBeLessThanOrEqual(1.5);
      expect(card.total).toBeGreaterThanOrEqual(95.0);
      expect(airborne).toBeGreaterThanOrEqual(4.0);
      expect(airborne).toBeLessThanOrEqual(4.95);
      expect(run.t.brakePeakG).toBeGreaterThanOrEqual(3.0);
      expect(run.t.sink).toBeLessThanOrEqual(1.3);
      // World-frame slide caps from 0483, kept as they were (0506's decision 1 keeps them); the body-frame bars above are tighter.
      expect(vh).toBeLessThanOrEqual(course === 'show' ? 5.5 : 3.3);
      expect(run.t.tiltDeg).toBeLessThanOrEqual(2);
      // The brake holds the car up all the way to the wheels. 0506: ≥ 0.7 g (was 1), the reveal's own set-down read 0.3 and
      // 0.7 g in its last 1.5 s (docs/REVEAL_RESEARCH.md:172-173); timeline.spec.js's 0065 bar splits at 1.2 m to match.
      expect(g5.length).toBeGreaterThan(20);
      expect(Math.min(...g5)).toBeGreaterThanOrEqual(0.7);
    });
  }

  it('lineup: the kickflip reference is unchanged (3444 ticks, 91.7)', () => {
    const { run, card } = fly('lineup');
    expect(run.tick).toBe(3444);
    expect(card.total).toBe(91.7);
  });
});
