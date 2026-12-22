import { test, expect } from '@playwright/test';

// 0493: on keys the guided first jump teaches the lean onto the pad. A desktop newcomer who did what every line said ("Hold ↑
// to go", "Keep holding ↑", "Space to let go", "Let go of ↑") was told nothing more, auto-land set the car down 15 m off the
// mark, and the first sheet read "Off the mark" 70.3. Now, upright in the air above 5 m with the HUD's touchdown marker off
// the 7 m ring, the line names the one key that carries the touchdown to the pad (0496: "↓: nose up to pad" on a long flight)
// and goes at the first ↑ or ↓. A newcomer who leans the nose toward the
// marker as it says (human-show.mjs's `steer: marker` along the run: tap toward it, look, tap again) lands nearer; one who
// ignores it lands as before. (The nose only: a held roll key over the row wrecks, src/guide.js.) The keys are real key events on the page (src/input.js reads window's keydown/keyup); the live clock is the test's.
test.slow();

const DESK = { viewport: { width: 1280, height: 720 } };

async function boot(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { if (!localStorage.getItem('coldgas_howto')) localStorage.setItem('coldgas_howto', 'new'); });
  await page.goto('/coldgas/?gfx=low');
  await page.waitForFunction(() => window.__coldgas?.physicsReady?.(), null, { timeout: 60_000 });
  await page.evaluate(() => { window.__coldgas.stage.render = () => {}; });
  await page.keyboard.press('KeyG'); await page.keyboard.press('KeyG');   // the device is the keyboard
  return errors;
}

const flyKeys = (page, { lean }) => page.evaluate(({ lean }) => {
  const g = window.__coldgas, S = g.S, pad = { x: 0, z: -30 }   // courses.js SHOW.pad;
  const cue = document.querySelector('[data-cue]');
  const key = (code, down) => dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true }));
  const seen = [];
  let aimCue = '', aimAt = null, leaned = 0;
  const note = () => {
    const s = S.guide?.shown || '';
    if (s && seen.at(-1) !== s) seen.push(s);
    if (s === 'aim' && !aimAt) {
      const c = S.run.car;
      aimAt = { h: +(c.pos.y).toFixed(1), upY: +(1 - 2 * (c.quat.x * c.quat.x + c.quat.z * c.quat.z)).toFixed(2), autoLand: c.autoLand > 0 };
      const t = performance.now() + 450; while (performance.now() < t) { /* the cue line's 400 ms hold, as a person reads it */ }
      g.liveStep(0);
      aimCue = cue.classList.contains('on') ? cue.textContent : '';
    }
  };
  const step = (n = 1) => { for (let i = 0; i < n && S.mode === 'live'; i++) { g.liveStep(0.05); note(); } };
  S.holdLive = true;
  g.startRun('jump'); g.skipCountdown();
  key('ArrowUp', true); step();
  // "Keep holding ↑" up the curl; "Space to let go" on the ledge, taken after a person's reaction.
  for (let i = 0; i < 2000 && S.mode === 'live' && S.guide?.shown !== 'tap'; i++) step();
  step(6);
  key('Space', true); step(2); key('Space', false);
  key('ArrowUp', false);   // "Let go of ↑"
  // In the air. The lean, when the line asks for it: a reaction later, tap toward the HUD's touchdown marker (0.3 s on, 0.3 s
  // off: tap, look, tap), nose down to carry further, roll to slide sideways, until 2.5 m up; the car upright.
  let dueAt = -1;
  const held = { pitch: '' };
  const hold = (axis, code) => { if (held[axis] === code) return; if (held[axis]) key(held[axis], false); held[axis] = code; if (code) key(code, true); };
  for (let i = 0; i < 4000 && S.mode === 'live' && !S.card; i++) {
    step();
    if (dueAt < 0 && lean && S.run.phase === 'air' && S.guide?.shown === 'aim') dueAt = S.run.tick;
    const c = S.run.car, h = c.pos.y - 0.4, upY = 1 - 2 * (c.quat.x * c.quat.x + c.quat.z * c.quat.z);   // SPEC.comHeight
    const since = S.run.tick - dueAt;
    if (dueAt < 0 || S.run.phase !== 'air' || since < 72 || h < 2.5 || upY < 0.7) { hold('pitch', ''); continue; }
    const pr = g.landing.prediction, q = c.quat;
    const fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y);   // the nose, on the ground plane
    const ez = pad.z - pr.landZ, ex = pad.x - pr.landX;
    const along = ez * fz + ex * fx;
    const on = Math.floor((since - 72) / 72) % 2 === 0;   // tap, look, tap
    // 0496: the key is the one the line names (parsed off the line, not the marker); the marker only says when to stop: a
    // tap while the touchdown is still on the side the line was read for.
    const named = aimCue.startsWith('↓') ? 'ArrowDown' : aimCue.startsWith('↑') ? 'ArrowUp' : '';
    const stillOff = named === 'ArrowDown' ? along < -2.5 : named === 'ArrowUp' ? along > 2.5 : false;
    hold('pitch', on && stillOff ? named : '');
    if (held.pitch) leaned++;
  }
  hold('pitch', '');
  for (let i = 0; i < 4000 && S.mode !== 'results'; i++) g.liveStep(0.1);
  S.holdLive = false;
  const card = S.card;
  return { seen, aimCue, aimAt, leaned, landed: !!card?.facts.jumped && !card.facts.crashed, miss: card?.facts.padMiss, total: card?.total, verdict: card?.verdict, guideAimDone: !!(S.guide && S.guide.done & (1 << S.guide.steps.indexOf('aim'))) };
}, { lean });

test('keys, a first visit on the Show: the lean names its key in the air, and a newcomer who presses it lands nearer the mark for more', async ({ browser }) => {
  test.setTimeout(600_000);   // two SwiftShader boots and two whole flights (LESSONS 2026-11-03: a boot can take 67 s)
  const runs = {};
  for (const lean of [false, true]) {
    const page = await browser.newPage(DESK);
    const errors = await boot(page);
    runs[lean] = await flyKeys(page, { lean });
    console.log(JSON.stringify({ lean, ...runs[lean] }));
    expect(runs[lean].seen).toContain('aim');
    // 0496: the newcomer's Assist flight lands long (the critic's prediction at the first press: 10.7–12.2 m past along the
    // nose), so the line names ↓, nose up; ↑ there flew it 21.8 m off.
    expect(runs[lean].aimCue).toBe('↓: nose up to pad');
    expect(runs[lean].aimAt.h).toBeGreaterThan(5);
    expect(runs[lean].aimAt.upY).toBeGreaterThanOrEqual(0.85);
    expect(runs[lean].landed).toBe(true);
    expect(runs[lean].guideAimDone).toBe(lean);   // done by ↑/↓, and only by one
    expect(errors).toEqual([]);
    await page.close();
  }
  // Ignoring it is still a choice: the run lands as before 0493 (13.5 m, 71.3 here; production 15 m, 70.3).
  expect(runs.false.miss).toBeGreaterThan(10);
  expect(runs.false.total).toBeLessThan(80);
  expect(runs.true.miss).toBeLessThanOrEqual(7);              // inside the outer ring (before: 15 m)
  expect(runs.true.total).toBeGreaterThanOrEqual(80);         // Bronze
  expect(runs.true.miss).toBeLessThan(runs.false.miss - 5);
  expect(runs.true.total).toBeGreaterThan(runs.false.total);
});
