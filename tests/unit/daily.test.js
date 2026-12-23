import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import { createRun, stepRun } from '../../src/sim/run.js';
import { createAutopilot } from '../../src/sim/autopilot.js';
import { scoreRun } from '../../src/sim/judge.js';
import { setUnits } from '../../src/units.js';
import { OBJECTIVES, objectiveIndex, objectiveFor, evaluate, dayNumber, dayKey, keyToDay, readStreak, streakNow, complete,
  loadStreak, saveStreak, EPOCH, DAY_MS, missLine, isTierMiss, tierLine, titleHint, dailyCoach, dailyItems, dailySwapsHold, formOf, goalOf } from '../../src/daily.js';
import { newInput } from '../../src/sim/vehicle.js';
import { predict, newPrediction } from '../../src/sim/predict.js';
import { SPEC } from '../../src/sim/spec.js';
import { createOneThumb, thumbStage, markOffset, THUMB } from '../../src/onethumb.js';
import { COURSES } from '../../src/sim/courses.js';
import { coach } from '../../src/sim/coach.js';
import { coachWords, pickPointer, pointerAims } from '../../src/pointer.js';

// The daily jump (src/daily.js): one objective a UTC day for everyone, judged from scoreRun's card,
// and a streak of consecutive UTC days.
const at = (iso) => Date.parse(iso);
const byId = (id) => OBJECTIVES.find((o) => o.id === id);

describe('the daily objective', () => {
  it('is the same for every caller on a UTC day, whatever the time of day or the order asked', () => {
    const a = objectiveFor(at('2026-10-30T00:00:00Z')), b = objectiveFor(at('2026-10-30T23:59:59.999Z'));
    expect(a).toBe(b);
    // Asked out of order (the memo walks forward; going back restarts from the epoch): same answers.
    const days = Array.from({ length: 400 }, (_, i) => EPOCH - 20 + i);
    const forward = days.map(objectiveIndex);
    const shuffled = [...days].reverse().map(objectiveIndex).reverse();
    expect(shuffled).toEqual(forward);
    expect(objectiveIndex(EPOCH + 3000)).toBe(objectiveIndex(EPOCH + 3000));
  });

  it('changes at UTC midnight, not local midnight (a phone in Tokyo and one in LA see the same)', () => {
    // 2026-10-30 23:30 in Los Angeles is 2026-10-31 06:30 UTC; 2026-10-31 08:00 in Tokyo is 2026-10-30 23:00 UTC.
    expect(dayKey(at('2026-10-30T23:30:00-07:00'))).toBe('2026-10-31');
    expect(dayKey(at('2026-10-31T08:00:00+09:00'))).toBe('2026-10-30');
    expect(objectiveFor(at('2026-10-31T08:00:00+09:00'))).toBe(objectiveFor(at('2026-10-30T12:00:00Z')));
  });

  it('never repeats on consecutive days, and every objective comes up over a season', () => {
    const seen = new Set();
    for (let d = EPOCH + 1; d < EPOCH + 730; d++) {
      expect(objectiveIndex(d)).not.toBe(objectiveIndex(d - 1));
      seen.add(objectiveIndex(d));
    }
    expect(seen.size).toBe(OBJECTIVES.length);
  });

  it('is pinned for known dates (a change to the pick is a change everyone sees: bump on purpose)', () => {
    const pins = ['2026-10-30', '2026-10-31', '2026-11-01', '2027-01-01'].map((k) => objectiveFor(Date.parse(`${k}T12:00:00Z`)).id);
    expect(pins).toMatchInlineSnapshot(`
      [
        "hang-wall",
        "roll-lineup",
        "hang-wall",
        "stick-wall",
      ]
    `);
  });

  it('every objective names its course and reads in the player’s units', () => {
    for (const o of OBJECTIVES) {
      expect(['show', 'wall', 'lineup']).toContain(o.course);
      expect(o.goal()).toMatch(/\S/);
    }
    expect(byId('mark-show').goal()).toBe('Land within 11.5 ft of the mark');
    setUnits('metric', { persist: false });
    expect(byId('mark-show').goal()).toBe('Land within 3.5 m of the mark');
    expect(byId('mark-lineup').goal()).toBe('Roll two turns and land within 4 m of the mark');
  });
  afterEach(() => setUnits('us', { persist: false }));
});

