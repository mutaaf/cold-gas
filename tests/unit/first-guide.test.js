// 0248: the first jump taught by playing it (src/guide.js). The reference flight is flown in Node with a hands-off half
// second on the mark first (a newcomer reading the screen), and the guide reads the run each tick as main.js does: one
// hint at a time, each only when its input is due, in flight order, gone once done; Skip and a returning player are
// main.js's (no guide at all), a wreck resumes from the step it missed.
import { describe, it, expect } from 'vitest';
import { createRun, stepRun } from '../../src/sim/run.js';
import { createAutopilot } from '../../src/sim/autopilot.js';
import { newInput, up } from '../../src/sim/vehicle.js';
import { scoreRun } from '../../src/sim/judge.js';
import { predict, newPrediction } from '../../src/sim/predict.js';
import { SPEC } from '../../src/sim/spec.js';
import { createOneThumb, thumbStage, markOffset, THUMB } from '../../src/onethumb.js';
import { newGuide, guideStep, guideWords, guideMode, resumeFrom, wreckLine, stepsFor, cueStale, leanPress, LEAN_FLOOR, LEAN_RING } from '../../src/guide.js';
import { SHOW } from '../../src/sim/courses.js';
import { padState, padWords } from '../../src/thumb-words.js';

// The situation main.js builds for keys and a pad (the one thumb reads the same moments off the pad).
function situation(run, inp, st, s = {}) {
  const c = run.car, lineup = run.course === 'lineup';
  if (!lineup && ((run.phase === 'ramp' && inp.lift > 0) || run.phase === 'air')) st.released = true;
  if (lineup && run.phase === 'air') st.released = true;
  s.phase = run.phase; s.held = inp.throttle > 0; s.released = st.released;
  s.ledge = !lineup && run.phase === 'ramp' && run.t.progress >= 0.92;
  s.nearLine = lineup && c.pos.z > -14; s.rising = c.vel.y > 0;
  s.tilted = !lineup && 1 - 2 * (c.quat.x * c.quat.x + c.quat.z * c.quat.z) < 0.85;
  s.rolled = Math.abs(run.t.rollAccum) > 0.3; s.rolledOut = Math.abs(run.t.rollAccum) > 5.6;
  s.landHeld = inp.level > 0; s.landOn = s.landHeld || c.autoLand > 0; s.computerRolls = false;
  s.aimable = false;
  return s;
}
function fly(course, { from = 0, stopAt = Infinity } = {}) {
  const run = createRun(course), ap = createAutopilot(course), g = newGuide(course, from), idle = newInput();
  const seq = [], st = { released: false }, s = {};
  while (run.phase !== 'done' && run.tick < stopAt) {
    const inp = run.tick < 120 ? idle : ap(run);
    stepRun(run, inp);
    const step = guideStep(g, situation(run, inp, st, s));
    if (step && seq.at(-1) !== step) seq.push(step);
  }
  return { seq, g };
}
const inOrder = (seq, steps) => seq.every((x, i) => i === 0 || steps.indexOf(x) > steps.indexOf(seq[i - 1]));

