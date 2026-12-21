import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { createRun, stepRun, simulate } from '../../src/sim/run.js';
import { createAutopilot } from '../../src/sim/autopilot.js';
import { scoreRun } from '../../src/sim/judge.js';
import { decodeChallenge, vsFromHash, coarsen, VS_TARGET_CHARS } from '../../src/challenge.js';
import { createComeback } from '../../src/comeback.js';

// The link a Share carries (src/comeback.js prepare): lossless when it fits; a log too dense for ~2,000
// characters is sent coarsened only when the coarser run flies the same verdict within a point, with
// the score it really scores; else the long lossless link.
let ref, grid;   // the reference flight; the same flight on a 5-hundredths grid (its own run, flown)
beforeAll(() => {
  const run = createRun('show'), ap = createAutopilot('show');
  while (run.phase !== 'done') stepRun(run, ap(run));
  ref = { log: run.inputLog, card: scoreRun(run.t) };
  const log = coarsen(ref.log, 5);
  grid = { log, card: scoreRun(simulate(log, 'show').t) };
}, 60_000);

const BASE = 'https://mutaafaziz.com/coldgas/';
const linkOf = async (run, card) => {
  const cb = createComeback({ mount: null, resultMount: null, base: BASE, selectCourse() {}, getTier: () => 'assist', setTier() {}, jump() {}, ready: async () => {}, toast() {}, share() {} });
  cb.results(run, card);
  return cb.linkFor(card);
};
// A run on the 5-hundredths grid with a jitter laid over its first 3,000 ticks (a thumb that never sits
// still): ±2 hundredths on the pedals, the stick and LAND, every tick. Coarsened to 5 hundredths it is the grid run again.
let seed = 9;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
function jittered(amp) {
  const at = new Map(grid.log.map((e) => [e[0], e]));
  const out = [];
  let cur = grid.log[0].slice(1);
  for (let t = 0; t <= grid.log.at(-1)[0]; t++) {
    if (at.has(t)) cur = at.get(t).slice(1);
    const e = [t, ...cur];
    if (t < 3000) for (const c of [0, 1, 2, 3, 4, 5, 9]) e[1 + c] = Math.max(-100, Math.min(100, cur[c] + Math.round((rnd() - 0.5) * 2 * amp))) || 0;   // pedals, steer, pitch, roll, yaw, level (never -0: a log is Int16)
    out.push(e);
  }
  return out.filter((e, i) => i === 0 || e.some((v, k) => k > 0 && v !== out[i - 1][k]));
}

describe('the share link', () => {
  it('carries a whole Show run losslessly, well under the target', async () => {
    const link = await linkOf({ inputLog: ref.log, course: 'show' }, ref.card);
    expect(link.length).toBeLessThan(VS_TARGET_CHARS);
    const d = await decodeChallenge(vsFromHash(link.slice(link.indexOf('#'))));
    expect(d.log).toEqual(ref.log);
    expect(d.score).toBe(ref.card.total);
  });

  it('a log too dense to fit is coarsened, re-flown and sent with the score it really scores', async () => {
    const dense = jittered(2);
    const link = await linkOf({ inputLog: dense, course: 'show' }, grid.card);
    expect(link.length).toBeLessThan(2000);
    const d = await decodeChallenge(vsFromHash(link.slice(link.indexOf('#'))));
    expect(d.log).toEqual(grid.log);         // coarsened to 5, the jitter is gone: the grid run again
    expect(d.score).toBe(grid.card.total);   // the score it really scores, re-flown
  }, 60_000);

  it('if no coarser log flies the same verdict, the long lossless link (browsers take it), never a wrong score', async () => {
    const dense = jittered(2);
    const link = await linkOf({ inputLog: dense, course: 'show' }, { ...grid.card, verdict: 'Something else' });
    const d = await decodeChallenge(vsFromHash(link.slice(link.indexOf('#'))));
    expect(link.length).toBeGreaterThan(2000);
    expect(d.log).toEqual(dense);
  }, 120_000);

  it('no run (the reference jump, a drill): the plain address', async () => {
    const cb = createComeback({ mount: null, resultMount: null, base: BASE, selectCourse() {}, getTier: () => 'assist', setTier() {}, jump() {}, ready: async () => {}, toast() {}, share() {} });
    cb.results({ inputLog: ref.log, course: 'show' }, ref.card, { autopilot: true });
    expect(await cb.linkFor(ref.card)).toBe(BASE);
  });
});

// 0136: the players' funnel tells a Daily met from a Daily missed (daily-run, kept one release, meant a miss).
describe('the daily in the funnel', () => {
  const MARK_DAY = 20770 * 86_400_000 + 3_600_000;   // a UTC day whose objective is mark-show (asserted below)
  const cbAt = (ms) => createComeback({ mount: null, resultMount: null, base: BASE, selectCourse() {}, getTier: () => 'assist', setTier() {}, jump() {}, ready: async () => {}, toast() {}, share() {}, now: () => ms });
  const counted = async (card, course = 'show') => {
    const { obs } = await import('../../src/obs/index.js');
    obs.sendEnabled = false;
    obs.flush('test', { force: true });
    cbAt(MARK_DAY).results({ inputLog: ref.log, course }, card);
    const p = { ...obs.payload().play };
    obs.flush('test', { force: true });
    return p;
  };
  it('the day is a mark-show day', async () => {
    const { objectiveFor } = await import('../../src/daily.js');
    expect(objectiveFor(MARK_DAY).id).toBe('mark-show');
  });
  it('a met Daily counts daily-done, and no miss', async () => {
    expect(ref.card.facts.padMiss).toBeLessThanOrEqual(3);   // the reference lands on the mark
    expect(await counted(ref.card)).toEqual({ 'daily-done': 1, 'daily-done-mark-show': 1 });
  });
  it('a missed Daily counts daily-miss, and still daily-run for one release', async () => {
    const card = { ...ref.card, facts: { ...ref.card.facts, padMiss: 6 } };
    expect(await counted(card)).toEqual({ 'daily-miss': 1, 'daily-run': 1, 'daily-miss-mark-show': 1 });
  });
  it('a run on another course is not a Daily run', async () => {
    expect(await counted(ref.card, 'wall')).toEqual({});
  });
  // 0294: a wreck is not a missed Daily. It counts daily-wreck once, and neither done nor miss (nor the old daily-run).
  const wrecked = (c = ref.card) => ({ ...c, verdict: 'Wrecked', total: 24.7, facts: { ...c.facts, crashed: true } });
  it('a wreck on the Daily’s course counts daily-wreck once, and no done, miss or run', async () => {
    expect(await counted(wrecked())).toEqual({ 'daily-wreck': 1 });
  });
  it('a wreck on another course counts nothing Daily', async () => {
    expect(await counted(wrecked(), 'wall')).toEqual({});
  });
  it('daily-wreck is a funnel event', async () => {
    const { PLAY_EVENTS } = await import('../../src/obs/signature.js');
    expect(PLAY_EVENTS).toContain('daily-wreck');
  });
});

