import { test, expect } from '@playwright/test';

// 0494: a newcomer's first run-up that nobody touches. On a guided first Jump on one thumb, at 4 s of the run's live
// clock with the thumb never down, the pad pulses once (0123's data-nudge) and the cue reads "Hold the pad" for 2 s,
// then the guide's own line comes back. A thumb down first, or a Jump with the guide skipped, gets neither. Nothing
// reaches the sim. The live clock is held and stepped from the page (S.holdLive), so a slow runner can't skew it.
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

async function boot(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { if (!localStorage.getItem('coldgas_howto')) localStorage.setItem('coldgas_howto', 'new'); });
  await page.goto('/coldgas/?gfx=low');
  await page.waitForFunction(() => window.__coldgas?.physicsReady?.(), null, { timeout: 60_000 });
  await page.evaluate(() => {
    const g = window.__coldgas;
    g.stage.render = () => {};
    const pad = document.querySelector('[data-onethumb]'), cue = document.querySelector('[data-cue]');
    window.__pulses = 0; window.__cued = 0; delete window.__pressed;
    // The nudge's line exactly (with the Skip chip's text), not the unguided pad's "Hold the pad to climb".
    new MutationObserver(() => { if (pad.hasAttribute('data-nudge')) window.__pulses++; }).observe(pad, { attributes: true, attributeFilter: ['data-nudge'] });
    new MutationObserver(() => { if (/^Hold the pad(Skip)?$/.test(cue.textContent)) window.__cued++; }).observe(cue, { childList: true, subtree: true, characterData: true });
  });
  return errors;
}
// Start a Jump on the held live clock; `press` = the live second the thumb goes down (and up 0.2 s later), or never.
const start = (page) => page.evaluate(() => {
  const g = window.__coldgas;
  g.S.holdLive = true; g.setTier('assist'); g.startRun('jump'); g.skipCountdown();
  window.__pulses = 0; window.__cued = 0; delete window.__pressed; window.__n0 = g.S.nudge.n;
  return { guide: !!g.S.guide, from: g.S.guideFrom };
});
const stepTo = (page, s, press = -1) => page.evaluate(({ s, press }) => {
  const g = window.__coldgas, S = g.S;
  while ((S.run.tick - S.startTick) / 240 < s) {
    const t = (S.run.tick - S.startTick) / 240;
    if (press >= 0 && t >= press && !g.thumb.held && !window.__pressed) { g.thumb.down(); window.__pressed = t; }
    if (window.__pressed !== undefined && g.thumb.held && t >= window.__pressed + 0.2) g.thumb.up();
    const n = S.nudge.n;
    g.liveStep(0.05);
    // The pulse as drawn, the frame it fires (it lives 400 ms of wall clock): the breath must not hide it (review).
    if (S.nudge.n !== n) window.__anim = getComputedStyle(document.querySelector('[data-onethumb]')).animationName;
  }
  return { log: S.run.inputLog.length, pulses: S.nudge.n - window.__n0, cued: window.__cued };
}, { s, press });
// Let the cue line's 400 ms wall-clock hold pass, then one frame that steps no tick (the cue is asked for each frame), and
// read what the line shows.
const cueText = async (page) => { await page.waitForTimeout(500); return page.evaluate(() => { window.__coldgas.liveStep(0); const c = document.querySelector('[data-cue]'); return c.classList.contains('on') ? c.textContent : ''; }); };

test('an untouched first run-up pulses the pad once at 4 s and says "Hold the pad" for 2 s', async ({ browser }) => {
  const page = await browser.newPage(PHONE);
  const errors = await boot(page);
  expect(await start(page)).toEqual({ guide: true, from: 0 });
  const before = await stepTo(page, 3.8);
  expect(before).toMatchObject({ pulses: 0 });
  expect(await cueText(page)).toMatch(/^Hold to go/);
  const at = await stepTo(page, 4.1);
  expect(at).toMatchObject({ pulses: 1, log: before.log });   // nothing reached the sim
  expect(await page.evaluate(() => [window.__pulses, window.__anim])).toEqual([1, 'thumbnudge']);   // drawn, not the breath
  expect(await cueText(page)).toMatch(/^Hold the pad(Skip)?$/);
  expect(await page.locator('[data-cue] [data-guide-skip]').count()).toBe(1);   // Skip still rides the first hint
  // 2 s of live ticks later the guide's own line is back; no second pulse for the rest of the run-up.
  const after = await stepTo(page, 9);
  expect(after).toMatchObject({ pulses: 1, log: before.log });
  expect(await page.evaluate(() => [window.__pulses, window.__cued > 0])).toEqual([1, true]);
  expect(await cueText(page)).toMatch(/^Hold to go/);
  expect(errors).toEqual([]);
  await page.close();
});

test('a thumb down before 4 s, or a Jump with the guide skipped, gets no pulse and no "Hold the pad"', async ({ browser }) => {
  const page = await browser.newPage(PHONE);
  const errors = await boot(page);
  await start(page);
  expect(await stepTo(page, 7, 2)).toMatchObject({ pulses: 0 });
  expect(await page.evaluate(() => [window.__pulses, window.__cued])).toEqual([0, 0]);
  // A returning player's Jump: the guide skipped for good.
  await page.evaluate(() => { localStorage.setItem('coldgas_guide', 'skip'); window.__coldgas.S.holdLive = false; window.__coldgas.toTitle(); });
  expect((await start(page)).guide).toBe(false);
  expect(await stepTo(page, 7)).toMatchObject({ pulses: 0 });
  expect(await page.evaluate(() => [window.__pulses, window.__cued])).toEqual([0, 0]);
  expect(errors).toEqual([]);
  await page.close();
});