describe('the first-jump guide', () => {
  for (const course of ['show', 'wall']) {
    it(`${course}: go, keep, tap, roll, land, in flight order, each once`, () => {
      const { seq, g } = fly(course);
      expect(seq[0]).toBe('go');
      expect(seq).toEqual(expect.arrayContaining(['go', 'keep', 'tap']));   // the reference holds LAND from the release: no roll or land hint is due
      expect(inOrder(seq, stepsFor(course))).toBe(true);
      expect(new Set(seq).size).toBe(seq.length);
      expect(g.shown).toBe('');   // nothing left on screen at the end
    });
  }
  it('the Lineup on keys: go, the line, the roll, in order', () => {
    const { seq } = fly('lineup');
    expect(seq[0]).toBe('go');
    expect(seq).toEqual(expect.arrayContaining(['go', 'line']));
    expect(inOrder(seq, stepsFor('lineup'))).toBe(true);
  });
  it('a later attempt starts where the last one missed', () => {
    const cut = fly('show', { stopAt: 1200 });   // 5 s in, still climbing: it stopped short of the ledge
    const from = resumeFrom(cut.g);
    expect(stepsFor('show')[from]).toBe('keep');
    expect(wreckLine(cut.g)).toBe('Hold all the way up');
    const again = fly('show', { from });
    expect(again.seq[0]).toBe('keep');
    expect(again.seq).not.toContain('go');
    expect(again.seq).toContain('tap');
  });
  it('a run that did every step and still came down hard is told about the landing', () => {
    const g = newGuide('show');
    g.done = (1 << stepsFor('show').length) - 1;
    expect(stepsFor('show')[resumeFrom(g)]).toBe('land');   // 0263: not the aim, the step after it
    expect(wreckLine(g)).toBe('Hold sooner to land');
  });
  it('speaks each device’s controls in five words or fewer, and only on one thumb, keys and a pad', () => {
    expect(guideMode({ device: 'touch', scheme: 'thumb' })).toBe('thumb');
    expect(guideMode({ device: 'touch', scheme: 'classic' })).toBe('');
    expect(guideMode({ device: 'key' })).toBe('key');
    expect(guideMode({ device: 'pad' })).toBe('pad');
    expect(guideWords('go', 'thumb', 'show')).toBe('Hold to go');
    expect(guideWords('tap', 'key', 'wall')).toBe('Space to let go');
    expect(guideWords('land', 'pad', 'show')).toBe('Hold B to land');
    expect(guideWords('roll', 'key', 'lineup')).toBe('← → to roll');
    for (const mode of ['thumb', 'key', 'pad']) for (const course of ['show', 'lineup']) for (const step of stepsFor(course)) {
      const w = guideWords(step, mode, course);
      expect(w.split(/\s+/).filter(Boolean).length, `${mode} ${step}`).toBeLessThanOrEqual(5);
    }
    expect(guideWords('aim', 'thumb', 'show')).toBe('Hold, slide to the dot');
    expect(guideWords('aim', 'key', 'show')).toBe('↑↓: lean to the pad');   // 0493: the nose only
    expect(guideWords('aim', 'pad', 'show')).toBe('Stick ↕: lean to pad');
    expect(guideWords('', 'thumb', 'show')).toBe('');
    expect(guideWords('go', '', 'show')).toBe('');
  });
});