describe('the daily, judged from real runs', () => {
  const cards = {};
  beforeAll(() => {
    for (const course of ['show', 'wall', 'lineup']) {
      const run = createRun(course), ap = createAutopilot(course);
      while (run.phase !== 'done') stepRun(run, ap(run));
      cards[course] = scoreRun(run.t);
    }
    // A crash on the Show: full throttle into the Wall, never let go (it never reaches the row).
    const run = createRun('show');
    while (run.phase !== 'done') stepRun(run, { throttle: 1, assist: 1 });
    cards.idle = scoreRun(run.t);
  }, 60_000);   // four flights: well under a second alone, longer beside the whole suite

  it('counts only on the objective’s course', () => {
    expect(evaluate(byId('mark-show'), cards.wall, 'wall')).toBeNull();
    expect(evaluate(byId('pro-wall'), { ...cards.show, tier: 'pro' }, 'show')).toBeNull();
    expect(evaluate(byId('hang-wall'), cards.show, 'show')).toBeNull();
  });

  it('the reference flights complete what a clean, precise Assist flight should', () => {
    // The Show's reference: 1.5 m from the mark, 94.0 on Assist, clean.
    expect(evaluate(byId('mark-show'), cards.show, 'show')).toEqual({ ok: true, miss: '' });
    // 0454: the reference releases as soon as it stops on the ledge: 3.7 s upside down, short of the hang day's 7 s.
    expect(evaluate(byId('hang-show'), cards.show, 'show')).toEqual({ ok: false, miss: `${cards.show.facts.invertedS.toFixed(1)} s upside down, need 7 s`, fix: true });
    expect(evaluate(byId('ninety-show'), cards.show, 'show').ok).toBe(true);
    // 0452: the reference is the computer's flight held from the tap: it carries the roofs by 5.1 m, so it doesn't skim.
    expect(evaluate(byId('skim-mark-show'), cards.show, 'show')).toEqual({ ok: false, miss: 'cleared by 16.7 ft', fix: true });
    expect(evaluate(byId('stick-wall'), cards.wall, 'wall').ok).toBe(true);
    // 0198: the Lineup's days ask for two turns; its reference flies the reveal's one.
    expect(cards.lineup.facts.rotations).toBe(1);
    expect(evaluate(byId('roll-lineup'), cards.lineup, 'lineup')).toEqual({ ok: false, miss: `rolled ${cards.lineup.facts.rollDeg}°, need 720°`, fix: true, turns: true });
    expect(evaluate(byId('mark-lineup'), cards.lineup, 'lineup').ok).toBe(false);
  });

  // 0467: the Pro day flown on Assist is a miss Retry can't fix (it keeps the tier): the sheet's line names the goal, never "try again".
  it('a Pro day missed only on the tier names the goal, never "try again"; a Pro miss on the number is unchanged', () => {
    const pro = byId('pro-wall'), ctxs = [undefined, {}, { device: 'touch', scheme: 'thumb', tier: 'assist' }, { device: 'keys', tier: 'assist' }];
    const r = evaluate(pro, cards.wall, 'wall');
    expect(cards.wall.tier).toBe('assist');
    expect(isTierMiss(pro, r)).toBe(true);
    expect(tierLine(pro)).toBe('Daily · Score 72+ on Pro or Advanced');
    expect(tierLine(pro)).not.toMatch(/try again/);
    // missLine itself is pinned by the native vectors (client.json); the web sheet draws tierLine in its place (comeback.test.js).
    for (const ctx of ctxs) for (const aims of [false, true]) expect(missLine(pro, r, ctx, aims)).toBe('Daily: fly it on Pro or Advanced — try again');
    const low = evaluate(pro, { ...cards.wall, tier: 'pro', total: 68 }, 'wall');
    expect(isTierMiss(pro, low)).toBe(false);
    expect(missLine(pro, low, {})).toBe('Daily: 68.0, need 72 — try again');
    expect(isTierMiss(pro, evaluate(pro, { ...cards.wall, tier: 'advanced', total: 80 }, 'wall'))).toBe(false);
    // No other objective has a tier, so none of their misses is a tier miss (their strings are pinned below).
    for (const o of OBJECTIVES.filter((x) => x.id !== 'pro-wall')) {
      expect(o.tier, o.id).toBeUndefined();
      expect(isTierMiss(o, { ok: false, miss: 'fly it on Pro or Advanced' }), o.id).toBe(false);
    }
  });

  it('says why not, with the number', () => {
    // Pro or better: the reference is an Assist run.
    expect(evaluate(byId('pro-wall'), cards.wall, 'wall')).toEqual({ ok: false, miss: 'fly it on Pro or Advanced' });
    // The roofs: the reference clears them by 5.1 m.
    expect(evaluate(byId('skim-show'), cards.show, 'show')).toEqual({ ok: false, miss: 'cleared by 16.7 ft', fix: true });
    // A run that never got there.
    expect(evaluate(byId('mark-show'), cards.idle, 'show')).toEqual({ ok: false, miss: 'no clean landing yet' });
    expect(evaluate(byId('ninety-show'), cards.idle, 'show').miss).toMatch(/^\d+\.\d, need 90$/);
    // A miss off the mark, in the player's units.
    const off = { ...cards.show, facts: { ...cards.show.facts, padMiss: 4.3 } };
    setUnits('metric', { persist: false });
    expect(evaluate(byId('mark-show'), off, 'show')).toEqual({ ok: false, miss: '4.3 m off the mark', fix: true });
    expect(evaluate(byId('pro-wall'), { ...cards.wall, tier: 'pro', total: 71.9 }, 'wall').miss).toBe('71.9, need 72');
    expect(evaluate(byId('pro-wall'), { ...cards.wall, tier: 'advanced', total: 72 }, 'wall').ok).toBe(true);
    // 0135's bars, at their edges: the mark at 3.5 m (Show) and 7 m (Lineup).
    const withFacts = (card, f) => ({ ...card, facts: { ...card.facts, ...f } });
    expect(evaluate(byId('mark-show'), withFacts(cards.show, { padMiss: 3.5 }), 'show').ok).toBe(true);
    expect(evaluate(byId('mark-show'), withFacts(cards.show, { padMiss: 3.6 }), 'show')).toEqual({ ok: false, miss: '3.6 m off the mark', fix: true });
    // 0198: the Lineup's mark day at its edge: two turns within 4 m.
    expect(evaluate(byId('mark-lineup'), withFacts(cards.lineup, { rotations: 2, padMiss: 4 }), 'lineup').ok).toBe(true);
    expect(evaluate(byId('mark-lineup'), withFacts(cards.lineup, { rotations: 2, padMiss: 4.1 }), 'lineup')).toEqual({ ok: false, miss: '4.1 m off the mark', fix: true });
    expect(evaluate(byId('mark-lineup'), withFacts(cards.lineup, { rotations: 2, padMiss: 1, contact: true }), 'lineup').miss).toBe('no clean landing yet');
    // 0454: the Show's hang at its edge, 7 s upside down on a clean flight over the row (the gas day it replaced is gone).
    expect(evaluate(byId('hang-show'), withFacts(cards.show, { invertedS: 7 }), 'show').ok).toBe(true);
    expect(evaluate(byId('hang-show'), withFacts(cards.show, { invertedS: 6.9 }), 'show')).toEqual({ ok: false, miss: '6.9 s upside down, need 7 s', fix: true });
    expect(evaluate(byId('hang-show'), withFacts(cards.show, { invertedS: 8, contact: true }), 'show')).toEqual({ ok: false, miss: 'clear the row and land clean first' });
    expect(OBJECTIVES.some((o) => o.id === 'gas-show')).toBe(false);
    // 0200: the Wall's stick at its edge, 94+ (84+ was met by 150 of 150), on a clean landing.
    expect(evaluate(byId('stick-wall'), { ...cards.wall, total: 94 }, 'wall').ok).toBe(true);
    expect(evaluate(byId('stick-wall'), withFacts({ ...cards.wall, total: 93.9 }, { padMiss: 3.5 }), 'wall')).toEqual({ ok: false, miss: '93.9, need 94', fix: true });   // 3.5 m off: the aim
    // 0483: the reference itself lands on the mark now, so 93.9 there isn't the aim's to fix.
    expect(evaluate(byId('stick-wall'), { ...cards.wall, total: 93.9 }, 'wall')).toEqual({ ok: false, miss: '93.9, need 94' });
    // A Wall at 60, 11 m off, can't aim its way to 94 (the mark is worth ≈ 11 points): no aim hint.
    expect(evaluate(byId('stick-wall'), withFacts({ ...cards.wall, total: 60 }, { padMiss: 11 }), 'wall')).toEqual({ ok: false, miss: '60.0, need 94' });
    expect(evaluate(byId('stick-wall'), withFacts({ ...cards.wall, total: 96 }, { crashed: true }), 'wall').ok).toBe(false);
  });
  afterEach(() => setUnits('us', { persist: false }));
});

