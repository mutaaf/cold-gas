// The coach: what happened in a flight, and the one fix that matters most. Pure: it re-flies the
// input log through the same sim (simulate's onTick) and reads the flight tick by tick: the
// release, the carry over the row, the roll-out, the braking, the touchdown. Every number it
// quotes comes from that replay and the predictor (src/sim/predict.js), never from a guess.
import { simulate, HANG_AT } from './run.js';
import { up, CAR, NOZZLES, forward, DT } from './vehicle.js';
import { COURSES } from './courses.js';
import { SPEC } from './spec.js';
import { predict, newPrediction, SINK_SOFT, SINK_FIRM } from './predict.js';
import { scoreRun, SHOW_MARK_RING, SHOW_MARK_FULL, LANDING, TIERS } from './judge.js';
import { cleanTarget, cleanPhrase, markFull } from './clean.js';
import { AIM_LEAN, AIM_THUMB, RANOUT_LEAN, RANOUT_THUMB, LINEUP_RUNUP_KMH, LINEUP_LIFT_HOLD as LIFT_HOLD, LINEUP_SPEED_SLACK as SPEED_SLACK, LINEUP_TAP_BEFORE, LINEUP_LIFT_LATE, LINEUP_LIFT_HIGH, KICKFLIP_APEX, ringMiss, climbName } from './aim-words.js';

export { AIM_LEAN, AIM_THUMB, RANOUT_LEAN, RANOUT_THUMB, LINEUP_RUNUP_KMH };
import { v3 } from './m3.js';
import { dhypot } from './dmath.js';

const r1 = (x) => Math.round(x * 10) / 10;

// The Lineup's lift-off line: where the "Hold LIFT at the line" cue sits (src/main.js LINEUP_LINE, src/onethumb.js).
export const LINEUP_LINE = COURSES.lineup.lineupZ0 - 6.5;
const LIFT_IDX = NOZZLES.map((n, i) => (n.group === 'lift' ? i : -1)).filter((i) => i >= 0);
const REAR_IDX = NOZZLES.map((n, i) => (n.group === 'rear' ? i : -1)).filter((i) => i >= 0);