// 0384: done and miss also say which Daily it was (daily-done-<id> / daily-miss-<id>), so a miss rate can be read per goal.
// The ids come from src/daily.js's OBJECTIVES; a Daily that isn't a counted event fails here.
describe('the funnel names which Daily was met or missed', () => {
  const daysOf = async () => {
    const { OBJECTIVES, objectiveFor, DAY_MS } = await import('../../src/daily.js');
    const out = new Map();
    for (let d = 20500; out.size < OBJECTIVES.length && d < 22000; d++) {
      const o = objectiveFor(d * DAY_MS + 3_600_000);
      if (!out.has(o.id)) out.set(o.id, { obj: o, ms: d * DAY_MS + 3_600_000 });
    }
    expect(out.size).toBe(OBJECTIVES.length);   // every Daily is reached, so none is skipped silently
    return [...out.values()];
  };
  const countedAt = async (ms, course, card) => {
    const { obs } = await import('../../src/obs/index.js');
    obs.sendEnabled = false;
    obs.flush('test', { force: true });
    createComeback({ mount: null, resultMount: null, base: BASE, selectCourse() {}, getTier: () => 'assist', setTier() {}, jump() {}, ready: async () => {}, toast() {}, share() {}, now: () => ms })
      .results({ inputLog: ref.log, course }, card);
    const p = { ...obs.payload().play };
    obs.flush('test', { force: true });
    return p;
  };
  it('every Daily id is a counted event, both ways, and nothing else is', async () => {
    const { OBJECTIVES } = await import('../../src/daily.js');
    const { PLAY_EVENTS, DAILY_EVENTS } = await import('../../src/obs/signature.js');
    // 0477: and the starter, a device's first Daily (src/daily.js STARTER), which isn't one of the day's OBJECTIVES.
    const want = [...OBJECTIVES, { id: 'starter' }].flatMap((o) => [`daily-done-${o.id}`, `daily-miss-${o.id}`]);
    expect([...DAILY_EVENTS].sort()).toEqual([...want].sort());
    for (const n of want) expect(PLAY_EVENTS, n).toContain(n);
  });
  it('a landed card on each Daily plays exactly one of done-<id> / miss-<id>, beside done / miss', async () => {
    const { evaluate } = await import('../../src/daily.js');
    const missed = { ...ref.card, total: 40, facts: { ...ref.card.facts, padMiss: 9, contact: true } };
    let met = 0, miss = 0;
    for (const { obj, ms } of await daysOf()) {
      for (const card of [ref.card, missed]) {
        const ok = evaluate(obj, card, obj.course).ok;
        const want = ok ? { 'daily-done': 1, [`daily-done-${obj.id}`]: 1 } : { 'daily-miss': 1, 'daily-run': 1, [`daily-miss-${obj.id}`]: 1 };
        expect(await countedAt(ms, obj.course, card), obj.id).toEqual(want);
        ok ? met++ : miss++;
      }
    }
    expect(met).toBeGreaterThan(0);
    expect(miss).toBeGreaterThan(0);
  });
  it('a wreck on each Daily counts daily-wreck only, no done-<id> or miss-<id>', async () => {
    const card = { ...ref.card, verdict: 'Wrecked', total: 24.7, facts: { ...ref.card.facts, crashed: true, jumped: true } };
    for (const { obj, ms } of await daysOf()) expect(await countedAt(ms, obj.course, card), obj.id).toEqual({ 'daily-wreck': 1 });
  });
});

