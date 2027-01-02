// The skill ladder (SIM_VERSION 11): Assist's LAND is good enough for a novice, the predictor agrees
// with what happens, the coach names the fix, drills start anywhere and retry exactly, and Advanced
// flies on ten valves by hand: logged, replayed and verified like every other run.
import { describe, it, expect } from 'vitest';
import { createRun, stepRun, simulate, INPUT_KEYS, LEGACY_INPUT_KEYS, quantise, SIM_VERSION } from '../../src/sim/run.js';
import { createAutopilot } from '../../src/sim/autopilot.js';
import { scoreRun, TIERS, SHOW_MARK_FULL } from '../../src/sim/judge.js';
import { createVehicle, step, newInput, up, CAR, NOZZLES, VALVE_KEYS, ASSIST_CARRY, ASSIST_CRAWL, TRIM } from '../../src/sim/vehicle.js';
import { predict, newPrediction, SINK_SOFT, SINK_FIRM } from '../../src/sim/predict.js';
import { coach, markCost, namesMark, MARK_POINTS, KEY_WORDS, AIM_THUMB, sinkCost, namesBraking, SINK_PERFECT, RANOUT_THUMB } from '../../src/sim/coach.js';
import { coachWords, pointerText } from '../../src/pointer.js';
import { createOneThumb, thumbStage } from '../../src/onethumb.js';
import { COURSES } from '../../src/sim/courses.js';
import { wallProgress } from '../../src/sim/run.js';
import { DRILLS, buildDrill } from '../../src/practice.js';
import { keyValves, createKeyRamp, CHORDS } from '../../src/valves.js';
import { verify } from '../../src/worker/index.js';
import { SPEC, NOZZLE_SPEC } from '../../src/sim/spec.js';
import { dhypot } from '../../src/sim/dmath.js';

// The Show on one thumb, the way main.js flies it, with no slide (0124: the default one-thumb player): hold up
// the curl, a tap to let go, then hold from `holdAt` m (or straight on from the tap).
const flyThumb = (holdAt = 'tap') => {
  const run = createRun('show'), th = createOneThumb();
  let released = false, ledgeT = -1, tapT = -1;
  th.down();
  while (run.phase !== 'done') {
    const c = run.car, inp = newInput();
    if (tapT < 0 && thumbStage(run, released) === 'ledge' && Math.hypot(c.vel.x, c.vel.y, c.vel.z) < 0.3) {
      if (ledgeT < 0) { ledgeT = run.tick; th.up(); }
      if (run.tick === ledgeT + 120) { th.down(); tapT = run.tick; }
    }
    if (tapT > 0 && run.tick === tapT + 24 && holdAt !== 'tap') th.up();
    if (released && holdAt !== 'tap' && !th.held && c.vel.y < 0 && c.pos.y < holdAt) th.down();
    th.sample(run, released, inp);
    if ((run.phase === 'ramp' && inp.lift > 0) || run.phase === 'air') released = true;
    inp.fan = !released && (run.phase === 'ramp' || (run.phase === 'drive' && c.pos.z > -16)) ? 1 : 0;
    stepRun(run, inp);
  }
  return run;
};
const IDX = Object.fromEntries(NOZZLE_SPEC.map((n, i) => [n.id, i]));
// A strong Show run for the mark's costs (0124, 0360, 0482): the reference's flight with the 0483 reference's touchdown and gas
// (sink 0.81 m/s, tilt 0.8°, heading 6°, wheels 42 ms, 47 % left). 0506's reference hovers down and spends gas for it, so
// its own judges have less above the cap, and the same miss costs a little more (2 m: 2.7 → 3.0 points).
const strong = (t) => ({ ...t, sink: 0.81, tiltDeg: 0.8, headingDeg: 6, wheelSpreadMs: 42, airEnd: 0.47 * CAR.airMass });
const fly = (course, opts, mut) => {
  const run = createRun(course), ap = createAutopilot(course, opts);
  while (run.phase !== 'done') { const inp = ap(run); if (mut) mut(run, inp); stepRun(run, inp); }
  return run;
};
// Fly a drill from its hand-over with a fixed policy.
const flyDrill = (id, policy, course = 'show') => {
  const { run } = buildDrill(DRILLS.find((d) => d.id === id), course);
  const t0 = run.tick;
  while (run.phase !== 'done') { const inp = newInput(); policy(inp, run, (run.tick - t0) / 240); stepRun(run, inp); }
  return run;
};

