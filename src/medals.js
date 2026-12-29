// Medals (0121): bronze, silver and gold per event and flight tier, the best on this device.
//
// Thresholds are score totals (src/sim/judge.js scoreRun, the same number the Worker verifies) and
// are calibrated from measured populations, not from 100: gold is what a skilled player reaches on
// that tier, silver what a careful one does, bronze a clean landing. The numbers and where they come
// from are in docs/backlog/0121-thumb-mastery.md. A medal is a reading of the score, never a score:
// nothing here feeds back into a run.
//
// Storage: one localStorage key on this device (coldgas_medals), { "<course>:<tier>": best total }.
// Every read and write is guarded (private mode, storage off, quota): no storage, no medals kept,
// the run goes on. getMedals(course, tier) is the read other modules use (the title, the daily).
import './medals.css';
import { TIERS } from './sim/judge.js';

export const MEDAL_KEY = 'coldgas_medals';
export const MEDAL_ORDER = ['bronze', 'silver', 'gold'];
export const MEDAL_LABEL = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold' };

// [bronze, silver, gold] per course and tier.
//  - The Show, Assist (the phone's default, one-thumb), SIM_VERSION 27 judging, scripts/human-phone.mjs 300
//    each: a thumb that never aims lands 81.7–86 (median 83.7: bronze); one that slides onto the sight's dot,
//    median 92.7 (silver) and p90 95.7 (gold); sloppy aiming median 90.3; the classic two-thumb scheme and
//    the keyboard population median 73; the reference 97.7.
//    0360 (the 2 m bullseye, MARK_VERSION 34; bars kept): never slides bronze 100 % (median 88.3 → 87.3); careful silver
//    100 %, gold 8 → 4 %; sloppy silver 76 → 48 %, gold 6 → 4 %. On the Wall the careful thumbs' gold 62 → 43 %
//    (the ones that land inside the ring keep it); the Wall reference 97.7 → 94.3 (3.5 m off), still gold.
//    0488 (GRADE_VERSION 36, human-phone.mjs 150 each, main 421614b): gold 95 → 94.7. At 95 a careful thumb held from the
//    tap reached gold only when it tapped "let go" within 167 ms of the cue (tests/unit/show-gold.test.js); 2 of 150
//    careful did, 35 stopped at 94.7, and the sloppy best (95.3) beat the careful one. A total moves in steps of 1/3
//    (three judges' 0.1s), and 94.7 vs 95 is one Designer rounding (raw 9.42–9.45 against 9.45), not a skill. Now: careful
//    37/150 (25 %: the thumbs held from the tap and slid onto the dot, that group's median; the let-go-and-press-again median is 92),
//    sloppy 9/150 (6 %), never slides 0/150 (max 88.3); nothing within 0.3 under it; the reference (96) above it, under Pro's 96.5.
//    Still open (0488's bars, which a bar can't meet): careful gold is 25 %, over the ticket's 5–15 %, because no bar
//    lies between 94.7 (25 %) and 95 (1.3 %); and the sloppy best (95.3) still tops the careful best (95.0). Both
//    need a judge change. The iPhone's Medals.swift keeps its own bars (its Lineup gold was already 90).
//  - The Wall, Assist, SIM_VERSION 31 judging (0182: the mark counts): scripts/naive-players.mjs (32 naive strategies,
//    60–74.3: the 24 that land Clean earn the bronze, 8 Rough landings don't; all 32 did at the old 84–88) and a thumb
//    that never finds the mark (≈ 78) earn the bronze, a clean landing (72, was 84); careful thumbs that slide onto the mark median 96.7; the reference 97.7.
//  - The Lineup, Assist: a clean 360 by hand is the bronze. 0191: the one thumb flies the reference kickflip for you and
//    lands it on the mark (held from Go 91.3; the careful population's 360s 90.3–91.7, the reference 91.7), so the 360
//    is the silver and the gold is the 720 (the run-up's slide up, src/onethumb.js LINEUP_TWICE) flown onto the mark:
//    92.5, which no 360 reaches (an unaimed 720 is 92, aimed 92.7–93), under Pro's 93.
//    Two thumbs and keys roll the second turn by hand.
//  - Pro and Advanced: the panel pays ×1.08 and ×1.15 (judge.js TIERS) for flying with less computer;
//    the bars rise by less than that (ESTIMATE: the same flight is harder to fly, so not the full factor).
export const MEDALS = {
  show: { assist: [80, 90, 94.7], pro: [82, 92, 96.5], advanced: [83, 93, 97.5] },
  wall: { assist: [72, 90, 94], pro: [74, 92, 96], advanced: [75, 93, 97.5] },
  lineup: { assist: [72, 84, 92.5], pro: [75, 87, 93], advanced: [77, 89, 95] },
};

