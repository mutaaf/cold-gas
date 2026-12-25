import { describe, it, expect } from 'vitest';
import { newIdle, idleStep, IDLE_AT, IDLE_CUE } from '../../src/idle-nudge.js';

// 0494: the first run-up nobody touches.
const run = (st, from, to, held = () => false, guided = () => true) => {
  const out = [];
  for (let t = from; t < to; t++) out.push(idleStep(st, t, held(t), guided(t)));
  return out;
};

describe('idle nudge (0494)', () => {
  it('fires once at 4 s of live run-up, then cues for 2 s, then is quiet for the rest of the run', () => {
    const st = newIdle();
    const out = run(st, 0, IDLE_AT + IDLE_CUE + 2000);
    expect(IDLE_AT).toBe(960);
    expect(out.indexOf('fire')).toBe(IDLE_AT);
    expect(out.filter((w) => w === 'fire')).toHaveLength(1);
    expect(out.filter((w) => w === 'cue')).toHaveLength(IDLE_CUE - 1);
    expect(out.slice(0, IDLE_AT).every((w) => w === '')).toBe(true);
    expect(out.slice(IDLE_AT + IDLE_CUE).every((w) => w === '')).toBe(true);
  });

  it('a thumb down before 4 s means no pulse and no cue, even if it lets go again', () => {
    const st = newIdle();
    const out = run(st, 0, 3000, (t) => t >= 480 && t < 500);
    expect(out.every((w) => w === '')).toBe(true);
  });

  it('a thumb down during the cue ends it at once', () => {
    const st = newIdle();
    const out = run(st, 0, IDLE_AT + IDLE_CUE, (t) => t === IDLE_AT + 10);
    expect(out[IDLE_AT]).toBe('fire');
    expect(out.slice(IDLE_AT + 10).every((w) => w === '')).toBe(true);
  });

  it('only while guided: a skipped or finished guide (a returning player) never fires', () => {
    expect(run(newIdle(), 0, 3000, () => false, () => false).every((w) => w === '')).toBe(true);
  });

  it('counts ticks, not calls: a paused run (the same tick read again) does not advance it', () => {
    const st = newIdle();
    for (let i = 0; i < 5000; i++) expect(idleStep(st, 100, false, true)).toBe('');
    expect(idleStep(st, IDLE_AT, false, true)).toBe('fire');
  });

  it('a new run starts over', () => {
    const st = newIdle();
    run(st, 0, IDLE_AT + 1);
    expect(st.fired).toBe(IDLE_AT);
    const next = newIdle();
    expect(idleStep(next, IDLE_AT, false, true)).toBe('fire');
  });
});