// 0294: on every objective's day, a wreck on its course draws no Daily line, and the streak is untouched; a landed miss and a
// met day are as before.
describe('a wreck is not a missed Daily', () => {
  const stub = () => ({ innerHTML: '', replaceChildren() { this.innerHTML = ''; }, querySelector: () => null });
  const days = async () => {
    const { OBJECTIVES, objectiveFor, DAY_MS } = await import('../../src/daily.js');
    const out = new Map();
    for (let d = 20500; out.size < OBJECTIVES.length && d < 22000; d++) {
      const o = objectiveFor(d * DAY_MS + 3_600_000);
      if (!out.has(o.id)) out.set(o.id, { obj: o, ms: d * DAY_MS + 3_600_000 });
    }
    return [...out.values()];
  };
  const sheet = (ms, course, card) => {
    const resultMount = stub(), store = new Map();
    const ls = globalThis.localStorage;
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
    try {
      const cb = createComeback({ mount: null, resultMount, base: BASE, selectCourse() {}, getTier: () => 'assist', setTier() {}, jump() {}, ready: async () => {}, toast() {}, share() {}, now: () => ms });
      cb.results({ inputLog: ref.log, course }, card);
    } finally { globalThis.localStorage = ls; }
    return { line: resultMount.innerHTML, streak: store.get('coldgas_daily') ?? null };
  };
  it('every objective is covered', async () => {
    const { OBJECTIVES } = await import('../../src/daily.js');
    expect((await days()).length).toBe(OBJECTIVES.length);
  });
  it('a wrecked card on each objective’s course: no data-daily-line, no streak written', async () => {
    for (const { obj, ms } of await days()) {
      const card = { ...ref.card, verdict: 'Wrecked', total: 24.7, facts: { ...ref.card.facts, crashed: true, jumped: true } };
      const s = sheet(ms, obj.course, card);
      expect(s.line, obj.id).not.toContain('data-daily-line');
      expect(s.streak, obj.id).toBe(null);
    }
  });
  it('a landed miss still shows its "try again" line; a met day writes the streak', async () => {
    const all = await days();
    const mark = all.find((d) => d.obj.id === 'mark-show');
    const miss = sheet(mark.ms, 'show', { ...ref.card, facts: { ...ref.card.facts, padMiss: 6 } });
    expect(miss.line).toContain('data-daily-line');
    expect(miss.line).toMatch(/Daily: .*off the mark/);
    expect(miss.streak).toBe(null);
    const met = sheet(mark.ms, 'show', ref.card);
    expect(met.line).toContain('Daily ✓ complete · streak 1');
    expect(met.streak).not.toBe(null);
  });
  // 0457: NEXT RUN arrives a beat after the sheet. Under one that names the aim, a missed aim Daily's line is its number
  // alone; otherwise its hint stays. A met Daily, or a sheet drawn since, is never redrawn.
  it('nextRun redraws a missed aim Daily as its number, and nothing else', async () => {
    const mark = (await days()).find((d) => d.obj.id === 'mark-show');
    const el = { textContent: 'drawn' };
    const resultMount = { innerHTML: '', replaceChildren() { this.innerHTML = ''; }, querySelector: (q) => (q === '[data-daily-line]' ? el : null) };
    const store = new Map(), ls = globalThis.localStorage;
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
    try {
      const cb = createComeback({ mount: null, resultMount, base: BASE, selectCourse() {}, getTier: () => 'assist', setTier() {}, jump() {}, ready: async () => {}, toast() {}, share() {}, now: () => mark.ms });
      cb.results({ inputLog: ref.log, course: 'show' }, { ...ref.card, facts: { ...ref.card.facts, padMiss: 6 } });
      cb.nextRun(true);
      expect(el.textContent).toMatch(/^Daily: [\d.]+ (ft|m) off the mark$/);
      cb.nextRun(false);
      expect(el.textContent).toMatch(/^Daily: [\d.]+ (ft|m) off the mark · \S/);
      cb.results({ inputLog: ref.log, course: 'show' }, ref.card);   // met: no miss to redraw
      el.textContent = 'met';
      cb.nextRun(true);
      expect(el.textContent).toBe('met');
      cb.results({ inputLog: ref.log, course: 'show' }, ref.card, { drill: true });
      cb.nextRun(true);
      expect(el.textContent).toBe('met');
    } finally { globalThis.localStorage = ls; }
  });
  it('the new names are funnel events; an unknown one is still dropped', async () => {
    const { PLAY_EVENTS } = await import('../../src/obs/signature.js');
    expect(PLAY_EVENTS).toEqual(expect.arrayContaining(['daily-start', 'daily-miss', 'daily-done', 'daily-run']));
    const { obs } = await import('../../src/obs/index.js');
    obs.sendEnabled = false;
    obs.flush('test', { force: true });
    obs.play('daily-start'); obs.play('daily-started');
    expect(obs.payload().play).toEqual({ 'daily-start': 1 });
    obs.flush('test', { force: true });
  });
});

// 0139: the results' Daily line on a choice day says what to change, in the words of the device the run was flown on.
// 2026-11-15 was the gas day; 0454 made that slot the Show's hang.
describe('the Show hang day’s miss line', () => {
  const GAS_DAY = Date.parse('2026-11-15T12:00:00Z');
  const stub = () => ({ innerHTML: '', replaceChildren() { this.innerHTML = ''; }, querySelector: () => null });
  const lineOf = (card, ctx) => {
    const resultMount = stub(), asked = [];
    const cb = createComeback({ mount: null, resultMount, base: BASE, selectCourse() {}, getTier: () => 'assist', setTier() {}, jump() {}, ready: async () => {}, toast() {}, share() {}, now: () => GAS_DAY,
      how: (course, tier) => { asked.push([course, tier]); return { ...ctx, tier, course }; } });
    cb.results({ inputLog: ref.log, course: 'show' }, card);
    return { line: resultMount.innerHTML.replace(/<[^>]+>/g, ''), asked };
  };
  const short = () => ({ ...ref.card, facts: { ...ref.card.facts, invertedS: 6 } });
  const long = () => ({ ...ref.card, facts: { ...ref.card.facts, invertedS: 7.8 } });
  it('the day is a hang-show day', async () => {
    const { objectiveFor } = await import('../../src/daily.js');
    expect(objectiveFor(GAS_DAY).id).toBe('hang-show');
  });
  it('flown on one thumb, a miss names the wait on the ledge; on keys it names no pad', () => {
    const t = lineOf(short(), { device: 'touch', scheme: 'thumb' });
    expect(t.line).toBe('Daily: 6.0 s upside down, need 7 s · wait two seconds on the ledge before you tap');
    expect(t.asked).toEqual([['show', ref.card.tier]]);   // asked for the run's course and tier
    const k = lineOf(short(), { device: 'key', scheme: 'classic' });
    expect(k.line).not.toMatch(/pad/);
    expect(k.line).toContain('RELEASE (Space)');
  });
  it('a met hang Daily reads as met', () => {
    // the Daily's own line, then (0137) tomorrow's in its own
    expect(lineOf(long(), { device: 'touch', scheme: 'thumb' }).line).toMatch(/^Daily ✓ complete · streak \d+Tomorrow · The \w+: /);
  });
});

// 0139: the title card's hint. A device, scheme or tier change redraws the card only when the hint changes (a redraw replaces
// the buttons, and the switch is noted on the very press that is pressing one); Play today's hands the hint to the countdown.
describe('the Show hang day’s title hint', () => {
  const GAS_DAY = Date.parse('2026-11-15T12:00:00Z');
  const mountStub = () => {
    const handlers = {};
    let html = '';
    const m = { writes: 0, handlers, closest: () => null,
      get innerHTML() { return html; }, set innerHTML(v) { html = v; m.writes++; },
      querySelector: (sel) => ({ addEventListener: (k, fn) => { handlers[sel] = fn; }, setAttribute() {}, focus() {} }) };
    return m;
  };
  // A title mount wires a resize listener, the fonts and a day-change timer: stand-ins for the browser's.
  beforeAll(() => { vi.useFakeTimers(); globalThis.addEventListener ??= () => {}; globalThis.document ??= {}; });
  afterAll(() => { vi.useRealTimers(); });
  it('shows on one thumb only, redraws only when it changes, and goes to the countdown on Play today’s', () => {
    let ctx = { device: 'key', scheme: 'classic' };
    const tips = [], mount = mountStub();
    const cb = createComeback({ mount, resultMount: null, base: BASE, selectCourse() {}, getTier: () => 'assist', setTier() {}, jump() {}, ready: async () => {}, toast() {}, share() {}, now: () => GAS_DAY,
      how: (course, tier) => ({ ...ctx, course, tier }), tip: (t) => tips.push(t) });
    expect(mount.innerHTML).not.toContain('data-daily-hint');
    const w = mount.writes;
    cb.refresh();
    expect(mount.writes).toBe(w);   // same words: the card (and the button under a finger) is left alone
    ctx = { device: 'touch', scheme: 'thumb' };
    cb.refresh();
    expect(mount.writes).toBe(w + 1);
    expect(mount.innerHTML).toContain('>Wait 2 s on the ledge<');
    expect(mount.innerHTML).toContain('class="vh">Start a streak today<');   // the streak's words, for a screen reader
    cb.refresh();
    expect(mount.writes).toBe(w + 1);
    mount.handlers['[data-daily-play]']();
    expect(tips).toEqual(['Wait two seconds on the ledge before you tap']);
  });
});