export function thresholds(course, tier) {
  const t = (MEDALS[course] || MEDALS.show)[tier] || (MEDALS[course] || MEDALS.show).assist;
  return { bronze: t[0], silver: t[1], gold: t[2] };
}

// The medal a total earns (null under bronze, or not a number).
export function medalFor(course, tier, total) {
  if (!Number.isFinite(total)) return null;
  const th = thresholds(course, tier);
  let m = null;
  for (const k of MEDAL_ORDER) if (total >= th[k] - 1e-9) m = k;
  return m;
}

const r1 = (x) => Math.round(x * 10) / 10;

// The next medal above `best` and how far `from` is short of it (null when gold is held).
export function nextMedal(course, tier, best, from = best) {
  const th = thresholds(course, tier);
  for (const k of MEDAL_ORDER) {
    if (!(best >= th[k])) {
      const ref = Number.isFinite(from) ? from : 0;
      return { medal: k, at: th[k], toGo: r1(Math.max(0.1, th[k] - ref)) };
    }
  }
  return null;
}

// "Silver at 90 · 3.2 to go" (or the gold line when it's held).
export function nextTargetText(course, tier, best, from = best) {
  const n = nextMedal(course, tier, best, from);
  if (!n) return 'Gold held · beat your best';
  return `${MEDAL_LABEL[n.medal]} at ${n.at} · ${n.toGo.toFixed(1)} to go`;
}

// --- storage ----------------------------------------------------------------------------------
let mem = null;   // the parsed store (a copy survives storage that throws)
function load() {
  if (mem) return mem;
  mem = {};
  try {
    const raw = globalThis.localStorage?.getItem(MEDAL_KEY);
    const o = raw ? JSON.parse(raw) : null;
    if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) if (/^[a-z]+:[a-z]+$/.test(k) && Number.isFinite(v) && v >= 0 && v <= 100) mem[k] = v;
  } catch { /* storage off or junk: start empty */ }
  return mem;
}
function save() {
  try { globalThis.localStorage?.setItem(MEDAL_KEY, JSON.stringify(mem)); } catch { /* quota / private mode */ }
}
// For tests: forget the in-memory copy so the next read goes back to storage.
export function _resetMedalCache() { mem = null; }

// The medals held on this device for an event and tier: the best total, its medal, the bars and the
// next one to go for. Safe to call anywhere (no DOM).
export function getMedals(course, tier) {
  const best = load()[`${course}:${tier}`];
  const b = Number.isFinite(best) ? best : null;
  return { course, tier, best: b, medal: b == null ? null : medalFor(course, tier, b), thresholds: thresholds(course, tier), next: nextMedal(course, tier, b ?? -1) };
}

// Count a finished run. Returns the medal it earned, the one held before, and whether it's new.
// `landed` (0341): only a landed run is a best (the title's line reads it); a wreck or a run that never jumped is
// shown its medal row and next target as before, but leaves the stored best alone.
export function recordRun(course, tier, total, { landed = true } = {}) {
  const before = getMedals(course, tier);
  if (!landed || !Number.isFinite(total) || !MEDALS[course]) return { before, after: before, earned: null, isNew: false, counted: false };
  const s = load(), k = `${course}:${tier}`;
  if (!(s[k] >= total)) { s[k] = r1(total); save(); }
  const after = getMedals(course, tier);
  const earned = medalFor(course, tier, total);
  const isNew = !!after.medal && after.medal !== before.medal;
  return { before, after, earned, isNew, counted: true };
}

// 0260/0501: a new personal best on this event and tier: a landing above the best held before this run (or the first).
// The one predicate for the share card's "New best" and the landed card's Share button (src/main.js S.pb).
export function isNewBest(prior, total, landed) {
  return !!landed && Number.isFinite(total) && (prior == null || total > prior);
}

