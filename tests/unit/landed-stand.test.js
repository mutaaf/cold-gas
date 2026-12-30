// 0355: the landed camera never stands in a set's splash tank, and sees the wheels and the mark's ring past it.
// The director is driven frame by frame (60 Hz) along the Show's and the Lineup's reference flights from the release to
// the car at rest, at an upright phone (390×844), a short one (393×659) and a desktop (1440×900), with the flight as
// flown and shifted 4 m either side of the mark; from the touchdown on, every frame is checked, the ease included.
import { describe, it, expect, beforeAll } from 'vitest';
import * as THREE from 'three';
import { createRun, stepRun, armAftermath, aftermathStep } from '../../src/sim/run.js';
import { createAutopilot } from '../../src/sim/autopilot.js';
import { COURSES } from '../../src/sim/courses.js';
import { createDirector } from '../../src/render/director.js';
import { newInput } from '../../src/sim/vehicle.js';
import { createOneThumb, thumbStage } from '../../src/onethumb.js';
import { tankBoxes, inTank, sightBlocked, wheelsInSight, ringInSight, standClear, tankShareFrom, RING_MIN } from '../../src/render/tank-sight.js';

// The reference flight as the director sees it: position, velocity and phase every 4 ticks, then the aftermath to rest.
function flight(course) {
  const run = createRun(course), ap = createAutopilot(course), out = [];
  const rec = () => { const c = run.car; out.push({ x: c.pos.x, y: c.pos.y, z: c.pos.z, vx: c.vel.x, vy: c.vel.y, vz: c.vel.z, phase: run.phase }); };
  while (run.phase !== 'done') { stepRun(run, ap(run)); if (run.tick % 4 === 0) rec(); }
  armAftermath(run);
  while (!aftermathStep(run)) if (run.tick % 4 === 0) rec();
  for (let i = 0; i < 120; i++) rec();   // two seconds at rest, as the results come up
  return out;
}

// The check, independent of src/render/tank-sight.js (which the director steers by): each tank's box straight from the
// course data, a segment sampled every 2 cm, and a point over the water (a splashed car) exempt from its own tank.
function rawTanks(course) {
  return (COURSES[course].surfaces?.tanks || []).map((k) => ({ x0: k.x0 - k.wall, x1: k.x1 + k.wall, z0: k.z0 - k.wall, z1: k.z1 + k.wall, top: k.top, k }));
}
const inside = (t, x, y, z, m = 0) => x > t.x0 - m && x < t.x1 + m && z > t.z0 - m && z < t.z1 + m && y < t.top + m;
function hidden(tanks, a, b) {
  for (const t of tanks) {
    if (b.x > t.k.x0 && b.x < t.k.x1 && b.z > t.k.z0 && b.z < t.k.z1) continue;
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / 0.02);
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      if (inside(t, a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f)) return true;
    }
  }
  return false;
}
// What the frame owes the player (the ticket's first criterion): the camera outside every tank grown by 0.5 m, the four
// wheel contacts in sight, ≥ 14 of the ring's 16 points while the car is near the mark.
function frameFaults(course, s) {
  const tanks = rawTanks(course), pad = COURSES[course].pad, p = s.cam, c = s.car, out = [];
  if (tanks.some((t) => inside(t, p.x, p.y, p.z, 0.5))) out.push(`in a tank at ${p.x.toFixed(1)}, ${p.y.toFixed(2)}, ${p.z.toFixed(1)}`);
  for (const [dx, dz] of [[-0.82, -1.42], [0.82, -1.42], [-0.82, 1.42], [0.82, 1.42]]) {
    if (hidden(tanks, p, { x: c.x + dx, y: 0.05, z: c.z + dz })) { out.push('a wheel behind a tank'); break; }
  }
  if (Math.hypot(c.x - pad.x, c.z - pad.z) < 12) {
    let seen = 0;
    for (let i = 0; i < 16; i++) if (!hidden(tanks, p, { x: pad.x + 4 * Math.cos(i * Math.PI / 8), y: 0.02, z: pad.z + 4 * Math.sin(i * Math.PI / 8) })) seen++;
    if (seen < 14) out.push(`the ring ${seen}/16`);
  }
  return out;
}

