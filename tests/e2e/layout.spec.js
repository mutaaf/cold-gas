import { test, expect } from '@playwright/test';

// The layout floor at the edges of what we ship to (tickets 0033, 0047): the landscape phone's top
// bar and mission block, a 320 px Slide Over column, the iPad title, the desktop keyboard hints,
// and fields that don't make iOS zoom. scripts/hud-audit.mjs and scripts/title-audit.mjs measure
// the whole matrix on screenshots; these are the cheap guards that run on every PR.
const touch = (width, height) => ({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
// Title frames render while the page boots, so a costly title frame slows the boot. Since 0131 the upright iPad's title
// looks down on the lit floor (the car in the band above the panel): 667 ms a frame on software GL against 367 ms
// before, and its boot ran past 60 s on CI twice (#232). 150 s per boot; each test's own timeout caps it first.
const boot = async (page, q = '') => {
  await page.goto(`/coldgas/?gfx=low${q}`);
  await page.waitForFunction(() => !!window.__coldgas?.stage && window.__coldgas.physicsReady(), null, { timeout: 150_000 });
};
const rect = (page, sel) => page.evaluate((sel) => {
  const r = document.querySelector(sel).getBoundingClientRect();
  return { x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height };
}, sel);
const apart = (a, b) => a.r <= b.x + 1 || b.r <= a.x + 1 || a.b <= b.y + 1 || b.b <= a.y + 1;

test('phone landscape: the mission block sits clear of Home and Retry during the Show', async ({ browser }) => {
  test.slow();   // waits on the title's software-GL frames before the run starts
  const page = await browser.newPage(touch(844, 390));
  await boot(page);
  await page.evaluate(async () => { window.__coldgas.startRun('jump'); window.__coldgas.skipCountdown(); });
  await page.waitForFunction(() => window.__coldgas.S.mode === 'live', null, { timeout: 30_000 });
  await expect(page.locator('.quick-home')).toBeVisible();
  await expect(page.locator('.tier-chip')).toBeHidden();   // title settings step aside mid-run
  // 0100: a run shuts pinch-zoom off for the whole page (the menus zoom, the run doesn't).
  expect(await page.evaluate(() => getComputedStyle(document.body).touchAction)).toBe('none');
  // …but the pause sheet zooms like any sheet: the page allows pinch-zoom again while it is up.
  await page.locator('.top [data-pause]').click();
  await expect(page.locator('[data-screen="pause"]')).toBeVisible();
  expect(await page.evaluate(() => getComputedStyle(document.body).touchAction)).toMatch(/pinch-zoom|manipulation/);
  const mission = await rect(page, '[data-hud-box="mission"]'), actions = await rect(page, '.top-actions');
  expect(apart(mission, actions), JSON.stringify({ mission, actions })).toBe(true);
  for (const box of [mission, actions]) expect(box.r).toBeLessThanOrEqual(844);
  await page.close();
});

// 0131: the share of the roadster's projected box (every visible hero mesh's bounding box through the camera) that is
// on screen and outside every title text, button and card box, sampled on a 24 × 24 grid.
const heroClear = (page) => page.evaluate(() => {
  const g = window.__coldgas, cam = g.camera, W = innerWidth, H = innerHeight, c = g.hero.group.position.clone();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  g.hero.group.updateMatrixWorld(true);
  g.hero.group.traverseVisible((o) => {
    const bb = o.isMesh && !o.isInstancedMesh && o.geometry && (o.geometry.boundingBox || (o.geometry.computeBoundingBox(), o.geometry.boundingBox));
    if (!bb) return;
    for (let i = 0; i < 8; i++) {
      c.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).applyMatrix4(o.matrixWorld).project(cam);
      const px = (c.x + 1) / 2 * W, py = (1 - c.y) / 2 * H;
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    }
  });
  const own = (e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
  const boxes = [...document.querySelectorAll('[data-screen="title"] *')]
    .filter((e) => e.matches('button, a, .xc') || own(e))
    .map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
  let free = 0;
  for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) {
    const x = x0 + (x1 - x0) * (i + 0.5) / 24, y = y0 + (y1 - y0) * (j + 0.5) / 24;
    if (x >= 0 && y >= 0 && x <= W && y <= H && !boxes.some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)) free++;
  }
  return { free: free / 576, box: [x0, y0, x1, y1].map(Math.round), band: document.querySelector('[data-screen="title"]').dataset.carBand || '' };
});

