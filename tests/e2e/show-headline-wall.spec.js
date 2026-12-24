import { test, expect } from '@playwright/test';

// 0497: on a Show sheet the model's headline "TOTAL FAILURE ON THE WALL" names the wrong event (the brief calls the
// Show's curl "the Wall": 0195, frozen). The sheet shows the game's own headline instead, the receipt says why, and the
// remarks that call the curl the wall stay. Three no-climb Show runs on a phone, as the critic's newcomer flew them.
const ready = (page) => page.waitForFunction(() => window.__coldgas?.physicsReady?.(), null, { timeout: 90_000 });
const sse = () => {
  const ev = (e, d) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`;
  const words = { headline: 'TOTAL FAILURE ON THE WALL', engineer: 'It never got onto the wall.', coordinator: 'Stuck on the wall, no climb.', designer: 'Nothing to judge up there.', source: 'ai' };
  return ev('verify', { ticks: 2400, ms: 30, card: { total: 12 } })
    + ev('prompt', { provider: 'edge', providerLabel: 'Free', vendor: 'Workers AI', model: '@cf/test/model', where: 'Cloudflare edge', system: 's', user: 'u', inTokensEst: 600 })
    + ev('token', { t: 'HEADLINE: TOTAL FAILURE ON THE WALL' })
    + ev('done', { words, inTokens: 600, outTokens: 30, ttftMs: 300, totalMs: 900, tokensPerSec: 40, neurons: 13, costUsd: null });
};

test('a Show sheet never headlines "the Wall" (390×844 touch, three no-climb runs)', async ({ browser }, info) => {
  test.slow();   // three judged runs on software GL
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await page.route('**/coldgas/api/judge/stream', (route) => route.fulfill({ status: 200, contentType: 'text/event-stream', body: sse() }));
  await page.goto('/coldgas/?gfx=low&course=show');
  await ready(page);
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => { window.__prevCall = window.__coldgas.S.callMeta; });
    // Nothing pressed: the car never reaches the curl.
    await page.evaluate(() => { window.__coldgas.startRun('jump'); });
    await page.waitForFunction(() => ['countdown', 'live'].includes(window.__coldgas.S.mode), null, { timeout: 60_000 });
    await page.evaluate(() => window.__coldgas.fastForward());
    await page.waitForFunction(() => window.__coldgas.S.mode === 'results', null, { timeout: 60_000 });
    await page.waitForFunction(() => { const S = window.__coldgas.S; return S.callMeta && S.callMeta !== window.__prevCall && S.callMeta.ok === true && S.words?.source === 'ai'; }, null, { timeout: 90_000 });
    const sheet = await page.evaluate(() => ({ course: window.__coldgas.S.card?.facts?.course, headline: document.querySelector('[data-r-headline]').textContent, words: window.__coldgas.S.words }));
    expect(sheet.course).toBe('show');
    expect(sheet.headline).not.toMatch(/\bwall\b/i);
    expect(sheet.words.headline).not.toMatch(/\bwall\b/i);
    // The remarks that call the curl the wall are the model's, kept.
    expect(sheet.words.coordinator).toBe('Stuck on the wall, no climb.');
    await expect(page.locator('[data-receipt]')).toContainText('named the wrong event');
    // 0498: the game's own lines on the same sheet (WHAT HAPPENED, NEXT RUN, the facts) call the curl the curl.
    const own = await page.evaluate(() => ({
      coach: document.querySelector('[data-coach-items]')?.textContent || '',
      facts: document.querySelector('[data-r-facts]')?.textContent || '',
      pointer: document.querySelector('[data-pointer-text]')?.textContent || '',
    }));
    expect(own.coach).toContain('Never reached the curl');
    expect(own.coach).toContain('You stopped before the curl.');
    for (const [k, v] of Object.entries(own)) expect(v, k).not.toMatch(/\bthe wall\b/i);
    await page.screenshot({ path: info.outputPath(`show-sheet-${i + 1}.png`) });
  }
  await page.close();
});