// Read the flight. Returns the events the coach (and the drills) talk about. `fromTick`: a drill's
// hand-over (what the reference flew before it isn't yours to be coached on).
// `simVersion` (optional): the version the log was flown at (src/sim/run.js simVersionOf; today's when not given).
export function readFlight(inputLog, courseId, fromTick = 0, simVersion = undefined) {
  const course = COURSES[courseId];
  const pr = newPrediction(), u = v3(), fw = v3();
  const f = {
    course: courseId, releaseTick: -1, releaseH: 0, releaseProgress: 0,
    boostTicks: 0, carry: 0, rowCleared: false,
    rollStartTick: -1, uprightTick: -1, uprightH: -1, rollDeg: 0,
    brakeTick: -1, brakeH: 0, brakeSink: 0, brakeA: 0, brakeBy: 0,
    needTick: -1, needH: 0, needSink: 0, needA: 0, needUp: 1, brakeGoverned: false,
    maxSinkBeforeBrake: 0, lowestMargin: Infinity, redTicks: 0,
    touch: null, wasInverted: false, gasAtTouch: 0, pressureAtTouch: 0, apexTick: -1, landedTick: -1, levelHeld: 0, airTicks: 0,
    // The Lineup's run-up (0367): the speed along the run as the car crossed the lift-off line, and how long the
    // press of LIFT at the line was held (s; -1 when LIFT was never pressed there). A press that ended more than
    // LINEUP_TAP_BEFORE m short of the line was a tap on the run-up, and doesn't count.
    lineSpeed: -1, liftHeld: -1,
    // Where the car met the row (0369): its height (m above the ground), climb (m/s, + up) and speed along the ground (m/s) on the first
    // tick of `t.contact`; -1 when it never did. A car under the roofs and still climbing went into the row: its apex is
    // the bounce after the hit, not the flight.
    contactH: -1, contactVy: 0, contactSpeed: -1,
    // Where that press of LIFT began (0370): m past the lift-off line (negative: before it), as the car's centre was on
    // the press's first tick; 0 when LIFT was never pressed there (read it with liftHeld).
    liftAtZ: 0,
    // The Show and the Wall's run-up (0455): how high the car rose off the pad (m over where its run-up began, phase
    // `drive`), 0 when it never did. A LIFT held from Go used to fly it 176 m straight up before the Wall.
    padLiftH: 0,
  };
  let lastPhase = '', wasInverted = false, liftFrom = -1, liftFromZ = 0, padY = NaN;
  const lineZ = courseId === 'lineup' ? LINEUP_LINE : NaN;
  const run = simulate(inputLog, courseId, undefined, (r, inp) => {
    const c = r.car, t = r.tick;
    if (courseId === 'lineup' && t >= fromTick) {
      if (f.lineSpeed < 0 && c.pos.z >= lineZ) f.lineSpeed = dhypot(c.vel.x, c.vel.z);
      if (f.contactH < 0 && r.t.contact) { f.contactH = Math.max(0, c.pos.y - SPEC.comHeight); f.contactVy = c.vel.y; f.contactSpeed = dhypot(c.vel.x, c.vel.z); }
      if (f.liftHeld < 0) {
        if (inp.lift > 0.5 && liftFrom < 0) { liftFrom = t; liftFromZ = c.pos.z - lineZ; }
        else if (!(inp.lift > 0.5) && liftFrom >= 0) {
          if (c.pos.z >= lineZ - LINEUP_TAP_BEFORE) { f.liftHeld = (t - liftFrom) * DT; f.liftAtZ = liftFromZ; }
          liftFrom = -1;
        }
      }
    }
    if (courseId !== 'lineup' && r.phase === 'drive' && t >= fromTick) {
      if (Number.isNaN(padY)) padY = c.pos.y;
      else if (c.pos.y - padY > f.padLiftH) f.padLiftH = c.pos.y - padY;
    }
    if (r.phase === 'air' && lastPhase !== 'air' && f.releaseTick < 0) {
      f.releaseTick = r.t.airStartTick; f.releaseH = r.t.launchHeight - SPEC.comHeight; f.releaseProgress = r.t.launchProgress;
    }
    lastPhase = r.phase;
    // (After a drill's hand-over the reference's valves take ≈0.1 s to close: not yours either.)
    if (r.phase !== 'air' || t < fromTick + (fromTick > 0 ? 24 : 0)) return;
    f.airTicks++;
    up(c, u);
    const h = Math.max(0, c.pos.y - SPEC.comHeight);
    predict(c, h, pr);
    if (inp.level) f.levelHeld++;
    // The carry: rear jets, and the speed along the run they leave you with.
    let rear = 0;
    for (const i of REAR_IDX) rear += c.throttles[i];
    const vh = dhypot(c.vel.x, c.vel.z);
    if (rear > 0.4) { f.boostTicks++; f.carry = vh; }
    else if (f.boostTicks === 0 && t - f.releaseTick < 120) f.carry = vh;   // no boost (yet): what the release gave
    forward(c, fw);
    if (r.t.crossedRow) f.rowCleared = true;
    // The roll-out: from upside down to the roof up.
    if (u.y < -0.3) wasInverted = f.wasInverted = true;
    if (wasInverted && f.rollStartTick < 0 && Math.abs(c.angVel.x * fw.x + c.angVel.y * fw.y + c.angVel.z * fw.z) > 1) f.rollStartTick = t;
    if (wasInverted && f.uprightTick < 0 && u.y > 0.85) { f.uprightTick = t; f.uprightH = h; }
    // Braking: the first tick the four down-jets push hard while the car is roof-up and falling.
    let lift = 0;
    for (const i of LIFT_IDX) lift += c.throttles[i];
    const falling = c.vel.y < -1;
    if (f.brakeTick < 0 && falling && u.y > 0.5) f.maxSinkBeforeBrake = Math.max(f.maxSinkBeforeBrake, pr.sink);
    if (f.brakeTick < 0 && falling && u.y > 0.5 && lift > 2) {
      f.brakeTick = t; f.brakeH = h; f.brakeSink = pr.sink; f.brakeA = pr.aMax; f.brakeBy = pr.brakeBy; f.brakeGoverned = !!inp.level && !!inp.assist;
    }
    // The brake-by line: the first moment the stop from here (plus a reaction and a metre) no
    // longer fits under the car. That's when braking had to start.
    if (falling && f.needTick < 0 && pr.margin <= 0) { f.needTick = t; f.needH = h; f.needSink = pr.sink; f.needA = pr.aMax; f.needUp = u.y; }
    if (falling && u.y > 0.5) {
      f.lowestMargin = Math.min(f.lowestMargin, pr.margin);
      if (pr.status === 'red') f.redTicks++;
    }
  }, simVersion);
  const t = run.t;
  if (f.liftHeld < 0 && liftFrom >= 0) { f.liftHeld = (run.tick - liftFrom) * DT; f.liftAtZ = liftFromZ; }   // still held at the end
  f.gasAtTouch = t.touchTick >= 0 ? (t.airAtTouch / CAR.airMass) * 100 : (t.airEnd / CAR.airMass) * 100;
  f.touch = t.touchTick >= 0 ? { sink: t.sink, tilt: t.tiltDeg, x: t.lateral, z: t.landZ, padMiss: dhypot(t.lateral, t.landZ - course.pad.z), along: t.landZ - course.pad.z } : null;
  f.rollDeg = Math.max(Math.abs(t.rollAccum), Math.abs(t.pitchAccum)) * 180 / Math.PI;
  f.t = t;
  return { run, flight: f };
}

