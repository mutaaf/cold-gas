// 0495: the one line under the score never contradicts itself. A run that earns gold for the first time reads
// "New Gold · beat your best" (not "New Gold · Gold held · beat your best": "held" claims the gold came before).
// A repeat gold still says "Gold held · beat your best"; a new silver or bronze still names the next bar.
import { describe, it, expect, beforeEach } from 'vitest';
import { MEDALS, recordRun, medalNote, _resetMedalCache } from '../../src/medals.js';

function fakeStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

describe('0495 the medal note under the score', () => {
  beforeEach(() => { globalThis.localStorage = fakeStorage(); _resetMedalCache(); });

  it('a first gold reads exactly "New Gold · beat your best"', () => {
    for (const course of Object.keys(MEDALS)) for (const tier of Object.keys(MEDALS[course])) {
      _resetMedalCache(); globalThis.localStorage = fakeStorage();
      const gold = MEDALS[course][tier][2];
      const rec = recordRun(course, tier, gold + 0.3);
      expect(rec.isNew).toBe(true);
      expect(medalNote(course, tier, gold + 0.3, rec)).toBe('New Gold · beat your best');
    }
  });

  it('a first gold over an earlier silver is still just "New Gold · beat your best"', () => {
    recordRun('show', 'assist', 91);
    const rec = recordRun('show', 'assist', 95);
    expect(rec.isNew).toBe(true);
    expect(medalNote('show', 'assist', 95, rec)).toBe('New Gold · beat your best');
  });

  it('a second gold run (not new) keeps "Gold held · beat your best" and never says New', () => {
    recordRun('show', 'assist', 95);
    const rec = recordRun('show', 'assist', 94.9);
    expect(rec.isNew).toBe(false);
    expect(medalNote('show', 'assist', 94.9, rec)).toBe('Gold run · Gold held · beat your best');
  });

  it('a run below the held medal and a wreck read as before', () => {
    recordRun('show', 'assist', 95);
    let rec = recordRun('show', 'assist', 91);
    expect(medalNote('show', 'assist', 91, rec)).toBe('Silver run · Gold held · beat your best');
    rec = recordRun('show', 'assist', 96, { landed: false });
    expect(medalNote('show', 'assist', 96, rec)).toBe('Gold held · beat your best');
  });

  it('a new silver and a new bronze still name the next bar', () => {
    let rec = recordRun('show', 'assist', 81);
    expect(medalNote('show', 'assist', 81, rec)).toBe('New Bronze · Silver at 90 · 9.0 to go');
    rec = recordRun('show', 'assist', 91.5);
    expect(medalNote('show', 'assist', 91.5, rec)).toBe('New Silver · Gold at 94.7 · 3.2 to go');
  });

  it('no record (a bare render) falls back to the next-target text alone', () => {
    expect(medalNote('show', 'assist', 50, null)).toBe('Bronze at 80 · 30.0 to go');
  });

  // 0505: a run below the best measures the next medal from the best, not from this run.
  it('a no-climb under a bronze best of 87.3 reads the best\'s gap: "Silver at 90 · 2.7 to go"', () => {
    recordRun('show', 'assist', 87.3);
    const rec = recordRun('show', 'assist', 11.7, { landed: false });
    expect(medalNote('show', 'assist', 11.7, rec)).toBe('Silver at 90 · 2.7 to go');
  });

  it('a landed run below the best (85.7 under 87.3) still measures from the best', () => {
    recordRun('show', 'assist', 87.3);
    const rec = recordRun('show', 'assist', 85.7);
    expect(medalNote('show', 'assist', 85.7, rec)).toBe('Bronze run · Silver at 90 · 2.7 to go');
  });

  it('a wreck that scores above the best does not count, so it measures from the best too', () => {
    recordRun('show', 'assist', 87.3);
    const rec = recordRun('show', 'assist', 89.5, { landed: false });
    expect(medalNote('show', 'assist', 89.5, rec)).toBe('Silver at 90 · 2.7 to go');
  });

  it('a new best with no new medal measures from this run (now the best)', () => {
    recordRun('show', 'assist', 82);
    const rec = recordRun('show', 'assist', 87.3);
    expect(rec.isNew).toBe(false);
    expect(medalNote('show', 'assist', 87.3, rec)).toBe('Bronze run · Silver at 90 · 2.7 to go');
  });

  it('a run below a best that holds a higher medal measures from the best', () => {
    recordRun('show', 'assist', 91);
    const rec = recordRun('show', 'assist', 85);
    expect(medalNote('show', 'assist', 85, rec)).toBe('Bronze run · Gold at 94.7 · 3.7 to go');
  });

  it('a bare render and a non-finite total under a stored best measure from the best', () => {
    recordRun('show', 'assist', 87.3);
    expect(medalNote('show', 'assist', 40, null)).toBe('Silver at 90 · 2.7 to go');
    const rec = recordRun('show', 'assist', NaN);
    expect(rec.counted).toBe(false);
    expect(medalNote('show', 'assist', NaN, rec)).toBe('Silver at 90 · 2.7 to go');
  });
});