describe('SIM_VERSION 21: the rigid-body engine, the reveal G trace, relaxed tyres, TC at the peak, the set-down, the Wall from its foot, the curl gate, driving feel, the fans in a corner', () => {
  it('is version 30 (14: the rigid-body engine; 15: the reveal G trace, 0013; 16: tyre relaxation length, 0015; 17: traction control at the tyre peak; 18: the set-down follows the fall, 0014; 19: the Wall starts at the foot of the curl, 0019; 20: the hull meets the curl only when it can reach it; 21: driving feel: crawl limit on the curl only, TC keeps side force, Assist stability control, opposite lock; 22: the fans answer a held corner, 0020; 23: tyre load sensitivity from a published fit, 0021; 24: the launch complex is solid and its static fire blows a car off the pad; 25: the pad is not the Wall; 26: Assist auto-land and the carry over the row, 0067; 27: the Show judged on what the pilot decides, 0121; 28: a fan-held hang on the ledge may last 20 s, 0145; 29: LAND brakes in one burn, 0169; 30: off a roof on the jets, 0169; 31: the mark counts on the Wall, 0182; 32: LAND holds the line to 1.5 m, auto-land to two wheels, 0190)', () => expect(SIM_VERSION).toBe(32));
  // SIM_VERSION 13 (the scheduled fan, with the Integrity category): Show 90.7, Wall 92.3, Lineup 86.3. v14 moves every body and contact into the
  // engine and splits the fan's seal into eight patches: the references fly the same climb and
  // the same descent; off the Wall the hang ends with the whole sealed floor on the deck (v11's
  // single-point fan kept full suction while the car's floor hung past the lip), so the release is
  // cleaner and the Wall lands nearer the mark. Nothing may get worse. v15 (0013) falls free off the
  // lip and brakes late and hard, which saves gas (LESSONS: one late, hard burn), and the references
  // roll off the ledge instead of hanging (the Wall at 2.5 m/s like run 2, the Show at its 7.5 m/s
  // carry): Wall gas left 44 % (efficiency 8.9), 3.6 m from the mark; Show 48 % (9.6), 1.5 m.
  // Show 94.0, Wall 96.0, Lineup 85.3. v16 (0015, tyre relaxation) moves the bits, not the scores.
  // v18 (0014): no hover after the kickflip and the Lineup mark just past the row, where the reveal
  // landed: Lineup 92.0 (0.5 m from the mark, 0.78 m/s); the Wall and the Show are bit-identical.
  // v19 (0019): the Wall starts parked at the foot of the curl and spools at rest: Wall 96.0
  // (17.8 s start to settled, was 35.3); the Show and the Lineup are bit-identical.
  // v21 (driving feel): the Show and the Wall are bit-identical; the Lineup's run moves by a
  // tick (3418 ticks, was 3417) and still scores 92.0.
  it('keeps the reference runs: no worse than SIM_VERSION 13', () => {
    const runs = Object.fromEntries(['show', 'wall', 'lineup'].map((c) => [c, fly(c)]));
    const cards = Object.fromEntries(Object.entries(runs).map(([c, r]) => [c, scoreRun(r.t)]));
    // (+ the Integrity category, which a clean run scores ≈10: it lifts every reference a little)
    // 0482: the Show's reference lands 1.5 m off, inside the ring but not within 1 m, which is graded now: 97.3 → 96.0.
    // 0483: the reference steers onto its own mark (0.7 m off): 96.0 → 97.7.
    // 0506: it stops over the mark and hovers down, no slide (1.1 m off, the gas the hover spends): 97.7 → 95.0.
    expect(cards.show.total).toBeGreaterThanOrEqual(95.0 - 0.5); expect(cards.show.total).toBeLessThanOrEqual(95.0 + 0.5);   // 94.0 before the v27 Show judging (0121)
    expect(cards.wall.total).toBeGreaterThanOrEqual(92.3 - 0.5); expect(cards.wall.total).toBeLessThanOrEqual(97.7 + 0.5);   // 96.0 before the v31 Wall judging (0182)
    // The late burn's saving (v13: 6.0). 0506: the hover down onto the mark spends some of it (8.7 → 8.2), a cost Critic
    // decision 1 accepted for a reference that doesn't slide.
    expect(cards.wall.categories.efficiency).toBeGreaterThan(8.0);
    expect(cards.lineup.total).toBeGreaterThanOrEqual(86.3 - 1.05); expect(cards.lineup.total).toBeLessThanOrEqual(92.0 + 0.5);
    for (const c of ['show', 'wall', 'lineup']) expect(cards[c].facts.damagePct).toBeLessThanOrEqual(2);
    expect(cards.wall.facts.padMiss).toBeLessThan(8);
    for (const c of ['show', 'wall', 'lineup']) { expect(runs[c].t.sink).toBeLessThan(1.2); expect(runs[c].t.tiltDeg).toBeLessThan(3); }
  });
});

