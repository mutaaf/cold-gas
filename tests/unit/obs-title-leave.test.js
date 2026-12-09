import { describe, it, expect } from 'vitest';
import { createTitleLeave } from '../../src/obs/title-leave.js';
import { PLAY_EVENTS, LEAVE_EVENTS, DWELL_EVENTS, dwellOf } from '../../src/obs/signature.js';
import { cleanObs } from '../../src/worker/obs.js';

// 0143: a visit that ends on the title. Counts only, once per page load.
const counter = () => {
  const n = {};
  return { n, play: (k) => { n[k] = (n[k] || 0) + 1; } };
};

describe('title-leave (0143)', () => {
  it('a load that never taps Jump and goes counts one title-left and one reason', () => {
    const c = counter(), t = createTitleLeave(c.play);
    expect(t.leave({ mode: 'title' })).toBe('left-title');
    expect(t.leave({ mode: 'title' })).toBeNull();   // the page hides again (pagehide, bfcache): at most once a load
    expect(c.n).toEqual({ 'title-left': 1, 'left-title': 1, 'dwell-fast': 1 });
  });

  it('names the one reason: the how-to card, a start waiting, the title not drawn, or nothing', () => {
    const why = (s) => createTitleLeave(() => {}).leave({ mode: 'title', ...s });
    expect(why({ howto: true, starting: true, drawn: false })).toBe('left-howto');
    expect(why({ starting: true, drawn: false })).toBe('left-starting');
    expect(why({ drawn: false })).toBe('left-booting');
    expect(why({ drawn: true })).toBe('left-title');
    for (const r of ['left-howto', 'left-starting', 'left-booting', 'left-title']) expect(LEAVE_EVENTS).toContain(r);
  });

  it('a load that reaches a run counts no title-left, however it leaves', () => {
    const c = counter(), t = createTitleLeave(c.play);
    t.jumpTap(); t.ran();
    expect(t.leave({ mode: 'title' })).toBeNull();
    expect(c.n).toEqual({ 'jump-tap': 1 });
  });

  it('jump-tap counts once a load, and never after a run', () => {
    const c = counter(), t = createTitleLeave(c.play);
    t.jumpTap(); t.jumpTap(); t.jumpTap();
    expect(c.n['jump-tap']).toBe(1);
    const d = counter(), u = createTitleLeave(d.play);
    u.ran(); u.jumpTap();
    expect(d.n).toEqual({});
  });

  it('a page left off the title (Free Drive, the Sandbox, a drill, the reference) is no title-left', () => {
    const c = counter(), t = createTitleLeave(c.play);
    for (const mode of ['drive', 'countdown', 'live', 'results', 'replay']) expect(t.leave({ mode })).toBeNull();
    expect(c.n).toEqual({});
  });

  it('a load that got past the title once (Free Drive, a drill, the reference) and is back on it is no title-left', () => {
    const c = counter(), t = createTitleLeave(c.play);
    t.mode('title'); t.mode('drive'); t.mode('title');
    expect(t.leave({ mode: 'title' })).toBeNull();
    expect(c.n).toEqual({});
  });

  it('a page hidden on the title that comes back and plays takes its leave back once (title-back)', () => {
    const c = counter(), t = createTitleLeave(c.play);
    expect(t.leave({ mode: 'title' })).toBe('left-title');   // hidden (an app switch, the back-forward cache)
    t.mode('title');
    expect(c.n['title-back'] ?? 0).toBe(0);
    t.jumpTap(); t.mode('countdown'); t.ran(); t.mode('live'); t.mode('title'); t.mode('countdown');
    expect(t.leave({ mode: 'title' })).toBeNull();
    expect(c.n).toEqual({ 'title-left': 1, 'left-title': 1, 'dwell-fast': 1, 'jump-tap': 1, 'title-back': 1, 'dwell-fast-back': 1 });
  });

  it('the Worker keeps the new names and drops look-alikes', () => {
    for (const k of ['jump-tap', 'title-left', 'title-back', ...LEAVE_EVENTS]) expect(PLAY_EVENTS).toContain(k);
    const b = { v: 1, build: 'abc1234', dc: 'phone-mid', tier: 'high', scale: 0, errs: [], fr: null, rec: [], br: [], auto: false,
      play: { 'jump-tap': 1, 'title-left': 1, 'left-booting': 1, 'left-later': 1, 'title-left2': 3 } };
    expect(cleanObs(b).play).toEqual({ 'jump-tap': 1, 'title-left': 1, 'left-booting': 1 });
  });
});