// 0139: a missed choice day names the choice that meets it, in this device's words. It was the gas day's; 0454 made the
// Show's choice day the hang (the wait on the ledge). Only the hang's number gets the hint; "land clean first" stays as it was.
describe('what a miss can change (0139)', () => {
  const gas = byId('hang-show');
  const thumb = { device: 'touch', scheme: 'thumb', tier: 'assist', course: 'show' };
  const keys = { device: 'key', scheme: 'classic', tier: 'assist', course: 'show' };
  const classic = { device: 'touch', scheme: 'classic', tier: 'assist', course: 'show' };
  const short = gas.check({}, { jumped: true, crossedRow: true, invertedS: 6 });
  it('on one thumb, a hang miss names the wait on the ledge before the tap', () => {
    expect(missLine(gas, short, thumb)).toBe('Daily: 6.0 s upside down, need 7 s · wait two seconds on the ledge before you tap');
  });
  it('on keys or classic touch it names their own controls, never the pad', () => {
    const k = missLine(gas, short, keys), c = missLine(gas, short, classic), pro = missLine(gas, short, { ...keys, tier: 'pro' });
    for (const line of [k, c, pro]) { expect(line).not.toMatch(/pad/); expect(line).toMatch(/^Daily: 6\.0 s upside down, need 7 s · stay longer on the ledge before RELEASE/); }
    expect(k).toContain('RELEASE (Space)'); expect(pro).toContain('RELEASE (Space)');
    expect(c).not.toContain('(');
  });
  it('a miss before the number ("land clean first") and the objectives with nothing to change keep "try again"', () => {
    expect(missLine(gas, gas.check({}, {}), thumb)).toBe('Daily: clear the row and land clean first — try again');
    const stick = byId('stick-wall');
    expect(missLine(stick, stick.check({ total: 80 }, { jumped: true }), thumb)).toMatch(/need 94 — try again$/);
    expect(missLine(gas, short, undefined)).toMatch(/^Daily: 6\.0 s upside down, need 7 s · stay longer on the ledge/);   // no ctx: no throw
  });
  it('the title card hints only on one thumb, only on the days that name a choice (the hangs, skim; the Lineup’s call, 0198)', () => {
    expect(titleHint(gas, thumb)).toBe('Wait 2 s on the ledge');
    expect(titleHint(gas, thumb, true)).toBe('Wait two seconds on the ledge before you tap');   // the countdown's tip
    expect(titleHint(gas, keys)).toBe('');
    expect(titleHint(gas, classic)).toBe('');
    for (const o of OBJECTIVES.filter((x) => x !== gas && !['skim-show', 'roll-lineup', 'mark-lineup', 'hang-wall', 'skim-mark-show'].includes(x.id))) expect(titleHint(o, thumb)).toBe('');
  });
});

