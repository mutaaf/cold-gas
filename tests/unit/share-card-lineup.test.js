import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import { createRun, stepRun } from '../../src/sim/run.js';
import { createAutopilot } from '../../src/sim/autopilot.js';
import { scoreRun } from '../../src/sim/judge.js';
import { shareText, shareFacts, eventLabel } from '../../src/share-card.js';
import { setUnits } from '../../src/units.js';

// 0377: scoreLineup's card carries no course, so the share text said "on the range" and the drawn card's event label
// (top right) was blank on every Lineup share. Both read the course through stunt-name.js courseOf now. The three
// references are flown here as the critic flew them (docs/critique/2026-11-29-1537/share-text.mjs.txt).
const cards = {};
beforeAll(() => {
  for (const course of ['show', 'wall', 'lineup']) {
    const run = createRun(course); const ap = createAutopilot(course);
    while (run.phase !== 'done') stepRun(run, ap(run));
    cards[course] = scoreRun(run.t, { assist: true });
  }
}, 120_000);

describe('a Lineup share names the Lineup (0377)', () => {
  afterEach(() => setUnits('us', { persist: false }));

  it('the Lineup reference\'s text says "on The Lineup"', () => {
    expect(cards.lineup.course).toBeUndefined();   // the card itself is unchanged: the fix reads it, never rewrites it
    expect(shareText(cards.lineup)).toBe('COLD GAS 91.7: Stuck it on The Lineup. Roll 360° · Apex 27 ft · Touchdown 2.6 ft/s.');
  });

  it('the Show and the Wall texts are byte for byte what they were', () => {
    // 0488: the Show's reference 96.0 → 95.3 (the centre graded, CENTRE_VERSION 37); the words are as they were.
    expect(shareText(cards.show)).toBe('COLD GAS 95.3: Perfect 10 on The Show. Up the wall 88 ft · Over the roofs 17 ft · Touchdown 2.6 ft/s.');
    expect(shareText(cards.wall)).toBe('COLD GAS 94.3: Perfect 10 on The Wall. Up the wall 88 ft · Inverted 5.2 s · Touchdown 2.6 ft/s.');
  });

  it('the drawn card\'s event label: THE LINEUP, THE SHOW, THE WALL', () => {
    expect(eventLabel(cards.lineup)).toBe('THE LINEUP');
    expect(eventLabel(cards.show)).toBe('THE SHOW');
    expect(eventLabel(cards.wall)).toBe('THE WALL');
  });

  it('a card no helper can place keeps "the range" in the text and no label', () => {
    const drill = { total: 50, verdict: 'Clean', facts: { rollDeg: 0, apex: 3, sink: 1 } };
    expect(shareText(drill)).toMatch(/^COLD GAS 50\.0: Clean on the range\. /);
    expect(eventLabel(drill)).toBe('');
  });

  it('a Lineup wreck is named too, and keeps the Lineup\'s three numbers', () => {
    const wreck = { ...cards.lineup, verdict: 'Wrecked', facts: { ...cards.lineup.facts, crashed: true } };
    expect(shareText(wreck)).toMatch(/ on The Lineup\. Roll /);
    expect(shareFacts(wreck).map(([k]) => k)).toEqual(['Roll', 'Apex', 'Touchdown']);
  });
});