// 0263: the guided first jump on one thumb, swept the way the critic's probe did (docs/critique/2026-11-14-0955): each
// press timed from its hint's appearance plus a reaction, with and without a press in the air during the roll. The
// situation is main.js guideCue's for the one thumb; the sight is src/thumb-aim.js's. Auto-land takes LAND before the
// roll-out ends, so "Hold to land" is never due; the aim step teaches the slide instead, while the slide can act.
// `obey`: at the aim hint (plus the reaction) the thumb presses and slides onto the sight's dot, re-reading it every
// 0.3 s and moving up to 0.25 s late (tests/unit/thumb-mastery.test.js's late thumb).
const REACTIONS = [0.15, 0.3, 0.5, 0.8, 1.2];
// 0470: two opposite orders: a hands-off line on the cue ("Let it roll") under a pad that asks for the thumb (Hold, Slide).
const HANDS_OFF = /^let it roll|^let go of/i;
const opposite = (words, [verb]) => HANDS_OFF.test(words || '') && /^(hold|slide)/i.test(verb || '');
function guidedThumb(course, react, { landPress = false, obey = false } = {}) {
  const run = createRun(course), th = createOneThumb(), g = newGuide(course), s = {};
  const pr = newPrediction(), off = { x: 0, y: 0, m: 0 }, uw = { x: 0, y: 0, z: 0 }, lag = Math.round(react * 240);
  const seen = [], todo = [], clashes = [], padOut = { word: '', stage: '', warn: false };
  let released = false, want = null, pend = null, next = 0, at = 0, aimFirst = -1, aimTicks = 0, td = -1;
  while (run.phase !== 'done' && run.tick < 240 * 60) {
    const c = run.car, stage = thumbStage(run, released);
    up(c, uw);
    s.phase = run.phase; s.held = th.held; s.released = released || th.driving || th.pending;
    s.ledge = stage === 'ledge'; s.nearLine = false; s.rising = c.vel.y > 0;
    s.tilted = uw.y < 0.85; s.rolled = Math.abs(run.t.rollAccum) > 0.3; s.rolledOut = Math.abs(run.t.rollAccum) > 5.6;
    s.landHeld = th.landing; s.landOn = th.landing || c.autoLand > 0; s.computerRolls = false;
    s.aimable = true; s.sight = run.phase === 'air' && stage === 'fly' && uw.y > th.aimUy;
    s.aimRoom = c.pos.y - SPEC.comHeight > THUMB.aimFloor + THUMB.aimFade;
    s.slid = s.sight && th.held && (th.aim.x !== 0 || th.aim.y !== 0);   // as main.js guideCue
    const step = guideStep(g, s);
    // 0470: the cue line's words and the pad's, in the same frame (main.js syncThumb's padState inputs).
    const words = guideWords(step, 'thumb', course);
    padState({ stage, held: th.held, going: stage === 'ledge' && (th.driving || th.pending), landing: th.landing, autoLand: c.autoLand, airborne: run.phase === 'air' || run.phase === 'drive' }, padOut);
    const pad = padWords(padOut.word);
    if (opposite(words, pad)) clashes.push(`${run.tick} ${words} / ${pad.join(' · ')}`);
    if (step === 'aim') { aimTicks++; if (aimFirst < 0) aimFirst = run.tick; }
    if (step && seen.at(-1) !== step) {
      seen.push(step);
      if (step === 'go') todo.push([run.tick + lag, 'down']);
      if (step === 'tap') todo.push([run.tick + lag, 'tap']);
      if (step === 'roll') { todo.push([run.tick + 20, 'up']); if (landPress) todo.push([run.tick + lag, 'down']); }
      if (step === 'aim' && obey) todo.push([run.tick + lag, 'aim']);
    }
    for (let i = 0; i < todo.length; i++) {
      const [t, act] = todo[i];
      if (t !== run.tick) continue;
      if (act === 'down') th.down();
      else if (act === 'up') th.up();
      else if (act === 'tap') { th.up(); todo.push([run.tick + 24, 'down'], [run.tick + 48, 'up']); }
      else if (act === 'aim') { if (!th.held) th.down(); want = { x: 0, y: 0 }; next = run.tick; }
    }
    if (want && run.phase === 'air') {
      if (pend && run.tick >= at) { want = pend; pend = null; }
      if (run.tick >= next) {
        predict(c, Math.max(0, c.pos.y - SPEC.comHeight), pr);
        markOffset(c, pr, course, off, th.ref, th.refA, th.canA, th.refF);
        pend = { x: off.x, y: -off.y }; at = run.tick + Math.min(lag, 60); next = run.tick + 72;
      }
      th.move(want.x, want.y);
    }
    const inp = newInput();
    th.sample(run, released, inp);
    if ((run.phase === 'ramp' && inp.lift > 0) || run.phase === 'air') released = true;
    inp.fan = !released && (run.phase === 'ramp' || (run.phase === 'drive' && c.pos.z > -16)) ? 1 : 0;
    stepRun(run, inp);
    if (td < 0 && run.phase === 'landed') td = run.tick;
  }
  return { seen, clashes, g, card: scoreRun(run.t), aimLead: aimFirst < 0 ? 0 : (td - aimFirst) / 240, aimOn: aimTicks / 240 };
}
const landBit = (g) => g.done & (1 << g.steps.indexOf('land'));

