// The landing HUD: what the descent will do, read at a glance. Driven by src/sim/predict.js (the
// governor's own physics), updated in place every frame (no allocations, DOM touched on change).
//
//  - Sink: the number that decides the landing, coloured by the band it's in: green on or under
//    the LAND profile, amber fast but still stoppable, red past stopping.
//  - The descent tape: altitude, with the BRAKE line (where the stop from here has to start: the
//    stop, one reaction time and a metre). Keep the car's marker above the line until you brake.
//  - Time to ground (free fall from here), the touchdown sink if you braked now at full lift.
//  - Gas: a tick on the tank bar at what the stop costs; the bar goes red below it.
//  - Attitude: an attitude indicator (the horizon turns over when you're upside down), and the
//    roll-out cue: which way and how far, and LET GO a reaction time before upright.
//  - On the ground: a ring where you'll touch down if you ride the profile from here.
import * as THREE from 'three';
import { predict, newPrediction, newBand, steadyStatus, REACTION } from './sim/predict.js';
import { CAR } from './sim/vehicle.js';
import { rateK, lenK, lenUnit, isMetric, onUnits, k as uk, u as uu } from './units.js';

const $ = (sel, root = document) => root.querySelector(sel);
// Colour is state only: nominal ink, caution amber, warning red (the HUD's own palette).
const COLORS = { green: 0xf5f6f8, amber: 0xffbf5a, red: 0xff5a62 };
// The tape's top, m: 30 m in metric, 100 ft (30.48 m) in US units, so its scale reads round.
const tapeMax = () => (isMetric() ? 30 : 30.48);
const ROLL_RATE = 4.6;          // rad/s, Assist/Pro full stick (src/sim/vehicle.js RATE.z)
export const THUMB_WORD = 'Hold · Land';   // the one-thumb pad's own words in the air (src/thumb-words.js THUMB_WORDS.fly)
// 0188: once LAND flies (auto-land, or the thumb held it once) a press changes nothing but the aim: the box says so.
export const THUMB_LANDING = 'Landing';
// 0378: once the crash sensor shuts the valves (src/sim/run.js, `car.valvesShut`) the car can't roll out, brake or land:
// the box calls the wreck instead of an order, and the panel goes (update's `wrecked`).
export const WRECK_WORD = 'Wrecked';

