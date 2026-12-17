#!/usr/bin/env node
// The Wreck score's naive-players gate (0237): simple strategies a person might try for a big crash (nothing, hold GO,
// hold GO and every jet, mash) should not score near the top of the Wreck range. The bar comes from the designed wrecks:
// the autopilot's crash recipes and seeded Pro tricks in scripts/vectors-lib.mjs (crash-*, pro-fuzz-*), plus two flown on
// purpose for a big wreck (DELIBERATE: into the Lineup's row low and fast; the Show's reference let go into a pitch-and-roll
// tumble off the ledge). A naive strategy must stay under NAIVE_SHARE of the best designed wreck and under NAIVE_BAR.
//
// Status (2026-12-17, when it was written): it FAILS, by a long way: the bar is 60 and the worst naive scored 84.8 (mash on
// Pro on the Lineup; hold GO on Pro on the Show 77.2), within 3 of the best designed (87.9). The combo multiplier counts kinds, and any tumbling crash holds
// most of them (slam, roof, swipe, grind, crush, airborne, rollover: ×7) with no aim at all, and the total saturates
// (100·raw/(raw+400)). So it is a report, not a CI gate, until the scorer is retuned (docs/backlog/0237, Found while building).
//   node scripts/naive-wrecks.mjs            print every strategy's card and the bar; exit 1 if a naive one reaches it
//   node scripts/naive-wrecks.mjs --json     the same as one JSON line
import { initPhysics } from '../src/sim/engine.js';
import { createRun, stepRun, SIM_VERSION } from '../src/sim/run.js';
import { newInput } from '../src/sim/vehicle.js';
import { wreckOf } from '../src/sim/wreck.js';
import { runList } from './vectors-lib.mjs';
import { createAutopilot } from '../src/sim/autopilot.js';

export const NAIVE_BAR = 60;       // of 100: "near the top" starts here (the recorded crashes run 0–78; on purpose, 85–88)
export const NAIVE_SHARE = 0.85;   // and no naive strategy within 15 % of the best designed wreck

const COURSES = ['show', 'wall', 'lineup'];
// xorshift32 (integers only, the same walk every run).
const walk = (seed) => { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s; }; };
const BUTTONS = ['throttle', 'brake', 'lift', 'thrust', 'retro', 'level', 'fan'];
const AXES = ['steer', 'pitch', 'roll', 'yaw'];

// Each strategy: (tier) => controller(run) → raw input. Assist and Pro, as a newcomer and a show-off would try them.
export const STRATEGIES = {
  nothing: (assist) => () => { const i = newInput(); i.assist = assist; return i; },
  'hold-go': (assist) => () => { const i = newInput(); i.assist = assist; i.throttle = 1; i.fan = 1; return i; },
  'hold-everything': (assist) => () => {
    const i = newInput(); i.assist = assist; i.throttle = 1; i.fan = 1; i.lift = 1; i.thrust = 1; i.roll = 1; i.pitch = 1; return i;
  },
  'go-then-roll': (assist) => (run) => {
    const i = newInput(); i.assist = assist; i.throttle = 1; i.fan = 1;
    if (run.phase === 'ramp' || run.phase === 'air') { i.lift = 1; i.roll = 1; }
    return i;
  },
  mash: (assist, seed = 1) => {
    const r = walk(0x6d617368 + seed), held = newInput();
    return (run) => {
      if (run.tick % 60 === 0) {   // a new handful of buttons every 0.25 s
        for (const b of BUTTONS) held[b] = r() % 2;
        for (const a of AXES) held[a] = (r() % 3) - 1;
      }
      const i = newInput(); Object.assign(i, held); i.assist = assist;
      return i;
    };
  },
};

export function flyStrategy(course, controller) {
  const run = createRun(course);
  while (run.phase !== 'done') stepRun(run, controller(run));
  return run.inputLog;
}

export function naiveCards() {
  const out = [];
  for (const course of COURSES) for (const [name, make] of Object.entries(STRATEGIES)) for (const assist of [1, 0]) {
    const seeds = name === 'mash' ? [1, 2, 3] : [0];
    for (const seed of seeds) {
      const log = flyStrategy(course, make(assist, seed));
      const { run, card } = wreckOf(log, course);
      out.push({ name: `${name}${name === 'mash' ? '-' + seed : ''}`, course, tier: assist ? 'assist' : 'pro', total: card.total, best: card.best?.multiplier ?? 0, end: run.t.endReason });
    }
  }
  return out;
}

// Flown on purpose for a big wreck (the best of a small grid each, 2026-12-17).
export const DELIBERATE = [
  { name: 'row-ram-lineup', course: 'lineup', log: () => {   // Pro, 14 m/s, LIFT for 0.3 s from 10 m short of the row, jets on
    let from = -1;
    return flyStrategy('lineup', (run) => {
      const c = run.car, i = newInput(); i.assist = 0;
      i.throttle = Math.sqrt(c.vel.x * c.vel.x + c.vel.z * c.vel.z) < 14 ? 1 : 0;
      if (from < 0 && c.pos.z >= -10) from = run.tick;
      if (from >= 0 && run.tick - from < 72) i.lift = 1;
      if (run.phase === 'air') i.thrust = 1;
      return i;
    });
  } },
  { name: 'ledge-tumble-show', course: 'show', log: () => {  // the reference until 0.9 s into the flight, then Pro: roll, pitch, jets
    const ap = createAutopilot('show');
    return flyStrategy('show', (run) => {
      const i = ap(run);
      if (run.phase === 'air' && (run.tick - run.t.airStartTick) / 240 >= 0.9) {
        i.assist = 0; i.level = 0; i.roll = -1; i.pitch = 1; i.thrust = 1; i.retro = 0; i.lift = 0;
      }
      return i;
    });
  } },
];

export function designedCards() {
  const list = [...runList().filter((r) => !r.v && (r.name.startsWith('crash-') || r.name.startsWith('pro-fuzz-'))), ...DELIBERATE];
  // The recorded logs replay at the version they were flown at (SIM_VERSION, as the vectors do); DELIBERATE at today's.
  return list.map((r) => {
    const { card } = wreckOf(r.log(), r.course, r.v ?? (r.name.startsWith('crash-') || r.name.startsWith('pro-fuzz-') ? SIM_VERSION : undefined));
    return { name: r.name, course: r.course, total: card.total, best: card.best?.multiplier ?? 0 };
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await initPhysics();
  const naive = naiveCards(), designed = designedCards();
  const top = Math.max(...designed.map((d) => d.total)), worst = Math.max(...naive.map((n) => n.total));
  const bar = Math.min(NAIVE_BAR, NAIVE_SHARE * top);
  if (process.argv.includes('--json')) console.log(JSON.stringify({ naive, designed, top, worst, bar }));
  else {
    for (const d of designed) console.log('designed', d.name.padEnd(26), d.course.padEnd(7), String(d.total).padStart(5), `×${d.best}`);
    for (const n of naive) console.log('naive   ', n.name.padEnd(26), n.course.padEnd(7), n.tier.padEnd(7), String(n.total).padStart(5), `×${n.best}`, n.end);
    console.log(`best designed wreck ${top}; worst naive ${worst}; bar ${bar.toFixed(1)} (min of ${NAIVE_BAR} and ${NAIVE_SHARE} × ${top})`);
  }
  if (worst >= bar) { console.error(`naive-wrecks: a naive strategy scored ${worst}, at or over the bar ${bar.toFixed(1)}`); process.exit(1); }
}
