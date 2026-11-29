// 0367: a crashed Lineup run is never coached "Clean · nothing big to fix · try Pro". The coach names the row or the lift
// that never got over the roofs, with the run's own speed at the line and its LIFT hold, and no crash on any course is
// told to try Pro.
import { describe, it, expect, beforeAll } from 'vitest';
import { scoreRun } from '../../src/sim/judge.js';
import { SPEC } from '../../src/sim/spec.js';
import { createRun, stepRun } from '../../src/sim/run.js';
import { newInput } from '../../src/sim/vehicle.js';
import { COURSES } from '../../src/sim/courses.js';
import { coach, finish, KEY_WORDS, LINEUP_LINE } from '../../src/sim/coach.js';
import { coachWords, pointerText, pickPointer } from '../../src/pointer.js';
import { wreckCause, WRECK_EVENTS } from '../../src/obs/signature.js';
import { stream, flyKeysLineup, flyThumb, flyTouch, flyPro } from '../../scripts/lib/daily-reach.mjs';

const r1 = (x) => Math.round(x * 10) / 10;
const TRY_PRO = /Try Pro|try Pro/;
const KEYS = { device: 'key', scheme: 'classic', tier: 'assist', course: 'lineup' };
// 0369: the car met the row under 1.5 m and not yet falling (coach.js INTO_ROW_H).
// The crashes the row and no-lift findings lead.
const rowOrLift = ({ c }) => c.items[0].id === 'row' || c.items[0].id === 'no-lift';
const intoRow = (run, c) => run.t.contact && c.flight.contactH >= 0 && c.flight.contactH < 1.5 && c.flight.contactVy >= 0;