// 0150: the skim day asks one thumb for the opposite of the old gas day: let go right after the tap and stay off. Held from the
// tap (the sheet's "holding the pad in the air"), the computer carries the car 4.5 m over the roofs.
// The mark and ninety days' misses name the aim (one thumb: the slide onto the amber dot; keys and classic: the lean).
// Each hint is flown here literally, as a player would read it, with the page's own one-thumb code.
describe('the skim, mark and ninety days name the choice that meets them (0150)', () => {
  const thumb = { device: 'touch', scheme: 'thumb', tier: 'assist', course: 'show' };
  const keys = { device: 'key', scheme: 'classic', tier: 'assist', course: 'show' };
  const classic = { device: 'touch', scheme: 'classic', tier: 'assist', course: 'show' };
  const skim = byId('skim-show'), ninety = byId('ninety-show'), mark = byId('mark-show');
  // The Show on one thumb as main.js flies it (thumb-lift.test.js's harness): hold up the curl, stop on the ledge, tap and
  // hold; `lift` ticks after the tap the thumb comes off (-1: never); `aim`: holding in the air, follow the sight's dot.
  // 0452: `wait` ticks on the ledge before the tap; `again` ticks after the tap a lifted thumb presses again (-1: never).
  function flyThumb({ lift = -1, aim = false, course = 'show', wait = 120, again = -1 } = {}) {
    const run = createRun(course), th = createOneThumb(), pr = newPrediction(), off = { x: 0, y: 0, m: 0 };
    let released = false, ledgeT = -1, tapT = -1, next = 0, want = null;
    th.down();
    while (run.phase !== 'done') {
      const c = run.car, inp = newInput();
      if (tapT < 0 && thumbStage(run, released) === 'ledge' && Math.hypot(c.vel.x, c.vel.y, c.vel.z) < 0.3) {
        if (ledgeT < 0) { ledgeT = run.tick; th.up(); }
        if (run.tick === ledgeT + wait) { th.down(); tapT = run.tick; }
      }
      if (tapT > 0 && lift >= 0 && run.tick === tapT + lift) th.up();
      if (tapT > 0 && again >= 0 && run.tick === tapT + again) th.down();
      // "slide onto the amber dot, following it down": on the dot a reaction late, re-read every 0.3 s.
      if (aim && released && run.phase === 'air' && th.held) {
        if (run.tick >= next) {
          predict(c, Math.max(0, c.pos.y - SPEC.comHeight), pr);
          markOffset(c, pr, course, off, th.ref, th.refA, th.canA, th.refF);
          want = { x: off.x, y: -off.y, at: run.tick + 60 };
          next = run.tick + 72;
        }
        if (want && run.tick >= want.at) th.move(want.x, want.y);
      }
      th.sample(run, released, inp);
      if ((run.phase === 'ramp' && inp.lift > 0) || run.phase === 'air') released = true;
      inp.fan = !released && (run.phase === 'ramp' || (run.phase === 'drive' && c.pos.z > -16)) ? 1 : 0;
      stepRun(run, inp);
    }
    return run;
  }
  let held, heldRun;
  beforeAll(() => { heldRun = flyThumb(); held = scoreRun(heldRun.t); });

  it('held from the tap (the gas day\'s way) misses the skim, and the miss names the thumb\'s choice, not "try again"', () => {
    const r = evaluate(skim, held, 'show');
    expect(r.ok).toBe(false);
    expect(held.facts.clearance).toBeGreaterThan(4);
    const line = missLine(skim, r, thumb);
    expect(line).toMatch(/^Daily: cleared by 14\.\d ft · let go of the pad right after the tap and stay off it/);
    expect(line).not.toMatch(/try again/);
  });

  it('flown as the hint says (let go 0.1–0.5 s after the tap, stay off), every flight meets the skim', () => {
    for (let lift = 24; lift <= 120; lift += 12) {
      const s = scoreRun(flyThumb({ lift }).t);
      expect(evaluate(skim, s, 'show').ok, `lift ${lift} ticks after the tap: ${s.facts.clearance} m`).toBe(true);
      expect(s.facts.sink, `lift ${lift}`).toBeLessThanOrEqual(1.5);
    }
    // The window "right after the tap" names: lifted at 0.7 s, the car is carried high again.
    expect(evaluate(skim, scoreRun(flyThumb({ lift: 168 }).t), 'show').ok).toBe(false);
  }, 120000);

  it('keys and classic touch name their own controls (a short BOOST, a late LAND), never the pad', () => {
    const r = skim.check({}, { jumped: true, crossedRow: true, clearance: 4.5 });
    const k = missLine(skim, r, keys), c = missLine(skim, r, classic);
    expect(k).toBe('Daily: cleared by 14.8 ft · one short BOOST (F) burst, not to the cue, and LAND (Shift) late, once you’re low over the pad');
    expect(c).toBe('Daily: cleared by 14.8 ft · one short BOOST burst, not to the cue, and LAND late, once you’re low over the pad');
    for (const line of [k, c]) expect(line).not.toMatch(/the pad from|let go of the pad|try again/);
    // Off Assist, LAND isn't the brake: the hint names LIFT, as the gas day's does.
    expect(missLine(skim, r, { ...keys, tier: 'pro' })).toMatch(/and LIFT \(Space\) late/);
    expect(missLine(skim, r, { ...classic, tier: 'advanced' })).toMatch(/and the four down-jet pads late/);
  });

  it('on a missed skim, the sheet\'s NEXT RUN line never tells one thumb to hold the pad in the air', () => {
    const r = evaluate(skim, held, 'show');
    const items = coach(heldRun.inputLog, 'show', held, 0, coachWords(thumb)).items;
    expect(pickPointer(items, thumb, { card: held }).text).toMatch(/hold/i);   // what it says without the Daily
    const p = pickPointer(items, thumb, { card: held, daily: dailyCoach(skim, r, thumb) });
    expect(p.text).toBe('For the Daily: let go of the pad right after the tap and stay off it');
    expect(p.text).not.toMatch(/\bhold/i);
    // And the "What happened" list under it: no item says to hold the pad either.
    expect(items.some((it) => /hold the pad/i.test(it.fix))).toBe(true);   // what it says without the Daily
    const shown = dailyItems(items, dailyCoach(skim, r, thumb));
    for (const it of shown) expect(it.fix, it.id).not.toMatch(/\bhold(ing)? the pad/i);
    expect(shown.map((it) => it.id)).toEqual(items.map((it) => it.id));
    expect(dailyItems(items, '')).toBe(items);
    // Met, or not a skim day, or not one thumb: the coach's own line.
    expect(dailyCoach(skim, { ok: true, miss: '' }, thumb)).toBe('');
    expect(dailyCoach(skim, r, keys)).toBe('');
    expect(dailyCoach(byId('hang-show'), byId('hang-show').check({}, { jumped: true, crossedRow: true, invertedS: 6 }), thumb)).toBe('');
    expect(dailyCoach(skim, skim.check({}, {}), thumb)).toBe('');   // "land clean first": no fix to stand in for
  });

  it('the skim day\'s title hint is short on the card and whole in the countdown, on one thumb only', () => {
    expect(titleHint(skim, thumb)).toBe('Let go right after the tap');
    expect(titleHint(skim, thumb, true)).toBe('Let go right after the tap and stay off the pad');
    expect(titleHint(skim, keys)).toBe('');
    expect(titleHint(skim, classic)).toBe('');
  });

  it('mark and ninety: a clean landing 6 m off names the slide on one thumb and the lean on keys and classic touch', () => {
    expect(held.facts.padMiss).toBeGreaterThan(5);
    expect(held.total).toBeLessThan(90);
    for (const o of [mark, ninety]) {
      const r = evaluate(o, held, 'show');
      expect(r.ok).toBe(false);
      expect(missLine(o, r, thumb)).toMatch(/ · hold the pad in the air and slide onto the amber dot, following it down$/);
      for (const ctx of [keys, classic]) {
        const line = missLine(o, r, ctx);
        expect(line).toContain(' · lean toward the pad (pitch or roll) above');
        expect(line).not.toMatch(/amber dot|try again/);
      }
    }
    // A crash, or a landing on the mark that scored under 90 for something else: nothing to aim, "try again".
    expect(missLine(ninety, ninety.check({ total: 60 }, { jumped: true, crashed: true, padMiss: 9 }), thumb)).toBe('Daily: 60.0, need 90 — try again');
    expect(missLine(ninety, ninety.check({ total: 84 }, { jumped: true, crossedRow: true, padMiss: 0.9 }), thumb)).toBe('Daily: 84.0, need 90 — try again');
    // 0482: inside the ring the mark is graded too (full marks within 1 m), so 2.0 m off names the aim.
    expect(missLine(ninety, ninety.check({ total: 88 }, { jumped: true, crossedRow: true, padMiss: 2 }), thumb)).toMatch(/ · hold the pad in the air and slide onto the amber dot/);
    // 0360: outside the 2 m bullseye the mark costs points (2.1–3.5 m was full marks before), so 3.0 m names the aim.
    expect(missLine(ninety, ninety.check({ total: 89 }, { jumped: true, crossedRow: true, padMiss: 3 }), thumb)).toMatch(/ · hold the pad in the air and slide onto the amber dot/);
    expect(missLine(ninety, ninety.check({ total: 89 }, { jumped: true, crossedRow: true, padMiss: 2.1 }), thumb)).toMatch(/amber dot/);
    // Off the mark but also scraped the row, or touched down hard: the aim isn't what cost it.
    expect(missLine(ninety, ninety.check({ total: 70 }, { jumped: true, crossedRow: true, contact: true, padMiss: 6 }), thumb)).toBe('Daily: 70.0, need 90 — try again');
    expect(missLine(ninety, ninety.check({ total: 72 }, { jumped: true, crossedRow: true, padMiss: 6, sink: 2.4 }), thumb)).toBe('Daily: 72.0, need 90 — try again');
    expect(missLine(mark, mark.check({}, {}), thumb)).toBe('Daily: no clean landing yet — try again');
  });

  // 0457: the sheet's NEXT RUN line for the same card and ctx already names the aim, so the missed Daily's line is its
  // number alone: one sentence once, not "slide onto the amber dot" twice one line apart.
  it('a missed aim Daily under a NEXT RUN that names the aim is its number alone; other fixes keep their hint', () => {
    const { items, flight } = coach(heldRun.inputLog, 'show', held, 0, coachWords(thumb));
    const p = pickPointer(items, thumb, { card: held, flight });
    expect(pointerAims(p)).toBe(true);
    const clauses = (s) => s.replace(/^Daily:\s*/, '').split(/\s*[·,:—]\s*/).map((c) => c.trim().toLowerCase()).filter((c) => c.length > 8);
    for (const o of [mark, ninety]) {
      const r = evaluate(o, held, 'show', thumb);
      const line = missLine(o, r, thumb, pointerAims(p));
      expect(line).toBe(`Daily: ${r.miss}`);
      for (const c of clauses(line)) expect(p.text.toLowerCase()).not.toContain(c);
      expect(`${line} ${p.text}`.match(/slide onto the amber dot/g)).toHaveLength(1);
      // Keys: the same miss is its number too, and NEXT RUN carries the lean.
      const kc = coach(heldRun.inputLog, 'show', held, 0, coachWords(keys));
      const kp = pickPointer(kc.items, keys, { card: held, flight: kc.flight });
      expect(kp.id).toBe('mark');
      // 0496: the lean names its key from the touchdown's side; a miss mostly to the side keeps the plain lean.
      const tk = kc.flight.touch;
      expect(kp.text).toMatch(Math.abs(tk.x) >= Math.abs(tk.along) ? /lean toward the pad/ : tk.along < 0 ? /nose up \(↓\) above 5 m/ : /nose down \(↑\) above 5 m/);
      expect(missLine(o, r, keys, pointerAims(kp))).toBe(`Daily: ${r.miss}`);
    }
    // The ticket's sheet: 87.3 on ninety-show, missed on the aim.
    const r87 = ninety.check({ total: 87.3 }, { jumped: true, crossedRow: true, padMiss: 6 });
    expect(missLine(ninety, r87, thumb, true)).toBe('Daily: 87.3, need 90');
    expect(missLine(ninety, r87, thumb)).toMatch(/ · hold the pad in the air and slide onto the amber dot/);   // no NEXT RUN: as before
    // A fix that isn't the aim keeps its hint byte for byte, whatever NEXT RUN says.
    const gas = byId('hang-show'), short = gas.check({}, { jumped: true, crossedRow: true, invertedS: 6 });
    expect(missLine(gas, short, thumb, true)).toBe('Daily: 6.0 s upside down, need 7 s · wait two seconds on the ledge before you tap');
    const sk = evaluate(skim, held, 'show', thumb);
    expect(sk.ok).toBe(false);
    expect(missLine(skim, sk, thumb, true)).toBe(missLine(skim, sk, thumb));
    // A "try again" miss has no hint to drop.
    expect(missLine(ninety, ninety.check({ total: 60 }, { jumped: true, crashed: true, padMiss: 9 }), thumb, true)).toBe('Daily: 60.0, need 90 — try again');
    // A NEXT RUN line that isn't the aim names nothing the Daily says: the hint stays.
    expect(pointerAims({ id: 'gas', text: 'Save gas: shorter boosts, one hard late brake' })).toBe(false);
    expect(pointerAims({ id: 'clean', text: 'Clean, 1.2 m from the mark. Next: try Pro and fly the landing yourself' })).toBe(false);
    expect(pointerAims({ id: 'clean', text: 'Clean. Next: hold in the air and slide onto the amber dot to land on the mark' })).toBe(true);
  });

  // 0200: the Wall's stick day asks for the slide too. 84+ was met by every careful thumb (150/150): the computer sets the
  // Wall down at 0.8 m/s wherever it lands, so a thumb that only held the pad scored 85. 94+ is the careful thumbs who
  // slid onto the dot and came in inside 3.3 m (67/150, scripts/daily-reach.mjs).
  it('the Wall held from the tap and never slid misses the stick day, and the miss names the slide; slid onto the dot, it meets it', () => {
    const stick = byId('stick-wall');
    const wallHeld = scoreRun(flyThumb({ course: 'wall' }).t);
    expect(wallHeld.facts.crashed).toBe(false);
    const r = evaluate(stick, wallHeld, 'wall');
    expect(r.ok, `${wallHeld.total} at ${wallHeld.facts.padMiss} m`).toBe(false);
    expect(missLine(stick, r, thumb)).toBe(`Daily: ${wallHeld.total.toFixed(1)}, need 94 · hold the pad in the air and slide onto the amber dot, following it down`);
    expect(missLine(stick, r, keys)).toContain(' · lean toward the pad (pitch or roll) above');
    const wallAimed = scoreRun(flyThumb({ course: 'wall', aim: true }).t);
    expect(evaluate(stick, wallAimed, 'wall').ok, `${wallAimed.total} at ${wallAimed.facts.padMiss} m`).toBe(true);
    // A crash or a hard touchdown on the mark: the aim isn't what cost it.
    expect(missLine(stick, stick.check({ total: 60 }, { jumped: true, crashed: true, padMiss: 9 }), thumb)).toBe('Daily: 60.0, need 94 — try again');
    expect(missLine(stick, stick.check({ total: 90 }, { jumped: true, padMiss: 1 }), thumb)).toBe('Daily: 90.0, need 94 — try again');
    expect(missLine(stick, stick.check({ total: 80 }, { jumped: true, padMiss: 5, sink: 2.4 }), thumb)).toBe('Daily: 80.0, need 94 — try again');
    expect(missLine(stick, stick.check({ total: 80 }, { jumped: true, padMiss: 5, tiltDeg: 20 }), thumb)).toBe('Daily: 80.0, need 94 — try again');
  }, 60000);

  // 0453: the sheet's verdict says "Stuck it" from 84 and "Perfect 10" from 92 inside the Wall's 4 m ring (src/sim/judge.js),
  // so a 94+ day can't call itself sticking: 83 of 150 careful thumbs were told "Stuck it" over a Daily line that said they
  // hadn't. The day keeps its 94 (45 %: the slide onto the dot) and names what it measures.
  it('the Wall\'s 94+ day never calls a flight the sheet says stuck, or perfect, unstuck (0453)', () => {
    const stick = byId('stick-wall');
    const VERDICT_WORDS = /\bstick|\bstuck|perfect/i;
    for (const [total, verdict, padMiss] of [[91.7, 'Stuck it', 3.1], [93.7, 'Perfect 10', 2.4], [88, 'Stuck it', 6]]) {
      const r = evaluate(stick, { course: 'wall', tier: 'assist', total, verdict, facts: { jumped: true, crashed: false, padMiss, sink: 0.8, tiltDeg: 2 } }, 'wall');
      expect(r.ok, `${verdict} ${total}`).toBe(false);
      for (const ctx of [thumb, keys]) {
        expect(goalOf(stick, ctx), `${verdict} ${total}`).not.toMatch(VERDICT_WORDS);
        expect(missLine(stick, r, ctx), `${verdict} ${total}`).not.toMatch(VERDICT_WORDS);
        expect(titleHint(stick, ctx, true)).not.toMatch(VERDICT_WORDS);
      }
    }
    // Every device has the mark (the amber dot is only the thumb's sight; keys and a pad walk a marker onto the rings).
    for (const ctx of [thumb, keys]) expect(goalOf(stick, ctx)).toBe('Land on the mark: score 94+');
  });

  // 0452: the Show's scratch day and the Wall's soft day were met by every careful thumb (a clean flight over the row is
  // undamaged; LAND sets the Wall down at 0.8–0.9 m/s wherever the thumb is). Their replacements ask for a choice: the Show's
  // let-go and slide (skim the roofs and land on the mark), the Wall's wait on the ledge (hang upside down 7 s).
  it('0452: held from the tap and never slid, one thumb misses the skim-and-mark day and the hang day, each miss naming the choice', () => {
    const sm = byId('skim-mark-show'), hang = byId('hang-wall');
    const r = evaluate(sm, held, 'show');
    expect(r.ok).toBe(false);
    expect(missLine(sm, r, thumb)).toMatch(/^Daily: cleared by 14\.\d ft · let go of the pad right after the tap, then press again as it falls and slide onto the amber dot$/);
    expect(dailyCoach(sm, r, thumb)).toBe('For the Daily: let go of the pad right after the tap, then press again as it falls');
    // The Wall, tapped as soon as it stops on the ledge (0.2 s) and held to the ground, never slid.
    const wall = scoreRun(flyThumb({ course: 'wall', wait: 48 }).t);
    expect(wall.facts.crashed).toBe(false);
    const h = evaluate(hang, wall, 'wall');
    expect(h.ok, `${wall.facts.invertedS} s`).toBe(false);
    expect(missLine(hang, h, thumb)).toBe(`Daily: ${wall.facts.invertedS.toFixed(1)} s upside down, need 7 s · wait two seconds on the ledge before you tap`);
    for (const line of [missLine(sm, r, thumb), missLine(hang, h, thumb)]) expect(line).not.toMatch(/try again/);
  }, 60000);

  it('0452: flown as the hints say, one thumb meets both: let go, press again and slide; wait two seconds on the ledge', () => {
    const sm = byId('skim-mark-show'), hang = byId('hang-wall');
    // Let go 0.2 s after the tap and pressed again 1.25 s after it, as it falls (sooner, at 0.65 s, it is carried high again).
    const s = scoreRun(flyThumb({ lift: 48, again: 300, aim: true }).t);
    expect(evaluate(sm, s, 'show').ok, `cleared by ${s.facts.clearance} m, ${s.facts.padMiss} m off`).toBe(true);
    // Let go and never slid (pressed again, held still): over the roofs low, but off the mark: the miss names the slide.
    const still = scoreRun(flyThumb({ lift: 48, again: 300 }).t);
    const r = evaluate(sm, still, 'show');
    expect(still.facts.clearance).toBeLessThan(2);
    expect(r.ok, `${still.facts.padMiss} m off`).toBe(false);
    expect(missLine(sm, r, thumb)).toMatch(/off the mark · hold the pad in the air and slide onto the amber dot/);
    expect(dailyCoach(sm, r, thumb)).toBe('');   // the aim's miss keeps the coach's own line (it teaches the slide)
    const w = scoreRun(flyThumb({ course: 'wall', wait: 480 }).t);
    expect(evaluate(hang, w, 'wall').ok, `${w.facts.invertedS} s`).toBe(true);
  }, 120000);

  it('0452: keys and classic touch get their own words; the title hints are one thumb\'s only', () => {
    const sm = byId('skim-mark-show'), hang = byId('hang-wall');
    const skimMiss = sm.check({}, { jumped: true, crossedRow: true, clearance: 4.5, padMiss: 1 });
    const aimMiss = sm.check({}, { jumped: true, crossedRow: true, clearance: 1.4, padMiss: 5.3 });
    const hangMiss = hang.check({}, { jumped: true, invertedS: 6.04 });
    expect(hangMiss).toEqual({ ok: false, miss: '6.0 s upside down, need 7 s', fix: true });
    expect(hang.check({}, { jumped: true, invertedS: 7 }).ok).toBe(true);
    expect(hang.check({}, { jumped: true, crashed: true, invertedS: 9 })).toEqual({ ok: false, miss: 'no clean landing yet' });
    expect(sm.check({}, { jumped: true, crossedRow: true, clearance: 1.9, padMiss: 2 }).ok).toBe(true);
    expect(sm.check({}, { jumped: true, crossedRow: true, clearance: 2, padMiss: 1 }).ok).toBe(false);
    expect(sm.check({}, { jumped: true, crossedRow: true, contact: true, clearance: 0, padMiss: 1 }).miss).toBe('clear the row and land clean first');
    expect(missLine(hang, hangMiss, keys)).toBe('Daily: 6.0 s upside down, need 7 s · stay longer on the ledge before RELEASE (Space)');
    expect(missLine(hang, hangMiss, classic)).toBe('Daily: 6.0 s upside down, need 7 s · stay longer on the ledge before RELEASE');
    expect(missLine(sm, skimMiss, keys)).toMatch(/^Daily: cleared by 14\.8 ft · one short BOOST \(F\) burst/);
    expect(missLine(sm, aimMiss, keys)).toContain('17.4 ft off the mark · lean toward the pad (pitch or roll) above');
    expect(missLine(sm, aimMiss, thumb)).toBe('Daily: 17.4 ft off the mark · hold the pad in the air and slide onto the amber dot, following it down');
    for (const o of [sm, hang]) { expect(titleHint(o, keys)).toBe(''); expect(titleHint(o, classic)).toBe(''); }
    expect(titleHint(sm, thumb)).toBe('Let go, then onto the dot');
    expect(titleHint(hang, thumb)).toBe('Wait 2 s on the ledge');
    expect(titleHint(hang, thumb, true)).toBe('Wait two seconds on the ledge before you tap');
    expect(sm.goal()).toBe('Skim the roofs under 6.6 ft, land within 6.6 ft of the mark');
    expect(hang.goal()).toBe('Hang upside down 7 s, then land clean');
  });

  it('flown as the aim hint says (held, following the amber dot down), one thumb meets ninety and lands nearer the mark', () => {
    const s = scoreRun(flyThumb({ aim: true }).t);
    expect(s.facts.crashed).toBe(false);
    expect(evaluate(ninety, s, 'show').ok, `${s.total} at ${s.facts.padMiss} m`).toBe(true);
    // The mark day's 3.5 m is the slide's precision (a reaction-late thumb lands 2.0–4.5 m: 0164, 0165), not its direction.
    expect(s.facts.padMiss).toBeLessThan(held.facts.padMiss - 1);
  }, 60000);
  afterEach(() => setUnits('us', { persist: false }));
});

