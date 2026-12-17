// The Wreck score (Wreck Club, operator's call 2026-11-13; 0237): every run is scored twice, Style (scoreRun's card,
// untouched) and Wreck: how spectacularly it came apart. Never blended (AGENTS.md invariant 5).
//
// Pure and deterministic, beside judge.js: a tracker reads what the sim already recorded, once a tick after the sim has
// stepped (live, in a replay of a log, or in the aftermath), and writes Wreck events; wreckCard() scores them. It never
// writes the car, the world or the log, so outcomes, replays, the Style card and the run vectors are bit-identical (no
// SIM_VERSION bump). dmath for the one distance; otherwise +, −, ×, ÷, Math.min/round and comparisons.
//
// This is the iPhone's design (0239: ColdGasPhysics WreckTracker.swift, ColdGasClient Wreck.swift) in JS, line for line:
// the web is the reference again, and `npm run vectors` writes wreck.json for the Swift scorer to be checked against (a Swift
// test that reads it is still to come, on the operator's Mac; WreckTests.swift today checks bounds only).
//
// What counts, and only once the wreck has started (a hull hit of WRECK_START m/s or more, any touch on a parked car, or
// the car over past its side after coming down), so a clean landing scores nothing:
//   slam      a hull hit of HIT_COUNT m/s or more, nose, tail or floor first
//   roof      a hit or scrape on the roof
//   swipe     a hit or scrape down a side
//   grind     the floor dragged along at speed
//   crush     the hull's permanent crush stepping deeper
//   airborne  off the ground again for AIR_TICKS, mid-wreck
//   rollover  the car going over past its side (again each time it comes back up and goes over)
//   shove     a parked car pushed SHOVE_M from where it stood (once per car)
//   topple    a parked car past 60° from upright (once per car)
//
// Combos come from the physics: events chain while each lands within COMBO_WINDOW of the last, and the chain's multiplier
// is how many different kinds it holds (roof scrape → topple → rollover → crush = ×4). Repeating one kind keeps a chain
// alive but never raises it, so mashing one thing can't farm a combo.
import { HIT, WHEEL, CRUSH, PART } from './impacts.js';
import { rotate, v3 } from './m3.js';
import { dhypot } from './dmath.js';
import { createRun, armAftermath, aftermathStep, endAftermath, finish, advance, unpackLogRow, MAX_TICKS } from './run.js';
import { newInput } from './vehicle.js';

export const WRECK_KINDS = ['slam', 'roof', 'swipe', 'grind', 'crush', 'airborne', 'rollover', 'shove', 'topple'];
// The combo call's word (the HUD, the crew).
export const WRECK_NAMES = { slam: 'Slam', roof: 'Roof', swipe: 'Side swipe', grind: 'Grind', crush: 'Crush', airborne: 'Airborne',
  rollover: 'Rollover', shove: 'Shove', topple: 'Topple' };

export const WRECK_START = 5.0, HIT_COUNT = 4.0, SHOVE_M = 0.6, GRIND_MIN = 6.0;
// 0.35 s off the ground, mid-wreck, is a flight of its own.
export const AIR_TICKS = 84;
// cos 60°: a parked car whose up axis has dropped below this has gone over.
const TOPPLE_UP = 0.5;
// Events stop counting this many ticks after the scored run ends (the aftermath's first 2.5 s): the card is the same
// however long the results take to come up.
export const WRECK_AFTER_TICKS = 600;
const EVENT_CAP = 512;
// 1.25 s at 240 Hz: the next event must land inside this to keep the chain.
export const COMBO_WINDOW = 300;
// The multiplier tops out here (every kind in one chain).
export const COMBO_MAX = WRECK_KINDS.length;
// raw → 0…100: total = 100 · raw / (raw + WRECK_HALF), so WRECK_HALF raw points is a 50.
export const WRECK_HALF = 400;