const VIEWS = [[390, 844], [393, 659], [1440, 900]];
const SHIFTS = [0, -4, 4];
const pos = new THREE.Vector3(), vel = new THREE.Vector3();

// Every frame from the touchdown on: the camera, and how much of the wheels and the ring it sees.
function landedFrames(course, frames, [w, h], dx, dz = 0) {
  globalThis.innerWidth = w; globalThis.innerHeight = h;   // the director reads the window's size (frameOffset)
  const cam = new THREE.PerspectiveCamera(52, w / h, 0.1, 2000);
  const dir = createDirector(cam);
  dir.restart();
  const seen = [];
  let down = false;
  for (const f of frames) {
    pos.set(f.x + dx, f.y, f.z + dz); vel.set(f.vx, f.vy, f.vz);
    dir.update(1 / 60, 0, { carPos: pos, carVel: vel, phase: f.phase, mode: 'live', course });
    if (f.phase === 'landed' || f.phase === 'done') down = true;
    if (!down) continue;
    cam.updateMatrixWorld();
    seen.push({ cam: cam.position.clone(), car: pos.clone(), fov: cam.fov, aspect: cam.aspect, q: cam.quaternion.clone() });
  }
  return seen;
}

describe('the tank sight helpers', () => {
  const bx = tankBoxes(COURSES.show);
  it('a tank is its walls\' footprint from the slab to the coping; the Wall has none', () => {
    expect(Array.from(bx)).toEqual([9.6, 0, -40.4, 18.4, 1.1, -23.6, 0.4]);
    expect(tankBoxes(COURSES.wall).length).toBe(0);
  });
  it('the stand that was in the tank (0119\'s +12 m beside the reference touchdown) is caught', () => {
    const car = { x: 0.71, y: 0.4, z: -29.9 };
    expect(inTank(bx, car.x + 12, 1.25, car.z)).toBe(true);
    expect(standClear(bx, car.x + 12, 1.25, car.z, car, COURSES.show.pad)).toBe(false);
    // the same stand swung 60° round the car toward +z, past the tank's corner, sees all of it
    const x = car.x + 6, z = car.z + 12 * Math.sin(Math.PI / 3);
    expect(standClear(bx, x, 1.25, z, car, COURSES.show.pad)).toBe(true);
    expect(wheelsInSight(bx, x, 1.25, z, car)).toBe(4);
    expect(ringInSight(bx, x, 1.25, z, COURSES.show.pad)).toBe(16);
  });
  it('a sight line into a tank the target is in is allowed (a car that splashed in), one past a wall is not', () => {
    expect(sightBlocked(bx, 22, 1.25, -30, 14, 0.4, -30)).toBe(false);
    expect(sightBlocked(bx, 22, 1.25, -30, 0, 0.05, -30)).toBe(true);
    expect(sightBlocked(bx, 22, 3, -30, 0, 0.05, -30)).toBe(false);   // high enough to see over the coping
    // a wheel against the outside of a wall is not in the tank: the tank still hides it from the far side
    expect(sightBlocked(bx, 22, 1.25, -30, 9.4, 0.05, -30)).toBe(true);
  });
});

for (const course of ['show', 'lineup']) {
  describe(`${course}: the landed camera stays out of the tank`, () => {
    let frames;
    beforeAll(() => { frames = flight(course); });
    for (const view of VIEWS) for (const dx of SHIFTS) {
      it(`${view.join('×')}, the flight ${dx ? `${dx > 0 ? '+' : ''}${dx} m off` : 'as flown'}: never in a tank, wheels and ring in sight`, () => {
        const seen = landedFrames(course, frames, view, dx);
        expect(seen.length).toBeGreaterThan(60);
        const bad = [];
        for (const [i, s] of seen.entries()) for (const f of frameFaults(course, s)) bad.push(`${i}: ${f}`);
        expect(bad.slice(0, 5)).toEqual([]);
      });
    }
  });
}

// A flight that drifts 13 m wide comes down in the Show's tank: the rig may look into it, never stand in it.
describe('show: a run that ends in the tank', () => {
  for (const view of VIEWS) {
    it(`${view.join('×')}: the camera never stands in the tank, and sees the car over the water`, () => {
      const seen = landedFrames('show', flight('show'), view, 13);
      const t = rawTanks('show')[0], last = seen[seen.length - 1];
      expect(last.car.x > t.k.x0 && last.car.x < t.k.x1).toBe(true);   // the car is over the water
      const bad = [];
      for (const [i, s] of seen.entries()) for (const f of frameFaults('show', s)) bad.push(`${i}: ${f}`);
      expect(bad.slice(0, 5)).toEqual([]);
    });
  }
});