describe('the streak (UTC days)', () => {
  const d0 = at('2026-10-30T10:00:00Z');
  it('starts at 1, counts once a day, carries over consecutive UTC days, restarts after a gap', () => {
    let s = readStreak(null);
    expect(streakNow(s, d0)).toEqual({ streak: 0, doneToday: false, best: 0 });
    s = complete(s, d0);
    expect(s).toEqual({ last: '2026-10-30', streak: 1, best: 1 });
    expect(complete(s, d0 + 3600_000)).toBe(s);                      // twice the same day: once
    s = complete(s, at('2026-10-31T00:00:01Z'));                    // just past UTC midnight
    expect(s.streak).toBe(2);
    s = complete(s, at('2026-11-01T23:59:59Z'));
    expect(s).toEqual({ last: '2026-11-01', streak: 3, best: 3 });
    expect(streakNow(s, at('2026-11-02T12:00:00Z'))).toEqual({ streak: 3, doneToday: false, best: 3 });   // alive: yesterday counts
    expect(streakNow(s, at('2026-11-03T00:00:00Z')).streak).toBe(0);                                      // lapsed
    s = complete(s, at('2026-11-03T08:00:00Z'));
    expect(s).toEqual({ last: '2026-11-03', streak: 1, best: 3 });
  });

  it('a local evening and the next local morning are the same UTC day for a player west of Greenwich', () => {
    // 2026-10-30 20:00 and 2026-10-31 07:00 in UTC−5 are 2026-10-31 01:00 and 12:00 UTC: one day, one count.
    const s = complete(readStreak(null), at('2026-10-30T20:00:00-05:00'));
    expect(complete(s, at('2026-10-31T07:00:00-05:00'))).toBe(s);
  });

  it('crosses month and year ends', () => {
    let s = complete(readStreak(null), at('2026-12-31T12:00:00Z'));
    s = complete(s, at('2027-01-01T12:00:00Z'));
    expect(s.streak).toBe(2);
    expect(keyToDay('2027-01-01') - keyToDay('2026-12-31')).toBe(1);
    expect(dayNumber(at('2027-01-01T00:00:00Z')) * DAY_MS).toBe(at('2027-01-01T00:00:00Z'));
  });

  it('reads anything stored defensively, and storage that throws never breaks it', () => {
    expect(readStreak('not json')).toEqual({ last: '', streak: 0, best: 0 });
    expect(readStreak('{"last":"yesterday","streak":4}')).toEqual({ last: '', streak: 0, best: 0 });
    expect(readStreak('{"last":"2026-10-30","streak":-3,"best":"x"}')).toEqual({ last: '2026-10-30', streak: 0, best: 0 });
    expect(readStreak('{"last":"2026-10-30","streak":4,"best":2}')).toEqual({ last: '2026-10-30', streak: 4, best: 4 });
    const bad = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
    expect(loadStreak(bad)).toEqual({ last: '', streak: 0, best: 0 });
    expect(() => saveStreak({ last: '2026-10-30', streak: 1, best: 1 }, bad)).not.toThrow();
    const mem = new Map(), store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
    saveStreak({ last: '2026-10-30', streak: 2, best: 5 }, store);
    expect(mem.has('coldgas_daily')).toBe(true);
    expect(loadStreak(store)).toEqual({ last: '2026-10-30', streak: 2, best: 5 });
  });
});