// The controls a fix names, in the device's words (src/pointer.js coachWords; this default is a keyboard's).
// One instruction per device and tier: on Assist the brake is LAND, on Pro and Advanced it's LIFT by the
// BRAKE line (Pro has no LAND governor), as the how-to card, the cue line and the pointer say it.
// `aim`: how this device walks the touchdown onto the mark (one-thumb: the pad's slide, 0121; else lean with the stick).
export const KEY_WORDS = { drive: '↑', land: 'LAND (Shift)', lift: 'LIFT (Space)', release: 'RELEASE (Space)', boost: 'BOOST (F)', roll: '← →', aim: AIM_LEAN, ranOut: RANOUT_LEAN };

// What the mark cost the total: the run re-scored as if it had touched down on the mark, everything else the
// same (the judges' own weights and the tier, from scoreRun, so it can't drift from judge.js). 0124.
// One helper for both costs, so neither can drift from judge.js: the total with `patch` minus the total as flown.
const costOf = (t, patch) => Math.max(0, Math.round((scoreRun({ ...t, ...patch }).total - scoreRun(t).total) * 10) / 10);
export function markCost(t) {
  if (!t || t.touchTick < 0) return 0;
  const pad = COURSES[t.course]?.pad;
  if (!pad) return 0;
  return costOf(t, { lateral: 0, landZ: pad.z });
}
// What the touchdown's sink cost the total (0125): the run re-scored at 0.9 m/s, the judges' full-marks sink
// (judge.js band(sink, 6, 0.9)), everything else the same.
export const SINK_PERFECT = 0.9;
export function sinkCost(t) {
  if (!t || t.touchTick < 0 || !(t.sink > SINK_PERFECT)) return 0;
  return costOf(t, { sink: SINK_PERFECT });
}
// The Show names its braking findings once the sink cost MARK_POINTS of the total; from SINK_FIRM (3 m/s, the
// predictor's red band) always, as a capped Pro/Advanced card can hide a hard landing's cost. A drill, the Wall and
// the Lineup name any sink over SINK_SOFT, as before.
export function namesBraking(sink, cost, { show = false, drill = false } = {}) {
  if (!(sink > SINK_SOFT)) return false;
  return !(show && !drill) || sink >= SINK_FIRM || cost >= MARK_POINTS;
}
// The Show names the mark once a miss costs this many points of the total (≈ 2.2 m on Assist with the 2 m bullseye, 0360;
// ≈ 4.4 m before);
// under it a run with nothing else to fix is "Clean". Past 7 m it is always named: on Pro and Advanced a strong
// run's judges sit at the 10 cap, so a 5–6 m miss can cost the total nothing. A drill (fromTick > 0) has no total
// on its card, so it keeps the 7 m its stat line flags. The Wall does the same since 0182 (`show` here means a course
// judged on the rings: the Show or the Wall); the Lineup keeps its 7 m.
export const MARK_POINTS = 3;
export function namesMark(padMiss, cost, { show = false, drill = false } = {}) {
  return padMiss > 7 || (show && !drill && cost >= MARK_POINTS);
}

// Which way the touchdown missed the mark (0132), so a player slides the way that fixes it. On the Show the run
// heads down -z: `along` = landZ − pad.z (< 0 past the mark, > 0 short of it), `across` = lateral (x − pad.x), and
// the car's right is +x (forward −z × up +y). The pad's sight (markOffset, src/onethumb.js) puts the amber dot on the
// other side: told "right of it", you see the dot left of centre and slide toward it. The title names the bigger
// part; the detail gives both. A drill on the Show names the side too (same geometry). The Wall and the Lineup keep
// "Off the mark". The keyboard's carry hint (pitch the nose up) is along-track advice, so it follows a Long title only.
const SIDE_MIN = 0.5;   // m: a part this small isn't worth a word
export function markMiss(touch, show = true) {
  if (!show || !touch) return { title: 'Off the mark', where: '', side: null };
  const along = touch.along, across = touch.x;
  const past = r1(-along) + ' m past', short = r1(along) + ' m short';
  const side = across > 0 ? 'right' : 'left';
  const sideTxt = `${r1(Math.abs(across))} m ${side}`;
  if (r1(Math.abs(across)) > r1(Math.abs(along))) {   // as printed: never "Wide" over two equal figures
    const a = Math.abs(along) >= SIDE_MIN ? `, ${along < 0 ? past : short}` : '';
    return { title: 'Wide of the mark', where: ` (${sideTxt} of it${a})`, side };
  }
  const s = Math.abs(across) >= SIDE_MIN ? `, ${sideTxt}` : '';
  return along < 0
    ? { title: 'Long of the mark', where: ` (${past} it${s})`, side: s ? side : null }
    : { title: 'Short of the mark', where: ` (${short} of it${s})`, side: s ? side : null };
}

