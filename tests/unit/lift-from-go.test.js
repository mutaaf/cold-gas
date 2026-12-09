// 0455: on the Show and the Wall, a LIFT held from Go used to be the four down-jets for as long as the key was down: the
// car left the pad straight up to 176 m in phase `drive`, spent the tank and fell at 57 m/s, Wrecked, with the coach
// saying "Stopped on the climb" (docs/critique/2026-12-08-2140/lift-from-go.out.txt). The real car never left the pad on
// the way to the Wall (docs/REVEAL_RESEARCH.md :179, :210). Through src/input.js, as the page drives it: in Assist LIFT
// does nothing on the run-up; in Pro it is the Lineup's one lift-off burn to LIFT_OFF_APEX; on the Wall it is RELEASE,
// pressed afresh.
import { describe, it, expect, afterEach } from 'vitest';
import { createRun, stepRun } from '../../src/sim/run.js';
import { newInput } from '../../src/sim/vehicle.js';
import { scoreRun } from '../../src/sim/judge.js';
import { coach, KEY_WORDS } from '../../src/sim/coach.js';
import { LIFT_OFF_APEX, createLiftOff } from '../../src/lift-off.js';
const gate = createLiftOff();
import { sample, keyDown, keyUp, freshRun, pollPads } from '../../src/input.js';
import { pointerText } from '../../src/pointer.js';
import { wreckCause } from '../../src/obs/signature.js';

const KEYS = ['ArrowUp', 'Space'];
afterEach(() => { for (const k of KEYS) keyUp(k); freshRun(); });

// Hold `keys` from Go for up to `secs`, through sample() as the page does; `released` as main.js sets it. Returns the
// highest CoM height while the run was still on its run-up (phase `drive`), the phases seen and the run.
function holdFromGo(course, tier, keys, { secs = 20, until = null } = {}) {
  freshRun();
  for (const k of keys) keyDown(k);
  const run = createRun(course), inp = newInput(), y0 = run.car.pos.y, phases = [];
  let released = false, driveMax = -Infinity, lifts = 0;
  while (run.phase !== 'done' && run.tick < 240 * secs) {
    pollPads();
    const o = sample(run.phase, tier, inp, released, run.car);
    if ((run.phase === 'ramp' && o.lift > 0) || run.phase === 'air') released = true;
    if (run.phase === 'drive') { driveMax = Math.max(driveMax, run.car.pos.y); if (o.lift > 0) lifts++; }
    stepRun(run, o);
    if (phases[phases.length - 1] !== run.phase) phases.push(run.phase);
    if (until && until(run)) break;
  }
  for (const k of keys) keyUp(k);
  return { run, driveMax, y0, phases, lifts };
}

