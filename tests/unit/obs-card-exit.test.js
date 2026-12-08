// 0303: what a player pressed on the results card after a landing (Next jump, Home), beside the retry and share the
// funnel already counts. Counts only; the Worker's allow-list is this same PLAY_EVENTS (src/worker/obs.js imports it).
import { describe, it, expect } from 'vitest';
import { PLAY_EVENTS, CARD_EVENTS } from '../../src/obs/signature.js';
import { cleanObs } from '../../src/worker/obs.js';

const batch = (play) => ({ v: 1, build: 'abc1234', dc: 'phone-lo', tier: 'high', scale: 0, first: true, errs: [], fr: null, rec: [], br: [], play });

describe('0303: the card exits after a landing', () => {
  it('the list names Next jump and Home from the card, and both are play events', () => {
    expect(CARD_EVENTS).toEqual(['card-next', 'card-home']);
    for (const n of CARD_EVENTS) expect(PLAY_EVENTS).toContain(n);
  });
  it('the Worker keeps both counts and still drops a near-miss', () => {
    expect(cleanObs(batch({ 'card-next': 2, 'card-home': 1, 'card-share': 1, 'card-next ': 1 })).play).toEqual({ 'card-next': 2, 'card-home': 1 });
  });
});