describe('0367: the Lineup keys population (flyKeysLineup × 200, seed 777)', () => {
  let crashes;
  beforeAll(() => {
    const r = stream(777);
    crashes = [];
    for (let i = 0; i < 200; i++) {
      const run = flyKeysLineup(r), card = scoreRun(run.t, { assist: true });
      card.tier = 'assist';
      if (card.facts.crashed) crashes.push({ run, card, c: coach(run.inputLog, 'lineup', card) });
    }
  }, 120000);

  it('no crash is coached clean or told to try Pro (it was 64 of 87)', () => {
    // 0362: Assist's lift-off is one burn to the kickflip's height however long Space is held (src/lift-off.js): 87 of
    // the 200 crashed before it, 42 after it (every one into the row: ↑ floored to the line, or Space pressed late).
    // 0363: with the run-up eased to the kickflip's speed, 17 do (every one a press more than 1.25 m late).
    expect(crashes.length).toBeGreaterThan(10);
    expect(crashes.length).toBeLessThanOrEqual(25);
    for (const { c, card } of crashes) {
      expect(c.items.map((x) => x.id), card.verdict).not.toContain('clean');
      for (const x of c.items) expect(`${x.detail} ${x.fix}`).not.toMatch(TRY_PRO);
    }
  });

  it('a row hit leads with "row", a lift that never got over the roofs with "no-lift"', () => {
    const tallest = COURSES.lineup.tallest;
    const seen = { row: 0, 'no-lift': 0 };
    for (const { run, c } of crashes) {
      const t = run.t, apexH = t.airStartTick >= 0 ? t.apex - SPEC.comHeight : 0;
      // 0369: a hit under the roofs on the way up never got over them ("no-lift", Into the row), whatever its bounce reached.
      const want = intoRow(run, c) ? 'no-lift' : t.airStartTick < 0 || apexH < tallest ? 'no-lift' : t.contact ? 'row' : null;
      if (!want) continue;
      expect(c.items[0].id).toBe(want);
      seen[want]++;
    }
    // 0362: every "row" crash here was a 0.35–0.4 s hold that peaked under the kickflip and came down on the roofs. The
    // press is now a command that burns to the kickflip's height, so none is left; the crashes are all into the row.
    expect(seen.row).toBe(0);
    expect(seen['no-lift']).toBeGreaterThan(10);   // 17 since 0363 (42 before it)
  });

  it("its numbers are the run's: the speed at the line, the LIFT hold, the peak", () => {
    // The row and no-lift findings' words (0363: with Assist's run-up limit some keys crashes clear the row and lead with
    // the landing's finding instead; the landing's own tests cover those).
    for (const { run, c } of crashes.filter(rowOrLift)) {
      const f = c.flight, top = c.items[0];
      // The speed at the line, measured independently: the input log's own replay crosses LINEUP_LINE once.
      expect(f.lineSpeed).toBeGreaterThan(0);
      const kmh = Math.round(f.lineSpeed * 3.6);
      expect(top.detail).toContain(`${kmh} km/h`);
      // 0362: on Assist the log's LIFT is the lift-off burn's, not the key's: the hold is never read back.
      expect(top.detail).not.toMatch(/held LIFT/);
      expect(f.liftHeld).toBeGreaterThanOrEqual(0.34);
      const apexH = r1(Math.max(0, run.t.apex - SPEC.comHeight));
      // 0369: into the row on the way up names where it hit (the apex is the bounce); else the peak.
      if (intoRow(run, c)) expect(top.detail).toContain(`at ${Math.round(f.contactSpeed * 3.6)} km/h, before it rose over the roofs`);
      else expect(top.detail).toMatch(new RegExp(`${String(apexH).replace('.', '\\.')} m`));
      // The fix: never what the player already did (self-review, 0367). A run-up in 22–34 km/h with a hold of
      // ≥ 0.45 s was right (those players clear the row 83 times in 90): fly it the same. Else the half second of LIFT,
      // with what was held when it was short, and the band when the speed was clearly off.
      // 0370: a crash is never "right": a press that began over 1.25 m past the line is named as late (every in-band
      // crash here), and an in-band crash that wasn't gets the neutral crash line.
      // 0362: on Assist the press is the lift-off, so a fix asks for the press, never a hold.
      const speedOff = kmh < 22 || kmh > 34, late = f.liftAtZ > 1.25;
      if (late) expect(top.fix).toMatch(new RegExp(`Press LIFT \\(Space\\) on the line, not ${String(r1(f.liftAtZ)).replace('.', '\\.')} m past it.*\\. Then roll\\.$`));
      else if (!speedOff) expect(top.fix).toBe('Run it again and follow the cues: each one calls its step as you reach it.');
      else expect(top.fix).toMatch(/Press LIFT \(Space\) at the line: it lifts you over the row, then roll\./);
      expect(top.fix).not.toMatch(/same again|Hold LIFT|you held/);
      // ↑ held to the line (≈ 120 km/h): the fix says to ease off, with the band.
      if (kmh > 34) expect(top.fix).toContain(`Ease off ↑ before the line: between 25 km/h and 30 km/h, not ${kmh} km/h.`);
      else expect(top.fix).not.toMatch(/km\/h/);
    }
  });

  it('the pointer (NEXT RUN): the speed and the band when it was off, then a late press, the hold when it was short, never the same again', () => {
    const seen = new Set();
    for (const { c, card } of crashes.filter(rowOrLift)) {
      const p = pickPointer(c.items, KEYS, { card, flight: c.flight, crashed: true }), f = c.flight;
      const kmh = Math.round(f.lineSpeed * 3.6);
      expect(p.text).not.toMatch(TRY_PRO);
      if (kmh > 34) { seen.add('speed'); expect(p.text).toContain(`${kmh} km/h at the line, aim for 25 km/h to 30 km/h, then press Space`); }
      else if (f.liftAtZ > 1.25) { seen.add('late'); expect(p.text).toContain(`: press Space on the line, not ${r1(f.liftAtZ)} m past it`); }
      else { seen.add('crash'); expect(p.text).toBe('Run it again and follow the cues: each one calls its step as you reach it'); }
      expect(p.text).not.toMatch(/the same run-up|about 0\.5 s/);
    }
    // 0363: Assist's run-up limit holds every keys run-up of this population inside the band, so none is told its speed
    // (the ease-off line is Pro's now: lineup-runup.test.js). Every in-band crash pressed late (0370), so none reads the
    // crash line here; 0362: and no hold was short, since the press burns to the kickflip's height.
    expect([...seen].sort()).toEqual(['late']);
  });

  it('a tap of LIFT on the run-up is not the hold: the press at the line is', () => {
    // A scripted pilot: ↑ to ≈ 27 km/h, LIFT tapped briefly about 1 s in (≈ 60 m before the line), then LIFT held
    // exactly 0.4 s (96 ticks) from the line.
    const TAP_END = 240 + 6;   // a 25 ms tap: long enough to read, too short to hop the car off and end the run
    const fly = (tap) => {
      const run = createRun('lineup'), inp = newInput();
      let from = -1;
      while (run.phase !== 'done' && run.tick < 240 * 25) {
        const c = run.car, v = Math.hypot(c.vel.x, c.vel.z);
        inp.throttle = from < 0 && v < 7.5 ? 1 : 0;
        if (from < 0 && c.pos.z >= LINEUP_LINE) from = run.tick;
        inp.lift = (tap && run.tick >= 240 && run.tick < TAP_END) || (from >= 0 && run.tick < from + 96) ? 1 : 0;
        stepRun(run, inp);
      }
      return coach(run.inputLog, 'lineup', null).flight;
    };
    const plain = fly(false), tapped = fly(true);
    expect(plain.liftHeld).toBeCloseTo(0.4, 2);
    expect(tapped.liftHeld).toBeCloseTo(0.4, 2);   // counted from the tap, it would read 0 s
  });
});

describe('0367: no crashed card on any course or device is told to try Pro', () => {
  const POPS = { thumb: flyThumb, touch: flyTouch, pro: flyPro };
  for (const course of ['show', 'wall', 'lineup']) {
    it(`${course}: thumb, touch and pro crashes`, () => {
      let n = 0;
      for (const [pop, fly] of Object.entries(POPS)) {
        const r = stream(4242);
        for (let i = 0; i < 20; i++) {
          const run = fly(course, r), card = scoreRun(run.t);
          if (!card.facts.crashed) continue;
          n++;
          const ctx = { device: pop === 'touch' ? 'touch' : pop === 'thumb' ? 'touch' : 'key', scheme: pop === 'thumb' ? 'thumb' : 'classic', tier: card.tier, course };
          const c = coach(run.inputLog, course, card, 0, coachWords(ctx));
          for (const x of c.items) {
            expect(x.id, `${pop} ${course}`).not.toBe('clean');
            expect(`${x.detail} ${x.fix}`).not.toMatch(TRY_PRO);
          }
          expect(pickPointer(c.items, ctx, { card, flight: c.flight, crashed: true }).text).not.toMatch(/^Clean/);
        }
      }
      expect(n).toBeGreaterThan(0);
    }, 180000);
  }
});