export function createLandingHud({ scene, onStatus = null }) {
  const root = $('[data-descent]');
  const el = {
    sink: $('[data-d-sink]'), sinkWrap: $('[data-d-sinkwrap]'), target: $('[data-d-target]'), state: $('[data-d-state]'),
    ttg: $('[data-d-ttg]'), brakeLine: $('[data-d-brake]'), brakeLbl: $('[data-d-brake-lbl]'), car: $('[data-d-car]'),
    carLbl: $('[data-d-car-lbl]'), fill: $('[data-d-fill]'),
    need: $('[data-air-need]'), tank: $('[data-tank]'),
    horizon: $('[data-adi-horizon]'), adi: $('[data-adi]'), cue: $('[data-roll-cue]'),
  };
  // The BRAKE label in two parts, the word and how far up it is: the compact HUD (src/hud-mode.js)
  // keeps the word on its narrow tape, the full one shows both.
  const brakeWord = document.createElementNS('http://www.w3.org/2000/svg', 'tspan'), brakeDist = document.createElementNS('http://www.w3.org/2000/svg', 'tspan');
  brakeDist.setAttribute('class', 'd-bd');
  if (el.brakeLbl) { el.brakeLbl.textContent = ''; el.brakeLbl.append(brakeWord, brakeDist); }
  const pr = newPrediction(), band = newBand();
  const last = { sink: -1, status: '', target: -1, ttg: -1, brake: -1, car: -1, need: -1, low: null, cue: 0, on: null, adi: NaN, word: '' };
  const TAPE_H = 140;   // tape height in its viewBox units (0 m at the bottom)
  let TAPE_MAX = tapeMax();
  const yOf = (h) => (TAPE_H - Math.max(0, Math.min(TAPE_MAX, h)) * (TAPE_H / TAPE_MAX)).toFixed(1);
  const topEl = $('[data-d-top]'), zeroEl = $('[data-d-zero]');
  // The scale labels' boxes and BRAKE's own extent, in the tape's units (0055): read when the tape's layout
  // changes (its size follows every HUD mode and screen rule that resizes its type), never per frame.
  // A failed read (not laid out yet) waits for the next layout change instead of reading again every frame.
  const geo = { ok: false, tried: false, asc: 0, desc: 0, topBottom: 0, zeroTop: TAPE_H };
  const measure = () => {
    geo.ok = false; geo.tried = true;
    if (!el.brakeLbl?.getBBox || !topEl || !zeroEl) return;
    try {
      const b = el.brakeLbl.getBBox(), t = topEl.getBBox(), z = zeroEl.getBBox(), y = Number(el.brakeLbl.getAttribute('y'));
      if (!(b.height > 0 && t.height > 0 && z.height > 0)) return;   // not laid out (the descent is hidden)
      geo.asc = y - b.y; geo.desc = b.y + b.height - y; geo.topBottom = t.y + t.height; geo.zeroTop = z.y;
      geo.ok = true;
    } catch { /* an engine that throws on a text not rendered: retry on the next layout change */ }
  };
  const remeasure = () => { geo.ok = false; geo.tried = false; last.brake = -1; };
  const tape = el.brakeLbl?.ownerSVGElement;
  if (tape && typeof ResizeObserver !== 'undefined') new ResizeObserver(remeasure).observe(tape);
  document.fonts?.addEventListener?.('loadingdone', remeasure);   // a web font swapped in changes the metrics
  const scale = () => {
    TAPE_MAX = tapeMax();
    if (topEl) topEl.textContent = isMetric() ? '30' : '100';
    if (zeroEl) zeroEl.textContent = `0 ${lenUnit()}`;
    last.sink = -1; last.target = -1; last.car = -1; remeasure();
  };
  const s2 = { dsink: $('[data-2="dsink"]'), dtarget: $('[data-2="dtarget"]') }, l2 = { dsink: NaN, dtarget: NaN };
  const set2 = (key, si) => { const r = Math.round(si * uk('rate', true) * 10); if (r !== l2[key] && s2[key]) { s2[key].textContent = `${(r / 10).toFixed(1)} ${uu('rate', true)}`; l2[key] = r; } };
  scale();
  onUnits(() => { scale(); l2.dsink = NaN; l2.dtarget = NaN; });

  // The touchdown marker: a hairline ring and a dot, flat on the ground.
  const mk = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: COLORS.green, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.32, 64), mat);
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.16, 24), mat);
  const tickGeo = new THREE.PlaneGeometry(0.06, 0.55);
  for (let i = 0; i < 4; i++) {
    const t = new THREE.Mesh(tickGeo, mat);
    const a = (i * Math.PI) / 2;
    t.position.set(Math.cos(a) * 1.75, Math.sin(a) * 1.75, 0);
    t.rotation.z = a + Math.PI / 2;
    mk.add(t);
  }
  mk.add(ring, dot);
  mk.rotation.x = -Math.PI / 2;
  mk.position.y = 0.03;
  mk.renderOrder = 3;
  mk.visible = false;
  scene.add(mk);

  function show(on) {
    if (last.on === on) return;
    last.on = on;
    root.hidden = !on;
    mk.visible = on;
    if (!on) { el.tank.classList.remove('low'); el.need.style.opacity = '0'; el.cue.textContent = ''; last.cue = 0; band.status = ''; last.status = ''; }
  }

  // Every frame of a live run. `h`: the floor's height over what's below (the HUD's altitude);
  // `t`: sim time, s (the band's hold runs on it, so a pause doesn't count; without it, the raw band).
  // `land`: LAND is flying the descent (Assist: held, or auto-land), so a brake on its plan reads nominal;
  // `thumb`: the one-thumb pad is the only control, so the word names its action (0133).
  // `wrecked`: the valves are shut (0378): the descent has nothing left to fly, so the panel hides, as on the ground.
  function update(car, h, phase, t, land = false, thumb = false, wrecked = false) {
    const air = phase === 'air' && !wrecked;
    // The attitude indicator runs whenever you're live (on the wall it shows you're upside down).
    predict(car, h, pr, land);
    // An attitude indicator, as from the driver's seat: banked left (rollOut > 0), the world turns
    // clockwise; nose up (pitchOut > 0), the horizon drops. Upside down, the ground is on top.
    const roll = (pr.rollOut * 180) / Math.PI, pitch = Math.max(-40, Math.min(40, (pr.pitchOut * 180) / Math.PI));
    // (Strings only when the picture changes: a key of the rounded angles, not a string a frame.)
    const rq = Math.round(roll * 2), pq = Math.round(pitch * 2), key = rq * 1000 + pq;
    if (key !== last.adi) { el.horizon.setAttribute('transform', `rotate(${rq / 2} 60 60) translate(0 ${((pq / 2) * 0.9).toFixed(2)})`); last.adi = key; }
    const level = Math.abs(pr.rollOut) < 0.09 && Math.abs(pr.pitchOut) < 0.09;
    el.adi.classList.toggle('level', air && level);
    show(air);
    if (!air) return;

    const sink = Math.round(pr.sink * rateK() * 10);
    if (sink !== last.sink) { el.sink.textContent = (Math.max(0, sink) / 10).toFixed(1); last.sink = sink; }
    set2('dsink', Math.max(0, pr.sink));
    // The band with hysteresis and a hold (0047): colour, word, ring and buzz change once, not every frame at an edge.
    const status = t === undefined ? pr.status : steadyStatus(band, pr, t);
    if (status !== last.status) {
      root.dataset.status = status;
      mat.color.setHex(COLORS[status]);
      onStatus?.(status, last.status);
      last.status = status;
    }
    // What the band asks of you: roof up first, then the brake. On one thumb there's no roll or brake to
    // press, only the pad: the band asks for it (0133) until LAND flies, then says so (0188).
    const word = stateWord(status, pr.upY, thumb, land, wrecked);
    if (word !== last.word) { el.state.textContent = word; last.word = word; }
    const tg = Math.round(pr.profileSink * rateK() * 2);
    if (tg !== last.target) { el.target.textContent = (tg / 2).toFixed(1); last.target = tg; }
    set2('dtarget', pr.profileSink);
    const ttg = Number.isFinite(pr.tGround) ? Math.round(pr.tGround * 10) : 999;
    if (ttg !== last.ttg) { el.ttg.textContent = ttg >= 999 ? '–' : (ttg / 10).toFixed(1); last.ttg = ttg; }
    // The tape.
    const by = Math.round(Math.min(TAPE_MAX, pr.brakeBy) * 2);
    if (by !== last.brake) {
      const y = yOf(by / 2);
      el.brakeLine.setAttribute('y1', y); el.brakeLine.setAttribute('y2', y);
      el.fill.setAttribute('y', y); el.fill.setAttribute('height', String(Math.max(0, TAPE_H - Number(y))));
      const up = pr.brakeBy > TAPE_MAX;
      brakeWord.textContent = up ? 'BRAKE ↑' : 'BRAKE';
      brakeDist.textContent = up ? '' : ` ${Math.ceil(pr.brakeBy * lenK())} ${lenUnit()} · ${Math.ceil(pr.brakeBy * uk('len', true))} ${uu('len', true)}`;
      // The label over its tick, but never on the scale's labels: the tick stays true, the label moves.
      if (!geo.ok && !geo.tried) measure();
      el.brakeLbl.setAttribute('y', (geo.ok ? brakeLabelY(Number(y), geo) : Number(y) - 6).toFixed(1));
      last.brake = by;
    }
    const ch = Math.round(Math.min(TAPE_MAX, h) * 4);
    if (ch !== last.car) {
      el.car.setAttribute('transform', `translate(0 ${yOf(ch / 4)})`);
      const hs = h * lenK();
      el.carLbl.textContent = hs >= 10 ? Math.round(hs).toString() : hs.toFixed(1);
      last.car = ch;
    }
    // Gas: what the stop costs, as a tick on the tank bar.
    const need = Math.round((pr.gasNeed / CAR.airMass) * 100);
    if (need !== last.need) { el.need.style.transform = `translateX(${Math.min(100, need)}%)`; el.need.style.opacity = '1'; last.need = need; }
    const low = pr.gas < pr.gasNeed;
    if (low !== last.low) { el.tank.classList.toggle('low', low); last.low = low; }
    // Roll-out cue: the way round and how far; LET GO once the car will coast the rest within a
    // reaction time at the rate it's turning. Once shown, LET GO stays while the car keeps turning
    // the right way (0047: it flapped with ROLL as the rate wobbled about the lead).
    const deg = Math.abs(pr.rollOut) * 180 / Math.PI;
    // The cue as a number (0 none, 1 LEVEL, 2 LET GO, ±(5..180) roll that way): text only on change.
    let cue = 0;
    // Body roll rate has the stick's sign (+ = rolling right), so it's turning the right way
    // when it matches the roll-out's sign.
    const rate = rollRate(car), toward = Math.sign(rate) === Math.sign(pr.rollOut);
    if (deg > 12) {
      const lead = Math.min(ROLL_RATE, Math.abs(rate)) * REACTION;
      const letGo = last.cue === 2 ? toward && Math.abs(rate) > 0.5 : toward && Math.abs(rate) > 1 && lead > Math.abs(pr.rollOut) * 0.9;
      cue = letGo ? 2 : (pr.rollOut > 0 ? 1 : -1) * Math.round(deg / 5) * 5;
    } else if (level) cue = 1;
    else if (last.cue === 2 && deg > 6 && toward && Math.abs(rate) > 0.5) cue = 2;
    if (cue !== last.cue) {
      el.cue.textContent = cue === 0 ? '' : cue === 1 ? 'LEVEL' : cue === 2 ? 'LET GO' : `ROLL ${cue > 0 ? '→' : '←'} ${Math.abs(cue)}°`;
      el.cue.dataset.kind = cue === 2 ? 'go' : cue === 1 ? 'ok' : cue ? 'roll' : '';
      last.cue = cue;
    }
    // The touchdown marker.
    mk.position.x = pr.landX; mk.position.z = pr.landZ;
    const s = 0.8 + Math.min(1.2, pr.tLand * 0.12);
    mk.scale.set(s, s, s);
  }

  // `status()`: the band as shown (steady), for the HUD's other live cues (the one-thumb pad, the coach's pointer).
  return { update, show, prediction: pr, status: () => last.status || pr.status, marker: mk };
}

