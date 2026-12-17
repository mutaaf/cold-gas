// 0365: the funnel says what a returning visit followed (the last decided run landed or wrecked, or a Post). Counts only:
// one local flag (coldgas_last_end: kind|UTC day), read once by the next day's visit and cleared. No ids, no clock beyond the UTC day.
import { describe, it, expect } from 'vitest';
import { markEnd, takeReturn, LAST_END_KEY, RETURN_EVENTS } from '../../src/obs/last-end.js';
import { PLAY_EVENTS } from '../../src/obs/signature.js';
import { createRunEnd } from '../../src/obs/run-end.js';

const mem = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};
const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
const DAY_N = Date.UTC(2026, 11, 16, 22, 30), DAY_N1 = Date.UTC(2026, 11, 17, 6, 0), DAY_N3 = Date.UTC(2026, 11, 19, 6, 0);

describe('0365: the return after a landing, a wreck or a Post', () => {
  it('a landing on day N, then a visit on day N+1, names return-landed once and clears the flag', () => {
    const s = mem();
    markEnd(s, 'landed', DAY_N);
    expect(s.getItem(LAST_END_KEY)).toBe('landed|2026-12-16');
    expect(takeReturn(s, DAY_N1)).toBe('return-landed');
    expect(s.getItem(LAST_END_KEY)).toBe(null);
    expect(takeReturn(s, DAY_N1)).toBe(null);   // never twice for one visit (or a second load that day)
  });

  it('the last end wins: a Post after the landing, a wreck after the Post', () => {
    const s = mem();
    markEnd(s, 'landed', DAY_N); markEnd(s, 'post', DAY_N);
    expect(takeReturn(s, DAY_N3)).toBe('return-post');   // days later is still a return after it
    markEnd(s, 'post', DAY_N); markEnd(s, 'wreck', DAY_N);
    expect(takeReturn(s, DAY_N1)).toBe('return-wreck');
  });

  it('a run decided after UTC midnight in a tab opened the day before still names the next visit\'s return', () => {
    const s = mem();
    markEnd(s, 'landed', DAY_N1);   // the tab opened on day N; this landing came after midnight
    expect(takeReturn(s, DAY_N1)).toBe('return-landed');   // the next load that day is a return (seen day N)
  });

  it('no flag, no count; garbage counts nothing (and is cleared)', () => {
    const s = mem();
    expect(takeReturn(s, DAY_N1)).toBe(null);
    for (const v of ['sold|2026-12-16', 'landed|yesterday', 'landed', '']) {
      s.setItem(LAST_END_KEY, v);
      expect(takeReturn(s, DAY_N1), v).toBe(null);
      expect(s.getItem(LAST_END_KEY)).toBe(null);
    }
    markEnd(s, 'quit', DAY_N);   // not a decided end: nothing written
    expect(s.getItem(LAST_END_KEY)).toBe(null);
  });

  it('storage blocked or missing: nothing thrown, nothing counted', () => {
    expect(() => markEnd(blocked, 'landed', DAY_N)).not.toThrow();
    expect(takeReturn(blocked, DAY_N1)).toBe(null);
    expect(() => markEnd(null, 'post')).not.toThrow();
    expect(takeReturn(null)).toBe(null);
  });

  it('every new name is on the Worker\'s allow-list (PLAY_EVENTS)', () => {
    expect(RETURN_EVENTS).toEqual(['return-landed', 'return-wreck', 'return-post']);
    for (const n of RETURN_EVENTS) expect(PLAY_EVENTS).toContain(n);
  });

  it('a decided card marks the end (landed or wreck); a quit or a dropped run marks nothing', () => {
    const marks = [], run = { course: 'show', phase: 'done' };
    const end = createRunEnd(() => {}, () => [], (fn) => fn(), (k) => marks.push(k));
    end.start(run); end.settle(run, { facts: { crashed: false }, tier: 'assist' }, false);
    end.start(run); end.settle(run, { facts: { crashed: true }, tier: 'assist' }, false);
    end.start(run); end.settle(run, null, true);
    end.start(run); end.drop(); end.settle(run, { facts: { crashed: false } }, false);
    expect(marks).toEqual(['landed', 'wreck']);
  });
});
