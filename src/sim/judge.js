// The scorecard. Pure function of the run telemetry, so the client, the replay and the Worker
// always agree. The AI panel only *writes* the commentary (src/judges-ai.js, src/worker/); the
// numbers are decided here and nowhere else.
import { COURSES, LINEUP } from './courses.js';
import { CAR } from './vehicle.js';
import { dhypot } from './dmath.js';
import { WRECK_PCT } from './damage.js';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;
// Map x in [bad, good] → [0, 1] (works for either direction).
const band = (x, bad, good) => clamp01((x - bad) / (good - bad));
const r1 = (x) => Math.round(x * 10) / 10;

// The Wall: climb the curl, hang inverted, peel off the lip, roll upright, land on the mark.
export const WALL_CATEGORIES = [
  { id: 'climb', label: 'Climb', unit: '%' },
  { id: 'inversion', label: 'Inverted', unit: 's' },
  { id: 'rotation', label: 'Roll-out', unit: '°' },
  { id: 'landing', label: 'Landing', unit: '' },
  { id: 'precision', label: 'Precision', unit: 'm' },
  { id: 'efficiency', label: 'Gas left', unit: '%' },
  { id: 'damage', label: 'Integrity', unit: '%' },
];

export const CATEGORIES = [
  { id: 'height', label: 'Amplitude', unit: 'm' },
  { id: 'rotation', label: 'Rotation', unit: '°' },
  { id: 'clearance', label: 'Clearance', unit: 'm' },
  { id: 'landing', label: 'Landing', unit: '' },
  { id: 'precision', label: 'Precision', unit: 'm' },
  { id: 'efficiency', label: 'Air left', unit: '%' },
  { id: 'damage', label: 'Integrity', unit: '%' },
];

// Flight tiers and what the panel pays for each (src/sim/vehicle.js `tierOf`). Assist flies with
// the computer (rates held, LAND levels and governs, the crawl and the carry limited); Pro is rate
// control with no LAND governor; Advanced is ten valves by hand, no computer at all. Raw piloting
// is what the judges came to see, so the less the computer does, the more each point is worth.
export const TIERS = {
  assist: { id: 'assist', label: 'Assist', factor: 1 },
  pro: { id: 'pro', label: 'Pro', factor: 1.08 },
  advanced: { id: 'advanced', label: 'Advanced', factor: 1.15 },
};
// The tier a run was flown in: from its telemetry (what the inputs actually were) when it has one,
// else from the caller's `assist` flag (hand-built telemetry, old callers).
export function tierOfRun(t, opts = {}) {
  if (TIERS[t.tier] && t.endTick >= 0) return t.tier;
  return opts.assist === false ? 'pro' : 'assist';
}

// Three judges, three priorities. Weights sum to 1.
export const PANEL = [
  { id: 'engineer', name: 'The Engineer', title: 'Chief Vehicle Engineer',
    w: { height: 0.08, rotation: 0.17, clearance: 0.1, landing: 0.4, precision: 0.15, efficiency: 0.1 } },
  { id: 'coordinator', name: 'The Coordinator', title: 'Stunt Coordinator',
    w: { height: 0.28, rotation: 0.32, clearance: 0.12, landing: 0.18, precision: 0.05, efficiency: 0.05 } },
  { id: 'designer', name: 'The Designer', title: 'Head of Design',
    w: { height: 0.12, rotation: 0.22, clearance: 0.12, landing: 0.24, precision: 0.12, efficiency: 0.18 } },
];

// The Show: one flight, off the Wall and over the row.
export const SHOW_CATEGORIES = [
  { id: 'climb', label: 'Climb', unit: '%' },
  { id: 'inversion', label: 'Inverted', unit: 's' },
  { id: 'rotation', label: 'Roll-out', unit: '°' },
  { id: 'clearance', label: 'Clearance', unit: 'm' },
  { id: 'landing', label: 'Landing', unit: '' },
  { id: 'precision', label: 'Precision', unit: 'm' },
  { id: 'efficiency', label: 'Gas left', unit: '%' },
  { id: 'damage', label: 'Integrity', unit: '%' },
];