// The state box's word: what the band asks of you, roof up first, then the brake (keyboard, pad, classic
// touch, Advanced). On one thumb, whatever it asks is the pad's own action (0133), until LAND flies (0188).
// A wreck (the valves shut, 0378) asks nothing: the box calls it.
export function stateWord(status, upY, thumb = false, land = false, wrecked = false) {
  if (wrecked) return WRECK_WORD;
  if (status === 'green') return 'On profile';
  if (thumb) return land ? THUMB_LANDING : THUMB_WORD;
  return upY < 0.85 ? 'Roll out · now' : status === 'amber' ? 'Brake' : 'Too fast';
}

// Where BRAKE's label stands on the descent tape (0055): its baseline, in the tape's units (y down, 0 m at
// TAPE_H). It sits 6 units over its tick, unless that puts it on a scale label: near the ground it stays
// `gap` above "0 ft" (the top of its box, `zeroTop`), near the top `gap` below "100" (`topBottom`). `asc` and
// `desc` are the label's own extent above and below its baseline.
// Where over-the-tick would reach "100", it goes under its tick instead (never across its own line).
export function brakeLabelY(tick, { asc, desc, topBottom, zeroTop }, gap = 2) {
  const want = tick - 6, lo = topBottom + gap + asc, hi = zeroTop - gap - desc;
  if (lo > hi) return want;   // a tape too short for three labels: leave it where it was
  return Math.min(hi, want >= lo ? want : Math.max(lo, tick + gap + asc));
}

// Roll rate about the car's long axis (rad/s): angular velocity · forward.
function rollRate(c) {
  const q = c.quat, w = c.angVel;
  // forward = q · (0,0,1)
  const fx = 2 * (q.x * q.z + q.w * q.y), fy = 2 * (q.y * q.z - q.w * q.x), fz = 1 - 2 * (q.x * q.x + q.y * q.y);
  return w.x * fx + w.y * fy + w.z * fz;
}