describe('0108 and 0119 still hold on the Show at rest', () => {
  for (const view of VIEWS.slice(0, 2)) for (const dx of SHIFTS) it(`${view.join('×')}, ${dx} m off: the car under 0.75 of the width, below the middle, the view toward −x`, () => {
    const frames = flight('show');
    const seen = landedFrames('show', frames, view, dx);
    const s = seen[seen.length - 1];
    const cam = new THREE.PerspectiveCamera(s.fov, s.aspect, 0.1, 2000);
    cam.position.copy(s.cam); cam.quaternion.copy(s.q); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    let lo = Infinity, hi = -Infinity, cy = 0;
    for (const [ox, oz] of [[-0.95, -2.33], [0.95, -2.33], [-0.95, 2.33], [0.95, 2.33]]) {
      for (const y of [0, 1.2]) {
        const v = new THREE.Vector3(s.car.x + ox, y, s.car.z + oz).project(cam);
        lo = Math.min(lo, v.x); hi = Math.max(hi, v.x);
      }
    }
    cy = new THREE.Vector3(s.car.x, s.car.y, s.car.z).project(cam).y;
    expect((hi - lo) / 2).toBeLessThan(0.75);
    expect(cy).toBeLessThan(0);
    // 0119's broadside, swung round the car only as far as the tank's corner asks: still at +x, still looking toward −x.
    // At +4 m the corner asks for more since 0479's bounce (no tank nearer than 6 m in the frame): a broadside 12 m out
    // stands within 3 m of the Show's tank's near corner there, so the rig swings on round behind the car (≈ 75°). It must
    // still stand on the open +x side, looking toward −x, with the tank 6 m off; on the page that frame reads 0.3 % of
    // the floor below the horizon near-black (0119's bar is half).
    const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(s.q);
    if (dx <= 0) {
      expect(s.cam.x).toBeGreaterThan(s.car.x + 4);
      expect(ahead.x).toBeLessThan(-0.3);
    } else {
      // measured: 3.1 m and −0.26 (390×844), 2.2 m and −0.20 (393×659); a rear view straight down −z must not pass
      expect(s.cam.x).toBeGreaterThan(s.car.x + 1.5);
      expect(ahead.x).toBeLessThan(-0.15);
      cam.updateMatrixWorld();
      expect(rayNear('show', cam)).toBeGreaterThanOrEqual(6);
    }
  });
});

// 0357: the Show's last second of brake is never shot across the splash tank. From the apex to the touchdown, every frame
// at 60 Hz: the floor under all four wheels in sight past the tank (walls and coping), the tank's projected box ≤ 0.10 of
// the screen while the car is below 3 m and the descent's rig has it (from 1 m the landed stand takes over: 0355's, out of
// 0357's scope; a car drifting 4 m toward the tank comes down 2.3 m from its wall, where no stand round it keeps the tank
// under 0.10 of a desktop frame), and the camera never moves more than 1 m in a frame except at a cut, with no two cuts
// < 0.3 s apart (0063).
function descentFrames(course, frames, [w, h], dx) {
  globalThis.innerWidth = w; globalThis.innerHeight = h;
  const cam = new THREE.PerspectiveCamera(52, w / h, 0.1, 2000);
  const dir = createDirector(cam);
  dir.restart();
  let apex = -1, peak = -Infinity;
  frames.forEach((f, i) => { if (f.phase === 'air' && f.y > peak) { peak = f.y; apex = i; } });
  const out = [];
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    pos.set(f.x + dx, f.y, f.z); vel.set(f.vx, f.vy, f.vz);
    dir.update(1 / 60, 0, { carPos: pos, carVel: vel, phase: f.phase, mode: 'live', course });
    if (i < apex) continue;
    cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    out.push({ cam: cam.position.clone(), car: pos.clone(), share: tankShare(course, cam) });
    if (f.phase === 'landed' || f.phase === 'done') break;
  }
  return out;
}
// The share of the screen the tank's box covers: its faces sampled on a 0.25 m grid, projected, the box round those on
// screen (clipped to it), over the screen's area. 0 when the tank is out of view.
function tankShare(course, cam) {
  let lo = Infinity, hi = -Infinity, bo = Infinity, to = -Infinity;
  const v = new THREE.Vector3(), e = new THREE.Vector3();
  for (const t of rawTanks(course)) {
    const pts = [];
    for (let x = t.x0; x <= t.x1 + 1e-9; x += 0.25) for (let z = t.z0; z <= t.z1 + 1e-9; z += 0.25) pts.push([x, t.top, z]);
    for (let y = 0; y <= t.top + 1e-9; y += 0.25) {
      for (let x = t.x0; x <= t.x1 + 1e-9; x += 0.25) pts.push([x, y, t.z0], [x, y, t.z1]);
      for (let z = t.z0; z <= t.z1 + 1e-9; z += 0.25) pts.push([t.x0, y, z], [t.x1, y, z]);
    }
    for (const [x, y, z] of pts) {
      e.set(x, y, z).applyMatrix4(cam.matrixWorldInverse);
      if (e.z > -0.1) continue;   // behind the camera
      v.set(x, y, z).project(cam);
      if (v.x < -1 || v.x > 1 || v.y < -1 || v.y > 1) continue;
      lo = Math.min(lo, v.x); hi = Math.max(hi, v.x); bo = Math.min(bo, v.y); to = Math.max(to, v.y);
    }
  }
  return hi > lo ? ((hi - lo) * (to - bo)) / 4 : 0;
}