// 0137: once today's Daily is met, the sheet names tomorrow's (UTC), once, in one muted line: no countdown, no streak talk.
describe('tomorrow’s Daily on the sheet', () => {
  let lineup;   // the Lineup reference's card: a clean 360 near the mark, which meets a Lineup mark day by hand (daily-hand.spec.js)
  beforeAll(() => {
    const run = createRun('lineup'), ap = createAutopilot('lineup');
    while (run.phase !== 'done') stepRun(run, ap(run));
    lineup = scoreRun(run.t);
  }, 60_000);
  const MARK_DAY = Date.parse('2026-11-27T12:00:00Z');   // mark-show, and tomorrow (11-28) is mark-lineup
  const stub = () => ({ innerHTML: '', replaceChildren() { this.innerHTML = ''; }, querySelector: () => null });
  // One device's localStorage for a sequence of sheets (the streak carries from one to the next).
  const device = () => {
    const store = new Map();
    return (ms, course, card, how) => {
      const resultMount = stub(), ls = globalThis.localStorage;
      globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
      try {
        const cb = createComeback({ mount: null, resultMount, base: BASE, selectCourse() {}, getTier: () => 'assist', setTier() {}, jump() {}, ready: async () => {}, toast() {}, share() {}, now: () => ms,
          ...(how ? { how: (c, tier) => ({ ...how, tier, course: c }) } : {}) });
        cb.results({ inputLog: ref.log, course }, card);
      } finally { globalThis.localStorage = ls; }
      const html = resultMount.innerHTML;
      const next = html.match(/<p[^>]*data-daily-next[^>]*>([^<]*)<\/p>/);
      const daily = html.match(/<p[^>]*data-daily-line[^>]*>([^<]*)<\/p>/);
      return { html, next: next ? next[1] : null, daily: daily ? daily[1] : null };
    };
  };
  it('the day is a mark-show day, tomorrow a Lineup day', async () => {
    const { objectiveFor } = await import('../../src/daily.js');
    expect(objectiveFor(MARK_DAY).id).toBe('mark-show');
    expect(objectiveFor(MARK_DAY + 86_400_000).id).toBe('mark-lineup');
  });
  it('a met Daily: "Daily ✓ complete" as before, then tomorrow’s course and goal, in the player’s units', async () => {
    const { objectiveFor, goalOf, courseName, DAY_MS } = await import('../../src/daily.js');
    const tomorrow = objectiveFor(MARK_DAY + DAY_MS);
    const s = device()(MARK_DAY, 'show', ref.card);
    expect(s.daily).toBe('Daily ✓ complete · streak 1');
    const goal = goalOf(tomorrow);
    expect(s.next).toBe(`Tomorrow · ${courseName(tomorrow.course)}: ${goal[0].toLowerCase()}${goal.slice(1)}`);
    // the line comes after the Daily's own, and says nothing about losing a streak, nor how long is left
    expect(s.html.indexOf('data-daily-next')).toBeGreaterThan(s.html.indexOf('data-daily-line'));
    expect(s.next).not.toMatch(/streak|lose|lost|miss|hours?\b|minutes?\b|\d+\s*h\b|don’t|before/i);
  });
  it('tomorrow is the next UTC day, also from a minute before midnight', async () => {
    const { objectiveFor, courseName, DAY_MS } = await import('../../src/daily.js');
    // 2026-12-05 is a mark-show day, 12-06 a skim-show day
    for (const ms of [Date.parse('2026-12-05T00:00:30Z'), Date.parse('2026-12-05T23:59:00Z')]) {
      const today = objectiveFor(ms), tomorrow = objectiveFor(ms + DAY_MS);
      expect([today.id, tomorrow.id]).toEqual(['mark-show', 'skim-show']);
      const s = device()(ms, 'show', ref.card);
      expect(s.daily).toBe('Daily ✓ complete · streak 1');
      expect(s.next).toBe(`Tomorrow · ${courseName(tomorrow.course)}: clear the roofs by under 4.9 ft and land clean`);
    }
  });
  it('the goal is in the form tomorrow will be flown on this device (a Lineup day by hand)', async () => {
    const { objectiveFor, goalOf, DAY_MS } = await import('../../src/daily.js');
    // a day whose tomorrow is a Lineup day with a hand form
    const ms = MARK_DAY;
    const tomorrow = objectiveFor(ms + DAY_MS);
    expect(tomorrow.hand).toBeTruthy();
    const keys = { device: 'key', scheme: 'classic' }, thumb = { device: 'touch', scheme: 'thumb' };
    const k = device()(ms, 'show', ref.card, keys), t = device()(ms, 'show', ref.card, thumb);
    expect(k.next.toLowerCase()).toContain(goalOf(tomorrow, { ...keys, tier: 'assist', course: 'lineup' }).toLowerCase());
    expect(t.next.toLowerCase()).toContain(goalOf(tomorrow, { ...thumb, tier: 'assist', course: 'lineup' }).toLowerCase());
    expect(k.next).not.toBe(t.next);
  });
  it('not after a miss, a wreck or a run on another course', () => {
    const miss = device()(MARK_DAY, 'show', { ...ref.card, facts: { ...ref.card.facts, padMiss: 6 } });
    expect(miss.daily).toMatch(/^Daily: /);
    expect(miss.next).toBe(null);
    const wreck = device()(MARK_DAY, 'show', { ...ref.card, verdict: 'Wrecked', total: 24.7, facts: { ...ref.card.facts, crashed: true, jumped: true } });
    expect(wreck.html).not.toContain('data-daily-next');
    const other = device()(MARK_DAY, 'wall', ref.card);
    expect(other.html).not.toContain('data-daily-next');
  });
  it('once: a second met run the same day says "complete" again but not tomorrow again; the next day it is back', async () => {
    const { DAY_MS } = await import('../../src/daily.js');
    const sheet = device();
    expect(sheet(MARK_DAY, 'show', ref.card).next).not.toBe(null);
    const again = sheet(MARK_DAY + 60_000, 'show', ref.card);
    expect(again.daily).toBe('Daily ✓ complete · streak 1');
    expect(again.next).toBe(null);
    // 2026-11-28 (mark-lineup) met by hand the next day: its own tomorrow, once again
    const next = sheet(MARK_DAY + DAY_MS, 'lineup', lineup, { device: 'key', scheme: 'classic' });
    expect(next.daily).toBe('Daily ✓ complete · streak 2');
    expect(next.next).toMatch(/^Tomorrow · The /);
  });
});

