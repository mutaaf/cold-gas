import { describe, it, expect } from 'vitest';
import { stateWord, THUMB_WORD, THUMB_LANDING, WRECK_WORD } from '../../src/hud-landing.js';
import { padState, padWords, THUMB_WORDS, THUMB_WORDS_LINEUP } from '../../src/thumb-words.js';

// 0378: once the crash sensor shuts the valves (src/sim/run.js, `car.valvesShut`), nothing the HUD says may be an order the
// dead car can't carry out. The state box calls the wreck, and the one-thumb pad says so, whatever the band, the attitude,
// the pad's stage or LAND say.
const ORDER = /roll|brake|land|hold|aim|slide|climb|drive|let go|lift|boost|now|fast/i;

describe('0378: a wrecked car is never coached', () => {
  it('the state box calls the wreck for every band, attitude, thumb and LAND', () => {
    for (const st of ['green', 'amber', 'red', '']) for (const up of [1, 0.9, 0.5, 0, -1]) for (const th of [false, true]) for (const land of [false, true]) {
      const w = stateWord(st, up, th, land, true);
      expect(w).toBe(WRECK_WORD);
      expect(w).not.toMatch(ORDER);
    }
  });
  it('without the latch the state box is as before', () => {
    expect(stateWord('amber', 0.2)).toBe('Roll out · now');
    expect(stateWord('amber', 1)).toBe('Brake');
    expect(stateWord('red', 1, true)).toBe(THUMB_WORD);
    expect(stateWord('red', 1, true, true)).toBe(THUMB_LANDING);
    expect(stateWord('green', 0.2, false, false, false)).toBe('On profile');
  });
  it('the one-thumb pad names the wreck and never asks for the thumb, on every stage and course', () => {
    for (const stage of ['climb', 'ledge', 'fly', 'landed']) for (const held of [false, true]) for (const lineup of [false, true])
      for (const landing of [false, true]) for (const green of [false, true]) for (const lifting of [false, true]) {
        const out = padState({ stage, held, lineup, landing, green, lifting, airborne: true, rolling: true, wrecked: true });
        expect(out.word).toBe('wrecked');
        expect(out.warn).toBe(false);
        const [verb, act] = padWords(out.word, lineup);
        expect(`${verb} ${act}`).not.toMatch(ORDER);
        expect(act).toBe('Wrecked');
      }
  });
  it('without the latch the pad is as before', () => {
    expect(padState({ stage: 'fly' }).word).toBe('fly');
    expect(padState({ stage: 'fly', green: false }).warn).toBe(true);
    expect(padWords('fly')).toEqual(THUMB_WORDS.fly);
    expect(padWords('lifting', true)).toEqual(THUMB_WORDS_LINEUP.lifting);
  });
});
