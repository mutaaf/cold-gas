// 0441: over the row the car stays a lit white car. The carry camera sees the car's +x flank (src/render/director.js
// stands it abeam of the row at +x; the Lineup's three-quarter is +x and behind), and the course's key lights the −x
// flank, so each course has a flood on the +x side (src/render/stage-floods.js). Flown here as the references fly:
// every tick of the flight the camera holds on is inside the flood's full cone with the +x flank facing it, and the
// flood stays off the Wall's deck and ledge (0187's look) and off the pad. The pixels are measured in the PR with the
// two-shot probe (docs/critique/2026-12-02-0400/carlum.mjs.txt).
import { describe, it, expect } from 'vitest';
import { createRun, stepRun } from '../../src/sim/run.js';
import { createAutopilot } from '../../src/sim/autopilot.js';
import { WALL, SHOW, LINEUP, FIXTURES, wallProfile, fixturesOf } from '../../src/sim/courses.js';
import { FLOODS, floodAt } from '../../src/render/stage-floods.js';
import { carLight } from '../../scripts/look-measure.mjs';

const HZ = 240;

// The reference's air ticks: { t (s since lift-off), x, y, z }.
function flight(course) {
  const run = createRun(course), ap = createAutopilot(course), out = [];
  let t0 = -1;
  while (run.phase !== 'done') {
    const inp = ap(run);
    stepRun(run, inp);
    if (run.phase === 'air') {
      if (t0 < 0) t0 = run.tick;
      const p = run.car.pos;
      out.push({ t: (run.tick - t0) / HZ, x: p.x, y: p.y, z: p.z });
    }
  }
  return out;
}

describe('0441 the flight is lit on the side the camera sees', () => {
  it('the Show: from release + 0.6 s down to 6 m up (the carry over the row), the car is in the flood\'s full cone, its +x flank lit', () => {
    const f = FLOODS.show, ticks = flight('show').filter((k) => k.t >= 0.6 && k.y > 6);
    expect(ticks.length).toBeGreaterThan(HZ * 0.8);
    const over = ticks.filter((k) => k.z <= SHOW.rowNear && k.z >= SHOW.rowFar);
    expect(over.length).toBeGreaterThan(0);   // the carry crosses the row in this window
    for (const k of ticks) {
      const a = floodAt(f, k.x, k.y, k.z);
      expect(a.cone, `t ${k.t.toFixed(2)} at ${k.y.toFixed(1)} m, z ${k.z.toFixed(1)}`).toBe(1);
      expect(a.toLight[0]).toBeGreaterThan(0.8);   // the +x flank faces it
      expect(a.dist).toBeLessThan(32);
    }
  });

  it('the Show\'s flood is off the Wall: no light on the curl, the deck or the ledge (0187), nor on the pad', () => {
    const f = FLOODS.show, pr = {};
    for (let s = 0; s <= 60; s += 0.5) {
      wallProfile(s, pr);
      if (!Number.isFinite(pr.y) || pr.y > WALL.lip.y + 0.5) break;
      for (const x of [-WALL.width / 2, 0, WALL.width / 2]) expect(floodAt(f, x, pr.y + 0.5, pr.z).cone, `s ${s}`).toBe(0);
    }
    expect(floodAt(f, 0, WALL.lip.y + 0.5, WALL.lip.z).cone).toBe(0);
    expect(floodAt(f, SHOW.pad.x, 0.5, SHOW.pad.z).cone).toBe(0);
  });

  it('the Lineup: past the Semi and over the last two cars, 4 m up or more, the car is in the pole\'s full cone, its +x flank lit', () => {
    const f = FLOODS.lineup, semi = LINEUP.boxes[2];
    const ticks = flight('lineup').filter((k) => k.z >= semi.minZ && k.z <= LINEUP.boxes[4].maxZ && k.y > 4);
    expect(ticks.length).toBeGreaterThan(HZ * 0.3);
    for (const k of ticks) {
      const a = floodAt(f, k.x, k.y, k.z);
      expect(a.cone, `t ${k.t.toFixed(2)} at ${k.y.toFixed(1)} m, z ${k.z.toFixed(1)}`).toBe(1);
      expect(a.toLight[0]).toBeGreaterThan(0.8);
    }
    expect(floodAt(f, LINEUP.pad.x, 0.5, LINEUP.pad.z).cone).toBe(0);
  });

  it('the Lineup\'s flood hangs in a real pole\'s lamp head (FIXTURES.poles), on the +x side', () => {
    const [x, y, z] = FLOODS.lineup.pos;
    expect(x).toBeGreaterThan(0);
    const pole = fixturesOf('lineup').find((f) => Math.abs(f.x - FIXTURES.poles.x) < 1e-9 && Math.abs(f.z - z) < 1e-9);
    expect(pole).toBeTruthy();
    expect(Math.abs(x - pole.x)).toBeLessThan(0.5);
    expect(y).toBe(FIXTURES.poles.h);
  });

  it('carLight reads the car from two shots: only pixels that changed, inside the box', () => {
    const W = 10, H = 10, rgba = (f) => { const a = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const [r, g, b] = f(x, y); a.set([r, g, b, 255], (y * W + x) * 4); } return a; };
    const sky = () => [10, 10, 14];
    // a car of 20 px in rows 2-3: its top row lit white, its bottom row charcoal; a dark car pixel that matches the sky
    const drawn = rgba((x, y) => (y === 2 ? [230, 230, 232] : y === 3 ? (x === 0 ? [12, 11, 15] : [40, 40, 42]) : sky()));
    const hidden = rgba(sky);
    const r = carLight(drawn, hidden, W, H, null);
    expect(r.px).toBe(19);                 // the pixel that looks like the sky isn't counted
    expect(r.shareOver).toBeCloseTo(10 / 19, 6);
    expect(r.medianLuma).toBe(230);        // 10 of 19 are white: the median is a white one
    expect(carLight(drawn, hidden, W, H, { x: 0, y: 3, w: 10, h: 7 }).shareOver).toBe(0);   // the box only
    expect(carLight(hidden, hidden, W, H, null)).toEqual({ px: 0, medianLuma: null, shareOver: null });
  });

  it('floodAt is three\'s cone: full inside angle·(1 − penumbra), none outside angle', () => {
    const f = { pos: [0, 0, 0], target: [0, 0, -10], angle: 0.4, penumbra: 0.5 };
    expect(floodAt(f, 0, 0, -5).cone).toBe(1);
    expect(floodAt(f, Math.tan(0.19) * 5, 0, -5).cone).toBe(1);
    expect(floodAt(f, Math.tan(0.41) * 5, 0, -5).cone).toBe(0);
    const mid = floodAt(f, Math.tan(0.3) * 5, 0, -5).cone;
    expect(mid).toBeGreaterThan(0); expect(mid).toBeLessThan(1);
  });
});