describe('Assist: LAND is enough for a novice', () => {
  it('held from the release, LAND rolls the car out of the inversion in about a second', () => {
    const { run } = buildDrill(DRILLS.find((d) => d.id === 'release'), 'show');
    const t0 = run.tick, u = { x: 0, y: 0, z: 0 };
    expect(up(run.car, u).y).toBeLessThan(-0.9);
    let upright = -1;
    while (run.phase !== 'done' && upright < 0) {
      stepRun(run, { ...newInput(), level: 1 });
      if (up(run.car, u).y > 0.85) upright = (run.tick - t0) / 240;
    }
    expect(upright).toBeGreaterThan(0);
    expect(upright).toBeLessThan(1.4);   // the old sine-law leveller took ≈5 s from inverted
  });
  it('the cue (hold BOOST + LAND from the release) lands it soft, over the row', () => {
    const run = flyDrill('release', (inp) => { inp.level = 1; inp.thrust = 1; });
    expect(run.t.crossedRow).toBe(true);
    expect(run.t.contact).toBe(false);
    expect(run.t.sink).toBeLessThan(SINK_SOFT + 0.1);
  });
  it('LAND a reaction time late (0.4 s) still lands it', () => {
    const run = flyDrill('release', (inp, r, t) => { if (t > 0.4) { inp.level = 1; inp.thrust = t < 0.7 ? 1 : 0; } });
    expect(run.t.sink).toBeLessThan(2);
    expect(run.t.settledUpright).toBe(true);
  });
  it('the carry is limited: BOOST held all the way never carries much past ASSIST_CARRY (Pro does)', () => {
    let maxA = 0, maxP = 0;
    flyDrill('release', (inp, r) => { inp.level = 1; inp.thrust = 1; if (r.phase === 'air') maxA = Math.max(maxA, dhypot(r.car.vel.x, r.car.vel.z)); });
    flyDrill('release', (inp, r) => { inp.assist = 0; inp.thrust = 1; if (r.phase === 'air') maxP = Math.max(maxP, dhypot(r.car.vel.x, r.car.vel.z)); });
    expect(maxA).toBeLessThan(ASSIST_CARRY + 1.5);   // the valves' 30 ms lag and LAND's tilt add a little
    expect(maxP).toBeGreaterThan(ASSIST_CARRY + 5);
  });
  it('the crawl is limited: full throttle crawls over the top of the curl instead of flying off the lip', () => {
    const speedOver = (assist) => {
      const run = createRun('show');
      let top = 0;
      for (let i = 0; i < 240 * 30 && run.phase !== 'done'; i++) {
        stepRun(run, { ...newInput(), assist, throttle: 1, fan: 1 });
        if (run.phase === 'ramp' && wallProgress(run.car.pos) > 0.5) top = Math.max(top, dhypot(run.car.vel.x, run.car.vel.y, run.car.vel.z));
        if (wallProgress(run.car.pos) > 0.95 || run.phase === 'air') break;
      }
      return top;
    };
    expect(speedOver(1)).toBeLessThan(ASSIST_CRAWL + 1);
    expect(speedOver(0)).toBeGreaterThan(ASSIST_CRAWL + 8);   // Pro: the 1 MW is all yours
  });
  it('LAND holds the line: on the way down from 16 m, it takes out a sideways drift the pilot leaves alone', () => {
    const drift = (roll) => {
      const s = createVehicle('lineup'); s.pos.x = 30; s.pos.y = SPEC.comHeight + 16; s.vel.x = 4; s.vel.y = -4;
      for (let i = 0; i < 2400 && s.pos.y > SPEC.comHeight + 3; i++) step(s, { ...newInput(), level: 1, roll });
      return Math.abs(s.vel.x);
    };
    const held = drift(0), steered = drift(0.06);   // steering, the pilot owns the line
    expect(held).toBeLessThan(4 * 0.6);
    expect(held).toBeLessThan(steered);
  });
  it('Pro has no LAND: holding it does nothing to the jets', () => {
    const s = createVehicle('lineup'); s.pos.x = 30; s.pos.y = 20; s.vel.y = -10;
    for (let i = 0; i < 60; i++) step(s, { ...newInput(), assist: 0, level: 1 });
    expect(s.throttles.reduce((a, b) => a + b, 0)).toBeLessThan(0.01);
  });
});