// 0459: a first visit's title folds the Daily to its header, so the first sheet doesn't grade a goal the player never saw:
// a miss names today's goal as an invitation (no "need N", no hint NEXT RUN repeats); a met day names the goal it met.
// From the second run the lines are as before. The funnel counts done / miss either way.
describe('a first visit’s Daily line', () => {
  const NINETY = Date.parse('2026-12-09T12:00:00Z');
  const sheet = (card, first) => {
    const el = { textContent: 'drawn' };
    const resultMount = { innerHTML: '', replaceChildren() { this.innerHTML = ''; }, querySelector: (q) => (q === '[data-daily-line]' ? el : null) };
    const store = new Map(), ls = globalThis.localStorage;
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
    try {
      const cb = createComeback({ mount: null, resultMount, base: BASE, selectCourse() {}, getTier: () => 'assist', setTier() {}, jump() {}, ready: async () => {}, toast() {}, share() {}, now: () => NINETY,
        how: (course, tier) => ({ device: 'touch', scheme: 'thumb', tier, course }) });
      cb.results({ inputLog: ref.log, course: 'show' }, card, first === undefined ? {} : { first });
      const drawn = resultMount.innerHTML;
      el.textContent = drawn.replace(/<[^>]+>/g, '');
      cb.nextRun(true);   // NEXT RUN names the aim a beat later
      return { line: drawn.replace(/<[^>]+>/g, ''), after: el.textContent, streak: store.get('coldgas_daily') ?? null };
    } finally { globalThis.localStorage = ls; }
  };
  const missed = () => ({ ...ref.card, total: 87.3, facts: { ...ref.card.facts, padMiss: 6 } });
  const met = () => ({ ...ref.card, total: 95.1 });
  it('the day is a ninety-show day', async () => {
    const { objectiveFor } = await import('../../src/daily.js');
    expect(objectiveFor(NINETY).id).toBe('ninety-show');
  });
  it('a first visit’s landed miss names today’s goal, with no number to reach and no coaching', () => {
    const s = sheet(missed(), true);
    expect(s.line).toBe('Today’s Daily on The Show: score 90 or more');
    expect(s.line).not.toMatch(/need|amber|slide|try again/);
    expect(s.after).toBe(s.line);   // NEXT RUN doesn't turn it back into a grade
    expect(s.streak).toBe(null);
  });
  it('a first visit’s met Daily names the goal it met, and starts the streak', () => {
    const s = sheet(met(), true);
    expect(s.line).toMatch(/^Daily ✓ score 90 or more · streak 1/);
    expect(s.streak).not.toBe(null);
  });
  it('from the second run the lines are unchanged', () => {
    for (const first of [false, undefined]) {
      const m = sheet(missed(), first);
      expect(m.line).toBe('Daily: 87.3, need 90 · hold the pad in the air and slide onto the amber dot, following it down');
      expect(m.after).toBe('Daily: 87.3, need 90');
      expect(sheet(met(), first).line).toMatch(/^Daily ✓ complete · streak 1/);
    }
  });
  it('the funnel still counts the miss and the done on a first visit', async () => {
    const { obs } = await import('../../src/obs/index.js');
    obs.sendEnabled = false;
    obs.flush('test', { force: true });
    sheet(missed(), true);
    expect(obs.payload().play).toEqual({ 'daily-miss': 1, 'daily-run': 1, 'daily-miss-ninety-show': 1 });
    obs.flush('test', { force: true });
    sheet(met(), true);
    expect(obs.payload().play).toEqual({ 'daily-done': 1, 'daily-done-ninety-show': 1 });
    obs.flush('test', { force: true });
  });
});

// 0465: on a challenge link the title's Jump on the challenge's course is the race Take starts (the challenger's ghost, the
// sender's tier, challenge_play once); on another course, or after Not now, it is a plain Jump.
describe('the title’s Jump on a challenge', () => {
  it('races on the challenge’s course, plain elsewhere', async () => {
    const link = await linkOf({ inputLog: ref.log, course: 'show' }, ref.card);
    let course = 'show', tier = 'assist';
    const plays = [], metrics = [];
    const cb = createComeback({ mount: null, resultMount: null, base: BASE, selectCourse: (c) => { course = c; }, getTier: () => tier,
      setTier: (t) => { tier = t; }, jump() {}, play: () => plays.push(course), ready: async () => {}, toast() {}, share() {},
      metric: (n, p) => metrics.push([n, p]), course: () => course });
    expect(cb.race('show')).toBe(false);   // no challenge: a plain Jump
    expect(cb.boot(link.slice(link.indexOf('#')), () => {})).toBe(true);
    await vi.waitFor(() => expect(cb.state?.state).toBe('ready'), { timeout: 60_000, interval: 50 });
    expect(cb.race('wall')).toBe(false);   // another course picked: a plain Jump there
    expect(plays).toEqual([]);
    expect(cb.race('show')).toBe(true);
    expect(plays).toEqual(['show']);
    expect(cb.active).toBe(true);
    expect(cb.ghost('show')).toBeTruthy();
    expect(metrics.filter(([n]) => n === 'challenge_play')).toEqual([['challenge_play', { course: 'show', stale: 0 }]]);
    expect(cb.race('wall')).toBe(false);   // the race stays on its course
    expect(plays).toEqual(['show']);
  }, 120_000);
});

