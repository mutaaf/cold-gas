import { test, expect } from '@playwright/test';

// A flaky network, a stale deploy and a server that never answers (0040, 0048, 0042's heal part):
// the game never reloads into an offline page, recovers from a deploy exactly once, keeps the
// judges' 35 s promise when their chunk stalls, and every request has a deadline, a cancel and a
// single flight.
const ready = (page, timeout = 60_000) => page.waitForFunction(() => window.__coldgas?.physicsReady?.(), null, { timeout });
const watch = (page) => {
  const errors = [], navs = [];   // navs: every page load (a reload adds one; history.replaceState doesn't)
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('load', () => navs.push(page.url()));
  return { errors, navs };
};
// The built index.html, as the server would send it after a deploy (a different entry hash).
async function newBuildHtml(page) {
  const res = await page.request.get('/coldgas/');
  return (await res.text()).replace(/assets\/index-[\w-]+\.js/, 'assets/index-NEWBUILD.js');
}
// Only the probe's fetch of the HTML (no-store), not the page's own navigation.
const probeRoute = (page, handler) => page.route((url) => url.pathname === '/coldgas/', (route) => (route.request().resourceType() === 'fetch' ? handler(route) : route.continue()));

test('offline, an optional chunk that fails (the rocket backdrop) never reloads the page; the title still plays', async ({ page, context }) => {
  const seen = watch(page);
  let rocketAborted = false;
  // The lazy backdrop chunk (fetched after the title is up; the shared rocket-* chunk loads with the
  // entry and must pass): the network drops as it's asked for.
  await page.route(/\/assets\/rocket-[\w-]+\.js$/, async (route) => {
    const wired = await page.evaluate(() => !!window.__coldgas?.physicsReady?.()).catch(() => false);
    if (!wired) return route.continue();
    await context.setOffline(true);
    rocketAborted = true;
    return route.abort('internetdisconnected');
  });
  await page.goto('/coldgas/?gfx=low');
  await ready(page);
  await expect.poll(() => rocketAborted, { timeout: 60_000 }).toBe(true);
  // The heal saw it and chose not to reload (offline).
  await expect.poll(() => page.evaluate(() => window.__coldgas.obs.snapshot().recoveries.some((r) => r.kind === 'reload' && !r.ok && /offline/.test(r.detail))), { timeout: 10_000 }).toBe(true);
  await page.waitForTimeout(2500);   // the old heal reloaded 1.2 s after the failure
  expect(seen.navs).toHaveLength(1);
  // Playable: Jump starts a run.
  await page.locator('[data-start]').click();
  await page.waitForFunction(() => ['countdown', 'live'].includes(window.__coldgas.S.mode), null, { timeout: 15_000 });
  expect(seen.errors).toEqual([]);   // no unhandled rejection
  await context.setOffline(false);
});

test('a lazy chunk 404s after a deploy: exactly one reload into the new build, then it works', async ({ page }) => {
  test.slow();   // boots the game twice on software GL (before and after the reload)
  const seen = watch(page);
  const html = await newBuildHtml(page);
  await probeRoute(page, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: html }));
  await page.route(/\/assets\/drive-[\w-]+\.js$/, (route) => {
    // The old build's chunk is gone (its modulepreload and the import both 404) until the reload.
    if (seen.navs.length < 2) return route.fulfill({ status: 404, body: 'gone' });
    return route.continue();
  });
  await page.goto('/coldgas/?gfx=low');
  await ready(page);
  await page.evaluate(() => { document.querySelector('[data-play-more]').open = true; });   // More ways to play (the title's disclosure)
  await page.locator('[data-drive-open]').click();
  // The heal probes, sees a new build and reloads once.
  await expect.poll(() => seen.navs.length, { timeout: 20_000 }).toBe(2);
  await ready(page, 60_000);
  // The new page works: Free Drive opens.
  await page.evaluate(() => { document.querySelector('[data-play-more]').open = true; });   // More ways to play (the title's disclosure)
  await page.locator('[data-drive-open]').click();
  await expect(page.locator('.fd-card').first()).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(2000);
  expect(seen.navs).toHaveLength(2);   // no second reload
});