describe('0455: LIFT held from Go on the Show and the Wall', () => {
  for (const course of ['show', 'wall']) {
    it(`${course}, Assist: Space held from Go never lifts the car off the pad (it was 176 m)`, () => {
      for (const keys of [['Space'], ['Space', 'ArrowUp']]) {
        const { driveMax, y0, lifts } = holdFromGo(course, 'assist', keys, { secs: 12 });
        expect(driveMax - y0, keys.join('+')).toBeLessThan(1.5);   // the run-up's own rise under the wheels (0.8 m with ↑)
        expect(lifts, keys.join('+')).toBe(0);
      }
    });

    it(`${course}, Pro: Space held from Go is one lift-off burn, capped at the kickflip's height`, () => {
      for (const keys of [['Space'], ['Space', 'ArrowUp']]) {
        const { driveMax, run } = holdFromGo(course, 'pro', keys, { secs: 12 });
        // The burn stops at a projected apex of LIFT_OFF_APEX; the valves' close adds about a metre, as on the Lineup
        // (0362's 7.7–9.1 m, its tests' 9.25 bar).
        expect(driveMax, keys.join('+')).toBeLessThanOrEqual(9.25);
        expect(driveMax, keys.join('+')).toBeGreaterThan(3);   // it is a lift-off, not nothing
        expect(run.car.air, keys.join('+')).toBeGreaterThan(150);   // kg of 297: the tank isn't spent on it
      }
    });
  }

  it('Assist, Space and ↑ held from Go: the car reaches the Wall, and the held Space doesn\'t let go at its foot', () => {
    let rampAt = -1;
    const { run, phases } = holdFromGo('show', 'assist', ['Space', 'ArrowUp'], { secs: 30, until: (r) => { if (r.phase === 'ramp' && rampAt < 0) rampAt = r.tick; return rampAt >= 0 && r.tick > rampAt + 480; } });
    expect(phases).toContain('ramp');
    expect(phases).not.toContain('air');
    expect(run.t.progress).toBeGreaterThan(0);
  });

  it('a gamepad\'s A (and RT) held from Go behaves the same', () => {
    const p = { axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === 0 || i === 7, value: i === 0 || i === 7 ? 1 : 0 })) };
    const nav = globalThis.navigator;
    const had = Object.getOwnPropertyDescriptor(nav, 'getGamepads');
    Object.defineProperty(nav, 'getGamepads', { configurable: true, value: () => [p, null, null, null] });
    try {
      for (const course of ['show', 'wall']) {
        const a = holdFromGo(course, 'assist', [], { secs: 12 });
        expect(a.driveMax - a.y0, course).toBeLessThan(1.5);
        expect(a.lifts, course).toBe(0);
        const pro = holdFromGo(course, 'pro', [], { secs: 12 });
        expect(pro.driveMax, course).toBeLessThanOrEqual(9.25);
      }
    } finally {
      if (had) Object.defineProperty(nav, 'getGamepads', had); else delete nav.getGamepads;
    }
  });

  it('the Lineup\'s own lift-off (0362) is untouched: Assist still burns from the line, Pro still flies LIFT by hand', () => {
    const a = holdFromGo('lineup', 'assist', ['Space'], { secs: 4 });
    expect(a.lifts).toBeGreaterThan(0);
    const pro = holdFromGo('lineup', 'pro', ['Space'], { secs: 3 });
    expect(Math.max(pro.driveMax, pro.run.car.pos.y)).toBeGreaterThan(LIFT_OFF_APEX + 5);   // by hand, uncapped
  });
});

describe('0455: the coach names a lift-off before the Wall', () => {
  // An old log (or any log) that flew the rocket: lift held from tick 0 with nothing gating it.
  const rocket = (course) => {
    const run = createRun(course);
    while (run.phase !== 'done') { const i = newInput(); i.lift = 1; i.assist = 1; stepRun(run, i); }
    return run;
  };
  for (const course of ['show', 'wall']) {
    it(`${course}: the first item is the lift-off, never "Stopped on the climb"`, () => {
      const run = rocket(course), card = scoreRun(run.t, { assist: true });
      const items = coach(run.inputLog, course, card, 0, KEY_WORDS).items;
      expect(items[0].id).toBe('pad-lift');
      expect(items.map((x) => x.id)).not.toContain('stopped-climb');
      expect(items[0].title).toMatch(/off the pad/i);
      expect(items[0].fix).toMatch(/LIFT is for the ledge/);
      expect(wreckCause(items)).toBe('wreck-lift');
    });
  }
  it('has a pointer on every device', () => {
    for (const device of ['key', 'pad', 'touch']) expect(pointerText('pad-lift', { device, scheme: 'classic', tier: 'assist', course: 'show' })).toMatch(/ledge/);
  });
  it('a car that stopped on the climb, or hopped Pro\'s capped burn, still reads "Stopped on the climb"', () => {
    // ↑ to the Wall, let go 3 m up the curl (coach-climb.test.js's stop); `hop`: Pro, Space held for the first 3 s.
    for (const hop of [false, true]) {
      const run = createRun('show');
      let stopped = false;
      while (run.phase !== 'done' && run.tick < 240 * 90) {
        const i = newInput(); i.assist = hop ? 0 : 1;
        if (run.phase === 'ramp' && run.car.pos.y > 3) stopped = true;
        if (!stopped) i.throttle = 1;
        if (hop && run.tick < 720 && run.phase === 'drive') i.lift = 1;
        stepRun(run, hop ? (gate(run.phase, run.car, i), i) : i);
      }
      expect(run.phase, `hop ${hop}`).toBe('done');
      const items = coach(run.inputLog, 'show', scoreRun(run.t), 0, KEY_WORDS).items;
      expect(items[0].id, `hop ${hop}`).toBe('stopped-climb');
    }
  });
});