test('320 px column: the top bar and the title fit, nothing under the bar; on a phone the car shows beside the title', async ({ browser }) => {
  test.slow();
  const page = await browser.newPage(touch(320, 568));
  await boot(page);
  await page.waitForTimeout(1300);   // the title's rise-in
  const actions = await rect(page, '.top-actions'), wordmark = await rect(page, '.wordmark'), cta = await rect(page, '[data-start]');
  expect(actions.x).toBeGreaterThanOrEqual(0);
  expect(actions.r).toBeLessThanOrEqual(320);
  expect(apart(actions, wordmark), JSON.stringify({ actions, wordmark })).toBe(true);
  expect(cta.b).toBeLessThanOrEqual(568);
  // 0131: the title's panel filled an upright phone and the turntable's car stood behind the Daily card. Now ≥ 60 % of
  // its box is clear of every title box at the phone sizes the ticket names (the same page, resized: the lens refits).
  for (const [w, h] of [[390, 844], [430, 932]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(1500);
    const m = await heroClear(page);
    expect(m.free, `${w}×${h} ${JSON.stringify(m)}`).toBeGreaterThanOrEqual(0.6);
    // 390: the band under the panel. 430×932 is a near tie between the band above the headline and the one below the
    // panel (0131 allows either): with the fine print on two lines, as phones and full Chrome set it, the car stands
    // above, clear (free 1.0); it read 'below' only while the headless shell wrapped the fine print to a third line (0475).
    if (w === 390) expect(m.band, `${w}×${h}`).toBe('below');
    else expect(['above', 'below'], `${w}×${h}`).toContain(m.band);
  }
  // Turned to landscape: the upright fit lets go and the wide title's lens (right of the panel) is back.
  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(() => page.evaluate(() => {
    const v = window.__coldgas.camera.view;
    return `${document.querySelector('[data-screen="title"]').dataset.carBand || ''}|${v?.enabled && v.offsetX < 0}`;
  }), { timeout: 10_000 }).toBe('|true');
  await page.close();
  // And on a first load at 390×844 (fonts, the rise-in and the Daily card all arriving), not only after a resize.
  const fresh = await browser.newPage(touch(390, 844));
  await boot(fresh);
  await expect.poll(async () => (await heroClear(fresh)).free, { timeout: 20_000 }).toBeGreaterThanOrEqual(0.6);
  await fresh.close();
});

// main went red on 758da53: the fresh 390×844 boot above read under 60 % for 20 s on a slow CI runner, never locally (the
// cause there is not known). The fit was measured only on a resize, so a fit taken from a stale state held until the next
// one: here the panel moves without resizing (a transform: no ResizeObserver call), the fit is taken there, then it moves
// back. The framing is checked every TITLE_CHECK s now and fitted again when the car is lost.
test('upright title: a fit taken while the panel stood elsewhere heals by itself, with no resize', async ({ browser }) => {
  test.slow();
  const page = await browser.newPage(touch(390, 844));
  await boot(page);
  await page.waitForTimeout(1500);
  await page.evaluate(() => { document.querySelector('[data-screen="title"]').style.transform = 'translateY(-260px)'; });
  await page.setViewportSize({ width: 391, height: 844 });   // a fit with the panel 260 px up
  await page.waitForTimeout(1000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { document.querySelector('[data-screen="title"]').style.transform = ''; });
  await expect.poll(async () => (await heroClear(page)).free, { timeout: 15_000 }).toBeGreaterThanOrEqual(0.9);
  expect((await heroClear(page)).band).not.toBe('');   // a band, whichever is taller for the panel as it stands
  await page.close();
});

test('iPad title: the spec labels are 11 px or more', async ({ browser }) => {
  const page = await browser.newPage(touch(1024, 1366));
  await boot(page);
  await expect(page.locator('.spec')).toBeVisible();
  const sizes = await page.$$eval('.spec dt', (els) => els.map((e) => parseFloat(getComputedStyle(e).fontSize)));
  expect(sizes.length).toBeGreaterThan(0);
  for (const px of sizes) expect(px).toBeGreaterThanOrEqual(11);
  await page.close();
});

test('desktop: the Home, Retry and Pause key hints are 11 px or more', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await boot(page, '&play=jump');
  await page.waitForFunction(() => window.__coldgas?.S.mode === 'countdown' || window.__coldgas?.S.mode === 'live', null, { timeout: 60_000 });
  const sizes = await page.$$eval('.quick kbd', (els) => els.filter((e) => e.offsetParent).map((e) => parseFloat(getComputedStyle(e).fontSize)));
  expect(sizes.length).toBe(3);
  for (const px of sizes) expect(px).toBeGreaterThanOrEqual(11);
});

