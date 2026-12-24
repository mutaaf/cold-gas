// The coach's pointers in this device's words (0079, src/pointer.js): the "how to fly" rows, the one
// pointer after a run (no third repeat, "Better: …" once fixed) and the live pointers.
import { describe, it, expect } from 'vitest';
import { deviceOf, ctl, howtoRows, pauseRows, deviceTitle, pointerText, pickPointer, betterText, livePointer, coachWords } from '../../src/pointer.js';

const KEY = { device: 'key', scheme: 'classic', tier: 'assist', course: 'show' };
const PAD = { ...KEY, device: 'pad' };
const TOUCH = { ...KEY, device: 'touch' };
const THUMB = { ...KEY, device: 'touch', scheme: 'thumb' };
const PRO = { ...KEY, tier: 'pro' };
const item = (id) => ({ id, title: id, detail: '', fix: '' });

describe('the device', () => {
  it('a mouse or nothing yet reads as the keyboard', () => {
    expect(['touch', 'pad', 'key', 'mouse', 'none'].map(deviceOf)).toEqual(['touch', 'pad', 'key', 'key', 'key']);
  });
  it('names the control the player actually has', () => {
    expect(ctl(KEY, 'release')).toBe('press Space');
    expect(ctl(PAD, 'release')).toBe('press A');
    expect(ctl(TOUCH, 'release')).toBe('tap RELEASE');
    expect(ctl(THUMB, 'release')).toBe('tap the pad');
    expect(ctl(KEY, 'land')).toBe('hold Shift');
    expect(ctl(PAD, 'land')).toBe('hold B');
    expect(ctl(TOUCH, 'land')).toBe('hold LAND');
    expect(ctl(KEY, 'land', (k) => `<kbd>${k}</kbd>`)).toBe('hold <kbd>Shift</kbd>');
  });
});

describe('how to fly', () => {
  it('four phases on every device: drive & climb, let go, roll & land, brake', () => {
    for (const ctx of [KEY, PAD, TOUCH, THUMB, PRO, { ...KEY, tier: 'advanced' }]) {
      const rows = howtoRows(ctx);
      expect(rows).toHaveLength(4);
      expect(rows[0].phase).toMatch(/drive/i);
      expect(rows[1].phase).toMatch(/let go/i);
      expect(rows[3].phase).toMatch(/brake/i);
      for (const r of rows) { expect(r.ctl).toBeTruthy(); expect(r.what).toBeTruthy(); }
    }
  });
  it('each device its own controls', () => {
    expect(howtoRows(KEY).map((r) => r.ctl)).toEqual(['↑', 'Space', 'Shift', 'Shift']);
    expect(howtoRows(PAD).map((r) => r.ctl)).toEqual(['RT', 'A', 'B', 'B']);
    expect(howtoRows(TOUCH).map((r) => r.ctl)).toEqual(['GO', 'RELEASE', 'LAND', 'LAND']);
    expect(howtoRows(THUMB).map((r) => r.ctl).slice(0, 3)).toEqual(['the pad', 'the pad', 'the pad']);
    expect(howtoRows(PRO).map((r) => r.ctl)).toEqual(['↑', 'Space', '← →', 'Space']);
    expect(howtoRows({ ...KEY, course: 'lineup' })[1].phase).toMatch(/lift/i);
    expect([KEY, PAD, TOUCH, THUMB].map(deviceTitle)).toEqual(['Keyboard', 'Gamepad', 'Touch · two thumbs', 'Touch · one thumb']);
  });
});