// The fixes, most costly first. Each: { id, title, detail, fix, weight }. Only the words depend on `say`.
export function coach(inputLog, courseId, card = null, fromTick = 0, say = KEY_WORDS, simVersion = undefined) {
  const { run, flight: f } = readFlight(inputLog, courseId, fromTick, simVersion);
  const assist = (card?.tier || run.t.tier) === 'assist';
  const t = run.t, course = COURSES[courseId];
  const wall = courseId !== 'lineup', show = courseId === 'show';
  const out = [];
  const add = (id, weight, title, detail, fix) => out.push({ id, weight, title, detail, fix });
  const drill = fromTick > 0, scored = show && !drill, climb = climbName(courseId);

  // 0367: a crash and its card. A crash is never "Clean", and never told to try Pro (finish).
  const crashed = !!(card?.facts?.crashed ?? scoreRun(t).facts?.crashed);
  if (courseId === 'lineup' && !drill) {
    lineupWrecks(t, f, course, say, crashed, add, card?.tier || t.tier);
    heldLift(t, f, say, add, card?.tier || t.tier);
  }
  // 0455: a car that left the pad on the run-up (LIFT held from Go) never got to the climb: name the lift-off, not the Wall.
  if (wall && f.padLiftH > PAD_LIFT_H && (t.airStartTick < 0 || crashed)) {
    add('pad-lift', 10.5, 'Lifted off the pad', `You lifted off the pad before ${climb}, ${r1(f.padLiftH)} m up.`,
      say.lift === say.drive ? `LIFT is for the ledge: hold ${say.drive} to ${climb}.` : `LIFT is for the ledge: leave ${say.lift} alone on the run-up and hold ${say.drive} to ${climb}.`);
    if (t.airStartTick < 0) return finish(out, f, card, crashed, say.aim === AIM_THUMB && !drill, drill);
  }
  if (wall && t.airStartTick < 0) {
    if (t.fellOff) add('fell-off', 10, 'Slid off the deck', `The car left the side of the curl ${r1(t.maxRampHeight)} m up.`, 'Keep it on the centreline: small steering corrections, and crawl (≈20 km/h) so the fan holds you.');
    // 0189: a car that stopped short of the ledge (a thumb lifted on the climb) never got to the let-go: name the
    // climb, not the release. The ledge is HANG_AT (run.js), where the one-thumb pad says "on the ledge".
    // 0498: a car that never reached the climb (rampTick < 0) isn't titled "on the climb": its verdict says "No climb".
    // The id stays `stopped-climb`, so obs and the pointer read it as before.
    else if (t.progress < HANG_AT) {
      add('stopped-climb', 10, t.rampTick < 0 ? `Never reached ${climb}` : 'Stopped on the climb', t.rampTick < 0 ? `You stopped before ${climb}.` : t.maxRampHeight < 1 ? `You stopped at the foot of ${climb}.` : `You stopped ${r1(t.maxRampHeight)} m up the curl, short of the ledge.`,
        `Keep holding ${say.drive} until you're upside down on the ledge.`);
    } else add('no-release', 10, 'Never let go', `You hung ${r1(t.invertedTime)} s inverted but never released.`, `On the ledge, tap ${say.release} to let go.`);
    return finish(out, f, card, crashed, say.aim === AIM_THUMB && !drill, drill);
  }
  if (wall && f.releaseProgress < 0.95 && f.releaseTick >= 0) {
    add('early-release', 6, 'Let go before the ledge', `Released ${Math.round(f.releaseProgress * 100)} % up the curl: the deck was still under you.`, 'Crawl all the way onto the inverted ledge, stop, then release.');
  }
  if (show && t.contact) {
    const need = 9.5;
    add('short', 9, 'Came down on the row', `You carried ${r1(f.carry)} m/s off the ledge; the far roofs need about ${need} m/s.`,
      f.boostTicks === 0 ? `Right after the release, hold ${say.boost} until the cue goes: about a third of a second.` : 'Hold BOOST a little longer, and don\'t pitch back to chase the mark until you\'re past the roofs.');
  }
  // Braking. On the Show (not a drill) it weighs what the sink cost the total, as the mark does (0125): a firm
  // 1.6 m/s touchdown (≈ 1 point) isn't the headline; 3 points and up are, ranked against the mark by their cost.
  // A crash scores its landing 0 whatever the sink, so the re-score can't price it: a crashed run keeps the old bar.
  // From SINK_FIRM a hard landing keeps its full weight (a capped Pro/Advanced card can price it at nothing).
  const priced = scored && !(card?.facts?.crashed ?? scoreRun(t).facts?.crashed);
  const sinkPts = priced ? sinkCost(t) : 0;
  const brakeW = (w) => (priced && !(t.sink >= SINK_FIRM) ? Math.min(w, Math.max(3, 2 + sinkPts / 3)) : w);
  const brakeNamed = namesBraking(f.t.sink, sinkPts, { show: priced, drill });
  const brakePts = sinkPts >= 1 ? `: about ${Math.round(sinkPts)} point${Math.round(sinkPts) === 1 ? '' : 's'}` : '';
  if (t.touchTick >= 0 && !t.contact && brakeNamed) {
    if (f.brakeTick < 0) {
      add('no-brake', brakeW(9), 'Never braked', `You hit the ground at ${r1(t.sink)} m/s${brakePts}.`, assist ? `Hold ${say.land} right after you let go: it rolls you out and brakes you to the ground.` : `Hold ${say.lift} by the BRAKE line on the descent tape${f.needTick >= 0 ? `: it passed at ${Math.ceil(f.needH)} m on this fall` : ''}.`);
    } else {
      const late = f.needTick >= 0 && f.brakeTick > f.needTick + 12;
      // With LAND held the computer brakes as soon as the car is roof-up: a late brake there is a
      // late roll-out (or a late LAND), and the roll-out finding says so.
      const governedLate = late && f.brakeGoverned && f.levelHeld > 0;
      if (governedLate) {
        if (!(f.uprightH >= 0 && f.uprightH < 12)) {
          add('late-land', brakeW(8), 'LAND came too late', `The stop needed to start at ${Math.ceil(f.needH)} m; LAND was braking from ${r1(f.brakeH)} m.`,
            `Hold ${say.land} from the release: it rolls you out and paces the whole fall.`);
        }
      } else if (late) {
        const needAt = Math.ceil(f.needH);
        add('late-brake', brakeW(8 + Math.min(2, (f.needH - f.brakeH) / 3)), 'Braked too late',
          `You started braking at ${r1(f.brakeH)} m, falling ${r1(f.brakeSink)} m/s${brakePts ? ` (it cost${brakePts.slice(1)})` : ''}. With ${r1(f.needA)} m/s² of braking available, the stop needed to start at ${needAt} m (you were falling ${r1(f.needSink)} m/s there${f.needUp < 0.85 ? ', still rolling out' : ''}).`,
          `Hold ${assist ? say.land : say.lift} from ${needAt} m or higher: the BRAKE line on the descent tape.${assist ? ' Or hold it from the release and let it pace the fall.' : ''}`);
      } else {
        add('ran-out', brakeW(6), 'Out of braking at the bottom', `You braked from ${r1(f.brakeH)} m but still touched down at ${r1(t.sink)} m/s with ${Math.round(f.gasAtTouch)} % gas${brakePts}.`,
          f.gasAtTouch < 25 ? `The tanks blow down as they empty: below about 40 % the jets lose thrust. ${f.boostTicks > 0 ? 'Boost less and brake once' : 'Save the gas for the brake, then brake once'}, hard, near the BRAKE line.` : (say.ranOut || RANOUT_LEAN));
      }
    }
  }
  // Roll-out.
  if (wall && f.uprightTick > 0 && f.uprightH >= 0 && f.uprightH < 12 && f.releaseTick >= 0) {
    add('late-roll', brakeNamed ? 8.5 : 6, 'Upright too low', `You were roof-up only ${r1(f.uprightH)} m above the ground: the roll-out ate the height the brake needed.`,
      assist ? `Hold ${say.land} straight after the release: it rolls you out the nearer way.` : `Roll with ${say.roll} straight after the release.`);
  }
  if (wall && f.rollDeg > 230 && !t.flipped) {
    add('over-roll', 4, 'Rolled past upright', `The car turned ${Math.round(f.rollDeg)}°: about ${Math.round(f.rollDeg - 180)}° more than the half-roll you needed.`,
      'Let go of the roll about 40° early: the car keeps turning for a reaction time. Watch the roll-out arrow on the dial.');
  }
  if (wall && f.wasInverted && f.uprightTick < 0 && t.touchTick >= 0) {
    add('no-roll', 9, 'Never rolled upright', `You touched down ${Math.round(t.tiltDeg)}° from level.`, assist ? `Hold ${say.land} after the release: it rolls you upright.` : `Roll out with ${say.roll} straight after the release.`);
  }
  // Touchdown attitude and the mark.
  if (t.touchTick >= 0 && t.tiltDeg > 10 && f.uprightTick >= 0) {
    add('tilt', 4, 'Touched down tilted', `${Math.round(t.tiltDeg)}° off level at touchdown: the wheels met the ground one at a time.`,
      assist ? `Stop steering for the last 2 m and let the car level (${say.land} levels it for you).` : 'Level it by the dial before the last 2 m: the horizon flat, the roll and pitch cues gone.');
  }
  if (f.touch && !t.contact) {
    const aim = say.aim || AIM_LEAN, Aim = aim[0].toUpperCase() + aim.slice(1);
    // 0182: the Wall reads its mark off the rings too (SIM_VERSION 31), so its miss is weighed by what it cost, as the Show's.
    const cost = wall && !drill ? markCost(t) : 0;
    if (namesMark(f.touch.padMiss, cost, { show: wall, drill })) {
      const { title, where } = markMiss(f.touch, show);
      // On the Show the finding weighs what it cost: a 6–7 m miss (≈ 15–17 points) outranks a tilt or the gas,
      // never a crash-grade braking or carry fix (8–10).
      const weight = Math.max(3 + Math.min(3, f.touch.padMiss / 15), Math.min(7.5, 2 + cost / 3));
      add('mark', weight, title,
        `You landed ${r1(f.touch.padMiss)} m from the mark${where}${cost >= 1 ? `: about ${Math.round(cost)} points` : ''}.`,
        title === 'Long of the mark' && f.carry > 11 && say.aim !== AIM_THUMB ? `You carried ${r1(f.carry)} m/s: about 9.5 clears the roofs. Then pitch the nose up a touch to walk the touchdown marker onto the pad.` : `${Aim}.`);
    }
  }
  if (t.touchTick >= 0 && f.gasAtTouch < 10) {
    add('gas', 3, 'Nearly out of gas', `${Math.round(f.gasAtTouch)} % left at touchdown.`, 'Shorter boosts and one hard, late brake use the least gas.');
  }
  if (t.flipped && !out.length) add('flipped', 8, 'Rolled over', 'The car ended on its roof.', 'Touch down level, slowly: watch the sink band and the attitude dial.');
  return finish(out, f, card, crashed, say.aim === AIM_THUMB && !drill, drill);
}