test('the same build answers (it was the network): a failed lazy chunk does not reload', async ({ page }) => {
  const seen = watch(page);
  await page.route(/\/assets\/drive-[\w-]+\.js$/, (route) => route.abort('connectionreset'));
  await page.goto('/coldgas/?gfx=low');
  await ready(page);
  await page.evaluate(() => { document.querySelector('[data-play-more]').open = true; });   // More ways to play (the title's disclosure)
  await page.locator('[data-drive-open]').click();
  await expect.poll(() => page.evaluate(() => window.__coldgas.obs.snapshot().recoveries.some((r) => r.kind === 'reload' && /same build/.test(r.detail))), { timeout: 15_000,
    message: await page.evaluate(() => JSON.stringify(window.__coldgas.obs.snapshot().recoveries)) }).toBe(true);
  await page.waitForTimeout(2000);
  expect(seen.navs).toHaveLength(1);
  // One failed import is one report.
  const lazy = await page.evaluate(() => window.__coldgas.obs.snapshot().errors.filter((e) => e.kind === 'lazy'));
  expect(lazy.reduce((a, e) => a + e.n, 0)).toBe(1);
});

test("the judges' chunk stalls forever: local lines land by the 35 s deadline, and the next title checks the build", async ({ page }) => {
  test.slow();   // waits out the judges' 35 s deadline in real time
  await page.route(/\/assets\/theatre-[\w-]+\.js$/, () => { /* never answers */ });
  await page.goto('/coldgas/?gfx=low');
  await ready(page);
  await page.evaluate(() => { window.__coldgas.startRun('jump'); window.__coldgas.fastForward(); });
  await page.waitForFunction(() => window.__coldgas.S.mode === 'results', null, { timeout: 30_000 });
  const t0 = Date.now();
  await page.waitForFunction(() => window.__coldgas.S.words?.source === 'local', null, { timeout: 40_000 });
  expect(Date.now() - t0).toBeLessThan(37_000);
  await expect(page.locator('[data-judge="engineer"] .quote')).not.toBeEmpty({ timeout: 5000 });
  expect(await page.evaluate(() => window.__coldgas.heal.stale)).toMatch(/judges/);
  expect(await page.evaluate(() => window.__coldgas.obs.breaker('judge').state)).toBe('closed');   // not the judges' fault
  // Back to the title: the build is checked (same build here: no reload).
  await page.evaluate(() => window.__coldgas.toTitle());
  await expect.poll(() => page.evaluate(() => window.__coldgas.obs.snapshot().recoveries.some((r) => r.kind === 'reload' && /judges/.test(r.detail))), { timeout: 15_000 }).toBe(true);
  expect(await page.evaluate(() => window.__coldgas.heal.stale)).toBe('');
});

test('a road that never answers: an error card within 20 s, then Drive works again; Back cancels a load (phone)', async ({ browser }) => {
  test.slow();   // waits out the road's 12 s deadline in real time, then builds a road on software GL
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  let stall = true;
  await page.route(/\/roads\/[\w-]+\.bin\.gz$/, (route) => (stall ? undefined : route.continue()));
  await page.goto('/coldgas/?gfx=low');
  await ready(page);
  await page.evaluate(() => { document.querySelector('[data-play-more]').open = true; });   // More ways to play (the title's disclosure)
  await page.locator('[data-drive-open]').tap();
  await page.locator('.fd-card[data-road="stelvio"]').tap();
  const t0 = Date.now();
  await page.locator('[data-fd-go]').tap();
  await expect(page.locator('[data-fd-load-label]')).toHaveText(/Couldn’t load this road/, { timeout: 20_000 });
  expect(Date.now() - t0).toBeLessThan(20_000);
  // Drive works again: a second press starts a new load (not blocked by the first).
  await expect(page.locator('[data-fd-go]')).toBeEnabled({ timeout: 5000 });
  await page.locator('[data-fd-go]').tap();
  await expect(page.locator('[data-fd-load-label]')).toHaveText(/Fetching the road/);
  // Back while loading cancels it: the picker closes and the drive never starts.
  await page.locator('[data-fd-back]').tap();
  await expect(page.locator('[data-drive-picker]')).toBeHidden();
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.__coldgas.drive.active)).toBe(false);
  expect(await page.evaluate(() => window.__coldgas.drive.state.loading)).toBe(false);
  await expect(page.locator('[data-screen="title"]')).toBeVisible();
  // And once the road answers, it drives.
  stall = false;
  await page.evaluate(() => { document.querySelector('[data-play-more]').open = true; });   // More ways to play (the title's disclosure)
  await page.locator('[data-drive-open]').tap();
  await page.locator('[data-fd-go]').tap();
  await page.waitForFunction(() => window.__coldgas.drive.active, null, { timeout: 90_000 });
  await page.close();
});