// 0100: the same title also lets a low-vision player pinch-zoom (WCAG 1.4.4): no user-scalable=no in the viewport, and
// the page, the title and every sheet allow pinch-zoom (never double-tap zoom), while the stage, the sticks and the nozzle
// pad keep touch-action none. A run shuts zoom off for the whole page (the landscape test above).
test('touch: every field is 16 px or more (iOS zooms into anything smaller), taps do not flash, and the menus pinch-zoom', async ({ browser }) => {
  const page = await browser.newPage(touch(390, 844));
  await boot(page);
  const z = await page.evaluate(() => {
    const ta = (sel) => getComputedStyle(document.querySelector(sel)).touchAction;
    return {
      meta: document.querySelector('meta[name="viewport"]').content,
      body: ta('body'), stage: ta('#stage'), touch: ta('[data-touch]'), pad: ta('[data-nozzle-pad]'),
      sheets: ['title', 'results', 'controls', 'howto', 'assist', 'practice', 'board', 'pause'].map((s) => [s, ta(`[data-screen="${s}"]`)]),
    };
  });
  expect(z.meta).not.toMatch(/user-scalable\s*=\s*(no|0)/);
  const max = /maximum-scale\s*=\s*([\d.]+)/.exec(z.meta);
  if (max) expect(Number(max[1])).toBeGreaterThanOrEqual(2);
  for (const k of ['stage', 'touch', 'pad']) expect(z[k], k).toBe('none');
  const zooms = (v) => /pinch-zoom|manipulation/.test(v);
  for (const [s, v] of [['body', z.body], ...z.sheets]) expect(zooms(v), `${s}: ${v}`).toBe(true);
  const r = await page.evaluate(() => {
    // The lazily built sheets (AI key, Sandbox save, quest wish, endless seed) style their fields
    // with selectors like these; the same global floor has to win over them.
    const host = document.createElement('div');
    host.className = 'ai-field';
    host.innerHTML = '<input type="text"><select><option>a</option></select><textarea></textarea>';
    document.body.append(host);
    const sizes = [...document.querySelectorAll('input, select, textarea')].map((e) => parseFloat(getComputedStyle(e).fontSize));
    const tap = getComputedStyle(document.querySelector('[data-start]')).webkitTapHighlightColor;
    host.remove();
    return { sizes, tap };
  });
  expect(r.sizes.length).toBeGreaterThan(3);
  for (const px of r.sizes) expect(px).toBeGreaterThanOrEqual(16);
  expect(r.tap).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
  await page.close();
});

test('first paint: the mono face is preloaded with the display and text faces', async ({ page }) => {
  const res = await page.goto('/coldgas/?gfx=low');
  const html = await res.text();
  expect(html).toMatch(/<link rel="preload" href="\/coldgas\/assets\/geist-mono-latin-400-normal-[\w-]+\.woff2" as="font"/);
  expect(html).toMatch(/michroma-latin-400-normal/);
});

// 0053: on a phone over cellular the link is the bottleneck. A WASM preload in the HTML put the engine's 1.15 MB on
// the wire beside the entry script, which then landed at 4.7 s instead of 3.4 s (scripts/perf.mjs, Slow 4G) and held
// the title's Jump back by over a second. The engine is asked for by main.js (src/sim/engine-web.js), once the entry is in.
test('first load: the engine WASM is not on the wire until the entry script has landed', async ({ page }) => {
  const res = await page.goto('/coldgas/?gfx=low');
  const html = await res.text();
  expect(html).not.toMatch(/<link\b[^>]*\.wasm/);   // no preload of any kind, in any attribute order
  // The page's own Resource Timing: the entry (the module script index.html names) has its last byte before the
  // WASM is asked for.
  const entry = html.match(/<script type="module"[^>]*src="([^"]+)"/)[1];
  const t = await page.waitForFunction((entry) => {
    const all = performance.getEntriesByType('resource');
    const e = all.find((r) => new URL(r.name).pathname === entry), w = all.find((r) => /\.wasm$/.test(r.name));
    return e && w ? { entryEnd: e.responseEnd, wasmStart: w.startTime } : null;
  }, entry, { timeout: 60_000 }).then((h) => h.jsonValue());
  expect(t.wasmStart).toBeGreaterThanOrEqual(t.entryEnd);
});