describe('the pause sheet (0092)', () => {
  it('touch and pad get their own controls, short, and never a keyboard key', () => {
    expect(pauseRows(TOUCH).map((r) => r.text)).toEqual(['hold GO', 'tap RELEASE', 'hold LAND', 'hold LAND', 'the stick']);
    expect(pauseRows(THUMB).map((r) => r.text)).toEqual(['hold the pad', 'tap the pad', 'hold the pad', 'hold, slide the pad']);
    expect(pauseRows(PAD).map((r) => r.text)).toEqual(['hold RT', 'press A', 'hold B', 'hold B', 'the left stick']);
    for (const ctx of [TOUCH, THUMB, PAD, { ...TOUCH, tier: 'pro' }, { ...TOUCH, tier: 'advanced' }, { ...TOUCH, course: 'lineup' }]) {
      for (const r of pauseRows(ctx)) { expect(r.label).toBeTruthy(); expect(`${r.label} ${r.text}`).not.toMatch(/\b(Shift|Space|Q E|W S A D|V B N M)\b/); }
    }
  });
});

describe('the pointer after a run', () => {
  it('words the fix with the device’s control', () => {
    expect(pointerText('late-land', KEY)).toBe('Land sooner: hold Shift right after you let go');
    expect(pointerText('late-land', TOUCH)).toBe('Land sooner: hold LAND right after you let go');
    expect(pointerText('late-land', THUMB)).toBe('Land sooner: hold the pad right after you let go');
    expect(pointerText('late-land', PAD)).toBe('Land sooner: hold B right after you let go');
    expect(pointerText('no-release', KEY)).toMatch(/press Space/);
    expect(pointerText('no-release', TOUCH)).toMatch(/tap RELEASE/);
    expect(pointerText('short', KEY)).toMatch(/hold F/);
    // Pro brakes by hand: LIFT, at the BRAKE line, the height from the coach's flight.
    expect(pointerText('late-brake', PRO, { needH: 11.2 })).toBe('Brake sooner: hold Space at the BRAKE line, 12 m up');
    expect(pointerText('late-brake', { ...PRO, device: 'touch' })).toBe('Brake sooner: hold LIFT at the BRAKE line');
    expect(pointerText('late-brake', KEY)).toMatch(/Land sooner: hold Shift/);   // Assist: LAND paces the fall
  });
  it('every coach fix has words on every device', () => {
    const ids = ['fell-off', 'stopped-climb', 'no-release', 'early-release', 'short', 'no-brake', 'late-land', 'late-brake', 'ran-out', 'late-roll', 'over-roll', 'no-roll', 'tilt', 'mark', 'gas', 'flipped', 'clean', 'row', 'no-lift', 'crash', 'pad-lift'];
    for (const ctx of [KEY, PAD, TOUCH, THUMB, PRO]) for (const id of ids) expect(pointerText(id, ctx), `${id} ${ctx.device}`).toBeTruthy();
  });
  it('one thumb, clean: on the mark ring it names the next step the score shows, short of it the slide (0156)', () => {
    const at = (padMiss) => ({ touch: { padMiss } });
    const WALL = { ...THUMB, course: 'wall' };
    // The Show: full precision inside 3.5 m (judge.js SHOW_PRECISION), so the next step is Pro.
    const ring = pointerText('clean', THUMB, at(2.43));
    expect(ring).not.toMatch(/slide onto the amber dot/);
    expect(ring).toBe('Clean, 2.4 m from the mark. Next: try Pro and fly the landing yourself');
    expect(pointerText('clean', THUMB, at(3.5))).toBe('Clean, 3.5 m from the mark. Next: try Pro and fly the landing yourself');
    // The Wall: the same rings since 0182 (it paid to 0.8 m and named the 2 m ring first), so Pro.
    expect(pointerText('clean', WALL, at(2.43))).toBe('Clean, 2.4 m from the mark. Next: try Pro and fly the landing yourself');
    expect(pointerText('clean', WALL, at(1.6))).toBe('Clean, 1.6 m from the mark. Next: try Pro and fly the landing yourself');
    // Read at the card's 0.1 m: 3.53 is the card's 3.5 (the mark Daily met), 2.03 is 2.0 (inside the 2 m ring).
    expect(pointerText('clean', THUMB, at(3.53))).toMatch(/^Clean, 3\.5 m from the mark/);
    expect(pointerText('clean', WALL, at(2.03))).toBe('Clean, 2.0 m from the mark. Next: try Pro and fly the landing yourself');
    for (const far of [3.56, 6.0]) for (const ctx of [THUMB, WALL]) expect(pointerText('clean', ctx, at(far))).toMatch(/slide onto the amber dot/);
    expect(pointerText('clean', THUMB)).toMatch(/slide onto the amber dot/);   // no flight read (a drill): as before
    // Keys, pads and classic touch keep their lines whatever the miss.
    // With no card (0261: tests/unit/pointer-clean.test.js has the card-aware lines) they quote the scorer's thresholds.
    // 0482: full marks within 1 m of the mark (0360: the 2 m bullseye).
    expect(pointerText('clean', KEY, at(2.4))).toBe('Clean. Next: a touchdown under 0.9 m/s, within 1 m of the mark');
    expect(pointerText('clean', TOUCH, at(2.4))).toBe('Clean. Next: a touchdown under 0.9 m/s, within 1 m of the mark');
    expect(pointerText('clean', PRO, at(2.4))).toBe('Clean. Next: under 0.9 m/s and within 1 m of the mark');
  });
  it('one thumb on the Lineup: a 360 names the call for two turns before the aim or Pro; a 720 keeps the aim, then Pro (0191)', () => {
    const LINEUP = { ...THUMB, course: 'lineup' };
    const fl = (padMiss, rollDeg) => ({ touch: { padMiss }, rollDeg });
    // Held from Go: one turn, 1.3 m off (production's Silver). The card names the call, not Pro.
    const held = pointerText('clean', LINEUP, fl(1.3, 361));
    expect(held).toBe('Clean, 1.3 m from the mark. Next: slide up on the run-up for two turns, then aim for the mark');
    expect(held).not.toMatch(/Pro/);
    expect(pointerText('clean', LINEUP, fl(4.2, 358))).toBe('Clean. Next: slide up on the run-up for two turns, then slide onto the amber dot');
    expect(pointerText('mark', LINEUP, fl(6, 360))).toBe('For Gold: slide up on the run-up for two turns, then hold in the air and slide onto the amber dot');
    // Two turns: unaimed names the aim, on the mark names Pro (as before).
    expect(pointerText('clean', LINEUP, fl(4.2, 721))).toBe('Clean. Next: hold in the air and slide onto the amber dot to land on the mark');
    expect(pointerText('clean', LINEUP, fl(1.0, 720))).toBe('Clean, 1.0 m from the mark. Next: try Pro and fly the landing yourself');
    expect(pointerText('mark', LINEUP, fl(6, 720))).toBe('Aim for the rings: holding the pad in the air, slide onto the amber dot');
    // The call is the thumb's: two thumbs, keys and Pro on the Lineup never hear it; the Show's 360 keeps Pro.
    for (const ctx of [{ ...TOUCH, course: 'lineup' }, { ...KEY, course: 'lineup' }, { ...PRO, course: 'lineup' }]) expect(pointerText('clean', ctx, fl(1.3, 360))).not.toMatch(/two turns/);
    expect(pointerText('clean', THUMB, fl(1.3, 360))).toMatch(/try Pro/);
    // The cut is the card's turn count (judge.js: Math.round(rollDeg / 360)): 539° is one turn, 540° two; an unread roll is as before.
    expect(pointerText('clean', LINEUP, fl(1.3, 539))).toMatch(/two turns/);
    expect(pointerText('clean', LINEUP, fl(1.3, 540))).toMatch(/try Pro/);
    expect(pointerText('clean', LINEUP, fl(1.3, NaN))).toMatch(/try Pro/);
    // No flight read: as before.
    expect(pointerText('clean', LINEUP)).toMatch(/slide onto the amber dot to land on the mark/);
  });
  it('picks the costliest fix', () => {
    expect(pickPointer([item('late-land'), item('tilt')], KEY)).toMatchObject({ id: 'late-land', better: '' });
  });
  it('never the same pointer a third time running: the next fix, or the drill for it', () => {
    const hist = ['late-land', 'late-land'];
    expect(pickPointer([item('late-land'), item('tilt')], KEY, { history: hist }).id).toBe('tilt');
    const only = pickPointer([item('late-land')], KEY, { history: hist });
    expect(only.id).toBe('drill:land');
    expect(only.text).toMatch(/Practice → 10 m up/);
    expect(pickPointer([item('late-land')], KEY, { history: ['tilt', 'late-land'] }).id).toBe('late-land');   // twice is fine
  });
  it('says so once it’s fixed', () => {
    const card = { facts: { jumped: true, sink: 3.1, clearance: 1.4 } }, lastCard = { facts: { jumped: true, sink: 5.2 } };
    expect(pickPointer([item('mark')], KEY, { history: ['late-land'], card, lastCard })).toMatchObject({ id: 'mark', better: 'Better: sink 3.1 m/s' });
    expect(pickPointer([item('late-land')], KEY, { history: ['late-land'], card, lastCard }).better).toBe('');   // still there
    expect(pickPointer([item('mark')], KEY, { history: ['late-land'], card, lastCard, crashed: true }).better).toBe('');   // a crash isn't better
    expect(pickPointer([item('mark')], KEY, { history: ['late-land'], card }).better).toBe('');   // 0487: no last number, nothing to beat
    expect(betterText('short', card)).toBe('Better: 1.4 m over the roofs');
  });
});