// 0467: on the Pro day, a Wall landed on Assist: the line names the goal (no "try again") and one quiet button sets the tier and
// flies the Daily's course; a Pro run under the bar keeps its "try again" and gets no button.
describe('the Pro day missed on Assist', () => {
  const PRO_DAY = Date.parse('2026-12-12T15:00:00Z');
  const sheet = (card, { tier = 'assist', daily = true } = {}) => {
    let html = '';
    const handlers = {}, calls = [];
    const btn = { disabled: false, addEventListener: (ev, fn) => { handlers[ev] = fn; } };
    const resultMount = {
      get innerHTML() { return html; }, set innerHTML(v) { html = v; },
      replaceChildren() { html = ''; },
      querySelector: (q) => (q === '[data-daily-tier]' && html.includes('data-daily-tier') ? btn : null),
    };
    let cur = tier;
    const store = new Map(), ls = globalThis.localStorage;
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
    try {
      const cb = createComeback({ mount: null, resultMount, base: BASE, selectCourse() {}, getTier: () => cur, setTier: (t) => { calls.push(['tier', t]); cur = t; },
        jump() {}, ready: async () => {}, toast() {}, share() {}, now: () => PRO_DAY, ...(daily ? { daily: (c, t) => calls.push(['daily', c, t]) } : {}) });   // 0468: the tier rides with the start (main lends it to one thumb)
      cb.results({ inputLog: ref.log, course: 'wall' }, card);
    } finally { globalThis.localStorage = ls; }
    return { text: html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(), html, tap: () => handlers.click?.({ currentTarget: btn }), calls };
  };
  const wall = () => ({ ...ref.card, course: 'wall', tier: 'assist', total: 94.7, facts: { ...ref.card.facts, jumped: true, crashed: false } });
  it('is a pro-wall day', async () => {
    const { objectiveFor } = await import('../../src/daily.js');
    expect(objectiveFor(PRO_DAY).id).toBe('pro-wall');
  });
  it('names the goal, offers the tier in one quiet button, and the button sets Pro and flies the Wall', () => {
    const s = sheet(wall());
    expect(s.text).toBe('Daily · Score 72+ on Pro or Advanced Try it on Pro');
    expect(s.text).not.toMatch(/try again/i);
    expect(s.html.match(/<button/g)).toHaveLength(1);
    expect(s.html).toMatch(/class="btn link xr-tier"/);   // a link, never a second filled button
    s.tap();
    expect(s.calls).toEqual([['daily', 'wall', 'pro']]);
  });
  it('a double tap starts it once', () => {
    const s = sheet(wall());
    s.tap(); s.tap();
    expect(s.calls).toEqual([['daily', 'wall', 'pro']]);
  });
  it('a player already on Advanced keeps it', () => {
    const s = sheet(wall(), { tier: 'advanced' });
    s.tap();
    expect(s.calls).toEqual([['daily', 'wall', 'advanced']]);
  });
  it('without a way to start the Daily (no o.daily) the line still never says "try again"', () => {
    const s = sheet(wall(), { daily: false });
    expect(s.text).toBe('Daily · Score 72+ on Pro or Advanced');
    expect(s.html).not.toMatch(/<button/);
  });
  it('a Pro run under 72 still reads "try again", with no button', () => {
    const s = sheet({ ...wall(), tier: 'pro', total: 68 });
    expect(s.text).toBe('Daily: 68.0, need 72 — try again');
    expect(s.html).not.toMatch(/<button/);
  });
});

// 0469: the title's "Play today's" on a tier day lends the day's tier through main's lend rule (o.lendTier: one thumb on a
// phone borrows it, the keys save it), the way the sheet's "Try it on Pro" does; it never calls a persisted setTier itself.
describe('the title’s Play today’s on a tier day', () => {
  const PRO_DAY = Date.parse('2026-12-12T15:00:00Z');
  const mountStub = () => {
    const handlers = {};
    let html = '';
    return { handlers, closest: () => null,
      get innerHTML() { return html; }, set innerHTML(v) { html = v; },
      querySelector: (sel) => ({ addEventListener: (k, fn) => { handlers[sel] = fn; }, setAttribute() {}, focus() {} }) };
  };
  beforeAll(() => { vi.useFakeTimers(); globalThis.addEventListener ??= () => {}; globalThis.document ??= {}; });
  afterAll(() => { vi.useRealTimers(); });
  const title = ({ tier = 'assist', lend = true } = {}) => {
    const calls = [], mount = mountStub();
    let cur = tier;
    createComeback({ mount, resultMount: null, base: BASE, selectCourse: (c) => calls.push(['course', c]), getTier: () => cur,
      setTier: (t) => { calls.push(['set', t]); cur = t; }, jump: () => calls.push(['jump']), ready: async () => {}, toast() {}, share() {},
      now: () => PRO_DAY, ...(lend ? { lendTier: (t) => { calls.push(['lend', t]); cur = t; } } : {}) });
    mount.handlers['[data-daily-play]']();
    return calls;
  };
  it('from Assist it lends the day’s tier, then flies the day’s course', () => {
    expect(title()).toEqual([['course', 'wall'], ['lend', 'pro'], ['jump']]);
  });
  it('a player already on Pro (or Advanced) keeps their own tier: nothing is lent or set', () => {
    expect(title({ tier: 'pro' })).toEqual([['course', 'wall'], ['jump']]);
    expect(title({ tier: 'advanced' })).toEqual([['course', 'wall'], ['jump']]);
  });
  it('without a lend option it still sets the tier (the portal builds, older callers)', () => {
    expect(title({ lend: false })).toEqual([['course', 'wall'], ['set', 'pro'], ['jump']]);
  });
});