export const categoriesFor = (course) => (course === 'wall' ? WALL_CATEGORIES : course === 'show' ? SHOW_CATEGORIES : CATEGORIES);

// The Wall's weights (SIM_VERSION 31, ticket 0182). The Wall read its mark on a straight line from 1 to 20 m with
// precision at 0.16 · 0.06 · 0.14, so a slide onto the mark earned 1.3–2 points and 8 m off read "Perfect 10". It now
// reads the painted rings (SHOW_PRECISION) and the panel weighs the mark about as the Show does, less where Assist
// flies the climb, hang and roll-out the same for everyone. Measured (scripts/daily-reach.mjs populations, n 150,
// seed 12345): careful one-thumb median 95 → 96.7, p10 90.7 → 77.7 (the thumbs that land 11 m off); the tapped thumb's
// best slide earns +5.3–5.7 (was +2.0); the reference 96 → 97.7; Pro on the keys median 81 → 70 (it lands 9.3 m off).
export const WALL_W = {
  engineer: { climb: 0.08, inversion: 0.08, rotation: 0.10, landing: 0.34, precision: 0.30, efficiency: 0.10 },
  coordinator: { climb: 0.16, inversion: 0.18, rotation: 0.20, landing: 0.18, precision: 0.20, efficiency: 0.08 },
  designer: { climb: 0.08, inversion: 0.10, rotation: 0.12, landing: 0.24, precision: 0.30, efficiency: 0.16 },
};
// The Show's weights (SIM_VERSION 27, ticket 0121). On Assist the computer flies the climb, the hang and the
// roll-out to 9.7–10 for everyone, so weight there paid every run the same; it now sits on what the pilot
// decides: the mark, the touchdown and the gas. Measured on 300-player populations (docs/backlog/0121):
// a one-thumb player who never aims 90.3 → 83.7 median, one who aims onto the mark 91 → 92.7 (p90 95.7),
// the reference 94 → 97.7, still above every thumb.
export const SHOW_W = {
  engineer: { climb: 0.04, inversion: 0.03, rotation: 0.05, clearance: 0.08, landing: 0.34, precision: 0.36, efficiency: 0.10 },
  coordinator: { climb: 0.08, inversion: 0.10, rotation: 0.14, clearance: 0.16, landing: 0.16, precision: 0.28, efficiency: 0.08 },
  designer: { climb: 0.04, inversion: 0.06, rotation: 0.08, clearance: 0.10, landing: 0.24, precision: 0.34, efficiency: 0.14 },
};
// Through points [[x, v], …] (v 0..1): flat before the first, straight between, the last value after.
export function curve(x, pts) {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (x <= pts[i][0]) { const [a, va] = pts[i - 1], [b, vb] = pts[i]; return va + ((vb - va) * (x - a)) / (b - a); }
  }
  return pts[pts.length - 1][1];
}
// The Show's mark (and the Wall's, 0182), read off the pad's painted rings (2 · 4 · 7 m, courses.js): full marks only
// inside the 2 m bullseye, 0.9 by 2.1 m, 0.85 at the 4 m ring, 0.8 at 5 m, under half at the outer ring's 7 m, a sliver
// at 12 m and nothing from 20. (Was a straight line from 1 m to 20 m, which kept 74 % of the marks for a 6 m miss
// outside the 4 m ring; then, from 0121 to 0360, full marks out to 3.5 m, so the bullseye was decoration.)
// 0360 (MARK_VERSION 34), measured on scripts/human-phone.mjs 300 --scheme=thumb populations (seed as the script's): a
// careful thumb's touchdowns inside 2 m now score a median 1.7 above its 2–3.5 m ones (were 1.0 below: all of those were
// at 2.1–2.2 m, and kept more gas), careful leads sloppy by 4.0 at the median (was 1.4), a thumb that never slides
// 88.3 → 87.3. From 5 m out the curve is as it was. Full marks run to 2.05 m, where the card's 0.1 m reading (r1) still
// says "2.0 m": a card that reads inside the ring is never marked down for the mark.
// 0482 (GRADE_VERSION 36): inside the ring the mark is graded too. Since 0478 a careful thumb lands 0.2–0.9 m from the
// mark and a slam 1.7–2.1 m, and both read full marks, so the score couldn't see the thumb. Full marks now run to 1 m
// (SHOW_MARK_FULL: 0.5 → 1 m gives up 1e-9, so the curve still falls but no judge's 0.1 rounding can flip on it and no
// landing within 1 m scores below what it did), then
// fall straight to 0.9 at 2.05 m, where the card still reads "2.0", and hold 0.9 to 2.15 m, where the old step landed: a
// card reading 2.0 m is never marked below one reading 2.1 m. From 2.15 m out the curve is as it was. On the Show's Assist
// panel a landing at 2.0 m now gives up ≈ 2.7 against one at 0.5 m (tests/unit/judge-grade.test.js).
export const SHOW_MARK_RING = 2;   // the painted bullseye (courses.js pad.rings[0]): what the words name
export const SHOW_MARK_FULL = 1;   // full marks within this of the mark (0482): the words' "centre"
export const SHOW_PRECISION = [[0.5, 1], [SHOW_MARK_FULL, 1 - 1e-9], [2.05, 0.9], [2.15, 0.9], [4, 0.85], [5, 0.8], [7, 0.45], [12, 0.15], [20, 0]];
// 0488 (CENTRE_VERSION 37, the Show only): the Show grades the centre too. Held from the tap, Assist flies every careful
// thumb's touchdown the same (sink 1.04 m/s, tilt 0.7°, gas 31 %), and with full marks out to 1 m their 0.67–1.0 m misses
// all read 10, so the gold was one Designer rounding: 37 of 150 careful thumbs at 94.7, 2 at 95, and the sloppy best (95.3)
// over the careful one. Full marks now run to 0.5 m and fall to 0.96 at 1 m, then straight on to 0.9 at 2.05 m as before
// (2.05 m reads "2.0" and holds 0.9 to 2.15 m; from there the curve is SHOW_PRECISION's). Measured (scripts/human-phone.mjs
// 150 --scheme=thumb): careful gold (94.7) 37 → 14 (the thumbs held from the tap that land nearest the mark), sloppy 9 → 2,
// never slides 0; the careful best 94.7 = the sloppy best; nothing within 0.3 under gold. Full marks at 0.55, 0.6 and 0.4 m
// kept careful gold at 8–19 of 150, so the bar isn't a knife edge. The Wall keeps SHOW_PRECISION (its gold isn't measured
// here). A landing ≤ 0.5 m from the mark scores what it did; 0.5–2.15 m gives up at most 0.04 of Precision more than it did.
export const SHOW_CENTRE_FULL = 0.5;
export const SHOW_CENTRE_PRECISION = [[SHOW_CENTRE_FULL, 1], [1, 0.96], ...SHOW_PRECISION.filter(([x]) => x > SHOW_MARK_FULL)];
/** How near the mark pays full Precision on the Show (SHOW_CENTRE_FULL) or the Wall (SHOW_MARK_FULL): what "within N m" names. */
export const markFullOf = (course) => (course === 'show' ? SHOW_CENTRE_FULL : SHOW_MARK_FULL);
// Gas left on the Show: full marks from 45 % (the reference keeps 48 %).
export const SHOW_GAS_FULL = 45;
// Gas left on the Wall: full marks from 50 %.
export const WALL_GAS_FULL = 50;

