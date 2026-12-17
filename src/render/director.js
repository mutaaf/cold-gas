// The camera director, keyed by course.
//
// Lineup: a low chase cam that swings out to a broadcast three-quarter when the car leaves the
// lip, so the roll reads in profile. Replay hard-cuts between fixed rigs, like the reveal film.
// Title is a slow turntable on the pad.
//
// Wall: a chase cam on the approach hands over to a side camera that keeps the car and the whole
// curl in frame as it climbs. When it hangs inverted on the ledge, a dramatic wide shot takes
// over, which tracks the fall and the roll; a low landing cam finishes. Replay cuts between the
// reference-image wide side shot, a low shot at the base looking up the wall, a ledge close-up and
// a landing cam. Title parks the car at the foot of the curl with the curl towering behind.
//
// Show: the Wall's cameras; the row sits under the ledge, so the fall and the carry over it play
// out in the same wide shots.
//
// Pilot view (L, and the default in practice): from the release to the touchdown the camera rides
// behind and above the car along its line of flight, looking down at the ground ahead. The side
// shots read pitch beautifully but see a roll end-on; from behind, the roll-out and the drift
// toward the pad read at a glance.
import * as THREE from 'three';
import { LINEUP, WALL, SHOW, FIXTURES } from '../sim/courses.js';
import { hudMode, onHudMode } from '../hud-mode.js';
import { tankBoxes, standClear, sightBlocked, wheelsInSight, tankCostFrom, SHARE_MAX, TANK_NEAR } from './tank-sight.js';

const PAD = LINEUP.pad, LINEUP_Z0 = LINEUP.lineupZ0, LINEUP_END = LINEUP.lineupEnd;
const tmp = new THREE.Vector3(), want = new THREE.Vector3(), lookWant = new THREE.Vector3(), qInv = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), ahead = new THREE.Vector3(), tmpHold = new THREE.Vector3();
const m4 = new THREE.Matrix4();
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// The Wall's rigs were framed on a 19.8 m lip; they scale with the wall's real height.
const K = WALL.lip.y / 19.8;
// The live Show after the release (0063), as st.shot: a locked-off hold on the drop off the lip, then
// the tracking carry over the row, each entered by a hard cut.
const HOLD = 'hold', CARRY = 'carry', FOLLOW = 'follow';
const HOLD_POS = [30, 12, -6];      // from the car at the release: out to the side, level with the curl's middle, ahead (m)
const HOLD_LOOK = [21, -4];         // aim: this height, this far ahead of the release point (m)
const HOLD_MAX = 1.6;               // s: the latest the hold lasts
// The hold cuts to the carry a metre before the car reaches the row, so the roofs are in shot over it.
const ROW_FRONT = Math.max(...SHOW.boxes.map((b) => b.maxZ)) + 1;
// The row's near side (the camera stands out at +x) and its length, for the carry's fit (0113).
// The row's front body (nearest the Wall): the one a carry placed ahead along the flight can leave behind (0118).
const FRONT = SHOW.boxes.reduce((a, b) => (b.maxZ > a.maxZ ? b : a));
const ROW_X = Math.max(...SHOW.boxes.map((b) => b.maxX)), ROW_Z0 = Math.min(...SHOW.boxes.map((b) => b.minZ)), ROW_Z1 = ROW_FRONT - 1;
// The HUD boxes the carry frames the row above (tests/e2e/frame-probe.js measures against the same).
const HUD_SEL = '[data-hud-box], [data-hud-toggle], .top-actions';
// The touch controls the player's thumbs are on (0128): the one-thumb pad (held, it is opaque), classic's buttons and
// Advanced's nozzle pad. On an upright screen the carry hands over to the follow before the car would come down behind
// one of them. Each is kept as its own box (at most PAD_MAX, preallocated), so classic's buttons bottom right don't
// turn the whole bottom of the screen into one band.
const TOUCH_SEL = '[data-touch] [data-onethumb], [data-touch] .tbtn, [data-nozzle-pad]';
const PAD_MAX = 6;
const CARRY_MIN = 0.3;   // s: the carry stands at least this long before the hand-over (no two hard cuts a frame apart)
// m: how far under its centre the car's projected box reaches (≈ half its 1.6–1.8 m box in the air) plus a frame's fall.
const CAR_LOW = 1.2;
// The ground shots (the landed rig, a crash cut) are framed side-on to a 4.65 m car with a vertical lens, so on a
// screen narrower than it is tall the car came out wider than the screen (0108: 1.2–1.45 screens upright on a
// phone). Under this aspect they hold the horizontal lens they have at it, so the car keeps its share of the
// width (at most ≈ 0.75 of it); at this aspect and wider the lens is unchanged.
const LENS_ASPECT = 0.9;
// The landed rig's stand from the car (x, z m): ahead of it on a wide screen; on an upright one (0119) beside it on
// the open side, broadside, so its view runs across the lit floor to the launch complex (src/sim/complex.js, far −x).
// 12 m keeps the 4.65 m car under 0.75 of an upright phone's width (0108).
const LAND_AHEAD = [6.5, -9], LAND_SIDE = [12, 0];
const LAND_LIFT = 0.2;   // NDC: an upright landed car sits this far under the middle (≈ 60 % down)
// The sets' splash tanks (0340) and marks, for the ground stands (0355: the landed rig never stands in a tank, and sees
// the wheels and the ring past them; src/render/tank-sight.js). The Wall has none.
const TANKS = { show: tankBoxes(SHOW), lineup: tankBoxes(LINEUP) };
const MARKS = { show: SHOW.pad, lineup: LINEUP.pad };
const LAND_CUT = 6;   // m: the landed rig cuts in rather than ease from further than this (0357)
const FOLLOW_LOW = 2.2, FOLLOW_AHEAD = 1.5, FOLLOW_STEPS = 4, FOLLOW_SWING = 60, FOLLOW_RECUT = 30;   // m: the lowest the Show's follow comes down to; s: the most ahead it looks for its bearing (0357)
// The share of the frame (0479) a landed stand may give the tanks: under SHARE_MAX (0.10, 0357's bar) by enough that the
// eased camera, which trails the stand by a frame or two and aims a little off it, stays under the bar too.
// A bearing the shot already holds is kept up to SHARE_HOLD, so a stand at the edge of SHARE_LAND doesn't flip every frame.
const SHARE_LAND = 0.08, SHARE_HOLD = 0.09, SHARE_SLACK = 0.02;
// A landed stand keeps every tank in view this much further than TANK_NEAR (m), for the same reason (0479 bounce 1): the
// eased camera lags the stand and still has the descent's wider lens for the first half-second. Upright screens only.
const NEAR_LAND = TANK_NEAR + 1;
// How far a landed stand may step back from its distance to keep the tanks under SHARE_LAND (× the stand's offset), in order.
const STAND_BACK = [1, 1.25, 1.5];
const LIFT_STEP = 0.75, LIFT_STEPS = 8;   // m: a stand no bearing of which is clear rises in these steps over the coping
// deg: the bearings a ground stand may swing to round the car, in the order tried, 5° steps: toward +z (for a stand at +x,
// past the Show's tank's near corner, keeping the floor between the car and the camera lit) to 90°, then toward −z, then
// on round to the far side.
const STAND_TURN = [];
for (let d = 0; d <= 90; d += 5) STAND_TURN.push(d);
for (let d = -5; d >= -90; d -= 5) STAND_TURN.push(d);
for (let d = 95; d <= 180; d += 5) STAND_TURN.push(d);
const TURN_COS = STAND_TURN.map((d) => Math.cos(d * Math.PI / 180)), TURN_SIN = STAND_TURN.map((d) => Math.sin(d * Math.PI / 180));
// The Show's parked row as boxes, for a turned side stand's sight of the car (0355).
const ROW_BOXES = new Float64Array(SHOW.boxes.flatMap((b) => [b.minX, 0, b.minZ, b.maxX, b.h, b.maxZ]));
// A ground stand clear of the tanks (standClear) and, for the upright side stand (`row`), seeing the car past the row.
const standFree = (bx, x, y, z, car, mark, row) => !(row && sightBlocked(ROW_BOXES, x, y, z, car.x, 0.6, car.z, 6)) && standClear(bx, x, y, z, car, mark);
// The Lineup's kickflip shot (0358). The broadcast stand beside the flight: AIR_OUT m out at +x, but kept POLE_GAP inside
// the floodlight poles' line (FIXTURES.poles, x ±13), so no pole stands between the lens and the car, as long as that
// leaves AIR_NEAR m to the car (a flight up to ≈ 7 m right of the line; further right it stands out at AIR_OUT, as
// before). The fit keeps a box about the car (half extents AIR_BOX m, AIR_BOX_Y over its origin: the 2 × 1.15 × 4.65 m
// body with room for a roll and a pitch over the row) inside AIR_EDGE of the frame (NDC). It is not every attitude's
// bound (a car pitched 40° reaches ≈ 2.3 m up); the 5 % edge is the rest of the margin. A box any larger widens the lens
// in the swing out from the run-up, on a desktop too.
const AIR_OUT = 14, AIR_NEAR = 5, POLE_GAP = 0.8, AIR_EDGE = 0.95;
const AIR_BOX = [1.2, 1.8, 2.4], AIR_BOX_Y = 0.2;
const TITLE_COVER = 0.4;   // the share of the car's box the title's panel may cover before the lens moves it (0131)
const TITLE_FILL = 0.85;   // the most of that band's height the car's box may take; past it the lens widens (0131)
const TITLE_FOV_MAX = 70;  // deg: how wide the title's lens may go for that
// s (wall clock) between checks that the upright fit's inputs still stand (main red on 758da53): the panel's and the top
// bar's edges, and whether the car's meshes were drawn when it was measured. A fit taken from a stale state (a panel moved
// without resizing, which no ResizeObserver reports; the car not drawn yet) is taken again; one that stands is never
// re-placed, whatever the sway does, so the lens doesn't move. A few rects and, after a fallback fit, one traversal.
const TITLE_CHECK = 2;
const BAND_LEAD = 0.3;   // how far from the car toward the curl the wide rig aims over the calm sheet's band (0202)
const BAND_SLACK = 8;    // px (or a tenth of the band) the band may move before the shot is re-placed
const TITLE_MOVED = 2;   // px an edge may move before the fit is stale