describe('the first-jump guide teaches the slide (0263)', () => {
  it('Show, one thumb: the aim hint shows on every swept thumb, ≥ 1 s before touchdown; a thumb that obeys it lands ≤ 2 m from the mark and scores no less; one that ignores it still sticks it', () => {
    let near = 0;
    for (const react of REACTIONS) for (const landPress of [true, false]) {
      const label = `${react} s${landPress ? ', pressed in the roll' : ''}`;
      const ignore = guidedThumb('show', react, { landPress });
      expect(ignore.seen, label).toEqual(['go', 'keep', 'tap', 'roll', 'aim']);
      expect(ignore.aimOn, label).toBeGreaterThanOrEqual(1);   // up the whole time it can act: ≈ 2.3 s
      expect(ignore.aimLead, label).toBeGreaterThanOrEqual(1);
      expect(ignore.card.facts.crashed, label).toBe(false);
      expect(ignore.card.verdict, label).toBe('Stuck it');
      // Hands off in the air, auto-land took LAND: the landing wasn't taught (a wreck from here picks up at it). A thumb
      // pressed in the roll held LAND itself.
      expect(landBit(ignore.g) !== 0, label).toBe(landPress);
      const obey = guidedThumb('show', react, { landPress, obey: true });
      expect(obey.seen, label).toEqual(['go', 'keep', 'tap', 'roll', 'aim']);
      expect(obey.g.shown, label).toBe('');
      expect(obey.card.facts.crashed, label).toBe(false);
      expect(obey.card.total, label).toBeGreaterThanOrEqual(ignore.card.total);
      if (obey.card.facts.padMiss <= 2) near++;
      expect(obey.card.facts.padMiss, label).toBeLessThan(ignore.card.facts.padMiss - 2);
    }
    expect(near).toBeGreaterThanOrEqual(8);   // the ticket's bar (today: 10/10, 0.7–1.7 m)
  }, 120000);

  it('the Wall has no aim step (its slide up or down doesn\'t pay yet), and still flies go, keep, tap, roll', () => {
    for (const react of [0.15, 0.8]) {
      const r = guidedThumb('wall', react);
      expect(r.seen, `${react} s`).toEqual(['go', 'keep', 'tap', 'roll']);
      expect(r.aimOn).toBe(0);
      expect(r.card.facts.crashed).toBe(false);
    }
  }, 60000);

  it('a situation that isn\'t keys\' or a pad\'s (no `leanable`) has no aim step, and auto-land doesn\'t count as the landing taught', () => {
    const { seq, g } = fly('show');
    expect(seq).not.toContain('aim');
    expect(g.done & (1 << g.steps.indexOf('aim'))).not.toBe(0);   // not theirs: done, never due (keys and a pad: 0493 below)
    // The reference holds LAND (the player's) from the release: taught.
    expect(landBit(g)).not.toBe(0);
    // Auto-land alone, hands off in the air: not.
    const h = newGuide('show'), s = { phase: 'air', rising: false, tilted: false, landOn: true, landHeld: false, aimable: false };
    expect(guideStep(h, s)).toBe('');
    expect(landBit(h)).toBe(0);
    s.landHeld = true;
    guideStep(h, s);
    expect(landBit(h)).not.toBe(0);
  });

  it('the aim hint is due only while the sight is up and the slide can act, and goes once the held thumb slides', () => {
    const g = newGuide('show', stepsFor('show').indexOf('aim'));
    const s = { phase: 'air', rising: false, tilted: false, landOn: true, landHeld: false, aimable: true, sight: false, aimRoom: true, slid: false };
    expect(guideStep(g, s)).toBe('');           // roof not up yet: no sight
    s.sight = true;
    expect(guideStep(g, s)).toBe('aim');
    s.held = true;
    expect(guideStep(g, s)).toBe('aim');        // held, not slid: still asks for the slide
    s.aimRoom = false;
    expect(guideStep(g, s)).toBe('');           // below the slide's floor: nothing to ask
    s.aimRoom = true; s.slid = true;
    expect(guideStep(g, s)).toBe('');
    s.slid = false;
    expect(guideStep(g, s)).toBe('');           // done: never again this run
  });

  it('a held thumb that drifts on the run-up or in the roll hasn\'t done the aim (review)', () => {
    const g = newGuide('show', stepsFor('show').indexOf('roll'));
    const s = { phase: 'air', rising: false, tilted: true, landOn: true, landHeld: true, aimable: true, sight: false, aimRoom: true, slid: true, held: true };
    guideStep(g, s);   // still rolling, the thumb slid past the dead zone: no sight, not the lesson
    s.tilted = false; s.sight = true; s.slid = false;
    expect(guideStep(g, s)).toBe('aim');
  });

  it('a wreck with the landing held but the aim undone resumes at the landing, not the aim (review)', () => {
    const g = newGuide('show');
    g.done = (1 << stepsFor('show').indexOf('aim')) - 1;   // go … land done, aim not
    expect(stepsFor('show')[resumeFrom(g)]).toBe('land');
    expect(wreckLine(g)).toBe('Hold sooner to land');
  });
});