describe('the predictor agrees with what happens', () => {
  it('hands off from 10 m (Pro), it goes red before the impact; with LAND held it never goes red and lands soft', () => {
    const seen = { off: new Set(), land: new Set() };
    const pr = newPrediction();
    const watch = (key) => (inp, run) => {
      if (key === 'land') inp.level = 1;
      if (key === 'off') inp.assist = 0;   // Pro: Assist would start LAND itself (auto-land, 0067)
      if (run.phase === 'air') { predict(run.car, run.car.pos.y - SPEC.comHeight, pr); seen[key].add(pr.status); }
    };
    const off = flyDrill('land', watch('off'));
    // Hands off in Assist, the computer starts LAND at the last stop that fits, and it lands.
    const auto = flyDrill('land', () => {});
    expect(auto.t.sink).toBeLessThan(3);
    const land = flyDrill('land', watch('land'));
    expect(off.t.sink).toBeGreaterThan(6);
    expect(seen.off.has('red')).toBe(true);
    expect(seen.land.has('red')).toBe(false);
    expect(land.t.sink).toBeLessThan(SINK_SOFT + 0.1);
  });
  it('the brake line is above the car once a stop no longer fits', () => {
    const pr = newPrediction();
    const s = createVehicle('lineup'); s.pos.y = SPEC.comHeight + 6; s.vel.y = -14;
    predict(s, 6, pr);
    expect(pr.brakeBy).toBeGreaterThan(6);
    expect(pr.margin).toBeLessThan(0);
    s.pos.y = SPEC.comHeight + 14; s.vel.y = -2; predict(s, 14, pr);
    expect(pr.margin).toBeGreaterThan(0);
    expect(pr.status).toBe('green');
  });
  it('upside down, the roll-out comes first: the line sits higher than for the same fall roof-up', () => {
    const pr = newPrediction();
    const s = createVehicle('lineup'); s.pos.y = 20; s.vel.y = -6;
    predict(s, 20, pr); const upright = pr.brakeBy;
    s.quat.x = 0; s.quat.y = 0; s.quat.z = 1; s.quat.w = 0;   // rolled 180° about the long axis
    predict(s, 20, pr);
    expect(pr.brakeBy).toBeGreaterThan(upright + 4);
    expect(Math.abs(pr.rollOut)).toBeGreaterThan(3);
  });
});