// 0198: on a phone the Lineup's Daily asks for the one thumb's choice (0191), not a thumb that only held the pad. Held from
// Go and never moved, the computer flies a clean 360 1.3 m off the mark: it met both old days. Now it meets neither; slid
// up on the run-up for two turns and brought onto the mark, it meets both. Each miss says what to do in the pad's words.
describe('the Lineup’s Daily on one thumb (0198)', () => {
  const thumb = { device: 'touch', scheme: 'thumb', tier: 'assist', course: 'lineup' };
  const keys = { device: 'key', scheme: 'classic', tier: 'assist', course: 'lineup' };
  const roll = byId('roll-lineup'), mark = byId('mark-lineup');
  // One thumb down a reaction after Go; `slides`: [z, dy px] — at each z the held thumb is moved to dy px up the glass.
  const fly = (slides = []) => {
    const run = createRun('lineup'), th = createOneThumb();
    let next = 0;
    while (run.phase !== 'done') {
      const inp = newInput();
      if (run.tick === 60) th.down();
      while (th.held && next < slides.length && run.car.pos.z > slides[next][0]) th.move(0, slides[next++][1]);
      th.sample(run, false, inp);
      stepRun(run, inp);
    }
    return scoreRun(run.t);
  };
  let held, called, aimed;
  beforeEach(() => setUnits('metric', { persist: false }));
  afterEach(() => setUnits('us', { persist: false }));
  beforeAll(() => {
    held = fly();
    called = fly([[-60, THUMB.aimPx]]);
    aimed = fly([[-60, THUMB.aimPx], [COURSES.lineup.lineupEnd + 1, 0]]);
  }, 60_000);

  it('held from Go and never moved: a clean 360 near the mark, and neither Lineup objective', () => {
    expect(held.facts.rotations).toBe(1);
    expect(held.facts.contact).toBe(false);
    expect(held.facts.padMiss).toBeLessThan(2);
    for (const o of [roll, mark]) {
      const r = evaluate(o, held, 'lineup');
      expect(r.ok, o.id).toBe(false);
      expect(r.miss, o.id).toBe(`rolled ${held.facts.rollDeg}°, need 720°`);
      expect(missLine(o, r, thumb), o.id).toBe(`Daily: rolled ${held.facts.rollDeg}°, need 720° · slide up on the run-up for two turns`);
      expect(dailyCoach(o, r, thumb), o.id).toBe('For the Daily: slide up on the run-up for two turns');
    }
  });

  it('slid up on the run-up: two turns meet the roll day; never aimed, the 720 is off the mark and the miss names the dot', () => {
    expect(called.facts.rotations).toBe(2);
    expect(evaluate(roll, called, 'lineup').ok).toBe(true);
    const r = evaluate(mark, called, 'lineup');
    expect(called.facts.padMiss).toBeGreaterThan(4);
    expect(r).toEqual({ ok: false, miss: `${called.facts.padMiss} m off the mark`, fix: true });
    expect(missLine(mark, r, thumb)).toBe(`Daily: ${called.facts.padMiss} m off the mark · hold the pad in the air and slide onto the amber dot, following it down`);
    expect(dailyCoach(mark, r, thumb)).toBe('');   // the coach's own aim line stays
    // The sheet's "hold the pad … amber dot" items stay on the Lineup (holding is the call and the aim); skim swaps them.
    expect(dailySwapsHold(mark)).toBe(false);
    expect(dailySwapsHold(roll)).toBe(false);
    expect(dailySwapsHold(byId('skim-show'))).toBe(true);
  });

  it('two turns slid onto the mark meet both', () => {
    expect(aimed.facts.rotations).toBe(2);
    expect(aimed.facts.padMiss).toBeLessThanOrEqual(4);
    for (const o of [roll, mark]) expect(evaluate(o, aimed, 'lineup'), o.id).toEqual({ ok: true, miss: '' });
  });

  it('the title says the call on one thumb; keys and two thumbs get their own day (0218)', () => {
    expect(titleHint(roll, thumb)).toBe('Slide up on the run-up');
    expect(titleHint(roll, thumb, true)).toBe('Slide up on the run-up for two turns');
    expect(titleHint(mark, thumb, true)).toBe('Slide up on the run-up, then onto the amber dot');
    expect(titleHint(roll, keys)).toBe('');
    // The same clean 360, flown on the keys, meets the keys' days: never "need 720°" with "try again" there.
    for (const o of [roll, mark]) expect(evaluate(o, held, 'lineup', keys), o.id).toEqual({ ok: true, miss: '' });
  });
});