// 0445: how long the title was up (on the page's visible clock) before a visit that never played went.
describe('title-leave dwell (0445)', () => {
  const clock = (t0 = 0) => { const c = { t: t0, now: () => c.t }; return c; };
  const leaveAfter = (ms) => {
    const k = clock(1000), c = counter(), t = createTitleLeave(c.play, k.now);
    t.drawn(); k.t += ms;
    t.leave({ mode: 'title' });
    return c.n;
  };

  it('buckets the edges: under 3 s fast, 3 to 10 s mid, over 10 s long', () => {
    expect(dwellOf(0)).toBe('dwell-fast');
    expect(dwellOf(2900)).toBe('dwell-fast');
    expect(dwellOf(2999.9)).toBe('dwell-fast');
    expect(dwellOf(3000)).toBe('dwell-mid');
    expect(dwellOf(10000)).toBe('dwell-mid');
    expect(dwellOf(10000.1)).toBe('dwell-long');
    expect(dwellOf(600000)).toBe('dwell-long');
    expect(leaveAfter(2900)).toEqual({ 'title-left': 1, 'left-title': 1, 'dwell-fast': 1 });
    expect(leaveAfter(3000)).toEqual({ 'title-left': 1, 'left-title': 1, 'dwell-mid': 1 });
    expect(leaveAfter(10000)).toEqual({ 'title-left': 1, 'left-title': 1, 'dwell-mid': 1 });
    expect(leaveAfter(10001)).toEqual({ 'title-left': 1, 'left-title': 1, 'dwell-long': 1 });
  });

  it('counts from the title being drawn, not from the page load', () => {
    const k = clock(), c = counter(), t = createTitleLeave(c.play, k.now);
    k.t = 20000; t.drawn();          // 20 s of boot first
    k.t = 21000; t.drawn();          // drawn again (a second ready): the first one stands
    k.t = 22500;
    t.leave({ mode: 'title' });
    expect(c.n['dwell-fast']).toBe(1);
  });

  it('runs on the visible clock: time hidden before the title was drawn or left does not count', () => {
    const k = clock(), c = counter(), t = createTitleLeave(c.play, k.now);
    t.visible(false);                // opened in a background tab
    t.drawn(); k.t = 60000;          // drawn while hidden: the clock waits
    t.visible(true); k.t = 62000;    // two seconds in view
    t.visible(true); k.t = 63000;    // a repeated visible changes nothing
    t.leave({ mode: 'title' });      // 3 s visible
    expect(c.n['dwell-mid']).toBe(1);
    expect(c.n['dwell-long']).toBeUndefined();
  });

  it('a hide that the page reports before the leave stops the clock at the hide', () => {
    const k = clock(), c = counter(), t = createTitleLeave(c.play, k.now);
    t.drawn(); k.t = 2000;
    t.visible(false); k.t = 50000;   // the visibility handler ran first
    t.leave({ mode: 'title' });
    expect(c.n).toEqual({ 'title-left': 1, 'left-title': 1, 'dwell-fast': 1 });
  });

  it('a leave before the title was drawn (booting) is a 0 s dwell: one dwell for every title-left', () => {
    const k = clock(), c = counter(), t = createTitleLeave(c.play, k.now);
    k.t = 9000;
    expect(t.leave({ mode: 'title', drawn: false })).toBe('left-booting');
    expect(c.n).toEqual({ 'title-left': 1, 'left-booting': 1, 'dwell-fast': 1 });
  });

  it('one dwell per load that left the title; none for a load that played; a load that came back and played takes its dwell back', () => {
    const k = clock(), c = counter(), t = createTitleLeave(c.play, k.now);
    t.drawn(); k.t = 12000;
    t.leave({ mode: 'title' }); t.leave({ mode: 'title' });
    expect(c.n['dwell-long']).toBe(1);
    t.ran();
    expect(c.n['dwell-long-back']).toBe(1);
    t.mode('drive');
    expect(c.n['dwell-long-back']).toBe(1);   // once
    const d = counter(), u = createTitleLeave(d.play, k.now);
    u.drawn(); u.jumpTap(); u.ran(); k.t += 30000;
    expect(u.leave({ mode: 'title' })).toBeNull();
    for (const n of [...DWELL_EVENTS, ...DWELL_EVENTS.map((x) => `${x}-back`)]) expect(d.n[n]).toBeUndefined();
  });

  it('counts only: the events are fixed names the Worker keeps, no time leaves the device', () => {
    const all = [...DWELL_EVENTS, ...DWELL_EVENTS.map((x) => `${x}-back`)];
    expect(all).toEqual(['dwell-fast', 'dwell-mid', 'dwell-long', 'dwell-fast-back', 'dwell-mid-back', 'dwell-long-back']);
    for (const n of all) expect(PLAY_EVENTS).toContain(n);
    const k = clock(), seen = [], t = createTitleLeave((n) => seen.push(n), k.now);
    t.drawn(); k.t = 4321.5; t.leave({ mode: 'title' });
    for (const n of seen) expect(typeof n).toBe('string');
    expect(seen.join(' ')).not.toMatch(/\d{2}/);
    const b = { v: 1, build: 'abc1234', dc: 'phone-mid', tier: 'high', scale: 0, errs: [], fr: null, rec: [], br: [], auto: false,
      play: { 'dwell-mid': 1, 'dwell-mid-back': 1, 'dwell-4321': 1, 'dwell-slow': 1 } };
    expect(cleanObs(b).play).toEqual({ 'dwell-mid': 1, 'dwell-mid-back': 1 });
  });
});