describe('the coach', () => {
  it('names a late brake with the height it needed', () => {
    const late = fly('show', {}, (run, inp) => {
      run.st = run.st || {};
      if (run.phase !== 'air') return;
      if (up(run.car, { x: 0, y: 0, z: 0 }).y > 0.9) run.st.up = true;
      if (run.st.up) { inp.assist = 0; inp.level = 0; inp.roll = 0; inp.pitch = 0; inp.lift = run.car.pos.y - SPEC.comHeight < 6 ? 1 : 0; }
    });
    const { items } = coach(late.inputLog, 'show', scoreRun(late.t));
    const it0 = items.find((i) => i.id === 'late-brake');
    expect(it0).toBeTruthy();
    const [braked, needed] = [...it0.detail.matchAll(/(\d+(?:\.\d)?) m\b/g)].map((m) => Number(m[1]));
    expect(needed).toBeGreaterThan(braked);
    expect(it0.fix).toMatch(/BRAKE line/);
  });
  it('a contact names the carry it needed', () => {
    const run = fly('show', { carry: 4 });
    expect(coach(run.inputLog, 'show', scoreRun(run.t)).items[0].id).toBe('short');
  });
  it('the reference is clean, and the coach points at the next tier', () => {
    const run = fly('show');
    const { items } = coach(run.inputLog, 'show', scoreRun(run.t));
    expect(items[0].id).toBe('clean');
    expect(items[0].fix).toMatch(/Pro|Advanced/);
  });
  // 0124: the Show's weight is on the mark (SHOW_W), so a 6–7 m miss is most of what a soft, clean landing lost.
  it('a one-thumb landing 6–7 m off the mark names the mark first, with the points it cost (0124)', () => {
    const run = flyThumb(12);
    const card = scoreRun(run.t);
    expect(card.facts.crashed).toBe(false);
    expect(card.tier).toBe('assist');
    expect(card.facts.sink).toBeLessThan(SINK_SOFT);
    expect(card.facts.padMiss).toBeGreaterThan(5.5);
    expect(card.facts.padMiss).toBeLessThan(8);
    const { items } = coach(run.inputLog, 'show', card, 0, coachWords({ device: 'touch', scheme: 'thumb', tier: 'assist', course: 'show' }));
    expect(items[0].id).toBe('mark');
    expect(items.some((i) => i.id === 'clean')).toBe(false);
    // The detail: the miss in metres and the points, within ±1 of the run re-scored on the mark.
    const [, m, pts] = items[0].detail.match(/(\d+(?:\.\d)?) m from the mark.*about (\d+) points/);
    expect(Number(m)).toBeCloseTo(card.facts.padMiss, 1);
    const onMark = scoreRun({ ...run.t, lateral: 0, landZ: COURSES.show.pad.z }).total;
    expect(Math.abs(Number(pts) - (onMark - card.total))).toBeLessThanOrEqual(1);
    expect(Number(pts)).toBeGreaterThan(7);   // 0190: 8 (this flight now lands 5.6 m off, not 6.2: > 10 before)
    // The thumb's words, the same as the NEXT RUN pointer's: the slide onto the amber dot, not pitch or roll.
    expect(items[0].fix).toMatch(/slide onto the amber dot/);
    expect(items[0].fix).not.toMatch(/pitch|roll/);
    expect(pointerText('mark', { device: 'touch', scheme: 'thumb', tier: 'assist' })).toMatch(/slide onto the amber dot/);
    // A keyboard's words for the same flight.
    const keys = coach(run.inputLog, 'show', card).items[0];
    expect(keys.id).toBe('mark');
    expect(keys.fix).toMatch(/lean toward the pad/i);
  });
  it('the cost is the judges\' own: on the mark nothing, inside the full-marks ring nothing, past it what the judges take (0124, 0360)', () => {
    const ref = fly('show');
    const t0 = { ...strong(ref.t), lateral: 0, landZ: COURSES.show.pad.z };
    expect(markCost(t0)).toBe(0);
    expect(markCost({ ...t0, lateral: 1.0 })).toBe(0);
    // 0482: inside the 2 m ring the mark is graded (full marks within 1 m), so 2 m off costs what the judges take, under
    // MARK_POINTS (the coach still calls it clean and NEXT RUN names the centre).
    expect(markCost({ ...t0, lateral: 2.0 })).toBeCloseTo(scoreRun(t0).total - scoreRun({ ...t0, lateral: 2.0 }).total, 1);
    expect(markCost({ ...t0, lateral: 2.0 })).toBeGreaterThan(0);
    expect(markCost({ ...t0, lateral: 2.0 })).toBeLessThan(MARK_POINTS);
    // 0360: the full-marks ring is the painted 2 m bullseye (it was 3.5 m), so 3 m off now costs the points it loses.
    expect(markCost({ ...t0, lateral: 3.0 })).toBeCloseTo(scoreRun(t0).total - scoreRun({ ...t0, lateral: 3.0 }).total, 1);
    expect(markCost({ ...t0, lateral: 3.0 })).toBeGreaterThan(MARK_POINTS);
    expect(markCost({ ...t0, lateral: 5 })).toBeGreaterThan(MARK_POINTS);
    expect(markCost({ ...t0, lateral: 6.8 })).toBeGreaterThan(14);
    // The reference touches down on its mark (0483; 1.5 m off before; 0506: 1.1 m, no slide): Clean.
    expect(scoreRun(ref.t).facts.padMiss).toBeLessThanOrEqual(1.5);
    const { items } = coach(ref.inputLog, 'show', scoreRun(ref.t), 0, KEY_WORDS);
    expect(items.map((i) => i.id)).toEqual(['clean']);
    expect(AIM_THUMB).toMatch(/amber dot/);
  });
  it('past 7 m the mark is always named (a capped Pro/Advanced card, a drill, the Wall); a drill never quotes points (0124)', () => {
    // A strong Advanced run's judges sit at the 10 cap: 6 m off costs the total nothing, 7.5 m still names it.
    const adv = { ...strong(fly('show').t), tier: 'advanced', lateral: 6, landZ: COURSES.show.pad.z };
    expect(markCost(adv)).toBeLessThan(MARK_POINTS);
    expect(namesMark(7.5, markCost({ ...adv, lateral: 7.5 }), { show: true })).toBe(true);
    expect(namesMark(5, 4, { show: true })).toBe(true);
    expect(namesMark(5, 4, { show: true, drill: true })).toBe(false);
    expect(namesMark(7.5, 0, { show: true, drill: true })).toBe(true);
    expect(namesMark(5, 4, { show: false })).toBe(false);
    expect(namesMark(3, 0, { show: true })).toBe(false);
    // A no-slide thumb flight coached from a drill-style hand-over: the 6 m miss isn't named (its card flags 7 m).
    const run = flyThumb(12);
    const { items } = coach(run.inputLog, 'show', scoreRun(run.t), run.t.airStartTick);
    expect(items.some((i) => i.id === 'mark')).toBe(false);
  });
});