// What one event pays, by what happened (`v` in m/s where it matters). A hit pays like its energy (v²), capped so one slam
// can't be the score; a scrape is recorded every 33 ms, so each pays little and a long slide can't farm it.
export const WRECK_POINTS = {
  slam: (v) => Math.min(60, (v * v) / 4),
  roofHit: (v) => Math.min(40, (v * v) / 4) + 5,
  sideHit: (v) => Math.min(40, (v * v) / 5),
  scrape: (v) => Math.min(2, v / 8),
  grind: 0.5, crush: 5, airborne: 10, rollover: 14, shove: 15, topple: 40,
};
const P = WRECK_POINTS;

const UNIT_Y = { x: 0, y: 1, z: 0 };

// The Wreck score's eyes. `step(run)` after every stepRun / advance / aftermathStep; `events` in tick order; `card()` so far.
// Allocates only when an event is recorded (a few dozen a wreck), never per tick.
export function createWreckTracker() {
  const tr = { events: [], started: false, calls: [] };
  let seen = 0, endTick = -1, airFor = 0, over = false, shoved = null, toppled = null;
  let chain = [], chainLast = null;
  const up = v3();
  function add(t, kind, points) {
    if (tr.events.length >= EVENT_CAP) return;
    tr.events.push({ tick: t, kind, points });
    // The live chain, as comboCalls reads it: a call each time its multiplier rises (the HUD shows it, a phone plays it).
    if (chainLast === null || t - chainLast > COMBO_WINDOW) chain = [];
    chainLast = t;
    if (!chain.includes(kind)) { chain.push(kind); if (chain.length >= 2) tr.calls.push({ tick: t, multiplier: chain.length, kind }); }
  }
  tr.step = (run) => {
    const c = run.car, im = c.impacts, tick = run.tick;
    if (run.phase === 'done' && endTick < 0) endTick = tick;
    if (endTick >= 0 && tick > endTick + WRECK_AFTER_TICKS) { seen = im.count; return; }
    const bodies = c.world.bodies;
    if (!shoved || shoved.length !== bodies.length) { shoved = new Uint8Array(bodies.length); toppled = new Uint8Array(bodies.length); }
    // Impacts since the last tick (the buffer only grows within a run; a full one stops recording).
    while (seen < im.count) {
      const i = seen++;
      const kind = im.kind[i], v = im.speed[i], part = im.part[i];
      if (kind === WHEEL) continue;
      if (!tr.started && ((kind === HIT && v >= WRECK_START) || im.body[i] >= 0)) tr.started = true;
      if (!tr.started) continue;
      const t = im.tick[i];
      if (kind === CRUSH) { add(t, 'crush', P.crush); continue; }
      const hit = kind === HIT;
      if (hit && v < HIT_COUNT) continue;
      if (part === PART.roof) add(t, 'roof', hit ? P.roofHit(v) : P.scrape(v));
      else if (part === PART.side) add(t, 'swipe', hit ? P.sideHit(v) : P.scrape(v));
      else if (hit) add(t, 'slam', P.slam(v));
      else if (part === PART.floor && v >= GRIND_MIN) add(t, 'grind', P.grind);
    }
    // The car going over past its side. Not the stunt's own roll in the air, nor the Wall's hang under the ledge: only once
    // the car has come down, or the wreck has started.
    rotate(up, c.quat, UNIT_Y);
    if (up.y < 0 && !over) {
      over = true;
      if (tr.started || run.phase === 'landed' || run.phase === 'done') { tr.started = true; add(tick, 'rollover', P.rollover); }
    } else if (up.y > 0.5) over = false;
    if (!tr.started) return;
    // Off the ground again, mid-wreck: once per flight.
    if (c.grounded === 0 && !c.hullContact) { airFor++; if (airFor === AIR_TICKS) add(tick, 'airborne', P.airborne); } else airFor = 0;
    // The parked cars: shoved and toppled, each once.
    for (let k = 0; k < bodies.length; k++) {
      const b = bodies[k];
      if (!toppled[k] && 1 - 2 * (b.qx * b.qx + b.qz * b.qz) < TOPPLE_UP) { toppled[k] = 1; add(tick, 'topple', P.topple); }
      if (!shoved[k]) {
        const ox = (b.spec.minX + b.spec.maxX) / 2, oz = (b.spec.minZ + b.spec.maxZ) / 2;
        if (dhypot(b.cx - ox, b.cz - oz) >= SHOVE_M) { shoved[k] = 1; add(tick, 'shove', P.shove); }
      }
    }
  };
  tr.card = () => wreckCard(tr.events);
  return tr;
}

