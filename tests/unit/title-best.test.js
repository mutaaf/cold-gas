// 0341: a returning player's title shows their best on the selected course, one quiet line to beat
// ("Your best 71.4 · Assist"). It reads the medal store (src/medals.js, localStorage on this device), never the network,
// and only a landed run is a best: a wreck or a run that never jumped leaves the line hidden.
import { describe, it, expect, beforeEach } from 'vitest';
import { MEDAL_KEY, getMedals, recordRun, titleBest, titleBestText, _resetMedalCache } from '../../src/medals.js';

function fakeStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => m.delete(k) };
}

describe('the title\'s best line (0341)', () => {
  beforeEach(() => { globalThis.localStorage = fakeStorage(); _resetMedalCache(); });

  it('a fresh device has no best line on any course', () => {
    for (const c of ['show', 'wall', 'lineup']) {
      expect(titleBest(c, 'assist')).toBe(null);
      expect(titleBestText(c, 'assist')).toBe('');
    }
  });

  it('a landed run is the best on its course and tier; the line names the tier', () => {
    recordRun('show', 'assist', 71.4, { landed: true });
    expect(titleBest('show', 'assist')).toEqual({ total: 71.4, tier: 'assist' });
    expect(titleBestText('show', 'assist')).toBe('Your best 71.4 · Assist');
    expect(titleBest('wall', 'assist')).toBe(null);   // switching the course switches the number
    recordRun('wall', 'assist', 88.25, { landed: true });
    expect(titleBestText('wall', 'assist')).toBe('Your best 88.3 · Assist');
    expect(titleBestText('show', 'assist')).toBe('Your best 71.4 · Assist');
  });

  it('a wreck or a run that never landed is no best (and keeps an earlier landed best)', () => {
    recordRun('lineup', 'assist', 12.5, { landed: false });
    expect(getMedals('lineup', 'assist').best).toBe(null);
    expect(titleBest('lineup', 'assist')).toBe(null);
    recordRun('lineup', 'assist', 80, { landed: true });
    recordRun('lineup', 'assist', 30, { landed: false });
    expect(titleBestText('lineup', 'assist')).toBe('Your best 80.0 · Assist');
  });

  it('the selected tier first; else the best this device has landed on the course, with its tier', () => {
    recordRun('show', 'pro', 90.1, { landed: true });
    expect(titleBestText('show', 'assist')).toBe('Your best 90.1 · Pro');   // nothing on Assist yet: Pro's, named
    recordRun('show', 'advanced', 92, { landed: true });
    expect(titleBestText('show', 'assist')).toBe('Your best 92.0 · Advanced');
    recordRun('show', 'assist', 70, { landed: true });
    expect(titleBestText('show', 'assist')).toBe('Your best 70.0 · Assist');   // the tier the next run flies
    expect(titleBestText('show', 'pro')).toBe('Your best 90.1 · Pro');
  });

  it('reads back from storage and ignores junk', () => {
    globalThis.localStorage.setItem(MEDAL_KEY, JSON.stringify({ 'wall:assist': 64.2, 'show:assist': 'x', 'lineup:pro': 101 }));
    _resetMedalCache();
    expect(titleBestText('wall', 'assist')).toBe('Your best 64.2 · Assist');
    expect(titleBest('show', 'assist')).toBe(null);
    expect(titleBest('lineup', 'assist')).toBe(null);
  });
});