export function createDirector(camera) {
  const st = {
    mode: '', course: '', t: 0, shot: -1, smooth: new THREE.Vector3(), lookS: new THREE.Vector3(), fov: 52, shake: 0, init: false,
    dip: 0, punch: 0,           // touchdown: camera drop (m) and FOV punch-in (deg), both decay
    peak: 0, launched: false, launchT: 0,
    hx: 0, hz: 1,                 // chase heading (unit, xz), follows the car's travel
    cutT: 0, cutPos: new THREE.Vector3(), cutFov: 40,   // a crash cut (src/render/crash.js)
    holdPos: new THREE.Vector3(), holdLook: new THREE.Vector3(),   // the Show's locked-off release shot (0063)
    view: 'broadcast', px: 0, pz: -1,                    // pilot view: on/off, its heading
    clear: 1,                                            // keepClear's strength (0 in the pilot view)
    // The replay's own region of the screen (0068): what the results leave uncovered, in CSS px. The
    // replay's lens is shifted to its centre, and the wide locked-off rig aims toward the car's path by
    // `aim` (0 = the reference framing, 1 = on the path) as the region narrows.
    rl: 0, rt: 0, rr: 0, rb: 0, aim: 0, band: false,
    bandT: 1, bandB: -1,                                 // the carry's band (0113, NDC): under the top HUD, over the bottom one
    bandL: 1,                                            // under the HUD standing at the top of the left edge (0116, NDC)
    railR: -1, railF: 1,                                 // the upright left rail's right edge and its foot (0128, NDC; −1/1 when none)
    pads: new Float64Array(PAD_MAX * 3), padN: 0,        // the touch controls at the bottom (0128, NDC: top, left, right of each)
    carryT: 0,                                           // when the carry cut in (0128)
    titleSide: '', titleY: 0, titleAnchor: 0,            // where titleHold keeps the car's box: the band, its middle (px)
    titleFov: 0,                                         // the title's wider lens on an upright screen, when the car needs it (0131)
    landA: 0, landK: 0, standOk: true,                   // the ground stand's bearing (an index into STAND_TURN), its STAND_BACK step (0479), whether it's clear (0355)
    followA: 0, followDeg: NaN,                          // the Show follow's bearing: its STAND_TURN index and the angle it's at (0357)
    cutAt: -Infinity, landIn: false,                     // when the last hard cut fell (st.t); whether the landed rig has taken over (0357)
    placed: false, carryPos: new THREE.Vector3(), carryLook: new THREE.Vector3(), carryY: 0, placeT: 0, recuts: 0,   // the carry's locked-off placement (0113); the car's height and the time there, re-cuts so far (0118)
  };

  // Behind, above and to the side of the car along its line of flight (the last good heading when
  // it's slow), looking down at the ground ahead. Off to the side so that, at the release, the
  // camera is clear of the Wall's deck and truss (3.7 m wide) behind the car.
  function pilot(carPos, carVel, dt) {
    const hl = Math.hypot(carVel.x, carVel.z);
    if (hl > 1.2) { st.px = carVel.x / hl; st.pz = carVel.z / hl; }
    const sx = -st.pz, sz = st.px;   // the side (+x for a car heading −z: the broadcast side)
    want.set(carPos.x - st.px * 8 + sx * 7, carPos.y + 5.5, carPos.z - st.pz * 8 + sz * 7);
    lookWant.set(carPos.x + st.px * 4, Math.max(0, carPos.y * 0.85 - 3), carPos.z + st.pz * 4);
    ease(dt, 3.6, 9);
    fovTo(58, dt);
  }

  function snap() { st.init = false; }
  // A new run, a replay from the top or its loop: forget the last stunt (the Wall starts a few
  // metres from where it lands, so the car's position can't tell a new run from a landing).
  function restart() { st.peak = 0; st.launched = false; st.shot = -1; st.landA = 0; st.landK = 0; st.cutAt = -Infinity; st.landIn = false; snap(); }

  // Smoothly fly the camera toward want/lookWant (rate per second).
  function ease(dt, rate, lookRate = 8) {
    if (!st.init) { st.smooth.copy(want); st.lookS.copy(lookWant); st.init = true; }
    st.smooth.lerp(want, 1 - Math.exp(-dt * rate));
    st.lookS.lerp(lookWant, 1 - Math.exp(-dt * lookRate));
    camera.position.copy(st.smooth);
    camera.lookAt(st.lookS);
  }
  const fovTo = (f, dt, rate = 2) => { st.fov += (f - st.fov) * (1 - Math.exp(-dt * rate)); };
  // How far under LENS_ASPECT the screen is: 0 at it and wider, 1 from an upright phone's 0.5 down (0119).
  const upright = () => clamp((LENS_ASPECT - camera.aspect) / 0.4, 0, 1);
  // The height to add to a ground shot's aim, `d` m from it under lens(fov), so the car sits about LAND_LIFT × u of
  // the half-frame below the middle (0119).
  const liftFor = (u, d, fov) => d * LAND_LIFT * u * Math.tan(lens(fov) * Math.PI / 360);
  // Whether a parked body stands across the level line from the car to `dx` m out at +x, the side stand's sight (0119).
  const rowBlocks = (c, dx) => {
    for (const b of SHOW.boxes) if (c.z >= b.minZ - 0.5 && c.z <= b.maxZ + 0.5 && b.maxX >= c.x - 0.5 && b.minX <= c.x + dx) return true;
    return false;
  };
  // A ground stand `ox` m across and `oz` m along from the car, `y` up, into `want`, kept clear of the set's tanks (0355):
  // outside every tank's box with a margin, the four wheels and the mark's ring in sight past them. The stand swings
  // round the car, at the same distance, to the first clear bearing in STAND_TURN (toward +z first, so the upright side
  // stand still looks toward −x across lit floor, never back across the dark slab; its backdrop is the open sky, not
  // 0119's launch complex). The search starts from 0° every frame, so the stand comes back as far as the tank allows
  // once the car rolls clear (a car at rest holds one bearing; a rolling one moves the stand a step, eased). With none
  // clear it rises over the coping until it sees, keeping the bearing it held. `row`: the stand must also see the car
  // past the parked row (the upright side stand, 0119). Sets st.standOk: whether `want` is clear.
  // `lookY`, `fov` (0479): the shot aims at the car at that height through that vertical lens, and a stand from which the
  // tanks take more than SHARE_LAND of the frame is passed over too: clear of 0355's sight lines, the rig still swung to
  // the Show's tank's near corner for a car at rest right of the mark and shot it past the unlit coping. Where no bearing
  // at the stand's distance is under it, the stand steps back (STAND_BACK: the tank, behind the car, shrinks faster than
  // the car does), and where none is at any, the stand that shows least wins. Once the landed shot holds a stand it keeps
  // it while it stays clear and under SHARE_HOLD, or within SHARE_SLACK of the least: the first stand under the bar can
  // jump across the car as it rolls, and the eased rig then swept metres a frame. Without them (the Lineup's crash cut)
  // no share is asked. The "share" is tankCostFrom's (0479 bounce 1): a stand with any part of a tank in view nearer than
  // TANK_NEAR (6 m) costs 1 more, so it is passed over like one far over the bar: at 3.7 m from the Show's tank's near
  // corner a wall seen edge-on was only 0.07 of the screen, and 35–44 % of the lower right third was its unlit face.
  function groundStand(carPos, ox, y, oz, row, lookY = NaN, fov = 0) {
    const bx = TANKS[st.course];
    st.standOk = true;
    if (!bx || !bx.length) { want.set(carPos.x + ox, y, carPos.z + oz); return; }
    const mark = MARKS[st.course];
    if (!fov) {
      for (let a = 0; a < STAND_TURN.length; a++) {
        const c = TURN_COS[a], s = TURN_SIN[a];
        const x = carPos.x + ox * c - oz * s, z = carPos.z + ox * s + oz * c;
        if (standFree(bx, x, y, z, carPos, mark, row)) { st.landA = a; st.landK = 0; want.set(x, y, z); return; }
      }
    } else {
      // A tank's nearness is judged through the wider of the landed lens and the one the camera still has (it eases in
      // from the descent's): a near corner only leaves the frame as the lens closes. Its share through the landed lens.
      const nearFov = Math.max(fov, camera.fov);
      // Only on a screen narrower than it is tall, where the slab was (the critic's bar is the upright phone's frame): at
      // aspect ≥ 1 the landed framing is pinned unchanged (0108, touchdown-frame.spec.js), and the reference's own stand
      // ahead of the car has the tank's end wall a few metres off at the edge of the descent's wider lens.
      const nearM = camera.aspect < 1 ? NEAR_LAND : 0;
      let held = Infinity;
      if (st.landIn) {
        const k = STAND_BACK[st.landK], c = TURN_COS[st.landA] * k, s = TURN_SIN[st.landA] * k;
        const x = carPos.x + ox * c - oz * s, z = carPos.z + ox * s + oz * c;
        if (standFree(bx, x, y, z, carPos, mark, row)) {
          held = tankCostFrom(bx, x, y, z, carPos.x, lookY, carPos.z, fov, camera.aspect, nearM, nearFov);
          if (held <= SHARE_HOLD) { want.set(x, y, z); return; }
        }
      }
      let bestA = -1, bestK = 0, least = Infinity;
      for (let j = 0; j < STAND_BACK.length; j++) {
        const k = STAND_BACK[j];
        for (let a = 0; a < STAND_TURN.length; a++) {
          const c = TURN_COS[a] * k, s = TURN_SIN[a] * k;
          const x = carPos.x + ox * c - oz * s, z = carPos.z + ox * s + oz * c;
          if (!standFree(bx, x, y, z, carPos, mark, row)) continue;
          const share = tankCostFrom(bx, x, y, z, carPos.x, lookY, carPos.z, fov, camera.aspect, nearM, nearFov);
          if (share <= SHARE_LAND) { st.landA = a; st.landK = j; want.set(x, y, z); return; }
          if (share < least) { least = share; bestA = a; bestK = j; }
        }
      }
      if (bestA >= 0) {
        if (held <= least + SHARE_SLACK) { bestA = st.landA; bestK = st.landK; }
        const k = STAND_BACK[bestK], c = TURN_COS[bestA] * k, s = TURN_SIN[bestA] * k;
        st.landA = bestA; st.landK = bestK; want.set(carPos.x + ox * c - oz * s, y, carPos.z + ox * s + oz * c); return;
      }
    }
    st.landK = 0;
    const c = TURN_COS[st.landA], s = TURN_SIN[st.landA];
    const x = carPos.x + ox * c - oz * s, z = carPos.z + ox * s + oz * c;
    const ok = (h) => standClear(bx, x, h, z, carPos, mark) && !(row && sightBlocked(ROW_BOXES, x, h, z, carPos.x, 0.6, carPos.z, 6));
    let h = y;
    for (let k = 1; k <= LIFT_STEPS && !ok(h); k++) h = y + LIFT_STEP * k;
    st.standOk = ok(h);
    want.set(x, h, z);
  }
  // ease() for a ground stand: where the ease would carry the camera through a tank's box or behind its walls (the
  // descent's rig at +21 m eases down across the Show's tank), it cuts to the stand instead (0355), broadcast-style. Only
  // to a stand that is itself clear: one that isn't (nothing round the car is) eases, never cutting every frame.
  // `fov` (0479): also where the eased frame (through that lens, at the eased aim) would give the tanks more than SHARE_MAX
  // of the screen, if the stand itself gives them no more than SHARE_LAND (the ease from the descent's rig, swung toward +z
  // past the tank's near corner, crossed the coping's end a few metres from the lens on its way round).
  // And (0479) a stand that has moved more than LAND_CUT from the camera (the bearing changed as the car rolled) is cut
  // to, not swept to round the car past the tank; within CARRY_MIN of the last cut the camera holds where it is (only its
  // aim follows) until the cut is allowed.
  function easeGround(carPos, dt, rate, lookRate, fov = 0) {
    if (fov > 0 && st.init && camera.position.distanceTo(want) > LAND_CUT) {
      if (st.t - st.cutAt >= CARRY_MIN) { snap(); st.cutAt = st.t; ease(dt, rate, lookRate); return; }
      tmpHold.copy(st.smooth); ease(dt, rate, lookRate); st.smooth.copy(tmpHold); camera.position.copy(tmpHold); camera.lookAt(st.lookS); return;
    }
    ease(dt, rate, lookRate);
    const bx = TANKS[st.course];
    if (!bx || !bx.length || !st.standOk) return;
    const p = camera.position, l = st.lookS;
    // Not within CARRY_MIN of the last cut (0357: the landed rig's own cut in may have just fallen); it eases on instead.
    if (st.t - st.cutAt < CARRY_MIN) return;
    const bad = !standClear(bx, p.x, p.y, p.z, carPos, MARKS[st.course]) || (fov > 0 &&
      tankCostFrom(bx, p.x, p.y, p.z, l.x, l.y, l.z, fov, camera.aspect, camera.aspect < 1 ? TANK_NEAR : 0, Math.max(fov, camera.fov)) > SHARE_MAX &&
      tankCostFrom(bx, want.x, want.y, want.z, lookWant.x, lookWant.y, lookWant.z, fov, camera.aspect) <= SHARE_LAND);
    if (bad) { snap(); st.cutAt = st.t; ease(dt, rate, lookRate); }
  }
  // The Show's follow down to the pad (0357), kept clear of the splash tank: the rig `ox` m out, `oz` m along, `y` up,
  // swung round the car to the first bearing in STAND_TURN from which the floor under the four wheels (and, near the
  // mark, the ring) is in sight past the tank: from here now, and from the same bearing at FOLLOW_LOW (the height the
  // rig comes down to) round where the car is heading, at each quarter of the way down (its velocity held over the time a
  // brake to a stop takes over its height, 2y/|vy|, at most FOLLOW_AHEAD s: the retro-burn slows the fall far more than
  // the drift). So the bearing it takes at the cut in still holds at the touchdown, and the
  // eased camera never trails a swing the car's drift asks for late. The search starts at the bearing the shot already
  // holds and only goes on from there (st.followA, reset at the cut in): a swing is never undone and re-made. Where no
  // bearing sees all the way down (a car heading for the water), the first that sees now and most of the way down wins;
  // where none sees now, it keeps the last one (the landed rig, then easeGround, take over below 1 m).
  function followStand(carPos, carVel, dt, ox, y, oz) {
    const bx = TANKS[st.course];
    if (!bx || !bx.length) { want.set(carPos.x + ox, y, carPos.z + oz); return; }
    const mark = MARKS[st.course];
    const T = Math.min(FOLLOW_AHEAD, (2 * carPos.y) / Math.max(1, -carVel.y));   // braking to a stop over its height
    let best = st.followA, top = -1;
    for (let a = st.followA; a < STAND_TURN.length && top < FOLLOW_STEPS + 1; a++) {
      const c = TURN_COS[a], s = TURN_SIN[a], dx = ox * c - oz * s, dz = ox * s + oz * c;
      if (!standClear(bx, carPos.x + dx, y, carPos.z + dz, carPos, mark)) continue;
      let n = 1;
      for (let k = 1; k <= FOLLOW_STEPS; k++) {
        const f = (T * k) / FOLLOW_STEPS;
        ahead.set(carPos.x + carVel.x * f, 0, carPos.z + carVel.z * f);
        if (standClear(bx, ahead.x + dx, FOLLOW_LOW, ahead.z + dz, ahead, mark)) n++;
      }
      if (n > top) { top = n; best = a; }
    }
    const a = best;
    st.followA = a;
    // The rig swings round the car on its arc at most FOLLOW_SWING °/s (a chord eased across would come in close and
    // move metres a frame), from the bearing it was cut in at. A bearing more than FOLLOW_RECUT° off (a car drifting
    // toward the tank late) is cut to instead, once CARRY_MIN has passed since the last cut: a slew that long trails
    // through the bearings it was moving off because they were blocked.
    const to = STAND_TURN[a];
    if (Number.isNaN(st.followDeg)) st.followDeg = to;
    else if (Math.abs(to - st.followDeg) > FOLLOW_RECUT && st.t - st.cutAt >= CARRY_MIN) { st.followDeg = to; snap(); st.cutAt = st.t; }
    else st.followDeg += clamp(to - st.followDeg, -FOLLOW_SWING * dt, FOLLOW_SWING * dt);
    const r = (st.followDeg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
    want.set(carPos.x + ox * c - oz * s, y, carPos.z + ox * s + oz * c);
  }
  // Whether the carry's locked-off camera has lost the floor under the car's wheels behind a tank (0357): it hands over
  // to the follow, which swings clear. Not within CARRY_MIN of the last cut (no two cuts a frame apart).
  function carryBehindTank(carPos) {
    const bx = TANKS[st.course];
    if (!bx || !bx.length || !st.placed || st.t - st.cutAt < CARRY_MIN) return false;
    const p = st.carryPos;
    return wheelsInSight(bx, p.x, p.y, p.z, carPos) < 4;
  }
  const lens = (f) => (camera.aspect >= LENS_ASPECT ? f : (Math.atan(Math.tan(f * Math.PI / 360) * LENS_ASPECT / camera.aspect) * 360) / Math.PI);

  // Keep the car out from under the HUD (0063): after a shot has looked where it wants, turn the camera
  // just enough that the car's centre is no higher than a quarter of the way down the frame (under the
  // top bar and the timeline), and, once launched, where the compact HUD stands as a rail on the left
  // edge (a touch screen held upright), right of it as the car rises into the top third. A car already
  // clear is left where the shot put it; the turn comes in through a soft knee as the car nears the line,
  // and the whole correction fades in and out (the pilot view goes without it), so it never cuts.
  // Upright with the full set (a 13" iPad), the telemetry strip stands under the mission block down to
  // about 29 % of the height, so the line drops to 35 % there.
  const TOP = 0.5, TOP_TALL = 0.3, RAIL = 0.3, KNEE = 0.06;   // NDC: the highest the car's centre goes (upright, full HUD); upright, the leftmost up there; rad
  const coarse = typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)') : null;
  // On a very short touch screen a quarter of the way down is still under the top HUD (0107: a flip phone's
  // cover screen upright, 380 px, under the compact rail's head; its tall screen sideways with the bars,
  // 300 px, under the top bar). So the line is also held this many CSS px down: the HUD's foot (the rail's
  // head ≈ 105 px upright, the top bar ≈ 56 px sideways) plus 0063's 24 px and a little. It binds only under
  // 524 px upright and 336 px sideways (no phone, tablet or desktop we fly the flicker probe at).
  const CLEAR_TALL = 131, CLEAR_WIDE = 84;
  let viewH = typeof innerHeight === 'number' ? innerHeight : 0;   // the canvas's height (reframe: every resize)
  const knee = (e) => (e <= 0 ? 0 : e < KNEE ? (e * e) / (2 * KNEE) : e - KNEE / 2);   // 0 → e − k/2, C¹
  function keepClear(carPos, on, dt) {
    st.clear += ((on ? 1 : 0) - st.clear) * (1 - Math.exp(-dt * 5));
    if (st.clear < 0.002) return;
    const tv = Math.tan(st.fov * Math.PI / 360);
    if (st.launched && camera.aspect < 1 && coarse?.matches && hudMode() === 'compact' && st.shot !== CARRY) {
      tmp.copy(carPos).sub(camera.position).applyQuaternion(qInv.copy(camera.quaternion).invert());
      if (tmp.z > -0.5) return;
      const ny = tmp.y / -tmp.z / tv, w = clamp((ny - 0.1) / 0.25, 0, 1);
      let min = Math.atan(RAIL * w * tv * camera.aspect) + KNEE / 2;
      // The follow (0128: on one thumb it takes over from the carry before the pad) frames the car ≈ half the width of
      // an upright phone: its centre right of the line still left its tail under the rail (10–19 % of its box at
      // 390×844). While the car's box reaches up into the rail's rows, its left edge goes right of the rail's edge.
      // Only with touch controls up, where the follow comes early; the autopilot's and a keyboard's follow are unchanged.
      if (st.shot === FOLLOW && st.padN > 0) {
        if (bandDirty) measureBand();
        const d = -tmp.z, v = st.railR > -1 ? clamp(((tmp.y + CAR_LOW) / d / tv - st.railF) / 0.1, 0, 1) : 0;
        if (v > 0) min = Math.max(min, v * (Math.atan(st.railR * tv * camera.aspect) + Math.atan(CAR_HALF / d)) + KNEE / 2);
      }
      // About the world's up, so the horizon stays level.
      camera.rotateOnWorldAxis(UP, st.clear * knee(min - Math.atan2(tmp.x, -tmp.z)));
    }
    tmp.copy(carPos).sub(camera.position).applyQuaternion(qInv.copy(camera.quaternion).invert());
    if (tmp.z > -0.5) return;
    // (Under 440 px upright the rail's head rides in the top bar, src/styles.css: the top bar's clearance.)
    camera.rotateX(st.clear * knee(Math.atan2(tmp.y, -tmp.z) - Math.atan(topLine() * tv) + KNEE / 2));
  }
  // The highest the car's centre goes, in NDC.
  function topLine() {
    const clearPx = coarse?.matches && viewH ? (camera.aspect < 1 && viewH >= 440 ? CLEAR_TALL : CLEAR_WIDE) : 0;
    return Math.min(camera.aspect < 1 && hudMode() === 'full' ? TOP_TALL : TOP, clearPx ? 1 - (2 * clearPx) / viewH : 1);
  }

  // The carry over the row (0113): the band the HUD leaves, read from the DOM once per run and after a resize (NDC:
  // `bandT` under the top HUD's foot + 24 px, `bandB` over the top of the HUD docked at the bottom across the middle
  // of the screen, −1 when nothing is). On a landscape phone and the desktop that bottom band is where the row is.
  // `bandL` under the foot of whatever stands up top at the left edge + 24 px (an upright touch screen's compact rail,
  // 0116), where the upright carry brings the car in.
  let bandDirty = true;
  function measureBand() {
    bandDirty = false; st.bandT = 1; st.bandB = -1; st.bandL = 1; st.padN = 0; st.railR = -1; st.railF = 1;
    const cv = typeof document !== 'undefined' && document.getElementById('stage');
    if (!cv) return;
    const c = cv.getBoundingClientRect();
    if (c.height < 40) return;
    const ndc = (y) => 1 - (2 * (y - c.top)) / c.height;
    for (const el of document.querySelectorAll(HUD_SEL)) {
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1 || !shown(el)) continue;
      // Up top only the mission block and the top bar count (the side instruments stand beside the car, not over it);
      // at the bottom whatever stands across the middle of the screen, where the row is.
      const top = r.top + r.bottom < 2 * c.top + c.height;
      if (top && r.left < c.left + c.width * 0.15) {
        st.bandL = Math.min(st.bandL, ndc(r.bottom + 24));
        st.railR = Math.max(st.railR, (2 * (r.right - c.left)) / c.width - 1); st.railF = Math.min(st.railF, ndc(r.bottom));
      }
      if (top && (el.dataset.hudBox === 'mission' || el.classList.contains('top-actions'))) st.bandT = Math.min(st.bandT, ndc(r.bottom + 24));
      else if (!top && r.right > c.left + c.width * 0.15 && r.left < c.left + c.width * 0.85) st.bandB = Math.max(st.bandB, ndc(r.top));
    }
    const ndcX = (x) => (2 * (x - c.left)) / c.width - 1;
    for (const el of document.querySelectorAll(TOUCH_SEL)) {
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1 || r.top + r.bottom < 2 * c.top + c.height || !shown(el)) continue;
      if (st.padN >= PAD_MAX) break;
      const k = st.padN++ * 3;
      st.pads[k] = ndc(r.top); st.pads[k + 1] = ndcX(r.left); st.pads[k + 2] = ndcX(r.right);
    }
  }
  const shown = (el) => {
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      if (e.hidden) return false;
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return false;
    }
    return true;
  };
  onHudMode(() => { bandDirty = true; });   // compact ⇄ full reflows the boxes without a resize
  // The carry's placement: the tracking framing for the car where it is, trucked along the flight so the car stands
  // left of centre with the way it's going in frame (no further than halfway to the pad), then fitted to the band.
  const CARRY_AHEAD = 0.5, CARRY_EDGE = 0.9, CAR_HALF = 2.6;   // NDC: where the car starts across the frame, where its nose cuts again; m
  function placeCarry(carPos) {
    want.set(carPos.x + 21 + 0.5 * Math.max(0, carPos.y - 10), clamp(carPos.y * 0.5 + 1.5, 2.2, 14), carPos.z + 2);
    lookWant.set(carPos.x * 0.5, carPos.y * 0.55 + 0.8, carPos.z - 2);
    const d = Math.hypot(want.x - carPos.x, want.z - carPos.z), tanH = Math.tan(st.fov * Math.PI / 360) * camera.aspect;
    const ahead = Math.min(CARRY_AHEAD * d * tanH, Math.max(0, (carPos.z - SHOW.pad.z) / 2));
    want.z -= ahead; lookWant.z -= ahead;
    if (camera.aspect < 1) fitRowAcross(carPos, tanH);
    fitCarry(carPos);
    if (camera.aspect >= 1) keepFront(carPos, tanH);
    if (!st.placed || st.carryPos.distanceTo(want) > 1) st.cutAt = st.t;   // a hard cut (0357: none within CARRY_MIN of the next)
    st.carryPos.copy(want); st.carryLook.copy(lookWant); st.placed = true; st.carryY = carPos.y; st.placeT = st.t;
  }
  // The carry is placed for the car at its highest over the row's front, and the span from the car down to the row's
  // foot closes by more than half as it comes down to the pad, so a frame held to the end left the car a speck in an
  // empty sky (0118: 0.041 of the screen's width at 844×390). Each time the car has come down to RECUT of the height
  // it was placed at, the carry cuts to a fresh placement, at most twice: still locked off (a camera moving this far
  // out walks the lit Wall across the frame), so the car grows as the span closes. On the reference the cuts fall
  // before the row's middle and over its back half. Upright screens keep their one placement across the row (0116).
  // Not below RECUT_FLOOR (a low flight comes down to the landing rig soon after) nor within RECUT_GAP s of the last
  // placement (the reference's two cuts fall ≈ 0.37 s apart).
  const RECUT = 0.64, RECUT_MAX = 2, RECUT_FLOOR = 4, RECUT_GAP = 0.3;
  const recut = (carPos) => camera.aspect >= 1 && st.recuts < RECUT_MAX && carPos.y < st.carryY * RECUT && carPos.y > RECUT_FLOOR && st.t - st.placeT >= RECUT_GAP;
  // A placement for the car low over the row's back half (a re-cut, 0118) stands near enough that, trucked ahead along
  // the flight, the row's front body went out past the frame's edge behind the car (13 % of the row off a 1366×1024
  // screen). Every placement on a screen wider than tall is checked (one that already has the body in frame is left
  // as it is). Truck it back along the row until that body is inside FRONT_EDGE, as far as the car's nose stays inside
  // NOSE_KEEP (room ahead before carryOut cuts again). A truck moves the camera and its aim together, so the fit above
  // holds. Two secant steps: the screen offset is near enough linear in the truck.
  const FRONT_EDGE = 0.94, NOSE_KEEP = 0.55;
  const xNdc = (x, y, z, dz, tanH) => {
    tmp.set(x, y, z - dz).sub(want).applyQuaternion(qInv);
    return tmp.x / Math.max(0.5, -tmp.z) / tanH;
  };
  const frontNdc = (dz, tanH) => {
    let m = Infinity;
    for (let i = 0; i < 8; i++) m = Math.min(m, xNdc(i & 1 ? FRONT.maxX : FRONT.minX, i & 2 ? FRONT.maxY : 0, i & 4 ? FRONT.maxZ : FRONT.minZ, dz, tanH));
    return m;
  };
  function keepFront(carPos, tanH) {
    m4.lookAt(want, lookWant, UP); qInv.setFromRotationMatrix(m4).invert();
    const f0 = frontNdc(0, tanH);
    if (f0 >= -FRONT_EDGE) return;
    const df = frontNdc(1, tanH) - f0, nose = (dz) => xNdc(carPos.x, carPos.y, carPos.z - CAR_HALF, dz, tanH);
    const dn = nose(1) - nose(0);
    if (Math.abs(df) < 1e-4) return;
    const noseMax = dn > 1e-4 ? Math.max(0, (NOSE_KEEP - nose(0)) / dn) : Infinity;
    let dz = Math.min((-FRONT_EDGE - f0) / df, noseMax);
    const f1 = frontNdc(dz, tanH);
    if (f1 < -FRONT_EDGE && dz > 0 && f1 - f0 > 1e-4) dz = Math.min(dz * (-FRONT_EDGE - f0) / (f1 - f0), noseMax);
    dz = clamp(dz, 0, ROW_Z1 - ROW_Z0);   // never toward the pad, never further back than the row is long
    want.z += dz; lookWant.z += dz;
  }
  // On a screen taller than it is wide the vertical lens leaves a narrow one across (≈ 26° at 390×844), and the carry
  // framed for the car showed three of the row's five bodies (0116). There the camera stands abeam of the row's middle,
  // back far enough that the stretch from the car's tail at the cut to its nose at the row's back fits across the frame
  // inside the edge carryOut cuts at, so the whole row is in shot and the car crosses it without a re-placement. A cut
  // on the hold's timeout can come with the car still short of the row: the stretch then starts where the car is.
  function fitRowAcross(carPos, tanH) {
    const z1 = Math.max(carPos.z, ROW_FRONT) + CAR_HALF, z0 = ROW_Z0 - CAR_HALF;
    const back = ROW_X + (z1 - z0) / 2 / (CARRY_EDGE * tanH);
    if (want.x < back) want.x = back;
    want.z = lookWant.z = (z1 + z0) / 2;
  }
  // Upright with the touch controls up (0128): the carry stands abeam of the row (0116) and the car comes down across it
  // toward the bottom right, where the one-thumb pad is; over the row's back it flew behind the held, opaque pad (≥ 99 %
  // of its box for half a second at 390×844). A pitch can't keep it clear: at the cut the car is already just under
  // the left rail's foot, and it falls ≈ 290 px across the frame where the rail's foot to the pad's top is ≈ 150. So the
  // carry hands over to the follow (bigger, tracking, the car mid-frame) as the car's box nears the controls' top in
  // their column. Without touch controls (keyboard, a pad, the autopilot, sideways) nothing changes.
  function carryUnderPad(carPos) {
    if (!st.placed || camera.aspect >= 1 || st.padN === 0 || st.t - st.carryT < CARRY_MIN) return false;
    tmp.copy(carPos).sub(st.carryPos).applyQuaternion(qInv.copy(camera.quaternion).invert());
    if (tmp.z > -0.5) return false;
    const tv = Math.tan(st.fov * Math.PI / 360), th = tv * camera.aspect;
    const ny = (tmp.y - CAR_LOW) / -tmp.z / tv, nx = tmp.x / -tmp.z / th, hw = CAR_HALF / -tmp.z / th;
    for (let i = 0; i < st.padN; i++) {
      const k = i * 3;
      if (ny < st.pads[k] && nx + hw > st.pads[k + 1] && nx - hw < st.pads[k + 2]) return true;
    }
    return false;
  }
  // The car's nose near the far edge of the locked-off frame (or the car behind it).
  function carryOut(carPos) {
    tmp.copy(carPos).sub(st.carryPos).applyQuaternion(qInv.copy(camera.quaternion).invert());
    return tmp.z > -0.5 || (tmp.x + CAR_HALF) / -tmp.z > CARRY_EDGE * Math.tan(st.fov * Math.PI / 360) * camera.aspect;
  }

  // After the carry has looked where it wants (want, lookWant), fit the car and the row between those lines: the car's
  // centre under the top line, the row's near foot over the bottom band. A framing that already fits is left as it is
  // (the upright phone, whose HUD is at the top); one that needs it is pitched within the band, and where the span
  // from the car to the row's foot is taller than the band at this lens the camera stands back, about the middle of
  // the two, just as far as it needs. All from the car's state alone, so the move is as smooth as the car.
  // A point's angle above the camera's level line, from `want`, with its depth along the shot's bearing (ux, uz), so a
  // point off to the side comes out lower as it does on the screen (rad).
  let ux = 0, uz = -1;
  const elev = (x, y, z) => Math.atan2(y - want.y, Math.max(0.5, (x - want.x) * ux + (z - want.z) * uz));
  const bearing = () => {   // sets (ux, uz) from want toward lookWant; returns that horizontal distance
    const d = Math.hypot(lookWant.x - want.x, lookWant.z - want.z);
    if (d >= 0.5) { ux = (lookWant.x - want.x) / d; uz = (lookWant.z - want.z) / d; }
    return d;
  };
  const footElev = (z) => Math.min(elev(ROW_X, 0, z), elev(ROW_X, 0, ROW_Z0), elev(ROW_X, 0, ROW_Z1));
  const FIT_CAR = 0.06, FIT_ROW = 0.04;   // NDC margins: the car under the top line, the row's foot over the band
  // The farthest it stands back, × the shot's distance (the 300 px-tall flip screen sideways needs ≈ 1.9×, a desktop ≈ 1.35×).
  const FIT_BACK = 2.5;
  function fitCarry(carPos) {
    if (bandDirty) measureBand();
    const T = Math.tan(st.fov * Math.PI / 360);
    const tN = Math.min(topLine(), st.bandT, camera.aspect < 1 ? st.bandL : 1) - FIT_CAR, bN = st.bandB + FIT_ROW;
    if (tN - bN < 0.2) return;
    const aC = Math.atan(tN * T), aB = Math.atan(bN * T), span = aC - aB;   // the angles the band allows
    // The row's foot: the bottom of its near side, at the camera's own place along the row or at whichever end sits lower.
    const bz = clamp(want.z, ROW_Z0, ROW_Z1);
    let dh = bearing();
    if (dh < 0.5) return;
    const phi0 = Math.atan2(lookWant.y - want.y, dh);   // the shot's own pitch
    let eC = elev(carPos.x, carPos.y, carPos.z), eB = footElev(bz);
    if (eC - eB > span) {
      const s = Math.min(FIT_BACK, Math.tan((eC - eB) / 2) / Math.tan(span / 2));
      const mx = (carPos.x + ROW_X) / 2, my = carPos.y / 2, mz = (carPos.z + bz) / 2;
      want.set(mx + (want.x - mx) * s, my + (want.y - my) * s, mz + (want.z - mz) * s);
      dh = bearing();
      eC = elev(carPos.x, carPos.y, carPos.z); eB = footElev(clamp(want.z, ROW_Z0, ROW_Z1));
    }
    // The pitch: the shot's, within [car on the top line, foot on the bottom line] (their middle if they cross).
    const lo = eC - aC, hi = eB - aB;
    const phi = lo > hi ? (lo + hi) / 2 : clamp(phi0, lo, hi);
    lookWant.y = want.y + dh * Math.tan(phi);
  }

  // --- Lineup -----------------------------------------------------------------------------------
  function chase(carPos, carVel, phase, dt) {
    const speed = Math.hypot(carVel.x, carVel.z);
    // Follow the direction of travel (smoothed), so a steering input reads as a turn on screen.
    if (speed > 1.5) {
      const k = 1 - Math.exp(-dt * 3);
      st.hx += (carVel.x / speed - st.hx) * k; st.hz += (carVel.z / speed - st.hz) * k;
      const l = Math.hypot(st.hx, st.hz) || 1; st.hx /= l; st.hz /= l;
    }
    const hx = st.hx, hz = st.hz;
    if (phase === 'air' || (phase === 'landed' && st.t < 1.2)) {
      // Broadcast three-quarter: off to the right, a little ahead, low; inside the poles' line (0358).
      const inside = FIXTURES.poles.x - POLE_GAP - carPos.x, out = inside >= AIR_NEAR ? Math.min(AIR_OUT, inside) : AIR_OUT;
      want.set(carPos.x + out, Math.max(3.4, carPos.y * 0.6 + 2.2), carPos.z + 2 - Math.min(6, speed * 0.15));
      lookWant.set(carPos.x, carPos.y + 0.2, carPos.z + 3);
      ease(dt, 3.2);
      // Upright, the lens holds the horizontal angle it has at LENS_ASPECT, as the ground shots do (0108), so the car and
      // its lead fit across a phone; then the fit keeps the whole car in frame through the swing out and the flip (0358).
      fovTo(lens(48 + Math.min(16, speed * 0.42) + 4), dt);
      fitAir(carPos);
      return;
    } else if (phase === 'landed' || phase === 'done') {
      groundStand(carPos, 7, 2.4, -6, false);
      lookWant.copy(carPos);
      easeGround(carPos, dt, 5);
      fovTo(48 + Math.min(16, speed * 0.42), dt);
      return;
    } else {
      // Car sits just below centre, clear of the HUD; the camera trails the heading.
      const back = 7.4 + speed * 0.06;
      want.set(carPos.x - hx * back, carPos.y + 2.0 + speed * 0.012, carPos.z - hz * back);
      lookWant.set(carPos.x + hx * 4.5, carPos.y + 0.35, carPos.z + hz * 4.5);
    }
    ease(dt, phase === 'air' ? 3.2 : 5);
    fovTo(48 + Math.min(16, speed * 0.42) + (phase === 'air' ? 4 : 0), dt);
  }

  // After the kickflip shot has looked where it wants: turn the camera (and, only when the car is wider than the frame,
  // widen the lens) just enough that the car's box stays inside AIR_EDGE of the frame (0358). A car already inside is
  // left where the shot put it; the lens eases back from any widening by fovTo, so nothing cuts.
  function fitAir(carPos) {
    camera.updateMatrixWorld();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      tmp.set(carPos.x + (i & 1 ? AIR_BOX[0] : -AIR_BOX[0]), carPos.y + AIR_BOX_Y + (i & 2 ? AIR_BOX[1] : -AIR_BOX[1]), carPos.z + (i & 4 ? AIR_BOX[2] : -AIR_BOX[2])).applyMatrix4(camera.matrixWorldInverse);
      if (tmp.z > -0.5) return;
      const u = tmp.x / -tmp.z, v = tmp.y / -tmp.z;
      x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v);
    }
    let tv = Math.tan(st.fov * Math.PI / 360);
    const need = Math.max((x1 - x0) / (2 * AIR_EDGE * camera.aspect), (y1 - y0) / (2 * AIR_EDGE));
    if (need > tv) { tv = need; st.fov = Math.atan(tv) * 360 / Math.PI; }
    const th = tv * camera.aspect, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const limX = Math.max(0, AIR_EDGE * th - (x1 - x0) / 2), limY = Math.max(0, AIR_EDGE * tv - (y1 - y0) / 2);
    const tx = clamp(cx, -limX, limX), ty = clamp(cy, -limY, limY);
    if (tx !== cx) camera.rotateOnWorldAxis(UP, Math.atan(tx) - Math.atan(cx));
    if (ty !== cy) camera.rotateX(Math.atan(cy) - Math.atan(ty));
  }

  function replay(carPos) {
    let shot;
    if (carPos.z < LINEUP.liftOffZ - 37) shot = 0;
    else if (carPos.z < LINEUP_Z0 - 4) shot = 1;
    else if (carPos.z < LINEUP_END + 6) shot = 2;
    else shot = 3;
    if (shot !== st.shot) { st.shot = shot; st.init = false; }
    switch (shot) {
      case 0: // low tracking, front quarter
        camera.position.set(carPos.x - 3.2, 0.5, carPos.z + 7.5); camera.lookAt(carPos.x, carPos.y + 0.3, carPos.z); st.fov = 36; break;
      case 1: // locked off at the lip, very low
        camera.position.set(-5.5, 0.35, LINEUP.liftOffZ + 3); camera.lookAt(carPos.x, carPos.y + 0.4, carPos.z); st.fov = 42; break;
      case 2: // wide side-on over the lineup: the money shot
        camera.position.set(26, 3.6, (LINEUP_Z0 + LINEUP_END) / 2 + 2); camera.lookAt(carPos.x, carPos.y, carPos.z); st.fov = 34; break;
      default: // landing cam, behind the pad
        camera.position.set(6, 1.1, PAD.z + 22); camera.lookAt(carPos.x, carPos.y + 0.2, carPos.z); st.fov = 30; break;
    }
  }

  function titleLineup(time) {
    const a = time * 0.12;
    // The mark sits just past the row: the orbit flattens on the row's side rather than skim the cab.
    camera.position.set(PAD.x + Math.cos(a) * 9.6, 1.45 + Math.sin(time * 0.2) * 0.12, Math.max(LINEUP_END + 3, PAD.z + Math.sin(a) * 9.6));
    camera.lookAt(PAD.x, 0.55, PAD.z);
    st.fov = 34;
  }

  // --- Wall --------------------------------------------------------------------------------------
  // Where the stunt is, from the car's state alone: climbing, hanging on the ledge, launched.
  function trackWall(carPos, carVel, phase) {
    st.peak = Math.max(st.peak, carPos.y);
    if (!st.launched && st.peak > 6 && (carPos.z < WALL.lip.z - 0.8 || (phase === 'air' && carVel.y < -1))) {
      st.launched = true; st.launchT = st.t;
    }
  }

  function wallLive(carPos, carVel, phase, dt) {
    trackWall(carPos, carVel, phase);
    const speed = Math.hypot(carVel.x, carVel.y, carVel.z);
    const landed = st.launched && (phase === 'landed' || phase === 'done' || (carPos.y < 1.0 && st.t - st.launchT > 0.6));
    if (!landed) st.landIn = false;
    if (!st.launched && carPos.z < -16 && st.peak < 1.5) {
      // Approach: chase from behind, the curl growing ahead.
      want.set(carPos.x * 0.6, carPos.y + 2.1 + speed * 0.012, carPos.z - 7.6 - speed * 0.07);
      lookWant.set(carPos.x, carPos.y + 0.9 + Math.max(0, 30 + carPos.z) * 0.12, carPos.z + 6);
      ease(dt, 5);
      fovTo(50 + Math.min(14, speed * 0.36), dt);
    } else if (!st.launched && carPos.y < 15 * K) {
      // Climbing: swing out to the side, keep the car and the whole curl in frame.
      want.set(24 * K, clamp(carPos.y * 0.7 + 4, 3.2, 22 * K), Math.min(carPos.z, 6 * K) - 11 * K);
      lookWant.set(carPos.x * 0.5, carPos.y * 0.75 + 3.5, carPos.z * 0.6 + 3);
      ease(dt, 2.6, 6);
      fovTo(50, dt);
    } else if (!st.launched) {
      // Hanging inverted on the ledge: the dramatic wide shot.
      want.set(27 * K, 13.5 * K, -13 * K);
      lookWant.set(carPos.x * 0.3, carPos.y * 0.6 + 6, carPos.z * 0.5 + 2.5);
      ease(dt, 1.8, 4);
      fovTo(46, dt, 1.5);
    } else if (!landed && st.view === 'pilot') {
      pilot(carPos, carVel, dt);
    } else if (!landed && st.course === 'show') {
      // The carry over the row: low and wide from the side, so the roofs under the car stay in frame.
      // High in the fall it stands back and rises with the car, so the car (held under the top HUD by
      // keepClear) and the roofs below it both fit (0063).
      // The release is a hard cut, broadcast-style (0063), to a locked-off camera standing out to the side
      // and ahead of the ledge: it holds still while the car drops off the lip toward the row (keepClear
      // turns it only if the car would rise under the top HUD), then cuts to the carry as the car reaches the
      // row. A tracking camera there followed the car past the lit curl and the tower close up, and every lit
      // edge of the Wall crawled 2–4 px a frame through it (show-live-jets wall 226‰ on a desktop against
      // main's 128‰).
      if (st.shot !== HOLD && st.shot !== CARRY && st.shot !== FOLLOW) {
        st.shot = HOLD; st.fov = 54; snap();
        st.holdPos.set(carPos.x + HOLD_POS[0], HOLD_POS[1], carPos.z + HOLD_POS[2]);
        st.holdLook.set(carPos.x * 0.5, HOLD_LOOK[0], carPos.z + HOLD_LOOK[1]);
      }
      if (st.shot === HOLD && (carPos.z < ROW_FRONT || st.t - st.launchT > HOLD_MAX)) { st.shot = CARRY; snap(); bandDirty = true; st.placed = false; st.carryT = st.t; st.recuts = 0; }
      if (st.shot === HOLD) {
        camera.position.copy(st.holdPos);
        camera.lookAt(st.holdLook);
        return;
      }
      // The carry is locked off too (0113): placed at the cut so the car (at its highest) and the whole row fit the
      // band the HUD leaves, aimed ahead along the flight, then still while the car crosses it. A camera tracking the
      // car from that far out walked the lit Wall across the frame (show-live-jets wall 104 → 188‰ on a phone). If
      // the car nears the far edge (a narrow screen, a long flight) it cuts to a fresh placement from there.
      // Past the row's back it cuts to the tracking follow down to the pad, which the landing rig eases out of.
      // 0357: also when the carry has lost the floor under the wheels behind a splash tank, and, rather than re-place the
      // carry for a car that will be past the row's back within CARRY_MIN anyway (two cuts a few frames apart), at once.
      const out = st.shot === CARRY && st.placed && carryOut(carPos);
      if (st.shot === CARRY && (carPos.z < ROW_Z0 || carryUnderPad(carPos) || carryBehindTank(carPos) ||
        (out && st.t - st.cutAt >= CARRY_MIN && carPos.z + carVel.z * CARRY_MIN < ROW_Z0))) { st.shot = FOLLOW; st.followA = 0; st.followDeg = NaN; st.cutAt = st.t; snap(); }
      if (st.shot === CARRY) {
        if (!st.placed || out) placeCarry(carPos);
        else if (recut(carPos)) { st.recuts++; placeCarry(carPos); }
        camera.position.copy(st.carryPos);
        camera.lookAt(st.carryLook);
        // A car that comes down on the row: the landing rig eases in from here.
        st.smooth.copy(st.carryPos); st.lookS.copy(st.carryLook); st.init = true;
        return;
      }
      // The follow stands ≈ 21 m out at +x, 2–3 m up as the car comes down, and since 0340 the Show's splash tank stands
      // between it and the mark: the last second of brake was shot across the coping and the water (0357). followStand
      // swings it round the car toward +z, past the tank's near corner, until the floor under the wheels (and the ring,
      // near the mark) is in sight; with the same eased approach, so it never jumps.
      followStand(carPos, carVel, dt, 21 + 0.5 * Math.max(0, carPos.y - 10), clamp(carPos.y * 0.5 + 1.5, FOLLOW_LOW, 14), 2);
      lookWant.set(carPos.x * 0.5, carPos.y * 0.55 + 0.8, carPos.z - 2);
      ease(dt, 3.2, 9);
      fovTo(54, dt);
    } else if (!landed) {
      // The fall and the roll: wide from the side, tracking.
      want.set(carPos.x + 19, clamp(carPos.y * 0.55 + 3.5, 3, 18), carPos.z + 5);
      lookWant.set(carPos.x, carPos.y, carPos.z - 1.5);
      ease(dt, 3.2, 9);
      fovTo(48, dt);
    } else {
      // Landed: low, ahead of the car as it rolls back down the approach. On the Show, on a screen narrower than it
      // is tall (0119), the rig swings round to the car's open side, broadside on, looking across it at the lit launch
      // complex, and lifts its aim so the car sits under the middle: from ahead, 0108's wider lens spent the
      // lower 40 % of an upright phone on unlit floor at the camera's feet (78–98 % black).
      // The Wall's landed shot is unchanged; so is a car that comes to rest with a parked body between it and the side stand.
      const u = st.course === 'show' && !rowBlocks(carPos, LAND_SIDE[0]) ? upright() : 0;
      // Never in a splash tank, nor behind its walls (0355): groundStand swings it round the car or lifts it.
      const ox = LAND_AHEAD[0] + u * (LAND_SIDE[0] - LAND_AHEAD[0]), oz = LAND_AHEAD[1] + u * (LAND_SIDE[1] - LAND_AHEAD[1]);
      const lookY = carPos.y + 0.2 + liftFor(u, Math.hypot(ox, oz), 40);
      // ...and never with the tank's coping across the frame (0479): the stand passes over a bearing that shows it.
      // Judged through the landed lens, the narrowest the shot has (it eases in from the descent's wider one): the
      // tank's share only grows as the lens closes.
      const fovLand = lens(40);
      groundStand(carPos, ox, 1.25, oz, u > 0, lookY, fovLand);
      lookWant.set(carPos.x, lookY, carPos.z);
      // 0357: a stand far from where the descent left the camera (ahead of the car on a wide screen, the follow out at
      // +x and swung toward +z) is cut to, once, as the rig takes over: eased, it swept metres a frame round the car and
      // then cut anyway where the sweep crossed the tank. Not within CARRY_MIN of the last cut.
      if (!st.landIn) {
        st.landIn = true;
        if (st.course === 'show' && st.init && camera.position.distanceTo(want) > LAND_CUT && st.t - st.cutAt >= CARRY_MIN) { snap(); st.cutAt = st.t; }
      }
      easeGround(carPos, dt, 3, 8, st.course === 'show' ? fovLand : 0);   // the Wall's landed shot is unchanged
      fovTo(lens(40), dt);
    }
  }

  function wallReplay(carPos, carVel, phase) {
    trackWall(carPos, carVel, phase);
    let shot;
    if (!st.launched && carPos.z < -22 && st.peak < 1.5) shot = 0;
    else if (!st.launched && carPos.y < 8 * K) shot = 1;
    else if (!st.launched && carPos.y < 16 * K) shot = 2;
    else if (!st.launched) shot = 3;
    else if (carPos.y > 2.6) shot = 4;
    else shot = 5;
    if (shot !== st.shot) { st.shot = shot; st.init = false; }
    switch (shot) {
      case 0: // low tracking on the approach, front quarter
        camera.position.set(carPos.x - 3.4, 0.55, carPos.z + 9); camera.lookAt(carPos.x, carPos.y + 0.4, carPos.z); st.fov = 38; break;
      case 1: { // the reference image: wide from the side, the whole curl, truss and beams
        const a = st.aim;
        if (a === 0) { camera.position.set(31 * K, 8.5 * K, -9 * K); camera.lookAt(0.5, 11.5 * K, 5.5 * K); st.fov = 47; break; }
        // In a narrow region (0068) it stays locked off but turns toward the middle of the car's path still to
        // come in the shot (from where the car is to the curl at 8 K), so the climb plays in the strip the
        // results leave. Locked off, not a pan (a pan over the lit truss shimmers, flicker.mjs); a strip too
        // narrow for the whole climb gets a hard cut to the rest of it when the car nears its edge.
        camera.position.set(31 * K, 8.5 * K, -9 * K);
        if (st.init) {
          camera.lookAt(st.lookS); camera.updateMatrixWorld();
          tmp.copy(carPos).project(camera);
          const px = (tmp.x + 1) / 2 * innerWidth, mx = (st.rr - st.rl) * 0.1;
          const py = (1 - tmp.y) / 2 * innerHeight, my = (st.rb - st.rt) * 0.1;
          if (px < st.rl + mx || px > st.rr - mx || (st.band && (py < st.rt + my || py > st.rb - my))) st.init = false;
        }
        if (!st.init) {
          // Over a band (0202), a third of the way from the car: an upright phone's band is too narrow for the midpoint
          // to keep the car in it, so the car leads and the shot re-cuts as it nears the band's edge.
          const q = st.band ? BAND_LEAD : 0.5;
          st.lookS.set(carPos.x * (1 - q), carPos.y + (8 * K - carPos.y) * q, carPos.z + (9.3 * K - carPos.z) * q);
          st.lookS.set(0.5 + (st.lookS.x - 0.5) * a, 11.5 * K + (st.lookS.y - 11.5 * K) * a, 5.5 * K + (st.lookS.z - 5.5 * K) * a);
          st.init = true;
        }
        camera.lookAt(st.lookS); st.fov = 47; break;
      }
      case 2: // at the foot of the wall, looking straight up it
        camera.position.set(1.9, 0.45, -2.6); camera.lookAt(carPos.x, carPos.y, carPos.z); st.fov = 60; break;
      case 3: // ledge close-up: below and in front of the overhang, looking up at the car hanging under it
        camera.position.set(7.5, WALL.lip.y - 5, WALL.lip.z - 10); camera.lookAt(carPos.x, carPos.y, carPos.z); st.fov = 44; break;
      case 4: { // the fall and the roll, wide from the side (on the Show, over the row)
        const show = st.course === 'show';
        camera.position.set(show ? 30 : 28, show ? 8.5 : 7.5, show ? -19 : -16);
        camera.lookAt(carPos.x, carPos.y, carPos.z); st.fov = show ? 46 : 42; break;
      }
      default: // landing cam, beyond the pad looking back at the wall
        camera.position.set(5.5, 1.0, (st.course === 'show' ? SHOW.pad.z : WALL.pad.z) - 22); camera.lookAt(carPos.x, carPos.y + 0.3, carPos.z); st.fov = 34; break;
    }
  }

  function titleWall(time) {
    // The car parked at the foot of the curl; the camera sways on the approach side so the curl
    // towers behind it.
    const a = Math.sin(time * 0.07) * 0.5, R = 12.5 * K;
    const cx = 0, cz = -11;   // matches the wall look's titlePose
    camera.position.set(cx + Math.sin(a) * R, 1.25 + Math.sin(time * 0.2) * 0.08, cz - Math.cos(a) * R);
    camera.lookAt(cx * 0.5, 7.2 * K, cz + 9 * K);
    st.fov = 54;
  }

  function titleShow(time) {
    // The car at the start, just short of the curl, the parked row behind it: a slow side sway
    // that keeps all three in frame.
    const a = Math.sin(time * 0.07) * 0.28;
    camera.position.set(15 * K * Math.cos(a), 2.4 + Math.sin(time * 0.2) * 0.08, -13 + 15 * K * Math.sin(a));
    camera.lookAt(-1, 6.2 * K, -4);
    st.fov = 56;
  }

  // The title on an upright screen (0131): the panel fills it from the top bar to near the bottom, and the
  // turntable's car stood behind its lower half (the Daily card). The lens is shifted (a view offset: the camera and
  // its sway are unchanged) so the car's box sits in the taller clear band, under the panel or over it, when the
  // panel covers more than TITLE_COVER of it. Measured once per change (a resize, the title's own reflow, a course
  // or mode change), never per frame. The panel's scrim feathers less on that side (styles.css, data-car-band).
  let titleDirty = true, titleNext = 0, fitTop = NaN, fitBottom = NaN, fitBar = NaN, fitFallback = false, meshSeen = false;
  let bx0 = 0, by0 = 0, bx1 = 0, by1 = 0, bw = 0, bh = 0;
  const corner = (x, y, z) => {
    tmp.set(x, y, z).project(camera);
    const px = (tmp.x + 1) / 2 * bw, py = (1 - tmp.y) / 2 * bh;
    if (px < bx0) bx0 = px; if (px > bx1) bx1 = px; if (py < by0) by0 = py; if (py > by1) by1 = py;
  };
  const meshCorners = (o) => {
    const g = o.isMesh && !o.isInstancedMesh && o.geometry;
    if (!g) return;
    meshSeen = true;
    const bb = g.boundingBox || (g.computeBoundingBox(), g.boundingBox);
    for (let i = 0; i < 8; i++) { want.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).applyMatrix4(o.matrixWorld); corner(want.x, want.y, want.z); }
  };
  // The car's box on the canvas through the camera as it is (w × h CSS px): bx0..by1.
  function carBox(subject, carPos, w, h) {
    bx0 = by0 = Infinity; bx1 = by1 = -Infinity; bw = w; bh = h; meshSeen = false;
    if (subject) { subject.updateMatrixWorld(true); subject.traverseVisible(meshCorners); }
    if (!(bx1 > bx0)) for (let i = 0; i < 8; i++) corner(carPos.x + (i & 1 ? 2.3 : -2.3), carPos.y + (i & 2 ? 1.3 : 0), carPos.z + (i & 4 ? 2.3 : -2.3));
  }
  // The top bar's bottom edge in the canvas's coordinates (the band above the panel starts there).
  function topBar(st0) {
    let bar = 0;
    for (const e of document.querySelectorAll('.top .brand, .top-actions')) { const b = e.getBoundingClientRect(); if (b.height > 1) bar = Math.max(bar, b.bottom - st0); }
    return bar;
  }
  function titleCheck(subject, carPos, now) {
    if (now < titleNext) return;
    titleNext = now + TITLE_CHECK;
    if (!titleEl || camera.aspect >= 1 || !titleEl.getClientRects().length) return;
    const h = viewH || innerHeight, st0 = document.getElementById('stage')?.getBoundingClientRect().top || 0, rr = titleEl.getBoundingClientRect();
    const moved = !(Math.abs(rr.top - st0 - fitTop) <= TITLE_MOVED && Math.abs(Math.min(h, rr.bottom - st0) - fitBottom) <= TITLE_MOVED
      && Math.abs(topBar(st0) - fitBar) <= TITLE_MOVED);
    let drawn = false;
    if (!moved && fitFallback && subject) { meshSeen = false; subject.traverseVisible((o) => { if (o.isMesh && !o.isInstancedMesh && o.geometry) meshSeen = true; }); drawn = meshSeen; }
    if (moved || drawn) titleDirty = true;
  }
  const titleEl = typeof document !== 'undefined' ? document.querySelector('[data-screen="title"]') : null;
  if (titleEl && typeof ResizeObserver === 'function') new ResizeObserver(() => { titleDirty = true; }).observe(titleEl);
  function titleFit(subject, carPos) {
    titleDirty = false; st.titleFov = 0; st.titleSide = '';
    const w = innerWidth, h = viewH || innerHeight;
    let dy = 0, side = '';
    if (titleEl && camera.aspect < 1 && titleEl.getClientRects().length) {
      if (camera.view?.enabled) camera.clearViewOffset();
      camera.fov = st.fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
      carBox(subject, carPos, w, h);
      const x0 = bx0, y0 = by0, x1 = bx1, y1 = by1;
      fitFallback = !meshSeen;
      // In the canvas's own coordinates (a fold's top segment starts below nothing, but say so).
      const st0 = document.getElementById('stage')?.getBoundingClientRect().top || 0, rr = titleEl.getBoundingClientRect();
      const r = { left: rr.left, right: rr.right, top: rr.top - st0, bottom: Math.min(h, rr.bottom - st0) }, area = Math.max(1, (x1 - x0) * (y1 - y0));
      const cover = Math.max(0, Math.min(x1, r.right) - Math.max(x0, r.left)) * Math.max(0, Math.min(y1, r.bottom) - Math.max(y0, r.top)) / area;
      const bar = topBar(st0);
      fitTop = r.top; fitBottom = r.bottom; fitBar = bar;
      if (cover > TITLE_COVER) {
        const above = r.top - bar, below = h - r.bottom;
        side = above > below ? 'above' : 'below';
        // A car taller than the band (the Lineup's close orbit) is drawn smaller with a wider lens: the screen scales
        // about its middle by s.
        const band = Math.max(above, below), boxH = y1 - y0;
        let s = 1;
        if (boxH > TITLE_FILL * band) {
          const t0 = Math.tan(st.fov * Math.PI / 360);
          const f = Math.min(TITLE_FOV_MAX, Math.atan(t0 * boxH / (TITLE_FILL * band)) * 360 / Math.PI);
          if (f > st.fov) { st.titleFov = f; s = t0 / Math.tan(f * Math.PI / 360); }
        }
        dy = (side === 'above' ? (bar + r.top) / 2 : (r.bottom + h) / 2) - (h / 2 + ((y0 + y1) / 2 - h / 2) * s);
        // The sway moves the car on screen; titleHold keeps its box's middle on the band's from the car's own point.
        tmp.copy(carPos).project(camera);
        st.titleY = (side === 'above' ? (bar + r.top) / 2 : (r.bottom + h) / 2);
        st.titleAnchor = ((y0 + y1) / 2 - (1 - tmp.y) / 2 * h) * s;
      }
    }
    st.titleSide = side;
    if (side) titleEl.dataset.carBand = side; else if (titleEl) delete titleEl.dataset.carBand;
    if (Math.abs(dy) >= 1) camera.setViewOffset(w, h, 0, -dy, w, h);
    else if (camera.view?.enabled) camera.clearViewOffset();
  }

  // Each title frame after the fit: one projected point, and the offset moves by what the sway moved it (no traversal).
  function titleHold(carPos) {
    const v = camera.view;
    if (!v?.enabled) return;
    camera.updateMatrixWorld();
    tmp.copy(carPos).project(camera);
    const e = st.titleY - ((1 - tmp.y) / 2 * v.fullHeight + st.titleAnchor);
    if (Math.abs(e) > 0.25) camera.setViewOffset(v.fullWidth, v.fullHeight, 0, v.offsetY - e, v.width, v.height);
  }

  // The title's lens sits right of the panel on a wide screen. The replay's sits at the centre of the
  // region the results leave uncovered (0068): left of the sheet on a wide screen, above the peek on a
  // phone. A full-screen region is no shift at all.
  function frameOffset(mode) {
    const w = innerWidth, h = innerHeight;
    if (mode === 'title' && w / h > 1.15) {
      // Turned or widened from upright: the upright fit lets go (its offset, lens and scrim side).
      st.titleSide = ''; st.titleFov = 0; if (titleEl) delete titleEl.dataset.carBand;
      return camera.setViewOffset(w, h, -w * 0.2, h * 0.04, w, h);
    }
    if (mode === 'title') { titleDirty = true; return; }   // upright: titleFit places it on the next title frame
    if (mode === 'replay' && st.rr > 0) {
      const dx = w / 2 - (st.rl + st.rr) / 2, dy = h / 2 - (st.rt + st.rb) / 2;
      if (Math.abs(dx) >= 1 || Math.abs(dy) >= 1) return camera.setViewOffset(w, h, dx, dy, w, h);
    }
    if (camera.view?.enabled) camera.clearViewOffset();
  }
  // Where the replay can be seen (CSS px); nothing given, or nothing left, is the whole screen.
  // `band`: the region is a band over a sheet at the foot of the screen (0202): the wide rig aims on the car's path
  // whatever the band's shape, and re-cuts when the car nears its top or bottom too.
  function setRegion(l = 0, t = 0, r = innerWidth, b = innerHeight, band = false) {
    if (r - l < 40 || b - t < 40) { l = 0; t = 0; r = innerWidth; b = innerHeight; band = false; }
    if (band && st.band && l === st.rl && r === st.rr && Math.max(Math.abs(t - st.rt), Math.abs(b - st.rb)) < Math.max(BAND_SLACK, (b - t) * 0.1)) return;
    // Over a band (0202), a new region re-places the shot: a cut, with the lens moved on the same frame (never a slide
    // over the lit truss). A band that moves a few px (the sheet scrolled, a line grew) keeps the shot it has.
    if (st.mode === 'replay' && (band || st.band) && (st.rl !== l || st.rt !== t || st.rr !== r || st.rb !== b || st.band !== band)) st.shot = -1;
    st.rl = l; st.rt = t; st.rr = r; st.rb = b; st.band = band;
    // As wide as tall or wider: the reference framing. A portrait strip: on the car. The whole screen (no
    // results beside or under the replay) keeps the reference framing whatever its shape.
    const full = l === 0 && t === 0 && r === innerWidth && b === innerHeight;
    st.aim = full ? 0 : band ? 1 : clamp((1 - (r - l) / (b - t)) / 0.4, 0, 1);
    if (st.mode === 'replay') frameOffset('replay');
  }

  // update(dt, time, { carPos, carVel, phase, mode: 'title' | 'live' | 'replay', course: 'show' | 'wall' | 'lineup' })
  function update(dt, time, { carPos, carVel, phase, mode, course = 'show', subject = null }) {
    if (mode !== st.mode || course !== st.course) {
      st.mode = mode; st.course = course; st.t = 0; st.shot = -1; st.peak = 0; st.launched = false; st.dip = 0; st.punch = 0; st.landA = 0; st.landK = 0; st.cutAt = -Infinity; st.landIn = false;
      st.hx = 0; st.hz = 1; st.cutT = 0; st.titleFov = 0; st.titleSide = '';
      snap(); frameOffset(mode);
    }
    st.t += dt;
    if (st.cutT > 0) {
      // A crash cut: a locked-off camera near the impact, watching the car, then a hard cut back.
      st.cutT -= dt;
      camera.position.copy(st.cutPos);
      camera.lookAt(carPos.x, carPos.y + 0.15, carPos.z);
      st.fov = lens(st.cutFov);
      // The Lineup's chase eases its lens back from the cut's, as it did before 0108 (not from the wider one).
      if (st.cutT <= 0) { st.shot = -1; snap(); if (course === 'lineup') st.fov = st.cutFov; }
    } else if (course === 'wall' || course === 'show') {
      if (mode === 'title') (course === 'show' ? titleShow : titleWall)(time);
      else if (mode === 'replay') wallReplay(carPos, carVel, phase);
      else { wallLive(carPos, carVel, phase, dt); keepClear(carPos, st.view !== 'pilot', dt); }
    } else if (mode === 'title') titleLineup(time);
    else if (mode === 'replay') replay(carPos);
    else chase(carPos, carVel, phase, dt);
    if (mode === 'title' && !titleDirty && st.cutT <= 0 && innerWidth / innerHeight <= 1.15) titleCheck(subject, carPos, typeof performance !== 'undefined' ? performance.now() / 1000 : time);
    if (mode === 'title' && titleDirty && st.cutT <= 0 && innerWidth / innerHeight <= 1.15) titleFit(subject, carPos);
    if (mode === 'title' && st.titleFov) st.fov = st.titleFov;
    if (st.shake > 0) {
      st.shake = Math.max(0, st.shake - dt * 3);
      tmp.set(Math.sin(time * 91), Math.sin(time * 77 + 1), 0).multiplyScalar(st.shake * 0.08);
      camera.position.add(tmp);
      if (st.shake > 0.5) camera.rotateZ(Math.sin(time * 53) * (st.shake - 0.5) * 0.02);   // a crash rattles the frame too
    }
    // Touchdown: the camera rides the car's suspension down and back, and punches in, over ≈0.4 s.
    const k = Math.exp(-dt * 7);
    if (st.dip > 0.001) { camera.position.y -= st.dip; st.dip *= k; } else st.dip = 0;
    if (st.punch > 0.01) st.punch *= k; else st.punch = 0;
    const fov = st.fov - st.punch;
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    if (mode === 'title' && st.titleSide) titleHold(carPos);
  }

  // Hold a locked-off camera at `pos` for `seconds` (crash cuts); a mode change cancels it.
  function cut(pos, seconds, fov = 40) { st.cutPos.copy(pos); st.cutT = seconds; st.cutFov = fov; }

  return { update, snap, restart, cut, setView: (v) => { st.view = v; }, view: () => st.view, reframe: () => { viewH = (typeof document !== 'undefined' && document.getElementById('stage')?.clientHeight) || innerHeight; bandDirty = true; frameOffset(st.mode); }, setRegion, shake: (s) => { st.shake = Math.max(st.shake, s); },
    impact: (dip, punch) => { st.dip = Math.max(st.dip, dip); st.punch = Math.max(st.punch, punch); }, state: st };
}