test('board: a slow Today asked first never overwrites All time asked after it', async ({ page }) => {
  const row = (ini, total) => ({ initials: ini, verdict: 'Clean', facts: { rollDeg: 360, sink: 0.5 }, total });
  await page.route(/\/api\/scores\?board=today/, async (route) => {
    await new Promise((r) => setTimeout(r, 2500));
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rows: [row('TOD', 50)] }) }).catch(() => {});
  });
  await page.route(/\/api\/scores\?board=all/, (route) => route.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify({ rows: [row('ALL', 90), { initials: 'BAD', facts: null }, null] }) }));
  await page.goto('/coldgas/?gfx=low');
  await ready(page);
  await page.locator('[data-board-open]').click();
  await page.locator('[data-board="all"]').click();
  await expect(page.locator('[data-board-rows] .ini')).toHaveText(['ALL']);   // the malformed rows are skipped
  await page.waitForTimeout(3500);   // the slow Today has answered by now (or been cancelled)
  await expect(page.locator('[data-board-rows] .ini')).toHaveText(['ALL']);
  await expect(page.locator('[data-board="all"]')).toHaveAttribute('aria-pressed', 'true');
});

// Post sits beside Retry (audit 2026-10-30): the first time, three letters right there; a double click posts once,
// the rank shows inline, and the body is the run's log and telemetry, never a score. Before the post (0141), one dry
// request per run names the rank it would get on the button; it isn't a post.
test('double-click Post posts once, with the run\'s telemetry and no score', async ({ page }) => {
  test.setTimeout(150_000);   // a whole flight stepped in the page on software GL
  let posts = 0, sent = null, drys = 0, drySent = null;
  await page.route(/\/api\/scores$/, async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    if (route.request().postDataJSON()?.dry === true) {
      drys++;
      drySent = route.request().postDataJSON();
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rank: 1, dry: true, card: { total: 94 }, course: 'show', tier: 'assist' }) });
    }
    posts++;
    sent = route.request().postDataJSON();
    await new Promise((r) => setTimeout(r, 800));
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rank: 3, card: { total: 94 }, course: 'show', tier: 'assist' }) });
  });
  await page.route(/\/api\/judge\/stream$/, (route) => route.abort());
  await page.goto('/coldgas/?gfx=low');
  await ready(page);
  // A jump of the player's own, flown by the reference pilot (a board jump: it lands).
  await page.evaluate(() => {
    const g = window.__coldgas;
    g.startRun('jump'); g.S.autopilot = g.createAutopilot(g.stage.course); g.skipCountdown();
    for (let i = 0; i < 4000 && g.S.run.phase !== 'done'; i++) g.liveStep(0.05);
    g.S.autopilot = null;
    g.fastForward();
  });
  await page.waitForFunction(() => window.__coldgas.S.mode === 'results', null, { timeout: 30_000 });
  // (On a desktop the theatre plays beside the sheet; Post is reachable while it does.)
  const btn = page.locator('[data-r-post-btn]');
  await expect(btn).toBeVisible();
  // 0364: nothing remembered on this device, so the button carries the crew's three suggested letters.
  await expect(btn).toHaveText(/^Post · [A-Z]{3} · would be #1 today$/, { timeout: 10_000 });
  const suggestion = (await btn.textContent()).slice(7, 10);
  expect(drySent).toMatchObject({ course: 'show', dry: true });
  expect(drySent).not.toHaveProperty('total');
  expect(drySent).not.toHaveProperty('initials');
  // Change opens the field on the suggestion, selected: typing replaces it.
  await page.locator('[data-r-post-edit]').click();
  const input = page.locator('#initials');
  await expect(input).toBeFocused();
  expect(await input.evaluate((el) => [el.value, el.selectionStart, el.selectionEnd])).toEqual([suggestion, 0, 3]);
  await page.keyboard.type('abc');
  await expect(input).toHaveValue('ABC');
  await expect(btn).toHaveText('Post · would be #1 today');
  await btn.dblclick();
  await expect(page.locator('[data-r-submit-msg]')).toHaveText('Posted · #3 today', { timeout: 10_000 });
  await expect(btn).toBeHidden();
  expect(posts).toBe(1);
  expect(drys).toBe(1);
  expect(sent).toMatchObject({ initials: 'ABC', course: 'show' });
  expect(sent).not.toHaveProperty('dry');
  expect(sent.t.course).toBe('show');
  expect(Array.isArray(sent.log)).toBe(true);
  expect(sent).not.toHaveProperty('total');
  expect(sent).not.toHaveProperty('assist');
  // Remembered: the next jump's sheet offers "Post · ABC" in one tap.
  expect(await page.evaluate(() => localStorage.getItem('coldgas_initials'))).toBe('ABC');
});

