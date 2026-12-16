// 0135: every Daily objective can be met by the players who fly its course the way they fly it (the Show and the Wall on
// one thumb, the Lineup too since 0181, Pro on the keys: scripts/lib/daily-reach.mjs). A small seeded sample of each
// population (n 40, seed 12345) flies every objective's course; each objective must be met by at least 30 % of it.
// scripts/daily-reach.mjs prints the full table (n 150).
import { describe, it, expect, beforeAll } from 'vitest';
import { reach, populationOf, HAND, cards, touchProReach } from '../../scripts/lib/daily-reach.mjs';
import { OBJECTIVES, evaluate, goalOf, missLine } from '../../src/daily.js';

const FLOOR = 0.3;

describe('the Daily is in reach (0135)', () => {
  let rows;
  beforeAll(() => { rows = reach({ n: 40, seed: 12345 }); }, 300_000);   // 240 flights: ≈ 50 s alone

  it('measures every objective, each on its own population', () => {
    expect(rows.filter((r) => !r.form).map((r) => r.id)).toEqual(OBJECTIVES.map((o) => o.id));
    for (const r of rows) expect(r.n).toBe(40);
    expect(populationOf(OBJECTIVES.find((o) => o.id === 'pro-wall'))).toBe('pro');
    expect(populationOf(OBJECTIVES.find((o) => o.id === 'mark-lineup'))).toBe('thumb');   // 0181
    expect(populationOf(OBJECTIVES.find((o) => o.id === 'gas-show'))).toBe('thumb');
  });

  it(`every objective is met by at least ${FLOOR * 100} % of the players who fly it`, () => {
    const low = rows.filter((r) => r.share < FLOOR).map((r) => `${r.id} ${r.met}/${r.n} (${r.population})`);
    expect(low).toEqual([]);
  });

  // 0218: a Lineup day by hand is its `hand` form, held to the floor above on the keys and on two thumbs; and on the keys
  // it is no gift either (the ticket's 30–70 % at n 150; this sample of 40 gets a little room on top).
  it('a Lineup day by hand: met by the keys and two thumbs, and not by every keys player', () => {
    const hand = rows.filter((r) => r.form === 'hand');
    expect(hand.map((r) => `${r.id} ${r.population}`).sort()).toEqual(['mark-lineup keys', 'mark-lineup touch', 'roll-lineup keys', 'roll-lineup touch']);
    expect(Object.keys(HAND).sort()).toEqual(['keys', 'touch']);
    for (const r of hand) {
      expect(r.n).toBe(40);
      expect(r.met, `${r.id} ${r.population}`).toBeGreaterThan(0);
      if (r.population === 'keys') expect(r.share).toBeLessThanOrEqual(0.75);
    }
  });

  it('the one-thumb mark, skim, 90+ and gas days still leave some short: a better flight is still worth more (0200)', () => {
    // 0200: gas-show is back. 0190 took the Show to 145/150 over "more than 25 %"; "more than 26 %" is 95/150 (n 150).
    // 0478: the slide onto the mark took "more than 26 %" to 128/150; "more than 28 %" is 55/150.
    for (const id of ['mark-show', 'skim-show', 'ninety-show', 'gas-show', 'stick-wall']) expect(rows.find((r) => r.id === id).share, id).toBeLessThan(1);
  });

  // 0200: a ceiling as well as the floor, so a sim change that turns a Daily into a gift goes red in the PR that makes it.
  // The ticket's band is 30–70 % at n 150 (scripts/daily-reach.mjs); this sample of 40 gets room on top. 0452 emptied the
  // gifts (scratch-show and soft-wall measured what the computer does: every careful thumb met them): no day is exempt.
  const CEILING = 0.8;   // n 150: mark-show and ninety-show 69 %, the highest; this sample has them at 30/40
  it(`no Daily is a gift: every objective leaves more than ${Math.round((1 - CEILING) * 100)} % of its players short`, () => {
    const high = rows.filter((r) => !r.form && r.share > CEILING).map((r) => `${r.id} ${r.met}/${r.n}`);
    expect(high).toEqual([]);
    for (const id of ['gas-show', 'stick-wall', 'hang-wall', 'skim-mark-show']) expect(rows.find((r) => r.id === id).share, id).toBeLessThanOrEqual(0.7);
  });
});

// 0453: a Daily never contradicts the sheet's verdict. "Stuck it" (84+) and "Perfect 10" (92+, inside the Wall's 4 m ring)
// are the sheet's words (src/sim/judge.js); a day whose bar sits above them can't say "stick" or "perfect" in its goal or
// its miss, or a flight the sheet calls stuck is told it didn't stick it (83 of 150 careful thumbs on the Wall, 0200's day).
describe('the Daily agrees with the sheet\'s verdict (0453)', () => {
  const VERDICT_WORDS = /\bstick|\bstuck|perfect/i;
  const ctx = { device: 'touch', scheme: 'thumb', tier: 'assist' };
  let wall;
  beforeAll(() => { wall = cards('thumb', 'wall', 40, 12345); }, 120_000);

  it('on the careful one-thumb Wall, no flight the sheet calls stuck or perfect misses a Daily that says it', () => {
    const contradicted = [];
    let praised = 0;
    for (const o of OBJECTIVES.filter((x) => x.course === 'wall')) {
      for (const c of wall) {
        if (!/^(Stuck it|Perfect 10)$/.test(c.verdict)) continue;
        praised++;
        const r = evaluate(o, c, 'wall', ctx);
        if (r.ok) continue;
        const words = `${goalOf(o, ctx)} · ${missLine(o, r, ctx)}`;
        if (VERDICT_WORDS.test(words)) contradicted.push(`${o.id}: ${c.verdict} ${c.total} → ${words}`);
      }
    }
    expect(praised).toBeGreaterThan(0);
    expect(contradicted).toEqual([]);
  });
});

// 0468: Pro on the touch pad, as a one-thumb phone meets it from the sheet's "Try it on Pro": measured beside the table
// (scripts/daily-reach.mjs prints it; n 150: 48/150, 32 %, against the keys' 65/150). Measured, not held to a floor.
describe('Pro on the touch pad is measured (0468)', () => {
  it('every Pro objective has a touch-Pro row', () => {
    const touch = touchProReach({ n: 20, seed: 12345 });
    expect(touch.map((r) => r.id)).toEqual(OBJECTIVES.filter((o) => o.tier === 'pro').map((o) => o.id));
    for (const r of touch) {
      expect(r).toMatchObject({ population: 'touchPro', n: 20 });
      expect(r.met).toBeGreaterThanOrEqual(0);
      expect(r.met).toBeLessThanOrEqual(20);
    }
  }, 120_000);
});
