// 0366: a newcomer's idle run-up. Until the thumb goes down on a first Jump (the guide's "Hold to go" is due), the
// one-thumb pad says what the hold does first: it accelerates the car ("Hold to · Accelerate"), not only "Climb".
// The moment the thumb is down, and for anyone past the guide, the pad says what it always said.
import { describe, it, expect } from 'vitest';
import { padState, padWords, THUMB_WORDS } from '../../src/thumb-words.js';

const words = (o, lineup = false) => padWords(padState(o).word, lineup);

describe('0366 the first idle run-up names the acceleration', () => {
  it('a newcomer on the run-up, thumb up: Hold to · Accelerate, on the climb stage', () => {
    const p = padState({ stage: 'climb', first: true });
    expect(p.word).toBe('start');
    expect(p.stage).toBe('climb');
    expect(p.warn).toBe(false);
    expect(padWords(p.word)).toEqual(['Hold to', 'Accelerate']);
    expect(THUMB_WORDS.start).toEqual(['Hold to', 'Accelerate']);
  });
  it('the thumb down: back to today’s words', () => {
    expect(words({ stage: 'climb', first: true, held: true })).toEqual(['Holding', 'Climb']);
  });
  it('a returning player (no guide) keeps Hold · Climb', () => {
    expect(words({ stage: 'climb' })).toEqual(['Hold', 'Climb']);
    expect(words({ stage: 'climb', first: false })).toEqual(['Hold', 'Climb']);
  });
  it('only the idle run-up: the ledge, the air and a wreck keep their words', () => {
    expect(words({ stage: 'ledge', first: true })).toEqual(THUMB_WORDS.ledge);
    expect(words({ stage: 'fly', first: true })).toEqual(THUMB_WORDS.fly);
    expect(words({ stage: 'climb', first: true, wrecked: true })).toEqual(THUMB_WORDS.wrecked);
  });
  it('the Lineup’s pad already says Drive: unchanged', () => {
    expect(words({ stage: 'climb', first: true, lineup: true }, true)).toEqual(['Hold', 'Drive']);
  });
});