// Home with an unposted board jump asks once, inline (no browser dialog); Leave goes, a second Home goes at once.
// Escape on the results never goes Home.
test('Home asks once before an unposted board jump is left; Escape stays', async ({ page }) => {
  test.setTimeout(240_000);   // two whole flights stepped in the page on software GL
  page.on('dialog', () => { throw new Error('no browser dialogs'); });
  await page.route(/\/api\/judge\/stream$/, (route) => route.abort());
  await page.goto('/coldgas/?gfx=low');
  await ready(page);
  const flyJump = () => page.evaluate(() => {
    const g = window.__coldgas;
    g.startRun('jump'); g.S.autopilot = g.createAutopilot(g.stage.course); g.skipCountdown();
    for (let i = 0; i < 4000 && g.S.run.phase !== 'done'; i++) g.liveStep(0.05);
    g.S.autopilot = null;
    g.fastForward();
  });
  await flyJump();
  await page.waitForFunction(() => window.__coldgas.S.mode === 'results', null, { timeout: 30_000 });
  await page.keyboard.press('Escape');
  expect(['results', 'replay']).toContain(await page.evaluate(() => window.__coldgas.S.mode));
  await page.locator('.results .top-actions-row [data-home]').click();
  await expect(page.locator('[data-leave]')).toBeVisible();
  // 0364: nothing remembered yet, so the question's Post names the button's suggested letters, the ones it would send.
  const shown = (await page.locator('[data-r-post-ini]').textContent()).slice(3);
  expect(shown).toMatch(/^[A-Z]{3}$/);
  await expect(page.locator('[data-leave-post]')).toHaveText(`Post · ${shown}`);
  expect(['results', 'replay']).toContain(await page.evaluate(() => window.__coldgas.S.mode));
  await page.keyboard.press('Escape');   // closes the question, stays
  await expect(page.locator('[data-leave]')).toBeHidden();
  expect(['results', 'replay']).toContain(await page.evaluate(() => window.__coldgas.S.mode));
  await page.keyboard.press('KeyH');      // asked once already: H goes
  expect(await page.evaluate(() => window.__coldgas.S.mode)).toBe('title');
  // A second jump: the question, then Leave. (0364: initials remembered on this device win over any suggestion.)
  await page.evaluate(() => localStorage.setItem('coldgas_initials', 'XYZ'));
  await flyJump();
  await page.waitForFunction(() => window.__coldgas.S.mode === 'results', null, { timeout: 30_000 });
  await expect(page.locator('[data-r-post-btn]')).toHaveText(/^Post · XYZ/);
  await page.locator('.results .top-actions-row [data-home]').click();
  await page.locator('[data-leave-go]').click();
  expect(await page.evaluate(() => window.__coldgas.S.mode)).toBe('title');
});

test('the boot watchdog offers a reload when the game never wires its title', async ({ page }) => {
  test.slow();   // waits out the watchdog's 15 s
  await page.route(/\/assets\/index-[\w-]+\.js$/, (route) => route.abort('connectionreset'));
  await page.goto('/coldgas/');
  const offer = page.locator('[data-boot-watchdog]');
  await expect(offer).toBeVisible({ timeout: 20_000 });
  await expect(offer).toContainText(/problem while starting|longer than it should/);
  await expect(offer.locator('button')).toHaveText('Reload');
  await page.unroute(/\/assets\/index-[\w-]+\.js$/);
  await offer.locator('button').click();
  await ready(page);
  await expect(page.locator('[data-boot-watchdog]')).toHaveCount(0);
});

test('a WebGL context lost while the tab is hidden: no reload, however long it stays hidden', async ({ page }) => {
  test.slow();   // 20 s hidden in real time, then a restore that recompiles every shader on software GL
  const seen = watch(page);
  await page.goto('/coldgas/?gfx=low');
  await ready(page);
  await page.evaluate(() => {
    const ext = window.__coldgas.stage.renderer.getContext().getExtension('WEBGL_lose_context');
    window.__realRestore = ext.restoreContext.bind(ext);
    ext.restoreContext = () => {};   // a GPU that doesn't come back by itself
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
    ext.loseContext();
  });
  await expect.poll(() => page.evaluate(() => window.__coldgas.obs.glLost)).toBe(true);
  await page.waitForTimeout(20_000);
  expect(seen.navs).toHaveLength(1);
  expect(await page.evaluate(() => window.__coldgas.obs.snapshot().recoveries.some((r) => r.kind === 'reload'))).toBe(false);
  // Visible again, the context comes back and the stage is rebuilt.
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
    window.__realRestore();
  });
  await expect.poll(() => page.evaluate(() => window.__coldgas.obs.glLost), { timeout: 20_000 }).toBe(false);
  expect(seen.navs).toHaveLength(1);
});
