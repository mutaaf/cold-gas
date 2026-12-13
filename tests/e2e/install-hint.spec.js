import { test, expect } from '@playwright/test';

// 0171: after a second landed run the results offer "Add to Home Screen" once, quietly: Install over a captured
// beforeinstallprompt (Chromium, fired here by the test), the share words on iOS Safari. Never after one landing or a
// wreck, never twice. Runs are stepped from the test (card-exits.spec.js's fly): the reference autopilot flies the Jump
// to a landing, or full throttle with no release wrecks it. The device's landings are seeded to keep the flights few.
test.slow();

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';

async function boot(page, { landings = 0, prompt = false } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((n) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('coldgas_landings', String(n)); sessionStorage.setItem('seeded', '1'); } }, landings);
  await page.goto('/coldgas/?gfx=low');
  await page.waitForFunction(() => window.__coldgas?.physicsReady?.(), null, { timeout: 60_000 });
  await page.evaluate(() => { window.__coldgas.stage.render = () => {}; window.__prompted = 0; });
  if (prompt) await offer(page);
  return errors;
}
// What Chromium hands a page it finds installable (each prompt can be used once, so a fresh one per check).
const offer = (page) => page.evaluate(() => {
  const e = new Event('beforeinstallprompt', { cancelable: true });
  e.prompt = () => { window.__prompted = (window.__prompted || 0) + 1; return Promise.resolve(); };
  e.userChoice = Promise.resolve({ outcome: 'dismissed', platform: 'web' });
  dispatchEvent(e);
});
const stored = (page) => page.evaluate(() => localStorage.getItem('coldgas_install_hint'));
const fly = (page, { crash = false } = {}) => page.evaluate(({ crash }) => {
  const g = window.__coldgas, S = g.S;
  S.holdLive = true;
  g.startRun('jump', true);
  S.autopilot = crash ? () => ({ throttle: 1, assist: 1 }) : g.createAutopilot(g.stage.course);
  g.skipCountdown();
  for (let i = 0; i < 4000 && !S.card; i++) g.liveStep(0.1);
  S.autopilot = null;
  for (let i = 0; i < 4000 && S.mode !== 'results'; i++) g.liveStep(0.1);
  S.holdLive = false;
  return { landed: !!S.card.facts.jumped && !S.card.facts.crashed, mode: S.mode };
}, { crash });
const plays = (page) => page.evaluate(() => {
  const p = window.__coldgas.obs.plays;
  return { shown: p['install-hint-shown'] || 0, tap: p['install-tap'] || 0 };
});
const hint = (page) => page.locator('.results [data-install-hint]');

test('1280×720 keyboard: no line after one landing or a wreck; Install on the second landing, once; never on a third', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors = await boot(page, { prompt: true });

  expect((await fly(page)).landed).toBe(true);   // the first landing on this device
  await expect(hint(page)).toBeHidden();
  expect((await fly(page, { crash: true })).landed).toBe(false);   // a wreck: never
  await expect(hint(page)).toBeHidden();

  expect((await fly(page)).landed).toBe(true);   // the second landing
  await expect(hint(page)).toBeVisible();
  const go = hint(page).locator('[data-install-go]');
  await expect(go).toBeVisible();
  const box = await go.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
  await expect.poll(() => stored(page)).toBe('shown');   // seen once it has been on screen through its dwell
  await expect.poll(() => plays(page)).toEqual({ shown: 1, tap: 0 });

  await go.focus();   // the keyboard path
  await page.keyboard.press('Enter');
  await expect(hint(page)).toBeHidden();
  await expect(page.locator('.results [data-next]')).toBeFocused();   // focus goes to the sheet's first action, not <body>
  expect(await page.evaluate(() => window.__prompted)).toBe(1);
  expect(await plays(page)).toEqual({ shown: 1, tap: 1 });

  await offer(page);   // installable again: only the remembered flag keeps it away
  expect((await fly(page)).landed).toBe(true);   // a third: nothing
  await expect(hint(page)).toBeHidden();
  expect(await plays(page)).toEqual({ shown: 1, tap: 1 });

  // A reload with the flag kept and a fresh prompt: still nothing.
  await page.reload();
  await page.waitForFunction(() => window.__coldgas?.physicsReady?.(), null, { timeout: 60_000 });
  await page.evaluate(() => { window.__coldgas.stage.render = () => {}; });
  await offer(page);
  expect((await fly(page)).landed).toBe(true);
  await expect(hint(page)).toBeHidden();
  expect(errors).toEqual([]);
});

test('390×844 iPhone Safari: the share words on the second landing, Got it remembers it; standalone never sees it', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, userAgent: IPHONE });
  const page = await ctx.newPage();
  const errors = await boot(page, { landings: 1 });
  expect((await fly(page)).landed).toBe(true);
  await expect(hint(page)).toBeVisible();
  await expect(hint(page).locator('[data-install-text]')).toHaveText('Share → Add to Home Screen');
  await expect(hint(page).locator('[data-install-go]')).toBeHidden();
  const x = hint(page).locator('[data-install-x]');
  await expect(x).toHaveText('Got it');
  const box = await x.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
  const vw = await page.evaluate(() => document.documentElement.clientWidth);
  // Inside the 16 px gutters once the sheet and the line's rise have settled (mid-motion it can sit a hair off).
  await expect.poll(async () => { const b = await hint(page).boundingBox(); return b.x >= 16 && b.x + b.width <= vw - 16; }, { timeout: 10_000 }).toBe(true);
  await x.tap();
  await expect(hint(page)).toBeHidden();
  expect(await stored(page)).toBe('dismissed');
  expect(errors).toEqual([]);
  await ctx.close();

  // Already on the home screen (iOS's navigator.standalone): nothing, even on a later landing.
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, userAgent: IPHONE });
  const p2 = await ctx2.newPage();
  await p2.addInitScript(() => { Object.defineProperty(navigator, 'standalone', { value: true, configurable: true }); });
  await boot(p2, { landings: 3 });
  expect((await fly(p2)).landed).toBe(true);
  await expect(hint(p2)).toBeHidden();
  await ctx2.close();
});