// 0218: by hand (keys, a pad, two thumbs) no modelled player lands a 720, so a Lineup day asks those players for what a
// hand flies: one clean turn over the row, and one near the mark: 5 m on keys, 10 m on two thumbs (scripts/daily-reach.mjs).
describe('the Lineup’s Daily by hand (0218)', () => {
  const roll = byId('roll-lineup'), mark = byId('mark-lineup');
  const thumb = { device: 'touch', scheme: 'thumb', tier: 'assist', course: 'lineup' };
  const hands = [{ device: 'key', scheme: 'classic', tier: 'assist' }, { device: 'key', scheme: 'classic', tier: 'pro' },
    { device: 'pad', scheme: 'classic', tier: 'assist' }, { device: 'touch', scheme: 'classic', tier: 'assist' }, { device: 'touch', scheme: 'classic', tier: 'pro' }]
    .map((c) => ({ ...c, course: 'lineup' }));
  let ref;
  beforeAll(() => {
    const run = createRun('lineup'), ap = createAutopilot('lineup');
    while (run.phase !== 'done') stepRun(run, ap(run));
    ref = scoreRun(run.t);
  }, 60_000);
  const at = (facts) => ({ ...ref, facts: { ...ref.facts, ...facts } });

  it('the title shows the hand’s own words; one thumb and no ctx keep the two turns', () => {
    for (const c of hands) {
      expect(goalOf(roll, c)).toBe('Roll a full turn over the row and land clean');
      // Two thumbs land clean less often: their mark day is 10 m (scripts/daily-reach.mjs: 31 %; keys at 5 m, 33 %).
      expect(goalOf(mark, c)).toBe(`Roll a full turn and land within ${c.device === 'touch' ? '33' : '16'} ft of the mark`);
      expect(titleHint(roll, c)).toBe('');
    }
    for (const c of [thumb, undefined]) {
      expect(goalOf(roll, c)).toBe('Roll two turns over the row and land clean');
      expect(formOf(mark, c)).toBe(mark);
    }
    // Only the Lineup's days have a hand form.
    for (const o of OBJECTIVES.filter((x) => x.course !== 'lineup')) expect(formOf(o, hands[0])).toBe(o);
  });

  it('a clean 360 meets both; the mark day by hand at its edge', () => {
    expect(ref.facts.rotations).toBe(1);
    for (const c of hands) {
      expect(evaluate(roll, ref, 'lineup', c)).toEqual({ ok: true, miss: '' });
      expect(evaluate(roll, at({ rotations: 2, rollDeg: 731 }), 'lineup', c).ok).toBe(true);   // a 720 is more than a full turn
      const [edge, past] = c.device === 'touch' ? [10, '33.1'] : [5, '16.7'];
      expect(evaluate(mark, at({ padMiss: edge }), 'lineup', c).ok).toBe(true);
      expect(evaluate(mark, at({ padMiss: edge + 0.1 }), 'lineup', c)).toEqual({ ok: false, miss: `${past} ft off the mark`, fix: true });
      expect(evaluate(roll, at({ contact: true }), 'lineup', c).miss).toBe('no clean landing yet');
      expect(evaluate(roll, at({ flipped: true }), 'lineup', c).miss).toBe('no clean landing yet');
      expect(evaluate(roll, at({ rotations: 0, rollDeg: 40 }), 'lineup', c)).toEqual({ ok: false, miss: 'rolled 40°, need 360°' });
    }
    // On one thumb the same 360 is still a turn short.
    expect(evaluate(roll, ref, 'lineup', thumb).turns).toBe(true);
  });

  it('the miss line names a change a hand can make, never "need 720°" with "try again"', () => {
    const keys = hands[0], off = at({ padMiss: 11.2 });
    const line = missLine(mark, evaluate(mark, off, 'lineup', keys), keys);
    expect(line).toBe(`Daily: 36.7 ft off the mark · ${coachWords(keys).aim}`);
    for (const c of hands) for (const o of [roll, mark]) for (const card of [ref, off, at({ contact: true }), at({ rotations: 0, rollDeg: 40 })]) {
      const r = evaluate(o, card, 'lineup', c);
      if (r.ok) continue;
      expect(missLine(o, r, c)).not.toMatch(/720/);
      expect(dailyCoach(o, r, c)).toBe('');
    }
  });
});
