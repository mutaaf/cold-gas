// 0487: "Better: …" is said only when this run's number beats last run's, and only once the run reached the phase the fix
// is about (a release, a touchdown, a carry over the row). The critic's eight Show runs (docs/critique/2026-12-17-2135/
// better.mjs.txt) × eight last pointers, against fixture last cards.
import { describe, it, expect, beforeAll } from 'vitest';
import { createRun, stepRun, wallProgress } from '../../src/sim/run.js';
import { newInput } from '../../src/sim/vehicle.js';
import { scoreRun } from '../../src/sim/judge.js';
import { coach } from '../../src/sim/coach.js';
import { pickPointer, coachWords } from '../../src/pointer.js';
import { initPhysics } from '../../src/sim/engine.js';

const ctx = { device: 'touch', scheme: 'thumb', tier: 'assist', course: 'show' };
const KEY = { device: 'key', scheme: 'classic', tier: 'assist', course: 'show' };
const LAST = ['mark', 'gas', 'tilt', 'late-land', 'no-brake', 'late-roll', 'short', 'row'];
const fails = {
  idle: () => newInput(),
  'slow-climb': (run) => { const i = newInput(); i.throttle = run.phase === 'drive' ? (Math.hypot(run.car.vel.x, run.car.vel.z) < 4 ? 1 : 0) : 0.2; return i; },
};
for (const rel of [0.7, 0.85, 1.2]) fails[`release@${rel}`] = (run, st) => { const c = run.car, i = newInput(); i.assist = 1; i.steer = Math.max(-1, Math.min(1, c.pos.x * 0.25));
  if (run.phase === 'drive') { i.throttle = 1; i.fan = c.pos.z > -16 ? 1 : 0; } else if (run.phase === 'ramp' && !st.r) { i.throttle = 1; i.fan = 1; if (wallProgress(c.pos) >= rel) st.r = true; if (st.r) i.lift = 1; } else if (run.phase === 'ramp' || run.phase === 'air') i.level = 1; else i.brake = 1; return i; };

// A last run that was worse at everything a fix names (landed, over the row, so every number is readable)…
const worse = { course: 'show', facts: { course: 'show', jumped: true, crossedRow: true, contact: false, sink: 9, tiltDeg: 40, padMiss: 29, airPct: 1, rollDeg: 20, pitchDeg: 0, launchHeight: 0.5, height: 1, clearance: 20 } };
// …and one that was better at everything (a perfect run's numbers).
const best = { course: 'show', facts: { course: 'show', jumped: true, crossedRow: true, contact: false, sink: 0, tiltDeg: 0, padMiss: 0, airPct: 100, rollDeg: 180, pitchDeg: 0, launchHeight: 99, height: 99, clearance: 1 } };

const runs = {};
beforeAll(async () => {
  await initPhysics();
  for (const [name, pol] of Object.entries(fails)) {
    const run = createRun('show'), st = {};
    while (run.phase !== 'done' && run.tick < 240 * 120) stepRun(run, pol(run, st));
    const card = scoreRun(run.t, { assist: true });
    runs[name] = { card, items: coach(run.inputLog, 'show', card, 0, coachWords(ctx)).items };
  }
}, 120_000);
const better = (name, last, lastCard) => { const { card, items } = runs[name]; return pickPointer(items, ctx, { history: [last], card, lastCard, crashed: !!card.facts.crashed }).better; };

describe('"Better" after a run that never got there (0487)', () => {
  it('a No climb never says Better, whatever last run did', () => {
    for (const name of ['idle', 'slow-climb']) {
      expect(runs[name].card.verdict).toBe('No climb');
      for (const last of LAST) for (const lc of [worse, best, null]) expect(better(name, last, lc), `${name} after ${last}`).toBe('');
    }
  });
  it('a carry short of the row is never "Better: over the row"', () => {
    expect(runs['release@0.7'].card.verdict).toBe('Short of the row');
    for (const last of ['short', 'row']) for (const lc of [worse, best, null]) expect(better('release@0.7', last, lc)).toBe('');
  });
  it('a number equal to or worse than last run’s is never Better', () => {
    for (const name of Object.keys(runs)) for (const last of LAST) {
      expect(better(name, last, runs[name].card), `${name} after ${last} (same)`).toBe('');
      expect(better(name, last, best), `${name} after ${last} (best)`).toBe('');
    }
  });
  it('no last card, no number to beat: no Better', () => {
    for (const name of Object.keys(runs)) for (const last of LAST) expect(better(name, last, null)).toBe('');
  });
  it('a landed run that beat a worse one still says it, with its own number', () => {
    const { card } = runs['release@0.85'];
    expect(better('release@0.85', 'late-land', worse)).toBe(`Better: sink ${card.facts.sink} m/s`);
    expect(better('release@0.85', 'tilt', worse)).toBe(`Better: ${card.facts.tiltDeg}° at touchdown`);
    expect(better('release@0.85', 'short', worse)).toBe(`Better: ${card.facts.clearance} m over the roofs`);   // 20 m over → nearer the band
  });
});