// --- the title's best (0341) ------------------------------------------------------------------
// A returning player's title says the number to beat on the selected course, one quiet line: the best landed on the
// tier the next run flies, else the best this device has landed there on any tier, named. Null on a fresh device.
const TIER_ORDER = ['assist', 'pro', 'advanced'];
export function titleBest(course, tier) {
  const s = load();
  const own = s[`${course}:${tier}`];
  if (Number.isFinite(own)) return { total: own, tier };
  let out = null;
  for (const t of TIER_ORDER) {
    const v = s[`${course}:${t}`];
    if (Number.isFinite(v) && (!out || v > out.total)) out = { total: v, tier: t };
  }
  return out;
}
export function titleBestText(course, tier) {
  const b = titleBest(course, tier);
  return b ? `Your best ${b.total.toFixed(1)} · ${TIERS[b.tier].label}` : '';
}

// The line under the score (0495): what this run earned, then the next bar. A first gold is "New Gold · beat your
// best": nothing is "held" yet, so the next-target text's "Gold held" would contradict it on the sheet's one
// celebratory line. A repeat gold, a new silver or bronze, and a run below the held medal read as before.
export function medalNote(course, tier, total, rec = null) {
  const m = rec?.after || getMedals(course, tier);
  if (rec?.isNew && rec.after.medal === 'gold') return `New ${MEDAL_LABEL.gold} · beat your best`;
  const earned = rec?.earned;
  // 0505: the gap to the next medal is measured from the best. A run below it, or one that didn't count (a wreck or a
  // no-climb: `counted: false`), is not where the player stands; a run that set the best is the best.
  const fromBest = m.best != null && (!(total >= m.best) || rec?.counted === false);
  return (rec?.isNew ? `New ${MEDAL_LABEL[rec.after.medal]} · ` : earned ? `${MEDAL_LABEL[earned]} run · ` : '') + nextTargetText(course, tier, m.best ?? -1, fromBest ? m.best : total);
}

// --- the results row --------------------------------------------------------------------------
// One compact row under the score: three pips (bronze · silver · gold, filled when held), the medal
// this run earned (or "New" when it's a first), and the next target. Hairlines, Geist, ink and amber.
export function renderMedals(el, course, tier, total, rec = null) {
  if (!el) return;
  const m = rec?.after || getMedals(course, tier);
  const th = m.thresholds;
  el.textContent = '';
  el.hidden = false;
  el.dataset.medal = m.medal || 'none';
  const row = document.createElement('div');
  row.className = 'md-row';
  for (const k of MEDAL_ORDER) {
    const pip = document.createElement('span');
    pip.className = 'md-pip';
    pip.dataset.k = k;
    if (m.best != null && m.best >= th[k]) pip.dataset.held = '';
    if (rec?.isNew && rec.after.medal === k) pip.dataset.new = '';
    const dot = document.createElement('i');
    const lab = document.createElement('span');
    lab.className = 'md-lab';
    lab.textContent = `${MEDAL_LABEL[k]} ${th[k]}`;
    pip.append(dot, lab);
    row.append(pip);
  }
  const note = document.createElement('span');
  note.className = 'md-next';
  note.dataset.medalsNext = '';
  note.textContent = medalNote(course, tier, total, rec);
  row.append(note);
  el.append(row);
  // A new medal is announced once, as the line says it (0495): not "Gold held. New Gold …".
  el.setAttribute('aria-label', rec?.isNew ? `Medals: ${note.textContent}` : `Medals: ${m.medal ? `${MEDAL_LABEL[m.medal]} held` : 'none yet'}. ${note.textContent}`);
}

// Results-sheet hook (src/main.js): count the run, then draw the row into [data-medals].
export function showMedals(course, tier, total, root = document, { landed = true } = {}) {
  const el = root.querySelector('[data-medals]');
  const rec = recordRun(course, tier, total, { landed });
  renderMedals(el, course, tier, total, rec);
  return rec;
}
export function hideMedals(root = document) {
  const el = root.querySelector('[data-medals]');
  if (el) el.hidden = true;
}