describe('the live pointer', () => {
  it('names the moment and the control', () => {
    expect(livePointer('release', KEY)).toBe('Let go now: press Space');
    expect(livePointer('release', TOUCH)).toBe('Let go now: tap RELEASE');
    expect(livePointer('land', KEY, (k) => `<kbd>${k}</kbd>`)).toBe('Land now: hold <kbd>Shift</kbd>');
    expect(livePointer('brake', PRO)).toBe('Brake now: hold Space');
    expect(livePointer('brake', { ...PRO, device: 'pad' })).toBe('Brake now: hold A');
  });
});

describe('one brake instruction per device and tier (audit 2026-10-30)', () => {
  it('braking is a hold on every tier, and the coach names the same controls', () => {
    for (const tier of ['assist', 'pro', 'advanced']) {
      const ctx = { ...KEY, tier };
      const brake = howtoRows(ctx).at(-1);
      expect(brake.phase).toBe('Brake');
      expect(brake.verb).toBe('hold');
      expect(brake.ctl).toBe(tier === 'assist' ? 'Shift' : 'Space');
      expect(livePointer('brake', ctx)).toMatch(/^Brake now: hold /);
    }
    expect(coachWords(KEY).land).toBe('LAND (Shift)');
    expect(coachWords({ ...PRO, device: 'pad' }).lift).toBe('LIFT (A)');
    expect(coachWords({ ...PRO, device: 'touch' }).lift).toBe('LIFT');
    expect(coachWords(THUMB).land).toBe('the pad');
  });
});