// Damage (src/sim/damage.js): every judge marks the car's integrity, each with their own weight
// (the Engineer cares most: they have to fix it). 60 % or worse is a wreck, whatever else happened.
export const DAMAGE_W = { engineer: 0.15, coordinator: 0.08, designer: 0.12 };
// The wreck line itself lives with the damage model (src/sim/damage.js), since the sim's crash sensor reads it too (0361).
export { WRECK_PCT };
const damagePct = (t) => (t.damage ? t.damage.pct : 0);
const withDamage = (s, j, c) => s * (1 - DAMAGE_W[j.id]) + DAMAGE_W[j.id] * c.damage;
const damageFactsOf = (t) => ({ damagePct: damagePct(t), integrity: 100 - damagePct(t), damageZones: t.damage ? t.damage.zones : null });
// A set's water and mud (0340): a splash-down is a wreck ("Splash"), however soft; the seconds in mud are a fact the
// panel can talk about. Only a run on a course with surfaces has these, so every other card is what it was.
const splashOf = (t) => t.splash === true;
const surfaceFactsOf = (t) => (t.splash === undefined ? {} : { splash: t.splash, splashKmh: Math.round((t.splashSpeed || 0) * 3.6), mudS: r1(t.mudTime || 0) });

// Landing quality, shared: sink rate, attitude, heading, wheel sync, suspension.
// Each part of the touchdown: [zero at, full marks at, weight] (0261: exported so the coach's words quote the scorer's own
// thresholds, never a literal of their own). The Wall and the Show fold a heading past 90° (landed backwards).
export const LANDING = { sink: [6, 0.9, 0.38], tiltDeg: [25, 1.5, 0.26], headingDeg: [30, 2, 0.14], wheelSpreadMs: [250, 20, 0.22] };
const L = LANDING;
function landingScore(t) {
  const sinkS = band(t.sink, L.sink[0], L.sink[1]);
  const tiltS = band(t.tiltDeg, L.tiltDeg[0], L.tiltDeg[1]);
  const headS = band(Math.abs(t.headingDeg) > 90 ? 180 - Math.abs(t.headingDeg) : Math.abs(t.headingDeg), L.headingDeg[0], L.headingDeg[1]);
  const syncS = band(t.wheelSpreadMs, L.wheelSpreadMs[0], L.wheelSpreadMs[1]);
  const suspS = t.bottomOut ? 0.55 : 1;
  return 10 * (L.sink[2] * sinkS + L.tiltDeg[2] * tiltS + L.headingDeg[2] * headS + L.wheelSpreadMs[2] * syncS) * suspS * (t.bodyStrike ? 0.6 : 1);
}

