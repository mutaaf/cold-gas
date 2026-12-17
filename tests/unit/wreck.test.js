// 0237: the Wreck score (src/sim/wreck.js). The pure scorer (a combo needs each step inside the window, repeats never raise a
// chain, one hit is capped), the tracker (a toppled or shoved parked car counts once; nothing counts before the wreck
// starts), and over recorded runs: a clean landing scores nothing, a recorded crash scores, the same log always gives the
// same card, and reading the run never changes it (simulate's telemetry, to the bit). The iPhone's WreckTests.swift, in JS.
import { describe, it, expect } from 'vitest';
import { wreckCard, comboCalls, createWreckTracker, wreckOf, WRECK_POINTS, COMBO_WINDOW, COMBO_MAX, WRECK_KINDS, AIR_TICKS } from '../../src/sim/wreck.js';
import { simulate, SIM_VERSION } from '../../src/sim/run.js';
import { createImpacts, pushImpact, HIT, SCRAPE, WHEEL, PART } from '../../src/sim/impacts.js';
import { runList, flat } from '../../scripts/vectors-lib.mjs';

const ev = (tick, kind, points = 10) => ({ tick, kind, points });
// The recorded logs were flown at SIM_VERSION (scripts/vectors-lib.mjs), so they replay there, as wreck.json and the Swift tests do.
const logOf = (name) => { const r = runList().find((x) => x.name === name); return { course: r.course, log: r.log(), v: r.v ?? SIM_VERSION }; };

describe('the Wreck scorer (0237)', () => {
  it('nothing scores nothing', () => {
    const c = wreckCard([]);
    expect(c.total).toBe(0);
    expect(c.raw).toBe(0);
    expect(c.best).toBe(null);
    expect(c.calls).toEqual([]);
  });
  it('a combo needs each step inside the window', () => {
    const chained = wreckCard([ev(100, 'roof', 3), ev(300, 'topple'), ev(550, 'rollover'), ev(800, 'crush')]);
    expect(chained.best.multiplier).toBe(4);
    expect(chained.best.kinds).toEqual(['roof', 'topple', 'rollover', 'crush']);
    expect(chained.calls.map((c) => c.multiplier)).toEqual([2, 3, 4]);
    expect(chained.calls.map((c) => c.tick)).toEqual([300, 550, 800]);
    // The same events with one gap past the window: two chains, the best ×2.
    const broken = wreckCard([ev(100, 'roof', 3), ev(300, 'topple'), ev(300 + COMBO_WINDOW + 1, 'rollover'), ev(900, 'crush')]);
    expect(broken.best.multiplier).toBe(2);
    expect(broken.total).toBeLessThan(chained.total);
    // Exactly at the window still chains.
    expect(wreckCard([ev(0, 'slam'), ev(COMBO_WINDOW, 'roof')]).best.multiplier).toBe(2);
  });
  it('repeating one thing never raises the chain', () => {
    const events = Array.from({ length: 20 }, (_, i) => ev(i * 50, 'slam', 9)), mash = wreckCard(events);
    expect(mash.best.multiplier).toBe(1);
    expect(mash.calls).toEqual([]);
    expect(comboCalls([...events, ev(1000, 'roof')]).map((c) => c.multiplier)).toEqual([2]);
  });
  it('more carnage scores more, and the total stays under 100 with every category 0–10', () => {
    const small = wreckCard([ev(10, 'slam', WRECK_POINTS.slam(5))]);
    const big = wreckCard(Array.from({ length: 6 }, (_, i) => WRECK_KINDS.map((k, j) => ev(i * 40 + j, k, 30))).flat());
    expect(small.total).toBeGreaterThan(0);
    expect(small.total).toBeLessThan(10);
    expect(big.total).toBeGreaterThan(80);
    expect(big.total).toBeLessThan(100);
    expect(big.best.multiplier).toBe(COMBO_MAX);
    expect(Object.keys(big.categories)).toEqual(['impact', 'carnage', 'tumble', 'combo']);
    for (const v of Object.values(big.categories)) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(10); }
  });
  it('a hit is capped, so one slam is never the score', () => {
    expect(WRECK_POINTS.slam(40)).toBe(60);
    expect(WRECK_POINTS.roofHit(40)).toBe(45);
    expect(WRECK_POINTS.slam(4)).toBe(4);
    expect(WRECK_POINTS.scrape(30)).toBe(2);
  });
});

// A stand-in for a run, enough for the tracker: the car's impacts, attitude and contacts, and the world's parked bodies.
function fakeRun(bodies = []) {
  return {
    tick: 0, phase: 'landed',
    car: { impacts: createImpacts(), quat: { x: 0, y: 0, z: 0, w: 1 }, grounded: 4, hullContact: false, world: { bodies } },
  };
}
const parked = () => ({ spec: { minX: -1, maxX: 1, minZ: 9, maxZ: 11 }, cx: 0, cz: 10, qx: 0, qy: 0, qz: 0, qw: 1 });