// 0503: a sheet still pinch-zoomed at Again holds the countdown until the player pinches out (a run takes no pinch, so a
// zoomed run would be flown blind). The hold leaves pinch-zoom on, says "Pinch out to start" inside the visual viewport,
// never trips the fold pause, and a pinch-out runs the countdown as normal.
test('phone: Again while pinch-zoomed holds the countdown until pinched out', async ({ browser }) => {
  test.slow();
  const page = await browser.newPage(touch(390, 844));
  await page.route('**/coldgas/api/judge/stream', () => {});
  await boot(page);
  const cdp = await page.context().newCDPSession(page);
  await page.evaluate(() => { window.__coldgas.startRun('jump'); window.__coldgas.skipCountdown(); window.__coldgas.fastForward(); });
  await page.waitForFunction(() => window.__coldgas.S.mode === 'results', null, { timeout: 30_000 });
  await expect(page.locator('.results .retry-btn')).toBeVisible();
  const first = await page.evaluate(() => [window.__coldgas.S.run.tick, window.__coldgas.S.card?.total]);
  expect(typeof first[1]).toBe('number');
  // The player zoomed the sheet to read it, then tapped Again without pinching out.
  await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 });
  await page.waitForFunction(() => visualViewport.scale > 1.9);
  await page.evaluate(() => document.querySelector('.results .retry-btn').click());
  const at = () => page.evaluate(() => ({ mode: window.__coldgas.S.mode, countT: window.__coldgas.S.countT, tick: window.__coldgas.S.run?.tick ?? 0,
    fold: document.documentElement.dataset.fold || '', paused: !!window.__coldgas.S.paused, zoomed: document.body.hasAttribute('data-zoomed'),
    touch: getComputedStyle(document.body).touchAction }));
  await page.waitForFunction(() => document.body.hasAttribute('data-zoomed'), null, { timeout: 5_000 });   // set on the next frame
  const a = await at();
  expect(a).toMatchObject({ mode: 'countdown', countT: 0, fold: '', paused: false, zoomed: true });
  expect(a.touch).toMatch(/pinch-zoom|manipulation/);
  for (const sel of ['#stage', '.nozzle-pad']) expect(await page.evaluate((s) => getComputedStyle(document.querySelector(s)).touchAction, sel)).toMatch(/pinch-zoom|manipulation/);
  await page.waitForTimeout(3000);
  const b = await at();
  expect(b).toMatchObject({ mode: 'countdown', countT: 0, tick: a.tick, fold: '', paused: false, zoomed: true });
  await expect(page.locator('[data-zoom-hold]')).toHaveText('Pinch out to start');
  await expect(page.locator('[data-zoom-hold]')).toBeVisible();
  const inView = await page.evaluate(() => {
    const r = document.querySelector('[data-zoom-hold]').getBoundingClientRect(), v = visualViewport;
    return r.width > 0 && r.left >= v.offsetLeft - 1 && r.top >= v.offsetTop - 1 && r.right <= v.offsetLeft + v.width + 1 && r.bottom <= v.offsetTop + v.height + 1;
  });
  expect(inView).toBe(true);
  // Pinched out: the countdown runs within a second (game frames; software GL is slow, so read it as leaving the hold).
  await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });
  await page.waitForFunction(() => window.__coldgas.S.countT > 0 || window.__coldgas.S.mode === 'live', null, { timeout: 5_000 });
  await expect(page.locator('[data-zoom-hold]')).toBeHidden();
  await page.waitForFunction(() => window.__coldgas.S.mode === 'live', null, { timeout: 15_000 });
  const c = await at();
  expect(c).toMatchObject({ fold: '', paused: false, zoomed: false, touch: 'none' });
  for (const sel of ['#stage', '.nozzle-pad', '.touch']) expect(await page.evaluate((s) => getComputedStyle(document.querySelector(s)).touchAction, sel)).toBe('none');
  await expect(page.locator('[data-screen="pause"]')).toBeHidden();
  // The held run is the same run: hands off, it ends on the same tick with the same score as the unzoomed first one.
  await page.evaluate(() => window.__coldgas.fastForward());
  await page.waitForFunction(() => window.__coldgas.S.mode === 'results', null, { timeout: 30_000 });
  expect(await page.evaluate(() => [window.__coldgas.S.run.tick, window.__coldgas.S.card?.total])).toEqual(first);
  await page.close();
});