describe('0357 show: the brake down onto the mark is never shot across the tank', () => {
  let frames;
  beforeAll(() => { frames = flight('show'); });
  for (const view of VIEWS) for (const dx of SHIFTS) {
    it(`${view.join('×')}, the flight ${dx ? `${dx > 0 ? '+' : ''}${dx} m off` : 'as flown'}: floor under the wheels in sight, the tank small, no jumps`, () => {
      const seen = descentFrames('show', frames, view, dx);
      expect(seen.length).toBeGreaterThan(60);
      const bad = [];
      let lastCut = -Infinity;
      for (const [i, s] of seen.entries()) {
        for (const [ox, oz] of [[-0.82, -1.42], [0.82, -1.42], [-0.82, 1.42], [0.82, 1.42]]) {
          if (hidden(rawTanks('show'), s.cam, { x: s.car.x + ox, y: 0.02, z: s.car.z + oz })) { bad.push(`${i} (car ${s.car.y.toFixed(2)} m): a wheel's floor behind the tank`); break; }
        }
        if (s.car.y < 3 && s.car.y >= 1 && s.share > 0.1) bad.push(`${i} (car ${s.car.y.toFixed(2)} m): the tank ${s.share.toFixed(2)} of the screen`);
        if (i > 0 && s.cam.distanceTo(seen[i - 1].cam) > 1) {
          if (i - lastCut < 0.3 * 60) bad.push(`${i}: two cuts ${((i - lastCut) / 60).toFixed(2)} s apart`);
          lastCut = i;
        }
      }
      expect(bad.slice(0, 6)).toEqual([]);
    });
  }
});