// 0486: the 55–72 band's word. A soft touchdown (the Landing category ≥ 8.5, so no bottom-out or body strike, and sink
// ≤ 1.5 m/s: the reveal's car came down soft at 1.1–1.4 G, docs/REVEAL_RESEARCH.md) didn't cost the points, so it is
// never called rough: outside the pad's outer ring the miss did ("Off the mark"), else it was the stunt ("Soft landing").
// Words only, every score is the same.
export const SOFT_TOUCHDOWN = { landing: 8.5, sink: 1.5 };
const lowBandVerdict = (landing, t, padMiss, rings) => (landing >= SOFT_TOUCHDOWN.landing && t.sink <= SOFT_TOUCHDOWN.sink
  ? (padMiss > rings[rings.length - 1] ? 'Off the mark' : 'Soft landing') : 'Rough landing');

// Clearance over the parked row: contact is a zero; close-but-clean is the art (≈0.8 m is
// perfect, 3 m+ is safe).
// (SIM_VERSION 27: a margin up to 2 m is as good as a skim, and a high, safe crossing costs less: 0.85 at
// 6 m, 0.75 from 12 m. It was 0.72 from 4.8 m, which marked down the reference's 5 m for being safe.)
export const CLEARANCE = [[0, 0.82], [0.8, 1], [2, 1], [6, 0.85], [12, 0.75]];
function clearanceScore(t) {
  const clearance = Number.isFinite(t.minClearance) ? t.minClearance : 0;
  return t.contact ? 0 : clearance <= 0 ? 0 : 10 * curve(clearance, CLEARANCE);
}

