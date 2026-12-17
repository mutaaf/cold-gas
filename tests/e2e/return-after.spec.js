import { test, expect } from '@playwright/test';

// 0365: a returning visit says what it came back after. A decided Jump (landed or wrecked) and a Post each write one local
// flag (coldgas_last_end: kind|UTC day); the next visit on a later UTC day counts `visit-return` and exactly one
// `return-landed|wreck|post` beside it, once, and clears the flag. The next day is the page's clock moved a day on.
test.slow();

const DAY = 86_400_000;
const ready = (page) => page.waitForFunction(() => window.__coldgas?.physicsReady?.(), null, { timeout: 60_000 });
const counts = (page) => page.evaluate(() => {
  const p = window.__coldgas.obs.plays;
  return { new: p['visit-new'] || 0, back: p['visit-return'] || 0, landed: p['return-landed'] || 0, wreck: p['return-wreck'] || 0, post: p['return-post'] || 0 };
});
const flag = (page) => page.evaluate(() => localStorage.getItem('coldgas_last_end'));
const today = (page) => page.evaluate(() => new Date().toISOString().slice(0, 10));

const nextDay = (page) => page.addInitScript((off) => {   // each one moves the page's clock a further day on
  const D = Date;
  class Later extends D { constructor(...a) { super(...(a.length ? a : [D.now() + off])); } static now() { return D.now() + off; } }
  globalThis.Date = Later;
}, DAY);
// The player's own landed Jump (flown by the reference pilot, handed back before its card).
async function land(page) {
  await page.evaluate(() => {
    const g = window.__coldgas;
    g.stage.render = () => {};
    g.startRun('jump'); g.S.autopilot = g.createAutopilot(g.stage.course); g.skipCountdown();
    for (let i = 0; i < 4000 && g.S.run.phase !== 'done'; i++) g.liveStep(0.05);
    g.S.autopilot = null;
    g.fastForward();
  });
  await page.waitForFunction(() => window.__coldgas.S.mode === 'results', null, { timeout: 30_000 });
}
// The day the flag carries (read from the flag itself, so a UTC midnight mid-test can't split it).
async function flagDay(page, kind) {
  const f = await flag(page);
  expect(f).toMatch(new RegExp(`^${kind}\\|\\d{4}-\\d{2}-\\d{2}$`));
  return f.split('|')[1];
}

test('1280×720: a landing, then the next UTC day: return-landed; a landing and a Post, then the next day: return-post; a second load counts neither', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/\/api\/scores$/, (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    const dry = route.request().postDataJSON()?.dry === true;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rank: dry ? 1 : 3, ...(dry ? { dry: true } : {}), card: { total: 94 }, course: 'show', tier: 'assist' }) });
  });
  await page.route(/\/api\/judge\/stream$/, (route) => route.abort());
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/coldgas/?gfx=low');
  await ready(page);
  expect(await counts(page)).toEqual({ new: 1, back: 0, landed: 0, wreck: 0, post: 0 });
  expect(await flag(page)).toBe(null);

  // Day N: a landing, nothing posted.
  await land(page);
  const dayN = await flagDay(page, 'landed');

  // Day N+1: a return after a landing.
  await nextDay(page);
  await page.reload();
  await ready(page);
  expect(await today(page)).not.toBe(dayN);
  expect(await counts(page)).toEqual({ new: 0, back: 1, landed: 1, wreck: 0, post: 0 });
  expect(await flag(page)).toBe(null);

  // Still day N+1: a landing, then a Post: the last end is the Post.
  await land(page);
  const dayN1 = await flagDay(page, 'landed');
  const btn = page.locator('[data-r-post-btn]');
  await expect(btn).toBeVisible();
  await btn.click();
  await expect(page.locator('[data-r-submit-msg]')).toHaveText('Posted · #3 today', { timeout: 10_000 });
  expect(await flag(page)).toBe(`post|${dayN1}`);

  // Day N+2: a return after a Post.
  await nextDay(page);
  await page.reload();
  await ready(page);
  expect(await counts(page)).toEqual({ new: 0, back: 1, landed: 0, wreck: 0, post: 1 });
  expect(await flag(page)).toBe(null);

  // A second load the same day: not a return, and no flag to count.
  await page.reload();
  await ready(page);
  expect(await counts(page)).toEqual({ new: 0, back: 0, landed: 0, wreck: 0, post: 0 });
  expect(errors).toEqual([]);
});