// The calls a list of events makes, in order: each time a chain's multiplier rises.
export function comboCalls(events) {
  const calls = [];
  let kinds = [], last = null;
  for (const e of events) {
    if (last === null || e.tick - last > COMBO_WINDOW) kinds = [];
    last = e.tick;
    if (!kinds.includes(e.kind)) {
      kinds.push(e.kind);
      if (kinds.length >= 2) calls.push({ tick: e.tick, multiplier: kinds.length, kind: e.kind });
    }
  }
  return calls;
}

const r1 = (v) => Math.round(v * 10) / 10;
const cat = (p, half) => r1((10 * p) / (p + half));

// Score a wreck's events (ordered by tick, as the tracker records them). The Wreck card: the total out of 100, the
// categories (0–10), the best chain, the counts, and every combo call in order.
export function wreckCard(events) {
  const chains = [];
  let cur = null;
  for (const e of events) {
    if (cur && e.tick - cur.endTick <= COMBO_WINDOW) {
      cur.endTick = e.tick; cur.points += e.points;
      if (!cur.kinds.includes(e.kind)) cur.kinds.push(e.kind);
    } else {
      if (cur) chains.push(cur);
      cur = { startTick: e.tick, endTick: e.tick, kinds: [e.kind], points: e.points };
    }
  }
  if (cur) chains.push(cur);
  for (const c of chains) { c.multiplier = c.kinds.length; c.paid = c.points * c.multiplier; }
  let raw = 0;
  for (const c of chains) raw += c.paid;
  // The best chain: the highest multiplier, then the most paid, then the first.
  let best = null;
  for (const c of chains) {
    if (best && (c.multiplier < best.multiplier || (c.multiplier === best.multiplier && c.paid <= best.paid))) continue;
    best = c;
  }
  const count = (k) => { let n = 0; for (const e of events) if (e.kind === k) n++; return n; };
  const pts = (ks) => { let s = 0; for (const e of events) if (ks.includes(e.kind)) s += e.points; return s; };
  return {
    total: raw > 0 ? r1((100 * raw) / (raw + WRECK_HALF)) : 0,
    raw: r1(raw),
    categories: {
      impact: cat(pts(['slam', 'roof', 'swipe', 'grind', 'crush']), 60),
      carnage: cat(pts(['shove', 'topple']), 40),
      tumble: cat(pts(['rollover', 'airborne']), 28),
      combo: r1(((best ? best.multiplier : 0) * 10) / COMBO_MAX),
    },
    best: best && { startTick: best.startTick, endTick: best.endTick, kinds: best.kinds, multiplier: best.multiplier, points: best.points, paid: best.paid },
    calls: comboCalls(events),
    toppled: count('topple'), shoved: count('shove'), rollovers: count('rollover'), hits: count('slam') + count('roof') + count('swipe'),
  };
}

// A run's Wreck card from its input log alone (tests, tools, vectors): simulate's loop with the tracker reading every tick,
// then the aftermath (where most of a wreck happens) up to the tracker's window. The scored run is exactly simulate's.
export function wreckOf(inputLog, courseId, simVersion = undefined) {
  const run = armAftermath(createRun(courseId, simVersion)), tracker = createWreckTracker();
  const inp = newInput();
  let li = 0;
  while (run.phase !== 'done' && run.tick < MAX_TICKS) {
    while (li < inputLog.length && inputLog[li][0] <= run.tick) { unpackLogRow(inputLog[li], inp); li++; }
    advance(run, inp);
    tracker.step(run);
  }
  if (run.phase !== 'done') finish(run, 'timeout');
  run.inputLog = inputLog;
  const end = run.tick;
  while (run.tick <= end + WRECK_AFTER_TICKS && !aftermathStep(run)) tracker.step(run);
  if (!run.after.done) endAftermath(run);
  return { run, card: tracker.card(), events: tracker.events };
}
