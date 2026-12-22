import { test, expect } from '@playwright/test';
import { metDaily } from './met-daily.js';

// 0491: on a hang Daily the ledge counts the Daily's wait before it calls for the tap. The page clock is on 2026-12-26 (the
// Show's hang day, src/daily.js), on a device that has met a Daily before (so it gets the day's goal, not 0477's starter).
// One thumb at 390×844: stopped on the ledge, the cue line reads "Daily: wait · 2", then "· 1", then "On the ledge · tap to
// let go"; a tap then meets the Daily. A Retry the same day (met) shows the ledge as it always was. The keys at 1280×720 get
// the same count on their own line. The sim is stepped from the test on the live clock (as first-jump.spec.js does); the cue
// line holds a message 400 ms of wall clock (src/ui.js CUE_HOLD), so each read lets that hold pass
// and waits for the line to stay put for 0.5 s.
test.slow();

const DAY = new Date('2026-12-26T15:00:00Z');

async function boot(browser, use) {
  const ctx = await browser.newContext(use);
  await metDaily(ctx);
  await ctx.addInitScript(() => { try { localStorage.setItem('coldgas_guide', 'skip'); localStorage.setItem('coldgas_howto', 'seen'); } catch { /* blocked */ } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.clock.setFixedTime(DAY);
  await page.route('**/coldgas/api/**', (r) => r.abort());
  await page.goto('/coldgas/?gfx=low');
  await page.waitForFunction(() => window.__coldgas?.physicsReady?.(), null, { timeout: 90_000 });
  return { ctx, page, errors };
}

// A Jump on one thumb to the ledge: held up the curl, lifted as the car stops. Then the cue line is read (after its hold)
// at the stop, 1 s of sim later, and when the Daily's wait is over; the thumb taps then, holds to land, and the run goes to
// its sheet. Returns the lines read and the card's facts.
const thumbJump = (page) => page.evaluate(() => {
  const g = window.__coldgas, S = g.S, th = g.thumb, cue = document.querySelector('[data-cue]');
  const readCue = () => { const t0 = performance.now(); let txt = '', since = t0; do { const t = performance.now() + 100; while (performance.now() < t) { /* the cue's hold */ } g.liveStep(0); const now = cue.classList.contains('on') ? cue.textContent : ''; if (now !== txt) { txt = now; since = performance.now(); } } while ((performance.now() - t0 < 650 || performance.now() - since < 500 || /^Tip:/.test(txt)) && performance.now() - t0 < 5000); return txt; };
  S.holdLive = true;
  g.startRun('jump');
  g.skipCountdown();
  const step = () => g.liveStep(1 / 240);
  const pad = () => [document.querySelector('[data-thumb-verb]').textContent, document.querySelector('[data-thumb-act]').textContent].join(' · ');
  th.down();
  // On the ledge (the line's "on the ledge" from 92 % up the curl) and still rolling: the count is already up (review).
  for (let i = 0; i < 240 * 60 && S.mode === 'live' && !(S.run.phase === 'ramp' && S.run.t.progress >= 0.93); i++) step();
  th.up();
  const v = S.run.car.vel, rollingV = Math.hypot(v.x, v.y, v.z);
  const lines = { hangDay: S.hangDay, rolling: readCue(), rollingV, rollingPad: pad() };
  for (let i = 0; i < 240 * 60 && S.mode === 'live' && !(S.run.phase === 'ramp' && S.run.hang && S.run.offTicks > 0); i++) step();
  lines.stop = readCue();
  lines.stopPad = pad();
  const stopTick = S.run.tick;
  while (S.run.t.invertedTime < 7 - 0.69 - 0.5) step();   // half a second before the count ends
  lines.oneS = readCue();
  // The count ends where a tap meets 7 s: 7 − 0.69 s upside down so far (src/hang-daily.js AFTER_THUMB). One tick before,
  // the line still counts; at it, the ledge's usual words.
  while (S.run.phase === 'ramp' && S.run.t.invertedTime + 1 / 240 < 7 - 0.69 - 1e-9) step();
  lines.last = readCue();
  step();
  lines.waitS = (S.run.tick - stopTick) / 240;
  lines.after = readCue();
  lines.afterPad = pad();
  th.down();   // the tap, then held: Assist lands it (held from the tap)
  for (let i = 0; i < 240 * 60 && S.mode === 'live' && !S.card; i++) step();
  th.up();
  for (let i = 0; i < 4000 && S.mode !== 'results'; i++) g.liveStep(0.1);
  S.holdLive = false;
  return { lines, invertedS: S.card?.facts?.invertedS, crashed: S.card?.facts?.crashed, mode: S.mode };
});

test('one thumb on a hang day: the ledge counts the Daily\'s wait, a tap at its end meets it, and a met day\'s ledge is as before', async ({ browser }) => {
  const { ctx, page, errors } = await boot(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  expect(await page.evaluate(() => document.querySelector('[data-title-extra] .xc-goal')?.textContent)).toMatch(/Hang upside down 7 s/);
  const first = await thumbJump(page);
  expect(first.lines.hangDay).toBe('hang-show');
  expect(first.lines.rollingV).toBeGreaterThan(0.3);   // read while the car still rolls to its stop
  expect(first.lines.rolling).toMatch(/^Daily: wait · [23]$/);
  expect(first.lines.rollingPad).toBe('Wait · Daily');
  expect(first.lines.stop).toMatch(/^Daily: wait · [23]$/);   // (lifted at 93 %, the car stops sooner)
  expect(first.lines.stopPad).toBe('Wait · Daily');
  expect(first.lines.oneS).toBe('Daily: wait · 1');
  expect(first.lines.last).toBe('Daily: wait · 1');
  expect(first.lines.after).toBe('On the ledge · tap to let go');
  expect(first.lines.afterPad).toBe('Tap · Let go');
  expect(first.lines.waitS).toBeGreaterThan(1.3);
  expect(first.lines.waitS).toBeLessThan(2.5);   // from the stop (≈ 1.6 s with the thumb lifted at the stop)
  expect(first.mode).toBe('results');
  expect(first.crashed).toBe(false);
  expect(first.invertedS).toBeGreaterThanOrEqual(7);
  await expect(page.locator('[data-daily-result]')).toContainText('Daily ✓');
  expect((await page.evaluate(() => window.__coldgas.obs.payload().play))['daily-done']).toBe(1);

  // Met today: the next run's ledge says what it always said, from the stop.
  const again = await thumbJump(page);
  expect(again.lines.hangDay).toBe(null);
  expect(again.lines.stop).toBe('On the ledge · tap to let go');
  expect(again.lines.stopPad).toBe('Tap · Let go');
  expect(errors).toEqual([]);
  await ctx.close();
});

test('keys on a hang day: the same count on the keyboard\'s line at 1280×720, then RELEASE', async ({ browser }) => {
  const { ctx, page, errors } = await boot(browser, { viewport: { width: 1280, height: 720 } });
  await page.evaluate(() => { const g = window.__coldgas; g.setTier('assist'); window.__coldgas.S.holdLive = true; g.startRun('jump'); g.skipCountdown(); });
  await page.waitForFunction(() => window.__coldgas.S.mode === 'live', null, { timeout: 30_000 });
  await page.keyboard.down('ArrowUp');   // a real key: the device is now the keyboard
  const r = await page.evaluate(() => {
    const g = window.__coldgas, S = g.S, cue = document.querySelector('[data-cue]');
    const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
    const readCue = () => { const t0 = performance.now(); let txt = '', since = t0; do { const t = performance.now() + 100; while (performance.now() < t) { /* the cue's hold */ } g.liveStep(0); const now = cue.classList.contains('on') ? cue.textContent : ''; if (now !== txt) { txt = now; since = performance.now(); } } while ((performance.now() - t0 < 650 || performance.now() - since < 500 || /^Tip:/.test(txt)) && performance.now() - t0 < 5000); return txt; };
    const step = () => g.liveStep(1 / 240);
    // A keys player's climb (scripts/human-show.mjs): ↑ held on the flat, then feathered to a crawl up the curl (≈ 4 m/s);
    // on the ledge ↑ off and ↓ held: the car stops and stays (let go of ↓, it rolls on).
    let up = true;
    for (let i = 0; i < 240 * 60 && S.mode === 'live' && !(S.run.phase === 'ramp' && S.run.t.progress >= 0.92); i++) {
      const v = Math.hypot(S.run.car.vel.x, S.run.car.vel.y, S.run.car.vel.z), want = S.run.phase === 'drive' ? v < 5.5 : v < 4;
      if (want !== up && i % 24 === 0) { key(want ? 'keydown' : 'keyup', 'ArrowUp'); up = want; }
      step();
    }
    key('keyup', 'ArrowUp'); key('keydown', 'ArrowDown');
    for (let i = 0; i < 240 * 10 && S.mode === 'live' && !(S.run.hang && S.run.offTicks > 0); i++) step();
    const out = { hangDay: S.hangDay, hang: S.run.hang, stop: readCue() };
    // By hand the count asks for the whole 7 s on the ledge (src/hang-daily.js AFTER_HAND): one tick before, still counting.
    while (S.run.hang && S.run.t.invertedTime + 1 / 240 < 7 - 1e-9) step();
    out.last = readCue();
    step();
    out.inverted = S.run.t.invertedTime;
    out.after = readCue();
    key('keyup', 'ArrowDown');
    S.holdLive = false;
    return out;
  });
  await page.keyboard.up('ArrowUp');
  expect(r.hangDay).toBe('hang-show');
  expect(r.hang).toBe(true);
  expect(r.stop).toMatch(/^Daily: wait · [23]$/);
  expect(r.last).toBe('Daily: wait · 1');
  expect(r.inverted).toBeGreaterThan(7 - 1e-9);   // by hand the whole hang is on the ledge (src/hang-daily.js)
  expect(r.after).toMatch(/^(Upside down on the ledge · .*to let go|Let go now: press Space)$/);   // (a newcomer's live pointer, 0079)
  expect(errors).toEqual([]);
  await ctx.close();
});
