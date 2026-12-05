// 0364: a first Post is one tap. The Post button offers three letters the crew could call you; every suggestion is three
// capitals, ours (no brand: the quest gate's BRANDS, plus three-letter makes, teams and companies a callsign could
// collide with) and nothing rude, and the pick is deterministic for a day and a run.
import { describe, it, expect } from 'vitest';
import { CALLSIGNS, suggestCallsign, callsignFor } from '../../src/callsigns.js';
import { BRANDS } from '../../src/build/quest-schema.js';

// Three-letter strings a callsign must never be: makes and marques, broadcasters, companies, and the rude or hateful.
// (Tickers and short names count: MRK, THR, PCH, GLD, GAP were swapped out in review, and HNG, BLW read as slang.)
const NEVER = new Set(('BMW KIA GMC RAM AMC AMG BYD NIO TVR VAZ UAZ ZIL GAZ JAC ' +
  'ABC BBC CBS CNN HBO NBC FOX KFC UPS DHL IBM AMD HTC SNK MRK THR PCH GLD GAP ' +
  'ASS ARS FUK FUC FCK FKU KKK NIG NGR FAG GAY SEX CUM TIT TTS DIE KYS WTF NAZ SSS POO PEE PIS XXX JEW GOD HOE SUX SUK DIK DIC COK GUN WAR KIL HNG BLW').split(' '));

describe('callsigns (0364)', () => {
  it('has about forty, all different, each three capitals', () => {
    expect(CALLSIGNS.length).toBeGreaterThanOrEqual(36);
    expect(new Set(CALLSIGNS).size).toBe(CALLSIGNS.length);
    for (const c of CALLSIGNS) expect(c).toMatch(/^[A-Z]{3}$/);
  });

  it('never names a brand, a company or anything rude', () => {
    for (const w of NEVER) expect(w).toMatch(/^[A-Z]{3}$/);   // the blocklist is the same shape as a callsign
    for (const c of CALLSIGNS) {
      expect(BRANDS.test(c), c).toBe(false);
      expect(NEVER.has(c), c).toBe(false);
    }
  });

  it('is deterministic for a day and a run, and always one of the list', () => {
    for (let day = 20700; day < 20760; day++) {
      for (const n of [0, 1, 2399, 5120, 9999]) {
        const s = suggestCallsign(day, n);
        expect(CALLSIGNS).toContain(s);
        expect(suggestCallsign(day, n)).toBe(s);
      }
    }
    const run = { tick: 3021 };
    const now = 20770 * 86_400_000 + 3_600_000;
    expect(callsignFor(run, now)).toBe(suggestCallsign(20770, 3021));
    expect(callsignFor(run, now + 3_600_000)).toBe(callsignFor(run, now));   // the same UTC day, the same letters
  });

  it("spreads over the list, so one day's players rarely share a suggestion", () => {
    const seen = new Set();
    for (let n = 2000; n < 2400; n++) seen.add(suggestCallsign(20770, n));
    expect(seen.size).toBe(CALLSIGNS.length);
  });
});