// 0470: on one thumb the release never gives two opposite orders. The pad says "Hold · Land" (or "Slide · Aim" held) from the
// release to the roll-out, so the guide's roll on the Show and the Wall has no words there; the Lineup's computer roll keeps
// "Let it roll" under a pad that never says Hold ("Lifting", "Rolling"). Keys and a pad keep their roll lines.
describe('one voice for the roll on one thumb (0470)', () => {
  it('every one-thumb air situation on the Show and the Wall: no hands-off line under a pad that asks for the thumb', () => {
    const s = { phase: 'air', released: true, ledge: false, nearLine: false, rolled: false, rolledOut: false, computerRolls: false, aimable: true, aimRoom: true, slid: false };
    const out = { word: '', stage: '', warn: false };
    for (const course of ['show', 'wall']) for (const tilted of [true, false]) for (const landOn of [false, true]) for (const held of [false, true])
      for (const rising of [true, false]) for (const sight of [false, true]) for (const auto of [false, true]) {
        const g = newGuide(course, stepsFor(course).indexOf('roll'));
        Object.assign(s, { tilted, held, rising, sight: sight && !tilted, landOn: landOn || auto, landHeld: landOn });
        const words = guideWords(guideStep(g, s), 'thumb', course);
        padState({ stage: 'fly', held, landing: landOn, autoLand: auto ? 1 : 0, airborne: true }, out);
        const label = `${course} tilted=${tilted} land=${landOn} auto=${auto} held=${held} rising=${rising} sight=${sight}`;
        expect(opposite(words, padWords(out.word)), `${label}: "${words}" under ${padWords(out.word).join(' · ')}`).toBe(false);
      }
    expect(guideWords('roll', 'thumb', 'show')).toBe('');
    expect(guideWords('roll', 'thumb', 'wall')).toBe('');
  });

  it('flown: the guided thumb on the Show and the Wall, hands off or pressed in the roll, never sees the clash', () => {
    for (const course of ['show', 'wall']) for (const react of REACTIONS) for (const landPress of [false, true]) {
      const r = guidedThumb(course, react, { landPress });
      expect(r.seen, `${course} ${react} s`).toContain('roll');   // the step is still due and done (a wreck resumes there)
      expect(r.clashes, `${course} ${react} s${landPress ? ', pressed' : ''}`).toEqual([]);
    }
  });

  it('keys and a pad keep their roll lines; the Lineup\'s computer roll on one thumb is the pad\'s too (review)', () => {
    expect(guideWords('roll', 'key', 'show')).toBe('Let go of ↑');
    expect(guideWords('roll', 'pad', 'wall')).toBe('Let it roll');
    expect(guideWords('roll', 'key', 'lineup')).toBe('← → to roll');
    // The pad turns to Hold · Land as the computer's roll ends, before the roll step is done: no hands-off line there.
    expect(guideWords('roll', 'thumb', 'lineup')).toBe('');
    for (const step of stepsFor('lineup')) expect(HANDS_OFF.test(guideWords(step, 'thumb', 'lineup')), step).toBe(false);
  });

  it('the hint on the line is stale the frame its step is done, and only then', () => {
    const g = newGuide('show', stepsFor('show').indexOf('tap'));
    const s = { phase: 'ramp', held: false, released: false, ledge: true, nearLine: false, rising: false, tilted: true, rolled: false, rolledOut: false, landOn: false, landHeld: false, computerRolls: false, aimable: true, sight: false, aimRoom: true, slid: false };
    expect(guideStep(g, s)).toBe('tap');
    expect(cueStale(g, 'tap')).toBe(false);
    s.released = true;   // the tap
    guideStep(g, s);
    expect(cueStale(g, 'tap')).toBe(true);
    expect(cueStale(g, '')).toBe(false);
    expect(cueStale(g, 'land')).toBe(false);
    const go = newGuide('show');
    Object.assign(s, { phase: 'drive', ledge: false, released: false, held: false });
    expect(guideStep(go, s)).toBe('go');
    s.held = true;   // the press
    expect(guideStep(go, s)).toBe('keep');
    expect(cueStale(go, 'go')).toBe(true);
  });
});

