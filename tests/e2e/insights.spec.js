import { test, expect } from '@playwright/test';

// 0222: Box Office (the owner's analytics, AGENTS.md §3.3) is off the wire in a run, like Marquee. A stand-in loader
// (served for /boxoffice/v1/insights.js; ?boxoffice= asks for it on localhost) brings a stand-in PostHog that logs each
// recorder call, and a window.boxoffice that logs each event, with the game's mode at that moment. The loader is never in
// the page before the title is up and physics is ready, nor injected in a run; the recorder stops before the first live
// tick and starts again on the results; game_start waits for the results.
test.slow();

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const LOADER = `(() => {
  const mode = () => window.__coldgas?.S?.mode || 'boot';
  const log = window.__bo;
  log.loaded = mode();
  const q = (window.boxoffice && window.boxoffice.q) || [];
  window.boxoffice = { v: 1, track(n, p) { log.events.push([n, mode(), p]); } };
  for (const a of q) window.boxoffice.track(...a);
  // PostHog arrives a moment after the loader, as array.js does.
  setTimeout(() => {
    window.posthog = {
      __loaded: true,
      stopSessionRecording() { log.rec.push(['stop', mode()]); },
      startSessionRecording() { log.rec.push(['start', mode()]); },
      sessionRecordingStarted() { return true; },
    };
  }, 300);
})();`;

async function boot(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    const log = window.__bo = { injected: null, loaded: null, rec: [], events: [] };
    // The moment the loader's tag joins the page: was the title up and physics ready yet, and what was on screen?
    new MutationObserver((ms) => {
      for (const m of ms) for (const n of m.addedNodes) {
        if (n.tagName === 'SCRIPT' && /\/boxoffice\/v1\/insights\.js/.test(n.src || '') && !log.injected) {
          log.injected = { ready: !!window.__coldgas?.physicsReady?.(), mode: window.__coldgas?.S?.mode || 'boot' };
        }
      }
    }).observe(document, { childList: true, subtree: true });
    if (!localStorage.getItem('coldgas_howto')) localStorage.setItem('coldgas_howto', 'new');
  });
  await page.route('**/boxoffice/v1/insights.js', (r) => r.fulfill({ contentType: 'text/javascript', body: LOADER }));
  await page.route('**/coldgas/api/judge/stream', (r) => r.abort());   // local lines, fast
  await page.goto('/coldgas/?gfx=low&boxoffice=1');
  await page.waitForFunction(() => window.__coldgas?.physicsReady?.(), null, { timeout: 60_000 });
  return errors;
}
const bo = (page) => page.evaluate(() => window.__bo);
async function toResults(page) {
  await page.evaluate(() => { window.__coldgas.skipCountdown(); window.__coldgas.fastForward(); });
  await page.waitForFunction(() => window.__coldgas.S.mode === 'results', null, { timeout: 30_000 });
}

test('the loader comes after the title is up; the recorder is off for the run and back on the results', async ({ browser }) => {
  const page = await browser.newPage(PHONE);
  const errors = await boot(page);
  await page.waitForFunction(() => !!window.__bo.loaded && !!window.posthog?.__loaded, null, { timeout: 30_000 });
  let b = await bo(page);
  expect(b.injected).toEqual({ ready: true, mode: 'title' });
  expect(b.rec).toEqual([]);   // the title: PostHog's own default stands
  // The Jump: stopped as the countdown starts, before the first live tick.
  await page.locator('[data-start]').tap();
  await page.waitForFunction(() => ['countdown', 'live'].includes(window.__coldgas.S.mode));
  b = await bo(page);
  expect(b.rec[0]?.[0]).toBe('stop');
  expect(['countdown', 'live']).toContain(b.rec[0][1]);
  await toResults(page);
  b = await bo(page);
  expect(b.rec).toHaveLength(2);
  expect(b.rec[0]).toEqual(['stop', 'countdown']);
  expect(b.rec[1]).toEqual(['start', 'results']);
  // Every event reached Box Office on a calm screen: game_start waited for the results.
  for (const [n, mode] of b.events) expect(['title', 'results'], `${n} sent in ${mode}`).toContain(mode);
  const start = b.events.filter(([n]) => n === 'game_start');
  expect(start).toHaveLength(1);
  expect(start[0][2]).toEqual({ course: 'show', tier: expect.any(String) });
  expect(b.events.filter(([n]) => n === 'game_over')).toHaveLength(1);
  expect(errors).toEqual([]);
  await page.close();
});

test('a Jump made the instant the title appears: the loader waits for the results', async ({ browser }) => {
  const page = await browser.newPage(PHONE);
  // A busy phone: every idle moment comes 3 s late (the loader's can be up to 6 s).
  // Each idle callback logs the mode it ran in, so the test can prove the loader's moment came inside the run.
  await page.addInitScript(() => { window.__idle = []; window.requestIdleCallback = (f) => setTimeout(() => { window.__idle.push(window.__coldgas?.S?.mode || 'boot'); f(); }, 3000); });
  const errors = await boot(page);
  await page.evaluate(() => { window.__coldgas.startRun('jump'); });
  expect((await bo(page)).injected).toBe(null);
  // Held live (the test steps the clock), past the idle moment: it lands in the run, and nothing is injected.
  await page.evaluate(() => { window.__coldgas.S.holdLive = true; window.__coldgas.skipCountdown(); });
  await page.waitForFunction(() => window.__idle.includes('live'), null, { timeout: 20_000 });
  await page.waitForTimeout(2000);   // past the calm window, still in the run
  expect(await page.evaluate(() => window.__coldgas.S.mode)).toBe('live');
  expect((await bo(page)).injected).toBe(null);
  await page.evaluate(() => { window.__coldgas.S.holdLive = false; });
  await toResults(page);
  await page.waitForFunction(() => !!window.__bo.injected);
  expect((await bo(page)).injected).toEqual({ ready: true, mode: 'results' });
  expect(errors).toEqual([]);
  await page.close();
});