// 0496: on keys and a pad the Show's mark line names the key from the run's own touchdown (the coach's flight.touch: along =
// landZ − pad.z, the Show heads down −z, so < 0 is past the pad). ↓ / a stick pulled back is nose up: the fix for a long one.
describe('the mark line names the lean\'s key (0496)', () => {
  const touch = (along, x = 0) => ({ touch: { along, x, padMiss: Math.hypot(along, x), z: -30 + along, sink: 1, tilt: 0 } });
  it('long names ↓ (nose up), short names ↑ (nose down); a pad names its stick', () => {
    expect(pointerText('mark', KEY, touch(-12.8))).toBe('Aim for the rings: nose up (↓) above 5 m, then level');
    expect(pointerText('mark', KEY, touch(9, 2))).toBe('Aim for the rings: nose down (↑) above 5 m, then level');
    expect(pointerText('mark', PRO, touch(-8))).toBe('Aim for the rings: nose up (↓) above 5 m, then level');
    expect(pointerText('mark', PAD, touch(-8))).toBe('Aim for the rings: nose up (stick ↓) above 5 m, then level');
    expect(pointerText('mark', PAD, touch(8))).toBe('Aim for the rings: nose down (stick ↑) above 5 m, then level');
  });
  it('a wide miss, no touchdown, two thumbs, one thumb, Advanced and the other courses keep their lines', () => {
    const plain = 'Aim for the rings: lean toward the pad above 5 m, then level';
    expect(pointerText('mark', KEY, touch(-3, 6))).toBe(plain);
    expect(pointerText('mark', KEY, touch(-6.01, 6.04))).toBe(plain);   // both print 6.0: the sheet's title says Wide, as here
    expect(pointerText('mark', KEY, null)).toBe(plain);
    expect(pointerText('mark', KEY, { touch: null })).toBe(plain);
    expect(pointerText('mark', TOUCH, touch(-8))).toBe(plain);
    expect(pointerText('mark', { ...KEY, tier: 'advanced' }, touch(-8))).toBe(plain);
    expect(pointerText('mark', { ...KEY, course: 'wall' }, touch(-8))).toBe(plain);
    expect(pointerText('mark', THUMB, touch(-8))).toBe('Aim for the rings: holding the pad in the air, slide onto the amber dot');
  });
});

