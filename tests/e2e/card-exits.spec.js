import { test, expect } from '@playwright/test';

// 0303: the funnel says what a landed player pressed on the results card: Next jump (`card-next`) or Home (`card-home`),
// beside `retry` and `share`, which already count. Only from the card of a landed Jump: never from a wreck's card, the
// pause sheet or the HUD's quick Home. Runs are stepped from the test (next-jump.spec.js's fly): the reference autopilot
// flies the Jump to its card (a landing), or full throttle with no release (a wreck).
test.slow();

async function boot(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/coldgas/?gfx=low');
  await page.waitForFunction(() => window.__coldgas?.physicsReady?.(), null, { timeout: 60_000 });
  await page.evaluate(() => { window.__coldgas.stage.render = () => {}; });
  return errors;
}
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
const counts = (page) => page.evaluate(() => {
  const p = window.__coldgas.obs.plays;
  return { next: p['card-next'] || 0, home: p['card-home'] || 0 };
});
// "Leave without posting?" (src/post.js) asks once before an unposted board jump is thrown away: leave.
async function leaveIfAsked(page) {
  const go = page.locator('[data-leave-go]');
  if (await go.isVisible().catch(() => false)) await go.click();
}
const atTitle = (page) => page.waitForFunction(() => window.__coldgas.S.mode === 'title');
const inRun = (page) => page.waitForFunction(() => ['countdown', 'live'].includes(window.__coldgas.S.mode));

test('1280×720 keyboard: Next jump and Home from a landed card count once each; N and H too; a wreck card counts neither', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors = await boot(page);
  expect(await counts(page)).toEqual({ next: 0, home: 0 });

  // Landed → Next jump (the button): one card-next.
  expect((await fly(page)).landed).toBe(true);
  await page.locator('.results [data-next]').click();
  await inRun(page);
  expect(await counts(page)).toEqual({ next: 1, home: 0 });

  // Landed → Home (the card's button): one card-home, also through the leave question if it asks.
  expect((await fly(page)).landed).toBe(true);
  await page.locator('.results .top-actions-row [data-home]').click();
  await leaveIfAsked(page);
  await atTitle(page);
  expect(await counts(page)).toEqual({ next: 1, home: 1 });

  // Landed → N and H on the keyboard.
  expect((await fly(page)).landed).toBe(true);
  await page.keyboard.press('KeyN');
  await inRun(page);
  expect(await counts(page)).toEqual({ next: 2, home: 1 });
  expect((await fly(page)).landed).toBe(true);
  await page.keyboard.press('KeyH');
  await leaveIfAsked(page);
  await atTitle(page);
  expect(await counts(page)).toEqual({ next: 2, home: 2 });

  // A wreck's card: Home and H count nothing.
  expect((await fly(page, { crash: true })).landed).toBe(false);
  await page.locator('.results .top-actions-row [data-home]').click();
  await leaveIfAsked(page);
  await atTitle(page);
  expect((await fly(page, { crash: true })).landed).toBe(false);
  await page.keyboard.press('KeyH');
  await leaveIfAsked(page);
  await atTitle(page);
  expect(await counts(page)).toEqual({ next: 2, home: 2 });

  // Mid-run: the pause sheet's Home and H count nothing.
  await page.evaluate(() => { const g = window.__coldgas; g.startRun('jump', true); g.skipCountdown(); });
  await inRun(page);
  await page.keyboard.press('KeyH');
  await atTitle(page);
  await page.evaluate(() => { const g = window.__coldgas; g.startRun('jump', true); g.skipCountdown(); });
  await inRun(page);
  await page.locator('[data-pause]').first().click();
  await page.locator('[data-screen="pause"] [data-home]').click();
  await atTitle(page);
  expect(await counts(page)).toEqual({ next: 2, home: 2 });
  expect(errors).toEqual([]);
});

test('390×844 touch: a tap on Next jump and on Home from a landed card count once each', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const errors = await boot(page);
  expect((await fly(page)).landed).toBe(true);
  await page.locator('.results [data-next]').tap();
  await inRun(page);
  expect(await counts(page)).toEqual({ next: 1, home: 0 });
  expect((await fly(page)).landed).toBe(true);
  await page.locator('.results .top-actions-row [data-home]').tap();
  await leaveIfAsked(page);
  await atTitle(page);
  expect(await counts(page)).toEqual({ next: 1, home: 1 });
  // The replay's peek (the sheet folded down on a phone) has its own Home: it counts too.
  expect((await fly(page)).landed).toBe(true);
  await page.locator('.results .top-actions-row [data-replay]').tap();
  await expect(page.locator('.results [data-peek]')).toBeVisible();
  await page.locator('.results .peek [data-home]').tap();
  await leaveIfAsked(page);
  await atTitle(page);
  expect(await counts(page)).toEqual({ next: 1, home: 2 });
  expect(errors).toEqual([]);
  await page.close();
});

// The Jump flown by the reference, then handed to the player before the card (network.spec.js's): a board jump.
async function flyOwn(page) {
  await page.evaluate(() => {
    const g = window.__coldgas;
    g.startRun('jump'); g.S.autopilot = g.createAutopilot(g.stage.course); g.skipCountdown();
    for (let i = 0; i < 4000 && g.S.run.phase !== 'done'; i++) g.liveStep(0.05);
    g.S.autopilot = null;   // the player's own run from here (an autopilot's run is never offered the board)
    g.fastForward();
  });
  await page.waitForFunction(() => window.__coldgas.S.mode === 'results', null, { timeout: 30_000 });
  await page.keyboard.press('Escape');   // the theatre, if it opened, back to its strip
}
// "Leave without posting?" (src/post.js): the player's own landed board jump asks once before Home throws it away. Home
// counts only when the player really leaves: not when the question opens, not when Escape keeps them on the card.
test('Home through "Leave without posting?" counts once, and only on Leave', async ({ page }) => {
  test.setTimeout(240_000);   // two whole flights stepped in the page on software GL (network.spec.js's)
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.route(/\/api\/judge\/stream$/, (route) => route.abort());   // network.spec.js's: no panel call in the way
  const errors = await boot(page);
  await flyOwn(page);
  await page.locator('.results .top-actions-row [data-home]').click();
  await expect(page.locator('[data-leave]')).toBeVisible();
  expect(await counts(page)).toEqual({ next: 0, home: 0 });
  await page.keyboard.press('Escape');   // closes the question, stays on the card
  await expect(page.locator('[data-leave]')).toBeHidden();
  expect(await counts(page)).toEqual({ next: 0, home: 0 });
  await page.keyboard.press('KeyH');   // asked once already: H goes
  await atTitle(page);
  expect(await counts(page)).toEqual({ next: 0, home: 1 });
  // A second jump: the question, then Leave.
  await flyOwn(page);
  await page.locator('.results .top-actions-row [data-home]').click();
  await expect(page.locator('[data-leave]')).toBeVisible();
  expect(await counts(page)).toEqual({ next: 0, home: 1 });
  await page.locator('[data-leave-go]').click();
  await atTitle(page);
  expect(await counts(page)).toEqual({ next: 0, home: 2 });
  expect(errors).toEqual([]);
});