// The Lineup's two wrecks (0367), ahead of everything else on its card. Every number is the replay's (readFlight).
// - no-lift: the car never rose above the tallest roof (or never left the ground) and hit the row, or never jumped; or
//   (0369) it went into the row on the way up, under the roofs.
// - row: it rose above the roofs and still came down on them (t.contact).
// The fix names what decides this course: the speed at the line (the reveal's 25–30 km/h run-up) and the LIFT hold.
const INTO_ROW_H = 1.5;
// m: a rise off the pad on the Show and the Wall's run-up this high is an uncapped lift-off (0455: the ticket's 10 m). Pro's
// capped burn (src/lift-off.js) peaks near 8 m and isn't the finding; the run-up's own rise under the wheels is under 1 m.
export const PAD_LIFT_H = 10;
// A crash with nothing else to name (finish), and a Lineup crash whose run-up, press and hold were all in the band (0370).
const CRASH_FIX = 'Run it again and follow the cues: each one calls its step as you reach it.';
function lineupWrecks(t, f, course, say, crashed, add, tier) {
  const apexH = t.airStartTick >= 0 ? Math.max(0, t.apex - SPEC.comHeight) : 0;
  const neverUp = t.airStartTick < 0 || apexH < course.tallest;
  if (!(neverUp && (crashed || t.touchTick < 0)) && !t.contact) return;
  const [lo, hi] = LINEUP_RUNUP_KMH;
  const kmh = f.lineSpeed >= 0 ? Math.round(f.lineSpeed * 3.6) : -1;
  // The one-thumb pad paces the run-up and, past the line, commits the lift itself (src/onethumb.js); on Advanced LIFT
  // isn't a valve. Neither is told a hold it didn't choose.
  const thumb = say.aim === AIM_THUMB, timed = !thumb && tier !== 'advanced';
  // 0362: on Assist a press on the run-up is a lift-off command (src/lift-off.js): it burns to the kickflip's height
  // however long the key is down, so the log's LIFT is the burn's, not the key's. Its hold is never named or asked for.
  const holdTimed = timed && tier !== 'assist';
  const heldS = r1(f.liftHeld);
  const held = !timed ? '' : f.liftHeld < 0 ? `never pressed ${say.lift}` : holdTimed ? `held ${say.lift} ${heldS} s` : '';
  const atLine = kmh >= 0 ? `${kmh} km/h at the line` : 'you never reached the line';
  // Every number carries its unit, so src/units.js shows each in mph too (it reads no ranges). The speed is named once
  // it is clearly off the band.
  const speedOff = !thumb && kmh >= 0 && (kmh < lo - SPEED_SLACK[0] || kmh > hi + SPEED_SLACK[1]);
  const speedFix = !speedOff ? '' :
    kmh > hi ? `Ease off ${say.drive} before the line: between ${lo} km/h and ${hi} km/h, not ${kmh} km/h. ` : `Carry between ${lo} km/h and ${hi} km/h to the line, not ${kmh} km/h. `;
  const shortHold = timed && (holdTimed ? !(f.liftHeld >= LIFT_HOLD - 0.05) : f.liftHeld < 0);
  const holdFix = thumb ? 'Keep holding the pad through the line: it lifts you over the row, then rolls you.'
    : timed && !holdTimed ? `Press ${say.lift} at the line: it lifts you over the row, then roll.`
    : `Hold ${say.lift} at the line for about ${LIFT_HOLD} s${shortHold && f.liftHeld >= 0 ? ` (you held ${heldS} s)` : ''}, then roll.`;
  // 0370: when the press began decides it too. Every in-band crash of the keys population pressed LIFT 1.29–1.91 m past
  // the line; none of the 69 that pressed it before 1.25 m crashed. Late, the nose meets the first car on the way up.
  const late = timed && f.liftHeld >= 0 && f.liftAtZ > LINEUP_LIFT_LATE;
  const into = t.airStartTick >= 0 && t.contact && f.contactH >= 0 && f.contactH < INTO_ROW_H && f.contactVy >= 0;
  const lateFix = `Press ${say.lift} on the line, not ${r1(f.liftAtZ)} m past it${into ? ': the nose met the first car on the way up' : ''}. `
    + (holdTimed ? `Hold it about ${LIFT_HOLD} s${shortHold ? ` (you held ${heldS} s)` : ''}, then roll.` : 'Then roll.');
  // Run-up, press and hold all right on a card that didn't crash: never an instruction they already followed. A crash
  // is never "right" (0370): the sim is deterministic, so the same run crashes the same way.
  const right = timed && kmh >= 0 && !speedOff && !shortHold && !late;
  const fix = late ? speedFix + lateFix
    : right && !crashed ? `Your run-up and ${say.lift} were right: fly it the same again.`
    : right ? CRASH_FIX
    : speedFix || thumb || kmh >= 0 ? speedFix + holdFix : `Keep between ${lo} km/h and ${hi} km/h to the line. ${holdFix}`;
  // 0369: under INTO_ROW_H and not yet falling as it met the row, the car went into it on the way up (every such hit
  // measured 0–1.1 m up; every hit from above, 1.7 m and more): it never "peaked … and came down on the roofs", whatever
  // its bounce reached. It never got over the roofs, so it is the lift's finding (no-lift, the funnel's wreck-lift).
  const lead = kmh >= 0 ? `You reached the line at ${kmh} km/h${held ? ` and ${held}` : ''}: the car` : held ? `You ${held}: the car` : 'The car';
  if (into) {
    const up = f.contactH >= 0.1 ? ` ${r1(f.contactH)} m up` : ', its wheels barely off the ground,';
    add('no-lift', 10, 'Into the row', `${lead} went into the row${up} at ${Math.round(f.contactSpeed * 3.6)} km/h, before it rose over the roofs.`, fix);
    return;
  }
  if (neverUp) {
    // How far under the roofs, not both heights: in feet 4.0 m and 4.1 m both read 13 ft.
    const under = r1(Math.max(0.1, course.tallest - apexH));
    add('no-lift', 10, 'Never got over the roofs',
      t.airStartTick < 0 ? `You never got off the ground: ${atLine}${held ? `, ${held}` : ''}.` : `You only rose ${r1(apexH)} m, ${under} m under the roofs: ${atLine}${held ? `, ${held}` : ''}.`,
      fix);
    return;
  }
  add('row', 9.5, 'Came down on the row', `${lead} peaked ${r1(apexH)} m up and came down on the roofs.`, fix);
}