// 0479: off the reference line the landed rig swung round to the tank's near corner and shot the car past its unlit
// coping (a one-thumb newcomer at rest ≈ +5 m of the mark, z −34: 74.7 % of an upright phone's lower right third black).
// From the touchdown to the results, with the car at rest from 6 m left to 6 m right of the mark and 30–34 m down the
// approach, the tank's projected box is at most 0.10 of the screen in every frame, at a true 60 fps, on an upright phone, a
// short one and a desktop. The share is measured by rays, not by projecting sampled points (tankShare above reads 0 for a
// coping a metre from the lens, its samples all off screen): a ray through the middle of each cell of a 96×96 grid over the
// screen, the box round the cells whose ray meets a tank's box before anything else could stop it.
const GRID = 96;
function rayShare(course, cam) {
  const tanks = rawTanks(course), o = cam.position, d = new THREE.Vector3();
  let lo = Infinity, hi = -Infinity, bo = Infinity, to = -Infinity;
  for (let gy = 0; gy < GRID; gy++) for (let gx = 0; gx < GRID; gx++) {
    const nx = -1 + (2 * gx + 1) / GRID, ny = -1 + (2 * gy + 1) / GRID;
    d.set(nx, ny, 0.5).unproject(cam).sub(o).normalize();
    for (const t of tanks) {
      let t0 = 0, t1 = Infinity, hit = true;
      for (const [p, v, a, b] of [[o.x, d.x, t.x0, t.x1], [o.y, d.y, 0, t.top], [o.z, d.z, t.z0, t.z1]]) {
        if (Math.abs(v) < 1e-12) { if (p < a || p > b) { hit = false; break; } continue; }
        let u = (a - p) / v, w = (b - p) / v; if (u > w) [u, w] = [w, u];
        t0 = Math.max(t0, u); t1 = Math.min(t1, w); if (t0 > t1) { hit = false; break; }
      }
      if (hit) { lo = Math.min(lo, nx); hi = Math.max(hi, nx); bo = Math.min(bo, ny); to = Math.max(to, ny); break; }
    }
  }
  const c = 1 / GRID;   // half a cell: the box round the cells, not their middles
  return hi >= lo ? ((Math.min(1, hi + c) - Math.max(-1, lo - c)) * (Math.min(1, to + c) - Math.max(-1, bo - c))) / 4 : 0;
}
// The critic's flight (td.mjs): one thumb, Assist, held up the curl, tapped a reaction (260 ms) after the pad says "on the
// ledge", held to the ground, never slid. It comes to rest ≈ 5 m right of the mark, 4 m past it (production: x +4.8,
// z −34.1, 85.7). Recorded as flight() records the autopilot's, every 4 ticks, then the aftermath to rest.
function thumbFlight() {
  const run = createRun('show'), th = createOneThumb(), out = [];
  const rec = () => { const c = run.car; out.push({ x: c.pos.x, y: c.pos.y, z: c.pos.z, vx: c.vel.x, vy: c.vel.y, vz: c.vel.z, phase: run.phase }); };
  let released = false, ledgeT = -1;
  th.down();
  while (run.phase !== 'done') {
    const inp = newInput();
    if (ledgeT < 0 && thumbStage(run, released) === 'ledge') { ledgeT = run.tick; th.up(); }
    if (ledgeT >= 0 && run.tick === ledgeT + 62) th.down();
    th.sample(run, released, inp);
    if ((run.phase === 'ramp' && inp.lift > 0) || run.phase === 'air') released = true;
    inp.fan = !released && (run.phase === 'ramp' || (run.phase === 'drive' && run.car.pos.z > -16)) ? 1 : 0;
    stepRun(run, inp);
    if (run.tick % 4 === 0) rec();
  }
  armAftermath(run);
  while (!aftermathStep(run)) if (run.tick % 4 === 0) rec();
  for (let i = 0; i < 120; i++) rec();
  return out;
}
// Both flights, each shifted so the car comes to rest from 6 m left to 6 m right of the mark and 30–34 m down the approach
// (the thumb's descent comes in steeper and from further left than the autopilot's, so its rig hands over from elsewhere).
describe('0479 show: the landed rig never shoots the car past the tank\'s corner', () => {
  const flights = {};
  beforeAll(() => { flights.autopilot = flight('show'); flights.thumb = thumbFlight(); });
  it('the thumb flight is a clean landing (post-0478 it rests left of the mark; the critic\'s +4.8 m is a shift of it)', () => {
    const r = flights.thumb[flights.thumb.length - 1];
    expect(Math.hypot(r.x - COURSES.show.pad.x, r.z - COURSES.show.pad.z)).toBeLessThan(9);
    expect(r.y).toBeLessThan(0.6);
  });
  const RESTS = [[-6, -30], [-6, -34], [-4, -32], [0, -30], [0, -32], [0, -34], [4, -30], [4, -32], [4, -34], [4.8, -34.1], [5, -30], [5, -32], [5, -34], [6, -30], [6, -32], [6, -34]];
  for (const which of ['autopilot', 'thumb']) for (const view of VIEWS) {
    it(`${which}, ${view.join('×')}: at every rest, the tank ≤ 0.10 of the screen in every frame from the touchdown to the results`, () => {
      const frames = flights[which], rest = frames[frames.length - 1], bad = [];
      const cam = new THREE.PerspectiveCamera(52, view[0] / view[1], 0.1, 2000);
      for (const [x, z] of RESTS) {
        const seen = landedFrames('show', frames, view, COURSES.show.pad.x + x - rest.x, z - rest.z);
        expect(seen.length).toBeGreaterThan(60);
        // and no sweep round the car: a move over 1 m in a frame is a cut, never two within 0.3 s (0063)
        let lastCut = -Infinity;
        for (let i = 1; i < seen.length; i++) {
          if (seen[i].cam.distanceTo(seen[i - 1].cam) <= 1) continue;
          if (i - lastCut < 0.3 * 60) { bad.push(`rest ${x}, ${z}: two cuts ${((i - lastCut) / 60).toFixed(2)} s apart at frame ${i}`); break; }
          lastCut = i;
        }
        for (const [i, s] of seen.entries()) {
          cam.fov = s.fov; cam.aspect = s.aspect; cam.position.copy(s.cam); cam.quaternion.copy(s.q);
          cam.updateMatrixWorld(); cam.updateProjectionMatrix();
          const share = rayShare('show', cam);
          if (share > 0.1) { bad.push(`rest ${x}, ${z} frame ${i} (car ${s.car.x.toFixed(1)}, ${s.car.y.toFixed(2)}, ${s.car.z.toFixed(1)}; cam ${s.cam.x.toFixed(1)}, ${s.cam.y.toFixed(2)}, ${s.cam.z.toFixed(1)}): ${share.toFixed(3)}`); break; }
        }
      }
      expect(bad).toEqual([]);
    });
  }
});