// 0493: keys and a pad get their own aim on the Show: a lean toward the pad, after the roll-out, above 5 m, while the HUD's
// touchdown marker is off the 7 m ring. Auto-land holds `landOn` (so `land` is never due); the lean doesn't wait on it.
describe('the lean onto the pad on keys and a pad (0493)', () => {
  const AIM = stepsFor('show').indexOf('aim');
  const air = (o = {}) => ({ phase: 'air', released: true, ledge: false, nearLine: false, rising: false, tilted: false, rolled: false, rolledOut: false,
    landOn: true, landHeld: false, computerRolls: false, aimable: false, sight: false, aimRoom: true, slid: false,
    leanable: true, leanRoom: true, offRing: true, leaned: false, ...o });
  const aimDone = (g) => (g.done & (1 << AIM)) !== 0;
  const AIM_OF = (course) => stepsFor(course).indexOf('aim');

  it('its floor and ring are the NEXT RUN line\'s 5 m and the pad\'s outer ring', () => {
    expect(LEAN_FLOOR).toBe(5);
    expect(LEAN_RING).toBe(SHOW.pad.rings.at(-1));
  });

  it('due upright in the air above 5 m with the marker off the 7 m ring, under auto-land; not tilted, low, inside the ring or on the ground', () => {
    for (const autoOnly of [true, false]) {
      const g = newGuide('show');
      g.done = (1 << AIM) - 1;   // go … land behind it
      expect(guideStep(g, air({ landHeld: !autoOnly })), `auto-land only: ${autoOnly}`).toBe('aim');
    }
    // From the start of the guide too: with auto-land flying, `land` is not due and the lean is the step on screen.
    expect(guideStep(newGuide('show', stepsFor('show').indexOf('roll')), air())).toBe('aim');
    for (const [label, o] of [['tilted', { tilted: true }], ['below 5 m', { leanRoom: false }], ['inside 7 m', { offRing: false }],
      ['on the ramp', { phase: 'ramp' }], ['landed', { phase: 'landed' }]]) {
      const g = newGuide('show', AIM);
      expect(guideStep(g, air(o)), label).toBe('');
      expect(aimDone(g), label).toBe(false);   // not due, and not done either: it can still come up
    }
  });

  it('done by a fresh ↑/↓ or stick input, and stays done; without one it never is', () => {
    const g = newGuide('show', AIM);
    expect(guideStep(g, air())).toBe('aim');
    expect(guideStep(g, air({ offRing: false }))).toBe('');
    expect(aimDone(g)).toBe(false);
    expect(guideStep(g, air())).toBe('aim');   // back off the ring: asked again
    expect(guideStep(g, air({ leaned: true }))).toBe('');
    expect(aimDone(g)).toBe(true);
    expect(cueStale(g, 'aim')).toBe(true);    // main.js drops the line this frame
    for (const o of [{}, { leaned: false }, { offRing: true, leanRoom: true }]) expect(guideStep(g, air(o))).toBe('');
    // A carried ↑ never reaches `leaned` (src/input.js drops it until pressed again, 0275; main.js reads liveInput): the
    // situation with the key held and no fresh input is the undone one above. A wreck resumes at the landing, not the lean.
    const w = newGuide('show'); w.done = (1 << AIM) - 1;
    expect(stepsFor('show')[resumeFrom(w)]).toBe('land');
  });

  it('a lean counts only as a fresh press: at rest upright first, then moved; a key or stick held into the upright never does', () => {
    const g = newGuide('show');
    expect(leanPress(g, false, true)).toBe(false);   // pressed in the roll-out
    expect(leanPress(g, true, true)).toBe(false);    // still held as it comes upright (an arrow, a Pro ↑ from the climb, a worn stick)
    expect(leanPress(g, true, true)).toBe(false);
    expect(leanPress(g, true, false)).toBe(false);   // let go
    expect(leanPress(g, true, true)).toBe(true);     // the fresh press
    expect(leanPress(g, false, false)).toBe(false);  // tilted again: re-armed only by rest upright
    expect(leanPress(g, true, true)).toBe(false);
  });

  it('the thumb, the Wall and the Lineup are byte-identical: the lean\'s readings change no step and no done bit there', () => {
    const B = [false, true];
    for (const course of ['show', 'wall', 'lineup']) for (const aimable of B) for (const tilted of B) for (const landOn of B) for (const landHeld of B)
      for (const rising of B) for (const sight of B) for (const aimRoom of B) for (const slid of B) for (const from of stepsFor(course).keys()) {
        if (course === 'show' && !aimable) continue;   // keys and a pad on the Show: the new step
        const base = { phase: 'air', released: true, ledge: false, nearLine: false, rolled: tilted, rolledOut: !tilted, computerRolls: false,
          aimable, tilted, landOn: landOn || landHeld, landHeld, rising, sight, aimRoom, slid };
        const off = newGuide(course, from), on = newGuide(course, from);
        const a = guideStep(off, { ...base, leanable: false, leanRoom: false, offRing: false, leaned: false });
        const b = guideStep(on, { ...base, leanable: !aimable, leanRoom: true, offRing: true, leaned: false });
        const label = `${course} from ${from} aimable=${aimable} tilted=${tilted} land=${landOn}/${landHeld} sight=${sight} room=${aimRoom} slid=${slid}`;
        expect(b, label).toBe(a);
        expect(on.done, label).toBe(off.done);
        // and the aim's own due and done as they read before 0493 (review: not just new code against itself)
        const oldDone = course !== 'show' || !aimable || (sight && slid);
        const oldDue = course === 'show' && aimable && sight && aimRoom && !slid;
        const g1 = newGuide(course, AIM_OF(course)), r = guideStep(g1, { ...base, leanable: !aimable, leanRoom: true, offRing: true, leaned: false });
        if (AIM_OF(course) >= 0) {
          expect((g1.done & (1 << AIM_OF(course))) !== 0, label).toBe(oldDone);
          expect(r === 'aim', label).toBe(!oldDone && oldDue);
        }
      }
  });
});

