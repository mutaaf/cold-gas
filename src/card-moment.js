// 0383: which replay frame the share card is drawn from. The card is the game's ad to the next player, so its photo is
// the run's own moment, never whatever the results camera happens to show when Share is tapped (an empty set on the
// Show, a parked door on the Lineup). Pure and deterministic: the run's frames and telemetry in, a frame index out.
//
// - A landing (or any run that isn't a wreck): the car in the air at its most inverted. The Show and the Wall come off
//   the ledge upside down; the Lineup is wheels-up over the row. The middle of the stretch within INV_BAND of that peak,
//   so a frame flat at its worst for a few frames is taken from its centre, clear of the lip.
// - 0443: a landed Show run is the carry instead: the Show's own picture is the car flying over the parked row, not the
//   ledge hang the Wall sends too. After its roll, upright (up · world-up ≥ CARRY_UP), CARRY_Y m up, with its centre of
//   mass over the row's span (the course's `rowNear`..`rowFar`, never a copy): of those frames, the lowest over the
//   row's middle half (the car big in a picture with the row under it). On the reference that is ≈ 9 m up, as the
//   down-jets start to brake it toward the pad: the coast above it (14–18 m) framed with the row is a small car and a
//   row lost in the lens's blur (measured, docs/shots/0443). A flight with no such frame (short of the row, never
//   rolled back, too high or low over it) keeps the rule above.
// - A flight that never rolled past level (upY ≥ 0 throughout): its apex.
// - A wreck: the moment of impact (the first obstacle contact, else the first recorded hit, else the touchdown).
// - Never off the ground: no flight at all is the highest frame of the run.
import { FRAME_EVERY } from './sim/run.js';
import { HIT } from './sim/impacts.js';

const INV_BAND = 0.06;   // body-up · world-up within this of the most inverted frame counts as the same moment
export const CARRY_UP = 0.9;           // the carry frame is upright: body-up · world-up at least this
export const CARRY_Y = [6, 18];        // m: and its centre of mass this high, over the roofs (1.4–4.1 m) and under the lip

/** The sim tick frame i was recorded on (src/sim/run.js recordFrame: every FRAME_EVERY ticks from tick FRAME_EVERY). */
export const frameTick = (i) => (i + 1) * FRAME_EVERY;
/** The last frame recorded at or before `tick`, clamped to the run. */
export const frameAt = (tick, n) => Math.max(0, Math.min(n - 1, Math.floor(tick / FRAME_EVERY) - 1));
const upY = (f) => 1 - 2 * (f[3] * f[3] + f[5] * f[5]);

function impactTick(t, impacts) {
  if (t.contactTick >= 0) return t.contactTick;
  if (impacts) for (let k = 0; k < impacts.count; k++) if (impacts.kind[k] === HIT) return impacts.tick[k];
  return t.touchTick;
}

/** 0443: frame `f` is the carry: upright, CARRY_Y m up, over the parked row of `course` (one with `rowNear`/`rowFar`). */
export function overRow(f, course) {
  if (course?.rowNear == null || course?.rowFar == null) return false;
  const z0 = Math.min(course.rowNear, course.rowFar), z1 = Math.max(course.rowNear, course.rowFar);
  return upY(f) >= CARRY_UP && f[1] >= CARRY_Y[0] && f[1] <= CARRY_Y[1] && f[2] >= z0 && f[2] <= z1;
}
// The carry frame from frame `from` (the roll's most inverted) on, or −1 when there is none: over the row's middle half
// (cars both sides of it under the car), the lowest such frame, so the car stays big in a picture that holds the row
// too; else, over the row's ends, the one nearest its middle.
function carryFrame(frames, from, b, course) {
  const mid = (course.rowNear + course.rowFar) / 2, half = Math.abs(course.rowNear - course.rowFar) / 4;
  let best = -1, inner = -1;
  for (let i = from; i <= b; i++) {
    const f = frames[i];
    if (!overRow(f, course)) continue;
    if (Math.abs(f[2] - mid) <= half && (inner < 0 || f[1] < frames[inner][1])) inner = i;
    if (best < 0 || Math.abs(f[2] - mid) < Math.abs(frames[best][2] - mid)) best = i;
  }
  return inner >= 0 ? inner : best;
}

/**
 * The card's frame: an index into `frames`, or −1 when there are none. `course`: the run's course data (COURSES[id]);
 * one with a parked row under its flight (`rowNear`, `rowFar`: the Show) is shot over the row when it lands (0443).
 */
export function cardFrame(frames, t, { crashed = false, impacts = null, course = null } = {}) {
  const n = frames?.length || 0;
  if (!n) return -1;
  if (crashed) {
    const tick = impactTick(t, impacts);
    if (tick >= 0) return frameAt(tick, n);
  }
  let a = 0, b = n - 1;
  if (t.airStartTick >= 0) {
    a = Math.min(n - 1, frameAt(t.airStartTick, n) + 1);
    if (t.touchTick > t.airStartTick) b = Math.max(a, frameAt(t.touchTick - 1, n));
  }
  let lo = Infinity, top = a;
  for (let i = a; i <= b; i++) {
    const u = upY(frames[i]);
    if (u < lo) lo = u;
    if (frames[i][1] > frames[top][1]) top = i;
  }
  if (t.airStartTick < 0 || lo >= 0) return top;
  // the most inverted stretch: the frames within INV_BAND of the peak, joined to the first of them
  let first = -1, last = -1;
  for (let i = a; i <= b; i++) {
    if (upY(frames[i]) <= lo + INV_BAND) { if (first < 0) first = i; last = i; } else if (first >= 0) break;
  }
  const inverted = (first + last) >> 1;
  if (!crashed && course?.rowNear != null && course?.rowFar != null) {
    const carry = carryFrame(frames, inverted, b, course);
    if (carry >= 0) return carry;
  }
  return inverted;
}