describe('0479 tankShareFrom: the share a stand gives the tank, clipped to the view', () => {
  const bx = tankBoxes(COURSES.show);
  it('agrees with the ray grid within a cell wherever the tank is in view', () => {
    const cam = new THREE.PerspectiveCamera(40, 1.6, 0.1, 2000);
    // incl. the rig production stood at the touchdown (td/late600: 10.1, −21.2) and at rest (8.9, −22.9), at the critic's car
    for (const [ex, ez, tx, tz] of [[0, -10, 14, -32], [22, -20, 14, -32], [10.1, -21.2, 4.8, -34.1], [8.9, -22.9, 4.8, -34.1], [-8, -30, 20, -30], [12, -45, 0, -30]]) {
      cam.position.set(ex, 1.25, ez); cam.lookAt(tx, 0.6, tz); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
      expect(Math.abs(tankShareFrom(bx, ex, 1.25, ez, tx, 0.6, tz, 40, 1.6) - rayShare('show', cam))).toBeLessThan(0.04);
    }
  });
});

// 0479 bounce 1 (critic 2026-12-16 09:35): a real flight to rest at x ≈ +5.2, z −31.7 (not a shifted recording) stood the
// rig 3.7 m from the tank's near corner, and the corner's unlit wall ran down the right of an upright phone (35–44 % of the
// right third near-black) while its box, a thin slab seen edge-on, read 0.069. The critic's flight: the reference autopilot
// fed a car x offset by −dx from the apex on (td/tdpage.mjs), so the car itself flies to rest off the line, with its real
// drift and heading. From the touchdown to the results at 60 Hz, every frame: on an upright screen no part of a tank in
// view nearer than 6 m along the view (rays, independent of tank-sight.js), and everywhere the tank's box ≤ 0.10 of the
// screen. A wide screen's landed framing is pinned unchanged (0108's touchdown-frame.spec.js), so it keeps the share bar only.
function offsetFlight(dx) {
  const run = createRun('show'), ap = createAutopilot('show'), out = [];
  const rec = () => { const c = run.car; out.push({ x: c.pos.x, y: c.pos.y, z: c.pos.z, vx: c.vel.x, vy: c.vel.y, vz: c.vel.z, phase: run.phase }); };
  const seen = new Proxy(run, { get(t, k) {
    if (k !== 'car') return t[k];
    return new Proxy(t.car, { get(c, kk) {
      if (kk === 'pos') return { x: c.pos.x - (t.phase === 'air' && c.vel.y < 0 ? dx : 0), y: c.pos.y, z: c.pos.z };
      const v = c[kk]; return typeof v === 'function' ? v.bind(c) : v;
    } });
  } });
  while (run.phase !== 'done') { stepRun(run, ap(seen)); if (run.tick % 4 === 0) rec(); }
  armAftermath(run);
  while (!aftermathStep(run)) if (run.tick % 4 === 0) rec();
  for (let i = 0; i < 120; i++) rec();
  return out;
}
// The nearest depth (m, along the camera's view) at which a ray through the screen meets a tank's box; Infinity if none does.
function rayNear(course, cam) {
  const tanks = rawTanks(course), o = cam.position, d = new THREE.Vector3(), f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
  let near = Infinity;
  for (let gy = 0; gy < GRID; gy++) for (let gx = 0; gx < GRID; gx++) {
    d.set(-1 + (2 * gx + 1) / GRID, -1 + (2 * gy + 1) / GRID, 0.5).unproject(cam).sub(o).normalize();
    for (const t of tanks) {
      let t0 = 0, t1 = Infinity, hit = true;
      for (const [p, v, a, b] of [[o.x, d.x, t.x0, t.x1], [o.y, d.y, 0, t.top], [o.z, d.z, t.z0, t.z1]]) {
        if (Math.abs(v) < 1e-12) { if (p < a || p > b) { hit = false; break; } continue; }
        let u = (a - p) / v, w = (b - p) / v; if (u > w) [u, w] = [w, u];
        t0 = Math.max(t0, u); t1 = Math.min(t1, w); if (t0 > t1) { hit = false; break; }
      }
      if (hit) near = Math.min(near, t0 * d.dot(f));
    }
  }
  return near;
}
describe('0479 show: a car flown to rest right of the mark is never shot past the tank\'s corner', () => {
  // 0483: the reference now steers for the mark down to the last metre and eases the steer out over 2 m, so a fed offset
  // comes to rest differently: dx 5 → rest ≈ (+2.4, −30.8), 6 → (+3.3, −31.0), 7 → (+4.5, −31.2), 7.5 → (+5.1, −30.8) (the
  // critic's: production rested at (5.23, −31.7) when the pilot steered less), 8 → (+6.2, −35.7).
  // 0506: the reference stops over the point it steers for instead of sliding past it, so a fed offset now rests on it:
  // dx 5 → (+5.17, −29.36), 6 → (+6.01, −29.26), 7 → (+6.81, −29.09), 7.5 → (+6.92, −28.58), 8 → (+7.92, −31.08). No offset
  // reaches the critic's z (−31.7) now; dx 5 rests right of the mark at the critic's x, and every view below still runs.
  const DXS = [5, 6, 7, 7.5, 8], CRITIC = 5;
  const flights = {};
  beforeAll(() => { for (const dx of DXS) flights[dx] = offsetFlight(dx); });
  it('the critic\'s flight comes to rest right of the mark at production\'s x (x 5.17, z −29.36; production 5.23, −31.7)', () => {
    const r = flights[CRITIC][flights[CRITIC].length - 1];
    expect(r.x).toBeCloseTo(5.17, 1);
    expect(r.z).toBeCloseTo(-29.36, 1);
  });
  for (const view of VIEWS) {
    it(`${view.join('×')}: every frame from the touchdown, no tank nearer than 6 m in view (upright) and its box ≤ 0.10`, () => {
      const cam = new THREE.PerspectiveCamera(52, view[0] / view[1], 0.1, 2000), bad = [];
      for (const dx of DXS) {
        const seen = landedFrames('show', flights[dx], view, 0);
        expect(seen.length).toBeGreaterThan(60);
        for (const [i, s] of seen.entries()) {
          cam.fov = s.fov; cam.aspect = s.aspect; cam.position.copy(s.cam); cam.quaternion.copy(s.q);
          cam.updateMatrixWorld(); cam.updateProjectionMatrix();
          const near = rayNear('show', cam), share = rayShare('show', cam);
          if ((view[0] < view[1] && near < 6) || share > 0.1) {
            bad.push(`dx ${dx} frame ${i} (car ${s.car.x.toFixed(1)}, ${s.car.z.toFixed(1)}; cam ${s.cam.x.toFixed(1)}, ${s.cam.y.toFixed(2)}, ${s.cam.z.toFixed(1)}): tank ${near.toFixed(1)} m, ${share.toFixed(3)}`);
            break;
          }
        }
      }
      expect(bad).toEqual([]);
    });
  }
});