// 0496: the lean's line names its one key, picked from the side of the pad the HUD's touchdown is on along the run, once.
describe('the lean names its key (0496)', () => {
  const AIM = stepsFor('show').indexOf('aim');
  const air = (o = {}) => ({ phase: 'air', released: true, ledge: false, nearLine: false, rising: false, tilted: false, rolled: false, rolledOut: false,
    landOn: true, landHeld: false, computerRolls: false, aimable: false, sight: false, aimRoom: true, slid: false,
    leanable: true, leanRoom: true, offRing: true, leanLong: null, leaned: false, ...o });

  it('long (past the pad) names ↓, nose up; short names ↑, nose down; keys and a pad, in five words or fewer', () => {
    expect(guideWords('aim', 'key', 'show', 'long')).toBe('↓: nose up to pad');
    expect(guideWords('aim', 'key', 'show', 'short')).toBe('↑: nose down to pad');
    // src/input.js: a stick's axes[1] adds to `ay` as ↓ does (pitch = −ay), so a stick pulled back is nose up.
    expect(guideWords('aim', 'pad', 'show', 'long')).toBe('Stick ↓: nose up');
    expect(guideWords('aim', 'pad', 'show', 'short')).toBe('Stick ↑: nose down');
    for (const mode of ['key', 'pad']) for (const lean of ['long', 'short']) {
      expect(guideWords('aim', mode, 'show', lean).split(/\s+/).filter(Boolean).length, `${mode} ${lean}`).toBeLessThanOrEqual(5);
    }
    // No side read: 0493's line stands.
    expect(guideWords('aim', 'key', 'show', '')).toBe('↑↓: lean to the pad');
    expect(guideWords('aim', 'pad', 'show')).toBe('Stick ↕: lean to pad');
  });

  it('the side is read the frame the step shows and kept while it is up, even if the sign flips; read again if it goes and comes back', () => {
    for (const first of [true, false]) {
      const g = newGuide('show', AIM);
      expect(guideStep(g, air({ leanLong: first }))).toBe('aim');
      const want = first ? 'long' : 'short';
      expect(g.lean).toBe(want);
      expect(guideStep(g, air({ leanLong: !first }))).toBe('aim');
      expect(g.lean).toBe(want);
      expect(guideStep(g, air({ offRing: false, leanLong: !first }))).toBe('');   // inside the ring: gone
      expect(g.lean).toBe('');
      expect(guideStep(g, air({ leanLong: !first }))).toBe('aim');                // back, past the pad's other side: read again
      expect(g.lean).toBe(first ? 'short' : 'long');
    }
    // Not read before the step shows (tilted, the roll-out), and an unknown side waits for a known one.
    const g = newGuide('show', AIM);
    expect(guideStep(g, air({ tilted: true, leanLong: false }))).toBe('');
    expect(g.lean).toBe('');
    expect(guideStep(g, air({ leanLong: null }))).toBe('aim');
    expect(g.lean).toBe('');
    expect(guideStep(g, air({ leanLong: true }))).toBe('aim');
    expect(g.lean).toBe('long');
  });

  it('the thumb, the Wall and the Lineup are byte-identical: no side is latched and their words don\'t move', () => {
    const B = [false, true];
    for (const course of ['show', 'wall', 'lineup']) for (const aimable of B) for (const sight of B) for (const slid of B) for (const leanLong of [null, true, false])
      for (const from of stepsFor(course).keys()) {
        if (course === 'show' && !aimable) continue;
        const g = newGuide(course, from);
        const step = guideStep(g, air({ aimable, sight, slid, leanable: !aimable, leanLong }));
        expect(g.lean, `${course} ${from} ${aimable} ${leanLong}`).toBe('');
        for (const mode of ['thumb', 'key', 'pad']) expect(guideWords(step, mode, course, g.lean)).toBe(guideWords(step, mode, course));
      }
    expect(guideWords('aim', 'thumb', 'show', 'long')).toBe('Hold, slide to the dot');
  });
});
