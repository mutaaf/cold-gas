// 0441: over the row the Show's car stays a lit white car. The carry camera stands out at +x (src/render/director.js)
// and nothing but the night environment lit that flank, so the white car read black for the stunt's climax. The
// Show carries a white flood aimed through the carry (src/render/carry-flood.js); this holds it to the reference
// flight, and holds the two-shot car measure (scripts/look-measure.mjs carLuma) to synthetic images.
import { describe, it, expect } from 'vitest';
import { FLOOD, POLE_FLOOD, floodAt, carryFlood } from '../../src/render/carry-flood.js';
import { carLuma } from '../../scripts/look-measure.mjs';
import { createRun, stepRun } from '../../src/sim/run.js';
import { createAutopilot } from '../../src/sim/autopilot.js';
import { SHOW, FIXTURES } from '../../src/sim/courses.js';


describe('the Show\'s carry flood (0441)', () => {
  it('is one white spot, no shadow map, aimed where carry-flood.js says', () => {
    const [f, target] = carryFlood();
    expect(f.isSpotLight).toBe(true);
    expect(f.name).toBe('carry-flood');
    expect(f.position.toArray()).toEqual(FLOOD.pos);
    expect(f.target).toBe(target);
    expect(target.position.toArray()).toEqual(FLOOD.aim);
    expect([f.intensity, f.angle, f.penumbra, f.distance, f.decay]).toEqual([FLOOD.intensity, FLOOD.angle, FLOOD.penumbra, FLOOD.distance, 2]);
    expect(f.castShadow).toBe(false);   // one more light, no extra shadow pass
    const [pole] = carryFlood(POLE_FLOOD);
    expect(pole.name).toBe('pole-flood');
    expect(pole.position.toArray()).toEqual(POLE_FLOOD.pos);
  });

  it('the Lineup\'s lamp is the +x pole beside the Semi, and lights the kickflip\'s flank over the row, not the run-up', () => {
    const P = FIXTURES.poles;
    expect(Math.abs(POLE_FLOOD.pos[0] - P.x)).toBeLessThan(0.5);
    expect((POLE_FLOOD.pos[2] - P.z0) % P.step).toBe(0);          // on a pole's line
    const run = createRun('lineup'), ap = createAutopilot('lineup');
    let low = Infinity, n = 0, runup = 0;
    while (run.phase !== 'done' && run.tick < 240 * 30) {
      stepRun(run, ap(run));
      const p = run.car.pos;
      if (run.phase === 'drive' && p.z < -20) runup = Math.max(runup, floodAt([p.x, p.y, p.z], [1, 0, 0], POLE_FLOOD));
      if (run.phase === 'air' && p.z > 9 && p.z < 19) {   // over the row, from the second body to past the Semi
         low = Math.min(low, floodAt([p.x, p.y, p.z], [1, 0, 0], POLE_FLOOD)); n++; }
    }
    expect(n).toBeGreaterThan(120);
    expect(low).toBeGreaterThan(1);
    expect(runup).toBe(0);
  });

  it('on the reference flight it lights the flank the carry camera sees, from release + 0.6 s down to 5 m', () => {
    const run = createRun('show'), ap = createAutopilot('show');
    const flank = [1, 0, 0];   // the camera stands out at +x of the row
    let release = null, low = Infinity, n = 0;
    while (run.phase !== 'done' && run.tick < 240 * 30) {
      stepRun(run, ap(run));
      if (run.phase !== 'air') continue;
      release ??= run.tick;
      const s = (run.tick - release) / 240, p = run.car.pos;
      if (s < 0.6 || p.y < 5) continue;   // the ticket's beats: release + 0.6 s, + 1.0 s, the carry, down to 5 m over the pad
      low = Math.min(low, floodAt([p.x, p.y, p.z], flank)); n++;
    }
    expect(n).toBeGreaterThan(240);       // more than a second of carry measured
    expect(low).toBeGreaterThan(1.2);     // lux (≈ 1.5 at 5 m, 1.8 at release + 0.6 s, 2.6 over the row); without the flood it is 0
  });

  it('falls to nothing before the far floor, and the run-up and the climb keep their own light', () => {
    const carry = floodAt([2.9, 15.5, -16.1], [1, 0, 0]);
    expect(floodAt([-60, 0, -15], [0, 1, 0])).toBe(0);                     // the floor beyond the row on the far side
    expect(floodAt([0, 0.5, SHOW.start.z], [1, 0, 0])).toBeLessThan(carry / 3);   // parked at the start: the cone's edge
    expect(floodAt([0, 4, 8], [1, 0, 0])).toBe(0);                         // up the curl (0187's climb shot)
    expect(floodAt([2, 15, -15], [-1, 0, 0])).toBe(0);           // a face turned away gets none
  });
});

describe('carLuma: the car\'s pixels from two shots (scripts/look-measure.mjs)', () => {
  const img = (w, h, fill) => { const d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) d.set([...fill(i % w, Math.floor(i / w)), 255], i * 4); return d; };
  const bg = () => [20, 22, 30];

  it('counts only the pixels the car changes, and reads their median and white share', () => {
    // a 10×10 car on a dark ground: its top 3 rows lit white (230), the rest charcoal (40)
    const shown = img(20, 20, (x, y) => (x >= 5 && x < 15 && y >= 5 && y < 15 ? (y < 8 ? [230, 230, 232] : [40, 40, 42]) : bg()));
    const hidden = img(20, 20, bg);
    const r = carLuma(shown, hidden, 20, 20);
    expect(r.px).toBe(100);
    expect(r.white).toBeCloseTo(0.3, 6);
    expect(r.median).toBe(40);
  });

  it('ignores a change under the threshold and outside the rect', () => {
    const shown = img(10, 10, (x) => (x < 5 ? [28, 28, 34] : [250, 250, 250]));   // left half: +8+6+4 = 18 ≤ 24
    const hidden = img(10, 10, (x) => (x < 5 ? [20, 22, 30] : [20, 22, 30]));
    expect(carLuma(shown, hidden, 10, 10).px).toBe(50);
    expect(carLuma(shown, hidden, 10, 10, { x: 0, y: 0, w: 5, h: 10 })).toEqual({ px: 0, median: null, white: null });
    expect(carLuma(shown, hidden, 10, 10, { x: 5, y: 0, w: 5, h: 10 }).white).toBe(1);
  });
});
