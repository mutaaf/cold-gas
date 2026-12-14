// 0472: the hang under the ledge may last HANG_STALL_TICKS (0145), then the run ends `stalled`. The screen shows the time
// left over the hang's last HANG_COUNT_S seconds, so the limit is seen before it ends the run. hangLeft is the one reading.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRun, stepRun, HANG_STALL_TICKS } from '../../src/sim/run.js';
import { newInput, DT } from '../../src/sim/vehicle.js';
import { createOneThumb, thumbStage } from '../../src/onethumb.js';
import { hangLeft, hangCount, withCount, HANG_COUNT_S } from '../../src/hang.js';

// The one-thumb Show held from the start and never lifted (ledge-hang.test.js's harness): it hangs, then stalls.
function cling(each) {
  const run = createRun('show'), th = createOneThumb();
  th.down();
  while (run.phase !== 'done') {
    const c = run.car, inp = newInput();
    th.sample(run, false, inp);
    inp.fan = run.phase === 'ramp' || (run.phase === 'drive' && c.pos.z > -16) ? 1 : 0;
    stepRun(run, inp);
    each(run);
  }
  return run;
}

describe('hangLeft: the hang\'s time left (0472)', () => {
  it('is null on the run-up and the climb, then counts the full limit down to 0 on the ledge, monotonically, and is null once the run ends', () => {
    const seen = [];
    let nullsBefore = 0, firstLeft = null;
    const run = cling((r) => {
      const l = hangLeft(r);
      if (l === null && firstLeft === null) nullsBefore++;
      if (l !== null) { if (firstLeft === null) firstLeft = l; seen.push(l); }
      if (l !== null) expect(thumbStage(r, false)).toBe('ledge');
    });
    expect(run.t.endReason).toBe('stalled');
    expect(nullsBefore).toBeGreaterThan(240 * 5);   // the run-up and the climb: nothing to count
    expect(firstLeft).toBeCloseTo(HANG_STALL_TICKS * DT, 1);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeLessThanOrEqual(seen[i - 1]);
    expect(seen.at(-1)).toBeLessThanOrEqual(DT * 2);
    expect(hangLeft(run)).toBe(null);   // phase done
    expect(hangLeft(null)).toBe(null);
  }, 60000);

  it('is null while the car moves, even on the ledge', () => {
    expect(hangLeft({ phase: 'ramp', hang: false, offTicks: 0 })).toBe(null);
    expect(hangLeft({ phase: 'air', hang: true, offTicks: 10 })).toBe(null);
    expect(hangLeft({ phase: 'ramp', hang: true, offTicks: HANG_STALL_TICKS / 2 })).toBeCloseTo(HANG_STALL_TICKS * DT / 2, 6);
  });

  it('hangCount is the whole seconds left over the last HANG_COUNT_S (≥ 8 s), null before', () => {
    expect(HANG_COUNT_S).toBeGreaterThanOrEqual(8);
    const at = (left) => ({ phase: 'ramp', hang: true, offTicks: HANG_STALL_TICKS - Math.round(left / DT) });
    expect(hangCount(at(HANG_COUNT_S + 0.5))).toBe(null);
    expect(hangCount(at(HANG_COUNT_S))).toBe(HANG_COUNT_S);
    expect(hangCount(at(5.2))).toBe(6);
    expect(hangCount(at(0.1))).toBe(1);
    expect(hangCount({ phase: 'ramp', hang: false, offTicks: 0 })).toBe(null);
  });

  it('withCount appends the count and hands back the same string for the same ask (no new string a frame)', () => {
    expect(withCount('Tap to let go', 6)).toBe('Tap to let go · 6');
    expect(withCount('Tap to let go', 6)).toBe(withCount('Tap to let go', 6));
    expect(withCount('Tap to let go', null)).toBe('Tap to let go');
  });

  it('is derived from HANG_STALL_TICKS, with no literal 20', () => {
    const src = readFileSync(new URL('../../src/hang.js', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
    expect(src).toMatch(/HANG_STALL_TICKS/);
    expect(src).not.toMatch(/\b20\b/);
  });
});