// 0125: the Show's reference on Assist with the brake eased off below `h` m (lift `k`, LAND's level law off): a firm
// touchdown the computer didn't pace to the ground.
const flyFirm = (h, k) => fly('show', {}, (run, inp) => {
  if (run.phase === 'air' && run.car.vel.y < 0 && up(run.car, { x: 0, y: 0, z: 0 }).y > 0.9 && run.car.pos.y - SPEC.comHeight < h) { inp.level = 0; inp.lift = k; }
});
const THUMB_SHOW = { device: 'touch', scheme: 'thumb', tier: 'assist', course: 'show' };
// 0506: the reference hovers down from LAND's 1.2 m hold now, so the brake eased off at 1 m (with half the lift) set down
// 0.8 m off and the one shut at 1 m came down at 2.0 m/s. The same two touchdowns, firm a few metres off and hard, come
// from easing it off higher: shut below 1.2 m, 1.77 m/s and 4.4 m off; shut below 1.7 m, 3.59 m/s.
const FIRM_H = 1.2, HARD_H = 1.7;
describe('the coach weighs the touchdown by what it cost (0125)', () => {
  it('a firm 1.6–1.9 m/s touchdown a few metres off, on Assist, is never Out of braking: it cost about a point', () => {
    const run = flyFirm(FIRM_H, 0);
    const card = scoreRun(run.t);
    expect(card.facts.crashed).toBe(false);
    expect(card.tier).toBe('assist');
    expect(run.t.sink).toBeGreaterThan(1.55);
    expect(run.t.sink).toBeLessThan(1.95);
    expect(card.facts.padMiss).toBeGreaterThan(3);
    // 0483: the reference carries more speed onto the mark in its last metres, so with the brake eased off it lands
    // further off than it did (3–4.5 m before): still a few metres, and the mark still leads. (0506: 4.4.)
    expect(card.facts.padMiss).toBeLessThan(6);
    // The judges' own cost: the run re-scored at 0.9 m/s.
    const cost = sinkCost(run.t);
    expect(cost).toBeCloseTo(Math.max(0, scoreRun({ ...run.t, sink: SINK_PERFECT }).total - card.total), 1);
    expect(cost).toBeLessThan(MARK_POINTS);
    for (const say of [coachWords(THUMB_SHOW), KEY_WORDS]) {
      const { items } = coach(run.inputLog, 'show', card, 0, say);
      expect(items.some((i) => ['ran-out', 'late-brake', 'no-brake', 'late-land'].includes(i.id))).toBe(false);
      // 0360: 3–6 m off the mark now costs more than the touchdown did (≈ 3 points against ≈ 1), so the mark leads;
      // before, inside 3.5 m was full marks and this read Clean. 0506: the reference comes into LAND's hold tilted, and with
      // LAND's level law off this flight touches down tilted, so the tilt leads and the mark comes next.
      expect(items.map((i) => i.id).slice(0, 2)).toEqual(['tilt', 'mark']);
    }
  });
  it('a hard touchdown still leads with a braking finding, its cost in the detail within ±1 of the re-score', () => {
    const run = flyFirm(HARD_H, 0);
    const card = scoreRun(run.t);
    expect(card.facts.crashed).toBe(false);
    expect(run.t.sink).toBeGreaterThan(3.5);
    const cost = scoreRun({ ...run.t, sink: SINK_PERFECT }).total - card.total;
    const { items } = coach(run.inputLog, 'show', card, 0, coachWords(THUMB_SHOW));
    expect(['ran-out', 'late-brake', 'no-brake', 'late-land']).toContain(items[0].id);
    const pts = Number(items[0].detail.match(/about (\d+) points?/)[1]);
    expect(Math.abs(pts - cost)).toBeLessThanOrEqual(1);
    // From 3 m/s it keeps its full weight, above a tilt or the mark's small misses, whatever a capped card prices it at.
    expect(items[0].weight).toBeGreaterThanOrEqual(6);
  });
  it('a drill keeps the 1.5 m/s bar: the same firm touchdown coached from the hand-over names the braking', () => {
    const run = flyFirm(FIRM_H, 0);
    const { items } = coach(run.inputLog, 'show', scoreRun(run.t), run.t.airStartTick, coachWords(THUMB_SHOW));
    expect(items.some((i) => ['ran-out', 'late-brake', 'no-brake', 'late-land'].includes(i.id))).toBe(true);
  });
  it('the bar: the Show (not a drill) names braking from 3 points or 3 m/s; drills, the Wall and the Lineup from 1.5 m/s', () => {
    expect(namesBraking(1.6, 1.3, { show: true })).toBe(false);
    expect(namesBraking(2.4, MARK_POINTS, { show: true })).toBe(true);
    expect(namesBraking(SINK_FIRM, 0, { show: true })).toBe(true);   // a capped Pro/Advanced card
    expect(namesBraking(1.6, 0, { show: true, drill: true })).toBe(true);
    expect(namesBraking(1.6, 0, { show: false })).toBe(true);
    expect(namesBraking(1.4, 9, { show: true })).toBe(false);
    expect(sinkCost({ ...fly('show').t, sink: 0.8 })).toBe(0);
  });
  it('one thumb is told what the pad can do: no green band, no separate brake; the keyboard keeps its words', () => {
    const thumb = coachWords(THUMB_SHOW);
    expect(thumb.ranOut).toBe(RANOUT_THUMB);
    for (const text of [thumb.ranOut, pointerText('ran-out', THUMB_SHOW)]) {
      expect(text).not.toMatch(/green band|stay on the brake/i);
      expect(text).toMatch(/holding the pad/);
      expect(text).not.toMatch(/slide/);   // 0164: the slide costs no braking, so the words don't ask for a small one
    }
    expect(KEY_WORDS.ranOut).toMatch(/green band/);
    expect(coachWords({ device: 'key', tier: 'assist', course: 'show' }).ranOut).toMatch(/green band/);
    expect(pointerText('ran-out', { device: 'key', tier: 'assist' })).toMatch(/Stay on the brake to the ground: keep holding Shift/);
  });
  // 0164: the words used to say "keep the slide small: a big slide tilts the jets off the brake", true while the slide
  // was a roll held open (+40 px: 1.41 m/s against 1.05). The slide now flies LAND's own hold-the-line law, so a held
  // slide either way brakes as well as none, and the words say only "keep holding the pad".
  it('a held sideways slide brakes as well as none (0164), so the thumb\'s words drop "keep the slide small"', () => {
    const slide = (dx) => {
      const run = createRun('show'), th = createOneThumb();
      let released = false, ledgeT = -1, tapT = -1;
      th.down();
      while (run.phase !== 'done') {
        const c = run.car, inp = newInput();
        if (tapT < 0 && thumbStage(run, released) === 'ledge' && Math.hypot(c.vel.x, c.vel.y, c.vel.z) < 0.3) {
          if (ledgeT < 0) { ledgeT = run.tick; th.up(); }
          if (run.tick === ledgeT + 120) { th.down(); tapT = run.tick; }
        }
        if (run.phase === 'air') th.move(dx, 0);
        th.sample(run, released, inp);
        if ((run.phase === 'ramp' && inp.lift > 0) || run.phase === 'air') released = true;
        inp.fan = !released && (run.phase === 'ramp' || (run.phase === 'drive' && c.pos.z > -16)) ? 1 : 0;
        stepRun(run, inp);
      }
      return run.t.sink;
    };
    const none = slide(0);
    for (const dx of [-40, 40]) expect(Math.abs(slide(dx) - none), `${dx} px`).toBeLessThanOrEqual(0.15);
  });
});

