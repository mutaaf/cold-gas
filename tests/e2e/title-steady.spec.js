import { test, expect } from '@playwright/test';

// 0475: the title's Jump stays where it was first drawn when the game boots. index.html paints the whole title seconds
// before the bundle wires it on a phone over cellular, and the title is anchored to the bottom, so every row the boot added
// or removed under Jump moved it (critic 2026-12-14: a returning phone's Jump rose 138 px as the Daily card mounted, layout
// shift 0.319; a newcomer's dropped 75 px as the settings rows went under More, 0.109; the fine print's font swap 16 px more).
// Here the bundle and the fonts are held back, Jump's box is read from the first frame it exists to the booted title (with
// fonts in and the card drawn), and it must never move more than 4 px, with the page's layout shifts summing ≤ 0.05.
// 0500: on the same loads, the unbooted title's top 60 % is the backdrop's blue-hour sky, not black, and once the scene has
// drawn the backdrop is gone.
test.slow();

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const DESKTOP = { viewport: { width: 1280, height: 720 } };

// From the first frame: Jump's top, every frame (its row fades in where it stands), and every layout shift.
const RECORD = (first) => {
  if (first) localStorage.setItem('coldgas_howto', 'new');   // an automated browser is otherwise a returning player
  const rec = window.__steady = { tops: [], cls: 0 };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) rec.cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch { /* no layout-shift entries: tops only */ }
  // Each row's height under the title when Jump's top changes, so a failure names the row that moved it.
  const rows = () => [...document.querySelector('.title').children].map((e) => `${(e.className || e.tagName).split(' ')[0]}:${e.offsetHeight}`).join(' ');
  const tick = () => { const b = document.querySelector('[data-start]');
    if (b && b.getClientRects().length) { const t = b.getBoundingClientRect().top; if (!rec.tops.length || Math.abs(t - rec.tops[rec.tops.length - 1]) > 1) (rec.rows ||= []).push(`${t.toFixed(0)} ← ${rows()}`); rec.tops.push(t); }
    requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
};

// 0500: the mean luma of the window's top 60 % as the player sees it. Taken over CDP: Playwright's own screenshot waits for
// the web fonts, which this load holds back.
const SKY_FLOOR = 14;   // under the hidden title the unbooted page was black here (mean 8.0–8.2 of 255); the backdrop gives 33.6–34.0
async function skyLuma(page) {
  const { w, h } = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
  // The ground the title stands on, not its text: the settled title's white type alone lifts a black page's mean past the floor.
  await page.evaluate(() => document.querySelectorAll('.title, .top').forEach((e) => { e.style.visibility = 'hidden'; }));
  const cdp = await page.context().newCDPSession(page);
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: w, height: Math.round(h * 0.6), scale: 1 } });
  await cdp.detach();
  await page.evaluate(() => document.querySelectorAll('.title, .top').forEach((e) => { e.style.visibility = ''; }));
  return page.evaluate((b64) => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data;
      let s = 0; for (let i = 0; i < d.length; i += 4) s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      resolve(s / (d.length / 4));
    };
    img.onerror = reject;
    img.src = `data:image/png;base64,${b64}`;
  }), data);
}