describe('the Wreck tracker (0237)', () => {
  it('counts nothing before the wreck starts, and a wheel slam never starts it', () => {
    const run = fakeRun(), tr = createWreckTracker(), im = run.car.impacts;
    pushImpact(im, 1, WHEEL, PART.wheel, 0, -1, 0, 0, 0, 0, 1, 0, 9, 0);
    pushImpact(im, 1, HIT, PART.nose, 0, -1, 0, 0, 0, 0, 1, 0, 4.5, 0);     // under WRECK_START
    pushImpact(im, 2, SCRAPE, PART.floor, 0, -1, 0, 0, 0, 0, 1, 0, 8, 0);
    run.tick = 2; tr.step(run);
    expect(tr.started).toBe(false);
    expect(tr.events).toEqual([]);
    pushImpact(im, 3, HIT, PART.roof, 0, -1, 0, 0, 0, 0, 1, 0, 6, 0);       // a 6 m/s roof hit starts it, and counts
    run.tick = 3; tr.step(run);
    expect(tr.started).toBe(true);
    expect(tr.events.map((e) => e.kind)).toEqual(['roof']);
    expect(tr.events[0].points).toBe(WRECK_POINTS.roofHit(6));
  });
  it('a toppled or shoved parked car counts once, however long it lies there', () => {
    const b = parked(), run = fakeRun([b]), tr = createWreckTracker(), im = run.car.impacts;
    pushImpact(im, 1, HIT, PART.nose, 0, 0, 0, 0, 0, 0, 1, 0, 2, 0);   // any touch on a parked car starts the wreck
    run.tick = 1; tr.step(run);
    b.cx = 0.7; b.qx = 0.6; b.qw = 0.8;   // pushed 0.7 m and tipped past 60° (up.y = 1 − 2·0.36 = 0.28)
    for (let t = 2; t < 400; t++) { run.tick = t; tr.step(run); }
    const kinds = tr.events.map((e) => e.kind);
    expect(kinds.filter((k) => k === 'topple')).toHaveLength(1);
    expect(kinds.filter((k) => k === 'shove')).toHaveLength(1);
    expect(tr.card().toppled).toBe(1);
    expect(tr.card().shoved).toBe(1);
  });
  it('a rollover counts again only once the car has come back up; airborne once per flight', () => {
    const run = fakeRun(), tr = createWreckTracker(), c = run.car;
    const over = () => { c.quat = { x: 1, y: 0, z: 0, w: 0 }; }, upright = () => { c.quat = { x: 0, y: 0, z: 0, w: 1 }; };
    let t = 0;
    const tick = (n = 1) => { for (let i = 0; i < n; i++) { run.tick = ++t; tr.step(run); } };
    over(); tick(10); upright(); tick(5); over(); tick(10);
    expect(tr.events.filter((e) => e.kind === 'rollover')).toHaveLength(2);
    c.grounded = 0; tick(AIR_TICKS * 3);
    expect(tr.events.filter((e) => e.kind === 'airborne')).toHaveLength(1);
  });
});

describe('the Wreck card over recorded runs (0237)', () => {
  it.each(['ref-show', 'ref-wall', 'ref-lineup'])('a clean landing scores no Wreck (%s)', (name) => {
    const { course, log, v } = logOf(name), { run, card } = wreckOf(log, course, v);
    expect(run.t.settledUpright).toBe(true);
    expect(card.total).toBeLessThan(3);
    expect(card.toppled).toBe(0);
    expect(card.rollovers).toBe(0);
  });
  it.each(['crash-lineup-rolls2', 'crash-show-carry5', 'pro-fuzz-0'])('a recorded crash scores Wreck (%s)', (name) => {
    const { course, log, v } = logOf(name), { card } = wreckOf(log, course, v);
    expect(card.total).toBeGreaterThan(0);
    expect(card.best.multiplier).toBeGreaterThanOrEqual(2);
  });
  it('the same log gives the same card, and reading the run never changes it', () => {
    const { course, log, v } = logOf('crash-lineup-late-lift');
    const a = wreckOf(log, course, v), b = wreckOf(log, course, v);
    expect(a.card).toEqual(b.card);
    expect(a.events).toEqual(b.events);
    expect(a.card.rollovers).toBeGreaterThan(0);
    const plain = simulate(log, course, undefined, null, v);
    // The live calls the tracker made are the calls its events make.
    expect(a.card.calls).toEqual(comboCalls(a.events));
    expect(flat(a.run.t)).toEqual(flat(plain.t));
  });
});
