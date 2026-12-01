// 0383: which replay frame the share card is drawn from. The card is the game's ad to the next player, so its photo is
// the run's own moment, never whatever the results camera happens to show when Share is tapped (an empty set on the
// Show, a parked door on the Lineup). Pure and deterministic: the run's frames and telemetry in, a frame index out.
//
// - A landing (or any run that isn't a wreck): the car in the air at its most inverted. The Show and the Wall come off
//   the ledge upside down; the Lineup is wheels-up over the row. The middle of the stretch within INV_BAND of that peak,
//   so a frame flat at its worst for a few frames is taken from its centre, clear of the lip.
// - A flight that never rolled past level (upY ≥ 0 throughout): its apex.
// - A wreck: the moment of impact (the first obstacle contact, else the first recorded hit, else the touchdown).
// - Never off the ground: no flight at all is the highest frame of the run.
import { FRAME_EVERY } from './sim/run.js';
import { HIT } from './sim/impacts.js';

const INV_BAND = 0.06;   // body-up · world-up within this of the most inverted frame counts as the same moment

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

/** The card's frame: an index into `frames`, or −1 when there are none. */
export function cardFrame(frames, t, { crashed = false, impacts = null } = {}) {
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
  return (first + last) >> 1;
}