// 0362: on Pro, LIFT held from the line is still a throttle. A lift-off press that flew the car past LINEUP_LIFT_HIGH spent
// on the climb the gas the brake needed: that is the finding, ahead of the brake's (a 1.0 s hold peaks at ≈ 38 m and
// touches down at 27 m/s), and the fix is the key they held, never a boost they didn't use.
function heldLift(t, f, say, add, tier) {
  // Only a hold longer than the one it would recommend: a right hold and a second press in the air isn't this finding.
  if (tier !== 'pro' || !(f.liftHeld > LIFT_HOLD + 0.05) || t.airStartTick < 0) return;
  const apexH = Math.max(0, t.apex - SPEC.comHeight);
  if (!(apexH > LINEUP_LIFT_HIGH)) return;
  add('held-lift', 10.5, 'Held LIFT too long', `You held ${say.lift} ${r1(f.liftHeld)} s from the line: the car climbed to ${r1(apexH)} m (the kickflip peaks near ${KICKFLIP_APEX} m) and touched down with ${Math.round(f.gasAtTouch)} % gas.`,
    `Let go of ${say.lift} sooner: about ${LIFT_HOLD} s at the line lifts you to the kickflip's height and leaves the gas for the brake.`);
}

// A card with no finding: "Clean", with the next step. A crash is never clean (0367): it reads its own verdict.
// `ring` (0371): one thumb's words on a scored run (not a drill: its sheet shows no marks, and its stat line flags the mark
// only past 7 m), where NEXT RUN names the 2 m ring too (pointer.js thumbClean). Keys, a pad and two thumbs keep Try Pro:
// their NEXT RUN names the category with the most points left (0261), which needn't be the mark.
// `drill` (0267): a drill's card is the whole run's, the reference's part included, so its clean step names no category.
export function finish(out, f, card, crashed = false, ring = false, drill = false) {
  out.sort((a, b) => b.weight - a.weight);
  if (!out.length && crashed) {
    const v = card?.verdict || 'Crash';
    out.push({ id: 'crash', weight: 0, title: v, detail: `${v}: the replay names no single cause.`, fix: CRASH_FIX });
  }
  if (!out.length) {
    const miss = ring ? ringMiss(card) : -1;
    out.push({ id: 'clean', weight: 0, title: 'Clean', detail: card ? `${card.verdict}: nothing big to fix.` : 'Nothing big to fix.',
      // 0482: inside the 2 m ring the mark is graded too (full marks within SHOW_MARK_FULL), so that miss names the centre.
      fix: miss > SHOW_MARK_RING ? `Land inside the ${SHOW_MARK_RING} m ring, then within ${SHOW_MARK_FULL} m of the mark for full marks: this one was ${r1(miss)} m from the mark.`
        : miss >= 0 ? `Land within ${SHOW_MARK_FULL} m of the mark for full marks: this one was ${r1(miss)} m from it.`
        : card && card.tier === 'assist' ? 'Want more? Try Pro: you fly the landing yourself, and it scores ×1.08.' : cleanFix(drill ? null : card, f.course) });
  }
  return { items: out.slice(0, 3), flight: f };
}

// 0267: Pro and Advanced. With a card, the step NEXT RUN names (src/pointer.js cleanLine, both from src/sim/clean.js):
// the category with the most points left, at the scorer's own threshold and this run's number; with none left, the next
// tier, or nothing. No card (or a drill's, which counts the reference's flying too): the scorer's full marks for the sink (judge.js LANDING.sink)
// and the course's mark (clean.js markFull: 1 m on the rings, 0.8 m on the Lineup's band).
function cleanFix(card, courseId) {
  const course = card?.course || courseId || 'lineup';
  if (card?.categories && card.facts) {
    const k = cleanTarget(card, course, card.tier);
    if (k) { const p = cleanPhrase(k, card.facts, course, card.tier); return `Next: ${p}.`; }
    if (card.tier === 'pro') return `Try Advanced: ten valves by hand, and it scores ×${TIERS.advanced.factor}.`;
    return 'Nothing left on this card the score pays for.';
  }
  return `Chase the details: sink under ${LANDING.sink[1]} m/s, within ${markFull(course)} m of the mark, more gas left.`;
}