// 0477: until this device has met a Daily, its Daily is the gentle one (land the day's course); met, it starts the streak at 1
// and stays the device's Daily for the rest of that UTC day; the next day is the day's real goal.
describe('a device’s first Daily is the starter', () => {
  const DAY = 86_400_000;
  const SHOW_DAY = Date.parse('2026-12-09T12:00:00Z');   // ninety-show (asserted below)
  const stub = () => ({ innerHTML: '', replaceChildren() { this.innerHTML = ''; }, querySelector: () => null });
  const mountStub = () => {
    let html = '';
    return { closest: () => null, get innerHTML() { return html; }, set innerHTML(v) { html = v; },
      querySelector: () => ({ addEventListener() {}, setAttribute() {}, focus() {} }) };
  };
  beforeAll(() => { vi.useFakeTimers(); globalThis.addEventListener ??= () => {}; globalThis.document ??= {}; });
  afterAll(() => { vi.useRealTimers(); });
  // One device (its localStorage) through a sequence of title cards and sheets.
  const device = (seed = {}) => {
    const store = new Map(Object.entries(seed));
    const run = (fn) => {
      const ls = globalThis.localStorage;
      globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
      try { return fn(); } finally { globalThis.localStorage = ls; }
    };
    const make = (ms, mount = null, resultMount = null, starter = true) => createComeback({ mount, resultMount, base: BASE, selectCourse() {}, getTier: () => 'assist',
      setTier() {}, jump() {}, ready: async () => {}, toast() {}, share() {}, now: () => ms, starter });
    return {
      store,
      title: (ms) => run(() => { const m = mountStub(); make(ms, m); return m.innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); }),
      sheet: (ms, card, opts = {}, course = 'show') => run(() => { const r = stub(); make(ms, null, r, opts.starter ?? true).results({ inputLog: ref.log, course }, card, opts); return r.innerHTML; }),
    };
  };
  const counted = async (fn) => {
    const { obs } = await import('../../src/obs/index.js');
    obs.sendEnabled = false;
    obs.flush('test', { force: true });
    fn();
    const p = { ...obs.payload().play };
    obs.flush('test', { force: true });
    return p;
  };
  const wrecked = () => ({ ...ref.card, verdict: 'Wrecked', total: 24.7, facts: { ...ref.card.facts, crashed: true, jumped: true } });
  const offMark = () => ({ ...ref.card, total: 86, facts: { ...ref.card.facts, padMiss: 6 } });

  it('the pure rule: the starter until a Daily is met, on the day’s course; OBJECTIVES and the pick unchanged', async () => {
    const d = await import('../../src/daily.js');
    expect(d.objectiveFor(SHOW_DAY).id).toBe('ninety-show');
    expect(d.objectiveForDevice(SHOW_DAY, false)).toMatchObject({ id: 'starter', course: 'show' });
    expect(d.objectiveForDevice(SHOW_DAY, false).goal()).toBe('Land it on The Show');
    expect(d.objectiveForDevice(SHOW_DAY, true)).toBe(d.objectiveFor(SHOW_DAY));
    // the Pro day: the starter is on its course, never on its tier
    let pro = SHOW_DAY; while (d.objectiveFor(pro).id !== 'pro-wall') pro += DAY;
    expect(d.objectiveForDevice(pro, false).tier).toBeUndefined();
    expect(d.objectiveForDevice(pro, false).goal()).toBe('Land it on The Wall');
    expect(d.OBJECTIVES.map((o) => o.id)).toEqual(['mark-show', 'hang-show', 'hang-wall', 'pro-wall', 'skim-show', 'roll-lineup', 'stick-wall', 'ninety-show', 'mark-lineup', 'skim-mark-show']);
    // hasMetDaily: never met; met before today; met today with the starter (it stays the starter today, the real one tomorrow)
    const met = { last: '2026-12-01', streak: 1, best: 1 };
    expect(d.hasMetDaily({ last: '', streak: 0, best: 0 }, '', SHOW_DAY)).toBe(false);
    expect(d.hasMetDaily(met, '', SHOW_DAY)).toBe(true);
    expect(d.hasMetDaily({ ...met, last: d.dayKey(SHOW_DAY) }, d.dayKey(SHOW_DAY), SHOW_DAY)).toBe(false);
    expect(d.hasMetDaily({ ...met, last: d.dayKey(SHOW_DAY) }, d.dayKey(SHOW_DAY), SHOW_DAY + DAY)).toBe(true);
  });
  it('the starter’s check: a landed card meets it, a card that never landed misses it, whatever the score', async () => {
    const { starterFor, evaluate } = await import('../../src/daily.js');
    const s = starterFor('show');
    expect(evaluate(s, offMark(), 'show')).toEqual({ ok: true, miss: '' });
    expect(evaluate(s, { ...ref.card, verdict: 'No jump', total: 12, facts: { ...ref.card.facts, jumped: false } }, 'show').ok).toBe(false);
    expect(evaluate(s, wrecked(), 'show').ok).toBe(false);
    // not a landing anywhere else in the game either (stunt-name.js landedCard): short of the row, down on the deck
    for (const verdict of ['Short of the row', 'Came down on the deck']) {
      expect(evaluate(s, { ...ref.card, verdict, facts: { ...ref.card.facts, jumped: true, crashed: false, crossedRow: false } }, 'show').ok, verdict).toBe(false);
    }
    expect(evaluate(s, ref.card, 'wall')).toBe(null);   // only on its course
  });
  it('a fresh device: the title reads "Land it on The Show"; a landed run off the mark meets it, streak 1; the title says done', async () => {
    const dev = device();
    expect(dev.title(SHOW_DAY)).toContain('Land it on The Show');
    expect(dev.title(SHOW_DAY)).not.toContain('Score 90');
    let html;
    const p = await counted(() => { html = dev.sheet(SHOW_DAY, offMark()); });
    expect(p).toEqual({ 'daily-done': 1, 'daily-done-starter': 1 });
    expect(html).toContain('Daily ✓ complete · streak 1');
    expect(html).toMatch(/Tomorrow · The \w+: /);   // the next day's real goal
    expect(JSON.parse(dev.store.get('coldgas_daily')).streak).toBe(1);
    expect(dev.title(SHOW_DAY)).toContain('Daily ✓');
    expect(dev.title(SHOW_DAY)).toContain('Land it on The Show');   // the day it was met stays the starter's, never "Score 90 ✓"
    // a second run that day: still the starter, met, no second streak day
    const again = await counted(() => { html = dev.sheet(SHOW_DAY, offMark()); });
    expect(again).toEqual({ 'daily-done': 1, 'daily-done-starter': 1 });
    expect(JSON.parse(dev.store.get('coldgas_daily')).streak).toBe(1);
  });
  it('the next day is the day’s real goal, graded as before, and the starter never comes back', async () => {
    const { objectiveFor, goalOf } = await import('../../src/daily.js');
    const dev = device();
    dev.sheet(SHOW_DAY, offMark());
    const next = SHOW_DAY + DAY, obj = objectiveFor(next);
    expect(dev.title(next)).toContain(goalOf(obj));
    expect(dev.title(next)).not.toContain('Land it on');
    expect(dev.title(next)).toContain('1-day streak');
    // a week on, the streak lapsed: still the real goal
    expect(dev.title(SHOW_DAY + 7 * DAY)).toContain(goalOf(objectiveFor(SHOW_DAY + 7 * DAY)));
    expect(dev.title(SHOW_DAY + 7 * DAY)).not.toContain('Land it on');
  });
  it('a device that has met a Daily before never sees the starter', async () => {
    const dev = device({ coldgas_daily: JSON.stringify({ last: '2026-11-02', streak: 3, best: 3 }) });
    expect(dev.title(SHOW_DAY)).toContain('Score 90 or more');
    let html;
    const p = await counted(() => { html = dev.sheet(SHOW_DAY, offMark()); });
    expect(p).toMatchObject({ 'daily-miss': 1, 'daily-miss-ninety-show': 1 });
    expect(html).toMatch(/Daily: 86\.0, need 90/);
  });
  it('a wreck is not a miss for the starter either: no line, no streak, daily-wreck once', async () => {
    const dev = device();
    let html;
    const p = await counted(() => { html = dev.sheet(SHOW_DAY, wrecked()); });
    expect(p).toEqual({ 'daily-wreck': 1 });
    expect(html).not.toContain('data-daily-line');
    expect(dev.store.has('coldgas_daily')).toBe(false);
  });
  it('a first visit’s sheet names the goal it met: "Daily ✓ land it on The Show · streak 1"', () => {
    expect(device().sheet(SHOW_DAY, offMark(), { first: true })).toContain('Daily ✓ land it on The Show · streak 1');
  });
  it('storage blocked: the starter, and nothing throws', async () => {
    const { deviceObjective } = await import('../../src/daily.js');
    const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
    expect(deviceObjective(SHOW_DAY, blocked).id).toBe('starter');
  });
  it('without o.starter (no device rule), the day’s goal as before', () => {
    expect(device().sheet(SHOW_DAY, offMark(), { starter: false })).toMatch(/Daily: 86\.0, need 90/);
  });
});