describe('0367: the words and the funnel', () => {
  it('a crash with no finding reads its own verdict, never "Clean"; a landing with none is still Clean', () => {
    const wrecked = finish([], {}, { verdict: 'Wrecked', tier: 'assist' }, true).items;
    expect(wrecked).toEqual([{ id: 'crash', weight: 0, title: 'Wrecked', detail: 'Wrecked: the replay names no single cause.', fix: 'Run it again and follow the cues: each one calls its step as you reach it.' }]);
    expect(pointerText('crash', KEYS)).toMatch(/^Run it again/);
    const landed = finish([], {}, { verdict: 'Stuck it', tier: 'assist' }, false).items;
    expect(landed[0].id).toBe('clean');
    expect(landed[0].fix).toMatch(/Try Pro/);
  });
  it('the pointer on every device: a thumb holds the pad, Assist presses LIFT, Pro is told the speed and the hold', () => {
    const flight = { lineSpeed: 32.3 };
    // 0362: on Assist a press is the lift-off (src/lift-off.js): no hold to time.
    expect(pointerText('no-lift', KEYS, flight)).toBe('Lift over the roofs: 116 km/h at the line, aim for 25 km/h to 30 km/h, then press Space');
    expect(pointerText('row', { ...KEYS, device: 'touch' }, { lineSpeed: 7.5, liftHeld: -1 })).toBe('Over the row: press LIFT at the line');
    expect(pointerText('row', { ...KEYS, device: 'touch' }, { lineSpeed: 7.5, liftHeld: 0.3 })).toBe('Over the row: the same run-up and LIFT again');
    expect(pointerText('row', { ...KEYS, device: 'pad' }, null)).toBe('Over the row: 25 km/h to 30 km/h at the line, then press A');
    const PRO = { ...KEYS, tier: 'pro' };
    expect(pointerText('no-lift', PRO, flight)).toBe('Lift over the roofs: 116 km/h at the line, aim for 25 km/h to 30 km/h, then hold Space about 0.5 s');
    expect(pointerText('row', { ...PRO, device: 'touch' }, { lineSpeed: 7.5, liftHeld: 0.3 })).toBe('Over the row: hold LIFT at the line for about 0.5 s');
    expect(pointerText('row', { ...PRO, device: 'touch' }, { lineSpeed: 7.5, liftHeld: 0.5 })).toBe('Over the row: the same run-up and LIFT again');
    expect(pointerText('row', { ...PRO, device: 'pad' }, null)).toBe('Over the row: 25 km/h to 30 km/h at the line, then hold A about 0.5 s');
    expect(pointerText('row', { ...KEYS, device: 'touch', scheme: 'thumb' }, flight)).toBe('Over the row: keep holding the pad through the line');
    // Advanced: LIFT isn't a valve there, so the hold is the down-jets and a hold is never read back.
    expect(pointerText('row', { ...KEYS, tier: 'advanced' }, { lineSpeed: 7.5, liftHeld: 0.5 })).toBe('Over the row: hold Space at the line for about 0.5 s');
  });
  it('the funnel files them: row is wreck-short (into the row), no-lift is its own wreck-lift', () => {
    expect(wreckCause([{ id: 'row' }])).toBe('wreck-short');
    expect(wreckCause([{ id: 'no-lift' }])).toBe('wreck-lift');
    expect(WRECK_EVENTS).toContain('wreck-lift');
    expect(wreckCause([{ id: 'crash' }])).toBe('wreck-other');
  });
  it('LINEUP_LINE is the cue line main.js lifts at', () => {
    expect(LINEUP_LINE).toBe(COURSES.lineup.lineupZ0 - 6.5);
    expect(KEY_WORDS.lift).toBe('LIFT (Space)');
  });
});

describe('0367: the words read in mph too (src/units.js has no ranges)', () => {
  it('every km/h in a row / no-lift line converts on its own', async () => {
    const { toUS } = await import('../../src/units.js');
    const lines = [
      pointerText('no-lift', KEYS, { lineSpeed: 32.3 }),
      'Ease off ↑ before the line: between 25 km/h and 30 km/h, not 116 km/h. Hold LIFT (Space) at the line for about 0.5 s, then roll.',
    ];
    for (const l of lines) {
      const us = toUS(l);
      expect(us, us).not.toMatch(/km\/h/);
      expect(us).not.toMatch(/\d–\d/);
    }
    expect(toUS(pointerText('no-lift', KEYS, { lineSpeed: 32.3 }))).toContain('aim for 16 mph to 19 mph');
  });
});