// The Wall, and the Show (the Wall with the row under the ledge: clearance counts, contact
// crashes, and the pad is beyond the row).
function scoreWall(t, opts) {
  const show = t.course === 'show';
  const course = COURSES[show ? 'show' : 'wall'];
  const wrecked = damagePct(t) >= WRECK_PCT;
  const splash = splashOf(t);
  const crashed = t.flipped || !t.settledUpright || t.fellOff || t.landedOnRamp || (show && t.contact) || wrecked || splash;
  const launched = t.airStartTick >= 0;
  const jumped = launched && t.touchTick >= 0;
  const rollDeg = Math.abs(t.rollAccum) * 180 / Math.PI;
  const pitchDeg = Math.abs(t.pitchAccum) * 180 / Math.PI;
  const turned = Math.max(rollDeg, pitchDeg);
  const rollShare = rollDeg / Math.max(1, rollDeg + pitchDeg);
  const airPct = (t.airEnd / CAR.airMass) * 100;
  const padMiss = dhypot(t.lateral, t.landZ - course.pad.z);
  const c = {};
  c.climb = 10 * clamp01(t.progress) * Math.sqrt(clamp01(t.progress));
  c.inversion = t.progress > 0.8 ? 10 * band(t.invertedTime, 0, 1.0) : 0;
  // Coming off the ledge upside down, the car must turn ~180° to land. The reveal did it as a
  // roll; a roll-dominant turn scores higher than a flip.
  c.rotation = 10 * clamp01(turned / 160) * (0.7 + 0.3 * rollShare);
  c.landing = landingScore(t);
  c.precision = 10 * curve(padMiss, show ? SHOW_CENTRE_PRECISION : SHOW_PRECISION);
  c.efficiency = 10 * band(airPct, 0, show ? SHOW_GAS_FULL : WALL_GAS_FULL) * clamp01(turned / 120);
  if (show) c.clearance = t.crossedRow ? clearanceScore(t) : 0;
  c.damage = 10 * (1 - damagePct(t) / 100);
  if (!jumped) { c.rotation = 0; c.landing = 0; c.precision = 0; c.efficiency = 0; c.clearance = 0; }
  if (crashed) { c.landing = 0; c.precision *= 0.3; }
  const tier = TIERS[tierOfRun(t, opts)];
  const W = show ? SHOW_W : WALL_W;
  const judges = PANEL.map((j) => {
    let s = 0;
    for (const k of Object.keys(W[j.id])) s += W[j.id][k] * c[k];
    s = withDamage(s, j, c);
    if (crashed) s = Math.min(s, 3.5);
    else if (!jumped) s = Math.min(s, 3);
    else if (show && !t.crossedRow) s = Math.min(s, 5);
    return { id: j.id, name: j.name, title: j.title, score: r1(Math.min(10, s * tier.factor)) };
  });
  const total = r1(judges.reduce((a, j) => a + j.score, 0) * 10 / 3);
  let verdict;
  if (t.fellOff) verdict = 'Fell off the wall';
  else if (splash) verdict = 'Splash';
  else if (wrecked) verdict = 'Wrecked';
  else if (show && t.contact) verdict = 'Contact';
  else if (!launched) verdict = t.progress > 0.5 ? 'Stalled on the wall' : 'No climb';
  else if (t.landedOnRamp) verdict = 'Came down on the deck';
  else if (t.flipped || !t.settledUpright) verdict = 'Rolled over';
  else if (crashed) verdict = 'Crash';
  else if (show && !t.crossedRow) verdict = 'Short of the row';
  // 0182: on the Wall a touchdown outside the 4 m ring isn't a perfect run, whatever the total.
  else if (total >= 92 && (show || padMiss <= course.pad.rings[1])) verdict = 'Perfect 10';
  else if (total >= 84) verdict = 'Stuck it';
  else if (total >= 72) verdict = 'Clean';
  else if (total >= 55) verdict = lowBandVerdict(c.landing, t, padMiss, course.pad.rings);
  else verdict = 'Survived';
  return {
    course: course.id, total, judges, tier: tier.id, multiplier: tier.factor,
    categories: Object.fromEntries(Object.entries(c).map(([k, v]) => [k, r1(v)])),
    facts: {
      course: course.id, height: r1(t.maxRampHeight), progressPct: Math.round(t.progress * 100), invertedS: r1(t.invertedTime),
      launchHeight: r1(t.launchHeight), launchKmh: Math.round(t.launchSpeed * 3.6), entryKmh: Math.round(t.rampEntrySpeed * 3.6),
      apex: r1(t.apex), maxG: r1(t.maxG), brakeG: r1(t.brakePeakG || 0), brakeH: r1(t.brakePeakH || 0), rollDeg: Math.round(rollDeg), pitchDeg: Math.round(pitchDeg), rotations: Math.round(turned / 360),
      sink: r1(t.sink), tiltDeg: r1(t.tiltDeg), headingDeg: r1(t.headingDeg), wheelSpreadMs: Math.round(t.wheelSpreadMs),
      padMiss: r1(padMiss), airPct: Math.round(airPct), zeroToSixty: t.zeroToSixty,
      bottomOut: t.bottomOut, bodyStrike: t.bodyStrike, contact: show && t.contact,
      clearance: show && Number.isFinite(t.minClearance) ? r1(t.minClearance) : null, crossedRow: show ? t.crossedRow : null, apexOverRoof: null,
      flipped: t.flipped, fellOff: t.fellOff, landedOnRamp: t.landedOnRamp, crashed, jumped, endReason: t.endReason, ...damageFactsOf(t),
      ...surfaceFactsOf(t),
    },
    verdict,
  };
}