// Load the title with the bundle (and the web fonts) held until the static title has drawn, then let it boot.
async function steadyLoad(page) {
  let release;
  const gate = new Promise((r) => { release = r; });
  const hold = async (route) => { await gate; await route.continue().catch(() => {}); };
  await page.route(/\/assets\/index-[\w-]+\.js$/, hold);
  await page.route(/\.woff2$/, hold);
  await page.goto('/coldgas/?gfx=low', { waitUntil: 'commit' });
  await page.waitForFunction(() => (window.__steady?.tops.length || 0) >= 10, null, { timeout: 30_000 });   // drawn, unbooted
  const before = await page.evaluate(() => ({ booted: !!window.__coldgas, xr: getComputedStyle(document.documentElement).getPropertyValue('--title-xr').trim() }));
  expect(before.booted).toBe(false);
  const sky = await skyLuma(page);   // 0500: the scene isn't drawn yet, so this is the backdrop (or the page's black)
  release();
  await page.waitForFunction(() => window.__coldgas?.S?.mode === 'title', null, { timeout: 90_000 });
  await page.waitForSelector('[data-title-extra] .xc', { state: 'attached', timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
  // The booted title for 3 s more: a late fit (fonts.ready, the ResizeObserver's frame) lands inside the window on a slow runner.
  await page.waitForTimeout(3000);
  // 0500: once the scene has drawn its first frame (#stage.on) the backdrop is gone: transparent and out of the way of taps.
  await page.waitForFunction(() => { const b = document.querySelector('.backdrop'); if (!b || !document.querySelector('#stage.on')) return false;
    const s = getComputedStyle(b); return s.opacity === '0' && s.visibility === 'hidden'; }, null, { timeout: 30_000 });
  await page.unroute(/\/assets\/index-[\w-]+\.js$/);
  await page.unroute(/\.woff2$/);
  return page.evaluate(([xr, sky]) => { const t = window.__steady.tops; return { xr, sky, first: t[0], min: Math.min(...t), max: Math.max(...t), cls: window.__steady.cls,
    now: document.querySelector('[data-start]').getBoundingClientRect().top, frames: t.length, rows: window.__steady.rows.join(' | ') }; }, [before.xr, sky]);
}

const expectSteady = (r, what) => {
  expect(r.max - r.min, `${what}: Jump moved from ${r.min.toFixed(1)} to ${r.max.toFixed(1)} px over ${r.frames} frames: ${r.rows}`).toBeLessThanOrEqual(4);
  expect(Math.abs(r.now - r.first), `${what}: Jump drawn at ${r.first.toFixed(1)}, booted at ${r.now.toFixed(1)}`).toBeLessThanOrEqual(4);
  expect(r.cls, `${what}: layout shift ${r.cls.toFixed(3)}`).toBeLessThanOrEqual(0.05);
  expect(r.sky, `${what}: the unbooted title's top 60 % has mean luma ${r.sky.toFixed(1)} (0500: never a black hole)`).toBeGreaterThanOrEqual(SKY_FLOOR);
};

test('a newcomer’s phone title: Jump stays where it was first drawn, rows under More from the first frame', async ({ browser }) => {
  const ctx = await browser.newContext(PHONE);
  const page = await ctx.newPage();
  await page.addInitScript(RECORD, true);
  expectSteady(await steadyLoad(page), 'newcomer phone');
  // As the boot leaves it: one row, Jump; the settings strip and the board under More; the Daily one header line.
  expect(await page.evaluate(() => [document.documentElement.hasAttribute('data-first-title'), !!document.querySelector('.play-more > .cta-row'),
    document.querySelector('.cta-row').getClientRects().length])).toEqual([true, true, 0]);
  await ctx.close();
});

test('a returning phone: the Daily card’s slot is held, by default and then at the height it last had here', async ({ browser }) => {
  const ctx = await browser.newContext(PHONE);
  const page = await ctx.newPage();
  await page.addInitScript(RECORD, false);
  expectSteady(await steadyLoad(page), 'returning phone, first load');
  const slot = await page.evaluate(() => JSON.parse(localStorage.getItem('coldgas_title_xr')));
  expect(slot).toMatchObject({ w: 390, first: false, vs: false });
  expect(slot.px).toBeGreaterThan(40);
  // The flag is dropped once the card is drawn, and the card is whole (its goal and Play today's).
  expect(await page.evaluate(() => [document.documentElement.hasAttribute('data-title-xr'), !!document.querySelector('.xc-daily .xc-go')?.getClientRects().length]))
    .toEqual([false, true]);
  // The next visit holds the slot at that height from the first paint (index.html's head script), not the default.
  const last = await page.evaluate(() => JSON.parse(localStorage.getItem('coldgas_title_xr')).px);
  const r2 = await steadyLoad(page);
  expect(r2.xr).toBe(`${last}px`);
  expectSteady(r2, 'returning phone, second load');
  await ctx.close();
});

test('1280×720 keyboard: Jump holds still for a newcomer and a returning player', async ({ browser }) => {
  for (const first of [true, false]) {
    const ctx = await browser.newContext(DESKTOP);
    const page = await ctx.newPage();
    await page.addInitScript(RECORD, first);
    expectSteady(await steadyLoad(page), first ? 'newcomer desktop' : 'returning desktop');
    await ctx.close();
  }
});

// The wordmark's glyphs sit where Michroma will draw them before it arrives (styles.css 'Michroma Fallback': a local face with
// Michroma's ascent and descent). Without it the fallback set "COLD GAS" 10 px lower in its 0.92 line box, and a late swap on the
// booted 1280×720 title lifted both lines at once: 0.071–0.076 layout shift, about one CI run in three (main red on 421614b).
test('1280×720: the wordmark’s glyphs don’t move when Michroma swaps in', async ({ browser }) => {
  const ctx = await browser.newContext(DESKTOP);
  const page = await ctx.newPage();
  let release;
  const gate = new Promise((r) => { release = r; });
  try {
    await page.route(/michroma[^/]*\.woff2$/i, async (route) => { await gate; await route.continue().catch(() => {}); });
    await page.goto('/coldgas/?gfx=low', { waitUntil: 'commit' });   // the load event waits on the held face
    await page.waitForFunction(() => window.__coldgas?.S?.mode === 'title', null, { timeout: 90_000 });
    const glyphs = () => page.evaluate(() => {
      const h = document.querySelector('.title > .wordmark');
      const r = document.createRange(); r.selectNodeContents(h);
      return { top: r.getBoundingClientRect().top - h.getBoundingClientRect().top, michroma: [...document.fonts].some((f) => f.family === 'Michroma' && f.status === 'loaded') };
    });
    const before = await glyphs();
    expect(before.michroma).toBe(false);
    release();
    await page.waitForFunction(() => [...document.fonts].some((f) => f.family === 'Michroma' && f.status === 'loaded'), null, { timeout: 30_000 });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const after = await glyphs();
    expect(Math.abs(after.top - before.top), `wordmark glyphs at ${before.top.toFixed(1)} px in the fallback, ${after.top.toFixed(1)} in Michroma`).toBeLessThanOrEqual(1);
  } finally {
    release();
    await ctx.close();
  }
});

// The title is bottom-anchored, so a half-parsed one (Jump drawn, the spec and the fine print still in the next chunk) put
// Jump 54 px low and lifted it a frame later on a slow load (#744's flake guard, twice). It isn't drawn until the section is whole.
test('a half-parsed title is not drawn: Jump first shows with every row under it', async ({ page }) => {
  await page.goto('/coldgas/?gfx=low', { waitUntil: 'commit' });
  await page.waitForSelector('.title [data-start]', { state: 'attached' });
  const shown = () => page.evaluate(() => document.querySelector('.title [data-start]').getClientRects().length > 0);
  expect(await shown()).toBe(true);
  // As the parser leaves it mid-stream: the section the last element so far.
  const parked = await page.evaluate(() => { const t = document.querySelector('.title'); const after = [...t.parentNode.children].slice([...t.parentNode.children].indexOf(t) + 1);
    window.__parked = after; after.forEach((e) => e.remove()); return after.length; });
  expect(parked).toBeGreaterThan(0);
  expect(await shown()).toBe(false);
  await page.evaluate(() => window.__parked.forEach((e) => document.querySelector('.title').parentNode.append(e)));
  expect(await shown()).toBe(true);
});
