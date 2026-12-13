import { test, expect, devices } from '@playwright/test';

// 0037 → 0097: an iPhone or iPad (Safari caps hardwareConcurrency, has no deviceMemory) boots 'high', the
// desktop's look (shadows 2048, the film look, the pixel-ratio cap of 2), with edge anti-aliasing after the
// output pass, and obs labels an iPad a tablet.
const ready = (page) => page.waitForFunction(() => window.__coldgas?.stage?.ready, null, { timeout: 60_000 });
const fourCores = () => {
  Object.defineProperty(Navigator.prototype, 'hardwareConcurrency', { get: () => 4, configurable: true });
  Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: () => undefined, configurable: true });
};

// How many programs three has when the stage is ready, and after its first frame is on screen (0053).
const firstFramePrograms = () => {
  const watch = setInterval(() => {
    const stage = window.__coldgas?.stage;
    if (!stage?.ready) return;
    clearInterval(watch);
    stage.ready.then(() => {
      const n = () => stage.renderer.info.programs.length;
      const atReady = n();
      // the frame that fades the canvas in, then one more
      const seen = () => (stage.renderer.domElement.classList.contains('on')
        ? requestAnimationFrame(() => { window.__firstFrame = { atReady, afterFirstFrame: n() }; })
        : requestAnimationFrame(seen));
      seen();
    });
  }, 5);
};

for (const [name, dev, kind] of [['iPhone', devices['iPhone 13'], 'phone'], ['iPad', devices['iPad Pro 11'], 'tablet']]) {
  test(`an ${name} with 4 cores boots high, the desktop look, with anti-aliasing`, async ({ browser }) => {
    const { defaultBrowserType, ...opts } = dev;
    // The tier reads the user agent, touch and cores, not the pixel ratio: draw at 1× so software GL
    // is not filling an iPad Pro's 1668×2388 through the high tier's passes (a boot past 60 s on CI).
    const ctx = await browser.newContext({ ...opts, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    // A fresh device: no ledger history to move the tier.
    await page.addInitScript(fourCores);
    await page.addInitScript(firstFramePrograms);
    await page.goto('/coldgas/');
    await ready(page);
    await page.evaluate(() => window.__coldgas.stage.ready);
    // The edge pass is its own small chunk; the film look (a lazy chunk after the backdrop) follows from the tier
    // in scene.js and is shown by docs/shots/0097, so the test doesn't wait for it on software GL (CI's e2e 1/3
    // shard has no minute to spare).
    await expect.poll(() => page.evaluate(() => !!window.__coldgas.stage.aa), { timeout: 30_000 }).toBe(true);
    const got = await page.evaluate(() => ({
      cores: navigator.hardwareConcurrency, tier: window.__coldgas.obs.tier, dc: window.__coldgas.obs.deviceClass,
      aa: !!window.__coldgas.stage.aa, aaKind: window.__coldgas.stage.aaKind, msaa: window.__coldgas.stage.renderer.getContextAttributes().antialias,
      shadow: window.__coldgas.stage.key.shadow.mapSize.x,
    }));
    expect(got.cores).toBe(4);
    expect(got.tier).toBe('high');
    expect(got.shadow).toBe(2048);    // the desktop's shadow map
    expect(got.dc).toMatch(new RegExp(`^${kind}-`));
    expect(got.aa).toBe(true);        // the edge pass after the OutputPass
    expect(got.aaKind).toBe('fxaa');  // the filter the phone flicker probe chose (0097); a desktop draws SMAA
    expect(got.msaa).toBe(false);     // canvas MSAA only where the scene draws to the canvas ('low')
    // 0053: the first visible frame makes no program. The warm-up drew the post passes, the shadow map's depth programs
    // and the edge pass out of sight, a pass per task, so the frame that fades in isn't one long task (5.2 s on
    // SwiftShader before: 2.2 s waiting on the GPU's queue, 12 programs compiled inside it).
    await expect.poll(() => page.evaluate(() => !!window.__firstFrame), { timeout: 30_000 }).toBe(true);
    const fp = await page.evaluate(() => window.__firstFrame);
    expect(fp.atReady).toBeGreaterThan(20);
    expect(fp.afterFirstFrame).toBe(fp.atReady);
    // The beacon keeps to the Worker's classes until it learns 'tablet'.
    expect((await page.evaluate(() => window.__coldgas.obs.payload())).dc).toMatch(/^(phone|desktop)-/);
    await ctx.close();
  });
}

test('the low tier draws to an antialiased canvas, except on a software rasterizer', async ({ page }) => {
  await page.goto('/coldgas/?gfx=low');
  await ready(page);
  // This suite runs on SwiftShader (playwright.config.js), where MSAA costs a third of the frame and
  // 'low' skips it (src/gfx-tier.js). A GPU gets it.
  const r = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return { name: ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '', aa: window.__coldgas.stage.renderer.getContextAttributes().antialias };
  });
  const software = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(r.name);
  expect(r.aa).toBe(!software);
});