// 0490: a Daily already met today is never called missed by a later run the same day. With the day met before the run, a miss
// on its course (an idle No climb, a landing off the mark, an Assist run on a Pro day) draws the quiet "Daily ✓ complete ·
// streak N" and counts no daily-miss, daily-run or daily-miss-<id>; with the day not met, the same runs read as before.
describe('a Daily met today is never called missed', () => {
  const MARK_DAY = 20770 * 86_400_000 + 3_600_000;   // mark-show (asserted in 'the daily in the funnel')
  const PRO_DAY = Date.parse('2026-12-12T15:00:00Z');   // pro-wall
  const idle = () => ({ ...ref.card, total: 0, verdict: 'No climb', facts: { ...ref.card.facts, jumped: false, crashed: false, padMiss: 40 } });
  const offMark = () => ({ ...ref.card, facts: { ...ref.card.facts, padMiss: 10 } });
  const assistWall = () => ({ ...ref.card, course: 'wall', tier: 'assist', total: 94.7, facts: { ...ref.card.facts, jumped: true, crashed: false } });
  const CASES = [['an idle No climb', MARK_DAY, 'show', idle], ['a landing 10 m off the mark', MARK_DAY, 'show', offMark], ['Assist on the Pro day', PRO_DAY, 'wall', assistWall]];
  const sheet = async (ms, course, card, met) => {
    const { dayKey } = await import('../../src/daily.js');
    const { obs } = await import('../../src/obs/index.js');
    obs.sendEnabled = false;
    obs.flush('test', { force: true });
    let html = '';
    const resultMount = { get innerHTML() { return html; }, set innerHTML(v) { html = v; }, replaceChildren() { html = ''; }, querySelector: () => null };
    const store = new Map(met ? [['coldgas_daily', JSON.stringify({ last: dayKey(ms), streak: 3, best: 3 })]] : []);
    const ls = globalThis.localStorage;
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
    try {
      createComeback({ mount: null, resultMount, base: BASE, selectCourse() {}, getTier: () => 'assist', setTier() {}, jump() {}, ready: async () => {}, toast() {}, share() {}, daily() {}, now: () => ms })
        .results({ inputLog: ref.log, course }, card);
    } finally { globalThis.localStorage = ls; }
    const play = { ...obs.payload().play };
    obs.flush('test', { force: true });
    return { text: html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(), html, play, streak: store.get('coldgas_daily') ?? null };
  };
  for (const [name, ms, course, card] of CASES) {
    it(`met today, ${name}: the quiet complete line, no miss counted, the streak untouched`, async () => {
      const s = await sheet(ms, course, card(), true);
      expect(s.text).toBe('Daily ✓ complete · streak 3');
      expect(s.text).not.toMatch(/try again|no clean landing|off the mark/i);
      expect(s.html).not.toMatch(/<button/);
      expect(Object.keys(s.play).filter((k) => k.startsWith('daily-miss') || k === 'daily-run')).toEqual([]);
      expect(s.play['daily-done']).toBeUndefined();
      expect(JSON.parse(s.streak)).toMatchObject({ streak: 3 });
    });
  }
  it('not met today: the same runs read and count exactly as before', async () => {
    const a = await sheet(MARK_DAY, 'show', idle(), false);
    expect(a.text).toMatch(/^Daily: no clean landing yet — try again/);
    expect(a.play).toEqual({ 'daily-miss': 1, 'daily-run': 1, 'daily-miss-mark-show': 1 });
    const b = await sheet(MARK_DAY, 'show', offMark(), false);
    expect(b.text).toMatch(/^Daily: [\d.]+ (ft|m) off the mark/);
    expect(b.play).toEqual({ 'daily-miss': 1, 'daily-run': 1, 'daily-miss-mark-show': 1 });
    const c = await sheet(PRO_DAY, 'wall', assistWall(), false);
    expect(c.text).toBe('Daily · Score 72+ on Pro or Advanced Try it on Pro');
    expect(c.play).toEqual({ 'daily-miss': 1, 'daily-run': 1, 'daily-miss-pro-wall': 1 });
  });
  it('met today, a met repeat still says complete and names no tomorrow', async () => {
    const s = await sheet(MARK_DAY, 'show', ref.card, true);
    expect(s.text).toBe('Daily ✓ complete · streak 3');
    expect(s.html).not.toContain('data-daily-next');
  });
});