describe('a genuine fix still says it (0487)', () => {
  const landedCard = (f) => ({ course: 'show', facts: { course: 'show', jumped: true, crossedRow: true, contact: false, ...f } });
  it('sink 2.4 → 0.8 after late-land', () => {
    const p = pickPointer([{ id: 'mark' }], KEY, { history: ['late-land'], card: landedCard({ sink: 0.8, padMiss: 3 }), lastCard: landedCard({ sink: 2.4 }) });
    expect(p.better).toBe('Better: sink 0.8 m/s');
  });
  it('padMiss 4.0 → 1.2 after mark', () => {
    const p = pickPointer([{ id: 'gas' }], KEY, { history: ['mark'], card: landedCard({ padMiss: 1.2 }), lastCard: landedCard({ padMiss: 4.0 }) });
    expect(p.better).toBe('Better: 1.2 m from the mark');
  });
  it('the other way round, or level, it says nothing', () => {
    expect(pickPointer([{ id: 'gas' }], KEY, { history: ['mark'], card: landedCard({ padMiss: 4.0 }), lastCard: landedCard({ padMiss: 1.2 }) }).better).toBe('');
    expect(pickPointer([{ id: 'gas' }], KEY, { history: ['mark'], card: landedCard({ padMiss: 1.2 }), lastCard: landedCard({ padMiss: 1.2 }) }).better).toBe('');
  });
  it('over the row when last run came down on it', () => {
    const p = pickPointer([{ id: 'mark' }], KEY, { history: ['short'], card: landedCard({ clearance: 1.4 }), lastCard: { course: 'show', facts: { course: 'show', jumped: true, crossedRow: false, clearance: null } } });
    expect(p.better).toBe('Better: 1.4 m over the roofs');
  });
  it('let go at last, after a run that never did (no-release)', () => {
    const p = pickPointer([{ id: 'mark' }], KEY, { history: ['no-release'], card: landedCard({ launchHeight: 11.8 }), lastCard: { course: 'show', facts: { course: 'show', jumped: false, launchHeight: 0 } } });
    expect(p.better).toBe('Better: let go at 11.8 m');
    // early-release: higher is nearer the ledge; lower is not better
    expect(pickPointer([{ id: 'mark' }], KEY, { history: ['early-release'], card: landedCard({ launchHeight: 11.8 }), lastCard: landedCard({ launchHeight: 9 }) }).better).toBe('Better: let go at 11.8 m');
    expect(pickPointer([{ id: 'mark' }], KEY, { history: ['early-release'], card: landedCard({ launchHeight: 9 }), lastCard: landedCard({ launchHeight: 11.8 }) }).better).toBe('');
  });
  it('late-roll has no number on the card (the height it came upright at): never Better', () => {
    expect(pickPointer([{ id: 'mark' }], KEY, { history: ['late-roll'], card: landedCard({ rollDeg: 180 }), lastCard: landedCard({ rollDeg: 240 }) }).better).toBe('');
    // over-roll: nearer the half-roll is better
    expect(pickPointer([{ id: 'mark' }], KEY, { history: ['over-roll'], card: landedCard({ rollDeg: 190 }), lastCard: landedCard({ rollDeg: 240 }) }).better).toBe('Better: 190° roll-out');
  });
  it('an unread clearance beats only a run that wasn’t over the row', () => {
    const unread = landedCard({ clearance: null });
    expect(pickPointer([{ id: 'mark' }], KEY, { history: ['short'], card: unread, lastCard: landedCard({ clearance: 20 }) }).better).toBe('');
    expect(pickPointer([{ id: 'mark' }], KEY, { history: ['short'], card: unread, lastCard: landedCard({ crossedRow: false, clearance: null }) }).better).toBe('Better: over the row');
  });
  it('the Lineup (no course key): over the row after a run into it; the Wall: higher up', () => {
    const LINE = { ...KEY, course: 'lineup' };
    const line = (f) => ({ facts: { jumped: true, contact: false, ...f } });
    expect(pickPointer([{ id: 'mark' }], LINE, { history: ['no-lift'], card: line({ clearance: 0.9 }), lastCard: line({ jumped: false, contact: true, clearance: 0 }) }).better).toBe('Better: 0.9 m over the roofs');
    expect(pickPointer([{ id: 'mark' }], LINE, { history: ['row'], card: line({ clearance: 2 }), lastCard: line({ clearance: 0.9 }) }).better).toBe('');
    const wall = (f) => ({ course: 'wall', facts: { course: 'wall', crossedRow: null, ...f } });
    const W = { ...KEY, course: 'wall' };
    expect(pickPointer([{ id: 'mark' }], W, { history: ['stopped-climb'], card: wall({ height: 9.4 }), lastCard: wall({ height: 3 }) }).better).toBe('Better: 9.4 m up the Wall');
    expect(pickPointer([{ id: 'mark' }], W, { history: ['stopped-climb'], card: wall({ height: 3 }), lastCard: wall({ height: 9.4 }) }).better).toBe('');
  });
  it('a different course’s card is no yardstick', () => {
    const p = pickPointer([{ id: 'mark' }], KEY, { history: ['late-land'], card: landedCard({ sink: 0.8 }), lastCard: { facts: { jumped: true, sink: 3 } } });
    expect(p.better).toBe('');
  });
});