// 0179: a refused WebGL context is asked for again, plainly, before the page gives up. The init script refuses
// the stage canvas's webgl2 context `fails` times (the renderer probe's own canvases are left alone).
const refuseStage = (fails) => {
  const get = HTMLCanvasElement.prototype.getContext;
  window.__stageAsks = [];
  HTMLCanvasElement.prototype.getContext = function (kind, attrs) {
    if (this.id === 'stage' && kind === 'webgl2') {
      window.__stageAsks.push(attrs ? { antialias: !!attrs.antialias, power: attrs.powerPreference || '' } : null);
      if (window.__stageAsks.length <= fails) return null;
    }
    return get.call(this, kind, attrs);
  };
};

// One test, two pages (each in its own context), so the e2e shards' cut moves by one test, not two.
test('a refused first context is asked for again, a tier down; refused twice, the message shows once and the beacon says retried', async ({ page, browser, baseURL }) => {
  test.slow();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(refuseStage, 1);
  await page.goto('/coldgas/?gfx=high');
  await ready(page);
  const r = await page.evaluate(() => ({
    asks: window.__stageAsks, tier: window.__coldgas.stage.tier, retried: window.__coldgas.stage.retried,
    obsTier: window.__coldgas.obs.tier, rec: window.__coldgas.obs.payload().rec, errs: window.__coldgas.obs.payload().errs.map((e) => e.msg),
    noscript: !!document.querySelector('p.noscript'),
    // what was granted, not only asked: three's bare probe left a default (MSAA) context on the first canvas, so the
    // retry must be on a fresh one, the only #stage in the page
    granted: window.__coldgas.stage.renderer.getContext().getContextAttributes().antialias,
    stages: document.querySelectorAll('#stage').length, same: document.getElementById('stage') === window.__coldgas.stage.renderer.domElement,
  }));
  // The first ask is today's (high: no canvas MSAA, the discrete GPU preferred); three then asks bare to tell its two
  // errors apart; the retry asks without MSAA or a preference.
  expect(r.asks[0]).toEqual({ antialias: false, power: 'high-performance' });
  expect(r.asks.at(-1)).toEqual({ antialias: false, power: 'default' });   // three's own value when none is asked
  expect(r).toMatchObject({ tier: 'mid', retried: true, obsTier: 'mid', noscript: false, granted: false, stages: 1, same: true });
  expect(r.errs.filter((m) => /WebGL context/.test(m))).toEqual([]);   // a recovered boot is a recovery, not the lost visit's error
  expect(r.rec).toContainEqual({ kind: 'webgl', ok: true });
  expect(errors).toEqual([]);
  await expect(page.locator('[data-screen="title"]')).toBeVisible();
  await page.waitForFunction(() => window.__coldgas?.physicsReady?.(), null, { timeout: 60_000 });
  await page.evaluate(() => window.__coldgas.startRun('jump'));
  await page.waitForFunction(() => ['countdown', 'live'].includes(window.__coldgas.S.mode), null, { timeout: 15_000 });
  await page.close();

  // Both asks refused: the existing message, once, and the beacon's recovery row says the second ask failed too.
  const ctx = await browser.newContext({ baseURL, viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  await p.addInitScript(refuseStage, 99);
  const beacons = [];
  await p.route('**/coldgas/api/obs', (route) => { beacons.push(route.request().postData() || ''); route.fulfill({ status: 204 }); });
  await p.addInitScript(() => { navigator.sendBeacon = (url, body) => { fetch(url, { method: 'POST', body, keepalive: true }).catch(() => {}); return true; }; });
  await p.goto('/coldgas/?obs=1');
  await expect(p.locator('p.noscript')).toHaveCount(1);
  await expect(p.locator('p.noscript')).toHaveText('COLD GAS needs WebGL. Try a current browser.');
  expect(await p.evaluate(() => window.__stageAsks.filter((a) => a?.power === 'default').length)).toBe(1);   // asked again once, plainly
  await expect.poll(() => beacons.length, { timeout: 10_000 }).toBeGreaterThan(0);
  const body = JSON.parse(beacons[0]);
  expect(body.rec).toContainEqual({ kind: 'webgl', ok: false });
  expect(body.errs.some((e) => /WebGL context/.test(e.msg))).toBe(true);
  await ctx.close();
});

// 0084: a phone that asked to save data (navigator.connection.saveData) boots 'low', says why in Health, and warms
// nothing at idle (the judges' chunk, the forge's models); the judges' chunk and Free Drive still load when asked for.
test('data saver on a phone: boots low, prefetches nothing at idle, loads the judges and Free Drive on demand', async ({ browser, baseURL }) => {
  test.slow();
  const ctx = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errors = [], lazy = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/api\//.test(m.text()) && !/404/.test(m.text())) errors.push(m.text()); });
  page.on('request', (r) => { if (/\/assets\/(theatre|forged)-[\w-]+\.js(\?|$)|\/forge\//.test(r.url())) lazy.push(r.url()); });
  await page.addInitScript(() => {
    const conn = { saveData: true, effectiveType: '4g', addEventListener() {}, removeEventListener() {} };
    Object.defineProperty(Navigator.prototype, 'connection', { get: () => conn, configurable: true });
  });
  await page.goto('/coldgas/?forge=1');   // the forge asked for by name: data saver still fetches none of it
  await page.waitForFunction(() => window.__coldgas?.physicsReady?.(), null, { timeout: 60_000 });
  await ready(page);
  await page.evaluate(() => window.__coldgas.stage.ready);   // the idle warm-ups are scheduled from here
  const boot = await page.evaluate(() => ({ tier: window.__coldgas.obs.tier, why: window.__coldgas.obs.tierReason, stage: window.__coldgas.stage.tier }));
  expect(boot.tier).toBe('low');
  expect(boot.stage).toBe('low');
  expect(boot.why).toMatch(/data saver/);
  // Past every idle warm-up's deadline (the judges 4 s, the forge 5 s, the ads' 6 s): nothing was fetched ahead.
  await page.waitForTimeout(8000);
  expect(lazy).toEqual([]);
  expect(await page.evaluate(() => window.__coldgas.judgesReady())).toBe(false);
  // On demand: Free Drive's chunk loads when asked for…
  expect(await page.evaluate(() => window.__coldgas.loadDrive().then((d) => !!d))).toBe(true);
  // …and the judges' chunk as a run starts, in time for its results.
  await page.evaluate(() => window.__coldgas.startRun('jump'));
  await page.waitForFunction(() => window.__coldgas.judgesReady(), null, { timeout: 30_000 });
  expect(lazy.filter((u) => /\/assets\/theatre-/.test(u))).toHaveLength(1);
  expect(lazy.filter((u) => /\/forge\/|forged-/.test(u))).toEqual([]);
  expect(errors).toEqual([]);
  await ctx.close();
});