export function scoreRun(t, opts = {}) {
  if (t.course === 'wall') return scoreWall(t, opts);
  if (t.course === 'show') return scoreWall(t, opts);
  return scoreLineup(t, opts);
}

// The Lineup's full marks (0261: exported for the coach's words): an apex of 9.5 m, a skim at 0.8 m (its clearance peaks
// there), the mark inside 0.8 m, 65 % air left.
export const LINEUP_FULL = { apex: 9.5, clearance: 0.8, padMiss: 0.8, airPct: 65 };

function scoreLineup(t, opts = {}) {
  const PAD = LINEUP.pad, TALLEST = LINEUP.tallest;
  const wrecked = damagePct(t) >= WRECK_PCT;
  const splash = splashOf(t);
  const crashed = t.contact || t.flipped || !t.settledUpright || wrecked || splash;
  const jumped = t.airStartTick >= 0 && t.touchTick >= 0;
  const rollDeg = Math.abs(t.rollAccum) * 180 / Math.PI;
  const rotations = Math.round(rollDeg / 360);
  const rollError = rotations > 0 ? Math.abs(rollDeg - rotations * 360) : 360;
  const clearance = Number.isFinite(t.minClearance) ? t.minClearance : 0;
  const airPct = (t.airEnd / CAR.airMass) * 100;
  const padMiss = dhypot(t.lateral, t.landZ - PAD.z);
  const apexOverRoof = t.apex - TALLEST;

  // Raw category scores, 0..10.
  const c = {};
  c.height = 10 * band(t.apex, 3.5, LINEUP_FULL.apex);
  // Rotation: a full 360 is worth 8.2 base, 720 is worth 10. Purity (no pitch/yaw wobble)
  // and finishing exactly on the rotation lift it; partial rolls score low.
  const purity = clamp01(1 - t.offAxis / 1.4);
  const finish = clamp01(1 - rollError / 60);
  if (rotations === 0) c.rotation = 3 * clamp01(rollDeg / 300);
  else c.rotation = Math.min(10, (rotations === 1 ? 7.2 : 8.8) + 1.2 * purity * finish) * lerp(0.55, 1, finish);
  // Clearance: contact is a zero. Close-but-clean is the art: ~0.8 m is perfect, 3 m+ is safe.
  c.clearance = t.contact ? 0 : clearance <= 0 ? 0 : 10 * (clearance < LINEUP_FULL.clearance ? lerp(0.82, 1, clearance / LINEUP_FULL.clearance) : lerp(1, 0.72, clamp01((clearance - LINEUP_FULL.clearance) / 4)));
  // Landing: sink rate, attitude, heading, wheel sync, suspension.
  const sinkS = band(t.sink, L.sink[0], L.sink[1]);
  const tiltS = band(t.tiltDeg, L.tiltDeg[0], L.tiltDeg[1]);
  const headS = band(Math.abs(t.headingDeg), L.headingDeg[0], L.headingDeg[1]);
  const syncS = band(t.wheelSpreadMs, L.wheelSpreadMs[0], L.wheelSpreadMs[1]);
  const suspS = t.bottomOut ? 0.55 : 1;
  c.landing = 10 * (L.sink[2] * sinkS + L.tiltDeg[2] * tiltS + L.headingDeg[2] * headS + L.wheelSpreadMs[2] * syncS) * suspS * (t.bodyStrike ? 0.6 : 1);
  c.precision = 10 * band(padMiss, 16, LINEUP_FULL.padMiss);
  // Saving air only counts if you spent some on a trick.
  c.efficiency = 10 * band(airPct, 0, LINEUP_FULL.airPct) * clamp01(rollDeg / 330);

  if (!jumped) for (const k of Object.keys(c)) c[k] = 0;
  if (crashed) { c.landing = 0; c.precision *= 0.3; }
  c.damage = 10 * (1 - damagePct(t) / 100);

  const tier = TIERS[tierOfRun(t, opts)];
  const judges = PANEL.map((j) => {
    let s = 0;
    for (const k of Object.keys(j.w)) s += j.w[k] * c[k];
    s = withDamage(s, j, c);
    if (crashed) s = Math.min(s, 3.5);
    else if (rotations === 0) s = Math.min(s, 4.5);
    return { id: j.id, name: j.name, title: j.title, score: r1(Math.min(10, s * tier.factor)) };
  });
  const total = r1(judges.reduce((a, j) => a + j.score, 0) * 10 / 3);

  return {
    total,                              // 0..100
    judges, tier: tier.id, multiplier: tier.factor,
    categories: Object.fromEntries(Object.entries(c).map(([k, v]) => [k, r1(v)])),
    facts: {
      apex: r1(t.apex), apexOverRoof: r1(apexOverRoof), rollDeg: Math.round(rollDeg), rotations,
      clearance: r1(clearance), sink: r1(t.sink), tiltDeg: r1(t.tiltDeg), headingDeg: r1(t.headingDeg),
      wheelSpreadMs: Math.round(t.wheelSpreadMs), padMiss: r1(padMiss), airPct: Math.round(airPct),
      launchKmh: Math.round(t.launchSpeed * 3.6), bottomOut: t.bottomOut, bodyStrike: t.bodyStrike,
      contact: t.contact, flipped: t.flipped, crashed, jumped, endReason: t.endReason, ...damageFactsOf(t),
      ...surfaceFactsOf(t),
    },
    // 0361: a wreck that hit the row is Wrecked whether or not it left the ground (the HUD said WRECKED): since its dead
    // jets no longer throw it up, a car driven into the row at speed stays on its wheels, and it is no "No jump".
    verdict: splash ? 'Splash' : wrecked && (jumped || rowHit(t) || t.contact) ? 'Wrecked' : verdictOf(total, crashed, jumped, t, c.landing, padMiss),
  };
}

// 0369: a car that left the ground and ended on the row (no wheel touchdown, so not `jumped`) jumped and hit the row: its
// verdict is "Contact" (or "Wrecked"), never "No jump". The verdict only: its categories and `jumped` (the board's gate,
// the landed paths) stay as they were, since the apex after a hit on the way up is the bounce, not the flight.
const rowHit = (t) => t.airStartTick >= 0 && t.contact;

function verdictOf(total, crashed, jumped, t, landing, padMiss) {
  if (!jumped && !rowHit(t)) return 'No jump';
  if (t.contact) return 'Contact';
  if (t.flipped) return 'Rolled over';
  if (crashed) return 'Crash';
  if (Math.abs(t.rollAccum) < Math.PI) return 'No trick';
  if (total >= 92) return 'Perfect 10';
  if (total >= 84) return 'Stuck it';
  if (total >= 72) return 'Clean';
  if (total >= 55) return lowBandVerdict(landing, t, padMiss, LINEUP.pad.rings);
  return 'Survived';
}