describe('practice drills', () => {
  it('start where they say: on the ledge inverted, just let go, 10 m up', () => {
    const u = { x: 0, y: 0, z: 0 };
    const ledge = buildDrill(DRILLS.find((d) => d.id === 'ledge'), 'show').run;
    expect(ledge.phase).toBe('ramp');
    expect(up(ledge.car, u).y).toBeLessThan(-0.9);
    expect(ledge.car.pos.y).toBeGreaterThan(25);
    const go = buildDrill(DRILLS.find((d) => d.id === 'release'), 'show').run;
    expect(go.car.fan).toBeLessThan(0.9);
    expect(go.car.vel.y).toBeLessThan(0);
    const land = buildDrill(DRILLS.find((d) => d.id === 'land'), 'show').run;
    expect(land.phase).toBe('air');
    expect(land.car.pos.y - SPEC.comHeight).toBeLessThanOrEqual(10.05);
  });
  it('a retry is exactly the same start, and the drill replays from its log', () => {
    const d = DRILLS.find((x) => x.id === 'release');
    const a = buildDrill(d, 'show').run, b = buildDrill(d, 'show').run;
    expect(b.tick).toBe(a.tick);
    expect(b.car.pos).toEqual(a.car.pos);
    expect(b.car.quat).toEqual(a.car.quat);
    for (let i = 0; i < 200; i++) stepRun(a, { ...newInput(), level: 1 });
    const re = simulate(a.inputLog, 'show', a.tick);
    expect(re.car.pos).toEqual(a.car.pos);
  });
});

