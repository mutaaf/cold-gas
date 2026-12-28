// 0501 (and 0260): one predicate says "a new personal best": the share card's "New best" and the landed card's Share
// button both read S.pb, which src/main.js sets from isNewBest (no second copy of the rule).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { isNewBest } from '../../src/medals.js';

describe('0501 isNewBest', () => {
  it('a first landing on an event and tier is a new best', () => { expect(isNewBest(null, 71.4, true)).toBe(true); });
  it('a landing above the best held before is a new best', () => { expect(isNewBest(88.1, 88.2, true)).toBe(true); });
  it('a tie or a lower landing is not', () => {
    expect(isNewBest(88.2, 88.2, true)).toBe(false);
    expect(isNewBest(88.2, 80, true)).toBe(false);
  });
  it('a wreck or a run that never jumped is never a best, whatever its score', () => {
    expect(isNewBest(null, 95, false)).toBe(false);
    expect(isNewBest(40, 95, false)).toBe(false);
  });
  it('a non-number total is not a best', () => { expect(isNewBest(null, NaN, true)).toBe(false); });
  it('main.js decides S.pb and the Share button from this predicate only', () => {
    const src = readFileSync(new URL('../../src/main.js', import.meta.url), 'utf8');
    expect(src).toMatch(/S\.pb = isNewBest\(/);
    expect(src).toMatch(/sheetShare\.classList\.toggle\('pb', !!S\.pb/);
    expect(src).not.toMatch(/S\.card\.total > prior/);
  });
});