// 0498: on a Show card no pointer line, How to fly row or Better line names "the Wall" (another event); the Wall keeps it.
describe('0498: the Show\'s pointer lines call the curl the curl', () => {
  const ids = ['fell-off', 'stopped-climb', 'no-release', 'early-release', 'short', 'no-brake', 'late-land', 'late-brake', 'ran-out', 'late-roll', 'over-roll', 'no-roll', 'tilt', 'mark', 'gas', 'flipped', 'clean', 'row', 'no-lift', 'crash', 'pad-lift'];
  const ctxs = [KEY, PAD, TOUCH, THUMB, PRO, { ...KEY, tier: 'advanced' }];
  it('show: no pointer, How to fly row or pause row names the Wall', () => {
    for (const ctx of ctxs) {
      for (const id of ids) expect(pointerText(id, ctx) || '', `${id} ${ctx.device}/${ctx.scheme}/${ctx.tier}`).not.toMatch(/\bthe Wall\b/);
      for (const r of howtoRows(ctx)) expect(r.what).not.toMatch(/\bthe Wall\b/);
      for (const r of pauseRows(ctx)) expect(r.text).not.toMatch(/\bthe Wall\b/);
    }
    expect(howtoRows(THUMB)[0].what).toMatch(/up the curl/);
    expect(pointerText('fell-off', THUMB)).toMatch(/^Stay on the curl/);
    expect(pointerText('pad-lift', KEY)).toMatch(/to the curl,/);
  });
  it('wall: the same lines keep the Wall', () => {
    const W = { ...THUMB, course: 'wall' }, WK = { ...KEY, course: 'wall' };
    expect(howtoRows(W)[0].what).toMatch(/up the Wall/);
    expect(howtoRows(WK)[0].what).toMatch(/up the Wall/);
    expect(pointerText('fell-off', W)).toMatch(/^Stay on the Wall/);
    expect(pointerText('pad-lift', WK)).toMatch(/to the Wall,/);
  });
  it('Better reads the course: up the curl on the Show, up the Wall on the Wall', () => {
    expect(betterText('stopped-climb', { course: 'show', facts: { height: 9.4 } })).toBe('Better: 9.4 m up the curl');
    expect(betterText('stopped-climb', { course: 'wall', facts: { height: 9.4 } })).toBe('Better: 9.4 m up the Wall');
    const show = (f) => ({ course: 'show', facts: { course: 'show', crossedRow: null, ...f } });
    expect(pickPointer([{ id: 'mark' }], KEY, { history: ['stopped-climb'], card: show({ height: 9.4 }), lastCard: show({ height: 3 }) }).better).toBe('Better: 9.4 m up the curl');
  });
});