describe('Advanced: ten valves by hand', () => {
  it('the log carries every valve: 23 channels, the first 12 as before', () => {
    expect(INPUT_KEYS.length).toBe(23);
    expect(INPUT_KEYS.slice(0, 12)).toEqual(LEGACY_INPUT_KEYS);
    expect(INPUT_KEYS.slice(12)).toEqual(['manual', ...VALVE_KEYS]);
  });
  it('quantise → pack → simulate round-trips a valve exactly', () => {
    const q = quantise({ ...newInput(), manual: 1, v1: 0.6349, v7: 1.7, v3: -0.2 }, {});
    expect(q.v1).toBe(0.63); expect(q.v7).toBe(1); expect(q.v3).toBe(-0.2);
    const run = createRun('lineup');
    stepRun(run, { ...newInput(), assist: 0, manual: 1, v1: 0.6349 });
    expect(run.inputLog[0][1 + INPUT_KEYS.indexOf('v1')]).toBe(63);
    expect(run.inputLog[0][1 + INPUT_KEYS.indexOf('manual')]).toBe(100);
  });
  it('one key, one nozzle: the mixer and the flight computer are out of the loop', () => {
    const s = createVehicle('lineup'); s.pos.x = 30; s.pos.y = 8;
    const inp = { ...newInput(), assist: 0, manual: 1, level: 1, lift: 1, roll: 1 };   // the computer's inputs are ignored
    inp[VALVE_KEYS[IDX['down-fl']]] = 1;
    for (let i = 0; i < 24; i++) step(s, inp);
    expect(s.throttles[IDX['down-fl']]).toBeGreaterThan(0.9);
    for (let i = 0; i < NOZZLES.length; i++) if (i !== IDX['down-fl']) expect(s.throttles[i]).toBe(0);
  });
  it('flies the Show on valves alone, replays bit-exactly, and is judged as Advanced (the top multiplier)', () => {
    const run = fly('show', { advanced: true });
    const card = scoreRun(run.t);
    expect(run.t.tier).toBe('advanced');
    expect(card.tier).toBe('advanced');
    expect(card.multiplier).toBe(TIERS.advanced.factor);
    expect(TIERS.advanced.factor).toBeGreaterThan(TIERS.pro.factor);
    expect(TIERS.pro.factor).toBeGreaterThan(TIERS.assist.factor);
    expect(run.t.sink).toBeLessThan(1.5);
    expect(run.t.crossedRow).toBe(true);
    const re = simulate(run.inputLog, 'show');
    expect(re.tick).toBe(run.tick);
    expect(re.car.pos).toEqual(run.car.pos);
    expect(scoreRun(re.t)).toEqual(card);
  });
  it('the Worker verifies an Advanced log to the same card, and a v9 log (12 channels) still verifies', () => {
    const adv = fly('show', { advanced: true });
    const v = verify({ log: adv.inputLog, course: 'show' });
    expect(v.card).toEqual(scoreRun(adv.t));
    expect(v.card.tier).toBe('advanced');
    const ref = fly('show');
    const legacy = ref.inputLog.map((e) => e.slice(0, 13));
    const vl = verify({ log: legacy, course: 'show' });
    expect(vl.card.total).toBe(scoreRun(ref.t).total);   // the reference never used a valve
    expect(verify({ log: ref.inputLog.map((e) => e.slice(0, 15)), course: 'show' })).toBeNull();
  });
  it('the tier comes from the flown inputs: one Assist tick makes it an Assist run', () => {
    const run = fly('show', { advanced: true }, (r, inp) => { if (r.tick === 2600) inp.assist = 1; });
    expect(run.t.tier).toBe('assist');
    const pro = fly('show', {}, (r, inp) => { inp.assist = 0; });
    expect(pro.t.tier).toBe('pro');
  });
});

describe('the Advanced keyboard (src/valves.js)', () => {
  const press = (...codes) => { const v = new Float64Array(10); keyValves((c) => codes.includes(c), v); return v; };
  it('is laid out like the car: Q E Z C are the four down-jets, 1 3 the fender jets, V B N M the rear row', () => {
    expect([...press('KeyQ')].map((x, i) => (x ? i : -1)).filter((i) => i >= 0)).toEqual([IDX['down-fl']]);
    expect(press('KeyC')[IDX['down-rr']]).toBe(1);
    expect(press('Digit1')[IDX['yaw-l']]).toBe(1);
    expect(press('KeyV')[IDX['rear-4']]).toBe(1);
    expect(press('KeyM')[IDX['rear-1']]).toBe(1);
  });
  it('Space opens all four down-jets at the pitch-free trim; Shift halves any key', () => {
    const v = press('Space');
    for (const id of ['down-fl', 'down-fr', 'down-rl', 'down-rr']) expect(v[IDX[id]]).toBeCloseTo(TRIM[IDX[id]], 6);
    expect(press('KeyQ', 'ShiftLeft')[IDX['down-fl']]).toBe(0.5);
  });
  it('a side pair is a pure roll (trimmed), and on a LIFT burn it throttles the other side back', () => {
    const a = press('KeyA');
    expect(a[IDX['down-fl']]).toBe(1);
    expect(a[IDX['down-rl']]).toBeCloseTo(TRIM[IDX['down-rl']], 6);
    const burn = press('Space', 'KeyA');
    expect(burn[IDX['down-fl']]).toBeCloseTo(TRIM[IDX['down-fl']], 6);
    expect(burn[IDX['down-fr']]).toBeCloseTo(TRIM[IDX['down-fr']] * 0.5, 6);
    expect(CHORDS.boost.valves.length).toBe(4);
  });
  it('held keys open their valve over 0.2 s; let go, they shut at once', () => {
    const ramp = createKeyRamp(), v = new Float64Array(10);
    let held = true;
    const trace = [];
    for (let i = 0; i < 60; i++) { v.fill(0); ramp((c) => held && c === 'KeyQ', v); trace.push(v[IDX['down-fl']]); }
    expect(trace[11]).toBeLessThan(0.35);
    expect(trace[59]).toBe(1);
    held = false; v.fill(0); ramp(() => false, v);
    expect(v[IDX['down-fl']]).toBe(0);
  });
  it('a new run starts the key ramp shut (0099): a key held over a restart ramps from zero again', () => {
    const ramp = createKeyRamp(), v = new Float64Array(10);
    for (let i = 0; i < 60; i++) { v.fill(0); ramp((c) => c === 'KeyQ', v); }
    expect(v[IDX['down-fl']]).toBe(1);
    ramp.reset();
    v.fill(0); ramp((c) => c === 'KeyQ', v);
    expect(v[IDX['down-fl']]).toBeLessThan(0.1);
  });
});
