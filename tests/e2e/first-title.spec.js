import { test, expect } from '@playwright/test';

// 0264: a first-ever visit's title gives Jump the only loud voice. Until this device has landed a Jump (the same
// first-run test as 0247's title), the iPhone beta and Judges chips are quieter (still there, labelled, reachable, text at
// ≥ 4.5:1) and the Daily card is its one-line header with no gold "Play today's". A device that has landed sees today's title.
test.slow();

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const DESKTOP = { viewport: { width: 1280, height: 720 } };
const COLUMN = { viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true };

// 0341: a returning device's landed bests (the medal store, src/medals.js): the title's line reads them per course.
const BESTS = { 'show:assist': 71.4, 'wall:pro': 88.2 };

async function boot(page, { landed = false } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(([landed, bests]) => {
    localStorage.setItem('coldgas_howto', 'new');   // an automated browser is otherwise a returning player
    if (landed) { localStorage.setItem('coldgas_landings', '1'); localStorage.setItem('coldgas_medals', JSON.stringify(bests)); }
  }, [landed, BESTS]);
  await page.goto('/coldgas/?gfx=low');
  await page.waitForFunction(() => window.__coldgas?.physicsReady?.(), null, { timeout: 60_000 });
  await page.waitForSelector('[data-title-extra] .xc-daily', { state: 'attached' });
  await page.evaluate(() => document.fonts.ready);
  return errors;
}

// Everything the page shows on the title, measured: each visible control's box, its text's contrast on its own fill over
// black (the glass's tint; the HUD audit measures it on screenshots over the scene), how "loud" its fill is (luma of the
// background colour × alpha) and its edge (the border's alpha × its colour's saturation: an amber edge is a loud one).
const measure = (page) => page.evaluate(() => {
  const rgba = (s) => { const m = s.match(/[\d.]+/g)?.map(Number) || [0, 0, 0, 0]; return { r: m[0], g: m[1], b: m[2], a: m[3] ?? 1 }; };
  const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lum = ({ r, g, b }) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const over = (fg, bg) => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) });
  const black = { r: 0, g: 0, b: 0 };
  const vis = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[hidden]');
  const controls = [...document.querySelectorAll('.top-actions > :is(a, button), .top-actions .more-toggle, [data-screen="title"] :is(button, a, summary)')]
    .filter((el) => vis(el) && !el.closest('.more-sheet, .fineprint'));   // the fine print's links are words in a line
  const inView = (r) => r.bottom > 0 && r.top < innerHeight && r.width > 0 && r.height > 0;
  const out = controls.map((el) => {
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    const bg = rgba(cs.backgroundColor), fg = rgba(cs.color);
    const back = over(bg, black), text = over(fg, back);
    const [hi, lo] = [lum(text), lum(back)].sort((a, b) => b - a);
    return {
      sel: el.matches('[data-start]') ? 'jump' : el.matches('.beta-chip') ? 'beta' : el.matches('.ai-chip') ? 'judges'
        : el.matches('[data-daily-play]') ? 'daily' : (el.getAttribute('class') || el.tagName).split(' ')[0],
      box: { x: r.x, y: r.y, w: r.width, h: r.height }, inView: inView(r),
      loud: lum(over(bg, black)), edge: (() => { const c = rgba(cs.borderTopColor); return c.a * (Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b)) / 255; })(), contrast: (hi + 0.05) / (lo + 0.05), border: rgba(cs.borderTopColor).a, tab: el.tabIndex >= 0, radio: el.getAttribute('role') === 'radio',
    };
  });
  const card = document.querySelector('[data-title-extra] .xc-daily');
  return {
    flag: document.documentElement.hasAttribute('data-first-title'),
    out,
    card: card && { h: card.getBoundingClientRect().height, head: vis(card.querySelector('.xc-k')), goal: vis(card.querySelector('.xc-goal')),
      streak: vis(card.querySelector('.xc-streak')), play: vis(card.querySelector('[data-daily-play]')), label: card.getAttribute('aria-label') },
    // A short column steps the tagline aside: it is measured shown there too, at that width (a 320 px phone that is tall enough shows it).
    tagline: (() => {
      const el = document.querySelector('.title .tagline'), shown = vis(el);
      if (!shown) el.style.setProperty('display', 'block', 'important');
      const lines = Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
      el.style.removeProperty('display');
      return { text: el.textContent.trim(), shown, lines };
    })(),
    titleTop: document.querySelector('[data-screen="title"]').getBoundingClientRect().top,
    barBottom: Math.max(...[...document.querySelectorAll('.top-actions > *')].filter(vis).map((e) => e.getBoundingClientRect().bottom)),
  };
});

const overlaps = (out) => {
  const hits = [];
  const seen = out.filter((o) => o.inView);
  for (let i = 0; i < seen.length; i++) for (let j = i + 1; j < seen.length; j++) {
    const a = seen[i].box, b = seen[j].box;
    if (a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1) hits.push(`${seen[i].sel} × ${seen[j].sel}`);
  }
  return hits;
};

for (const [name, ctx] of [['390x844 touch', PHONE], ['1280x720', DESKTOP], ['320x568 touch', COLUMN]]) {
  test(`first visit, ${name}: Jump is the only loud button; the chips are quiet and legible; the Daily is one line`, async ({ browser }) => {
    const page = await browser.newPage(ctx);
    const errors = await boot(page);
    const m = await measure(page);
    expect(m.flag).toBe(true);
    const jump = m.out.find((o) => o.sel === 'jump');
    expect(jump?.inView).toBe(true);
    // The one loud button: nothing else visible above the fold has a fill a third as bright as Jump's, or a coloured edge
    // (the gold Play today's had one); the picked event's ring is a radio's state, not a call to action.
    const loud = m.out.filter((o) => o.inView && o.sel !== 'jump' && (o.loud > jump.loud / 3 || (o.edge > 0.25 && !o.radio))).map((o) => o.sel);
    expect(loud).toEqual([]);
    // Every control on the screen, edge to edge (a 320 px column clips nothing).
    const vw = ctx.viewport.width;
    expect(m.out.filter((o) => o.box.x < -0.5 || o.box.x + o.box.w > vw + 0.5).map((o) => o.sel)).toEqual([]);
    // The Daily: its header line only, no gold button, still named for a screen reader.
    expect(m.card).toMatchObject({ head: true, goal: false, streak: false, play: false });
    expect(m.card.label).toMatch(/daily/i);
    expect(m.out.some((o) => o.sel === 'daily')).toBe(false);
    // The chips stay (beta on the title, Judges), labelled, reachable by Tab, their text ≥ 4.5:1, and quieter than a
    // returning player's (measured below in the same test): no brighter edge.
    for (const sel of ['beta', 'judges']) {
      const c = m.out.find((o) => o.sel === sel);
      expect(c, sel).toBeTruthy();
      expect(c.tab, sel).toBe(true);
      expect(c.contrast, sel).toBeGreaterThanOrEqual(4.5);
    }
    expect(overlaps(m.out)).toEqual([]);
    expect(m.titleTop).toBeGreaterThanOrEqual(m.barBottom - 1);   // the title never rises under the top bar
    // 0444: the one sentence every visitor reads names both outcomes (Wreck Club: the crash is the punchline), in no more
    // lines than the old "Stick the landing." took at this width: one (a 568 px column still steps it aside, as before).
    expect(m.tagline.text).toMatch(/stick it.*wreck it/i);
    expect(m.tagline.lines).toBe(1);
    await expect(page.locator('[data-title-pb]')).toBeHidden();   // 0341: a fresh device has no best to beat

    // One WebGL page at a time: a second boot beside a live 1280x720 title missed its physics wait on a CI runner (#413).
    expect(errors).toEqual([]);
    await page.close();
    const back = await browser.newPage(ctx);
    const errors2 = await boot(back, { landed: true });
    const r = await measure(back);
    expect(r.flag).toBe(false);
    expect(r.titleTop).toBeGreaterThanOrEqual(r.barBottom - 1);   // 0341: the best's row never lifts the title under the bar
    expect(overlaps(r.out)).toEqual([]);
    // Today's whole card (a 568 px tall column has no room for it at all: its fit steps it out, as before 0264).
    if (ctx.viewport.height >= 700) expect(r.card).toMatchObject({ head: true, goal: true, play: true });
    for (const sel of ['beta', 'judges']) {
      const q = m.out.find((o) => o.sel === sel), full = r.out.find((o) => o.sel === sel);
      expect(q.border, sel).toBeLessThan(full.border);
      expect(q.box.h, sel).toBe(full.box.h);   // the same touch target
      expect(q.box.w, sel).toBeLessThanOrEqual(full.box.w + 0.5);
    }
    // 0341: the best landed on the picked course, one quiet line beside the event's, inside the screen; it follows the
    // course tabs (the Wall's best is Pro's, named: nothing on Assist there), and the Lineup, never landed, has none.
    const pb = back.locator('[data-title-pb]');
    const line = async () => back.evaluate(() => {
      const el = document.querySelector('[data-title-pb]'), r = el.getBoundingClientRect(), rows = el.getClientRects().length;
      const fs = Math.min(...[el, ...el.querySelectorAll('*')].map((e) => parseFloat(getComputedStyle(e).fontSize)));
      const d = document.querySelector('[data-course-desc]').getBoundingClientRect();
      return { text: el.innerText.replace(/\s+/g, ' ').trim(), descW: d.width, left: r.left, right: r.right, h: r.height, rows, fs, lineH: document.querySelector('#course-line').getBoundingClientRect().height };
    });
    let l = await line();
    // The Assist control already names the tier the next run flies: a phone leaves it off so the event's line keeps its room.
    expect(l.text).toMatch(vw > 400 ? /^Your best 71\.4 · Assist$/i : vw > 360 ? /^Your best 71\.4$/i : /^Best 71\.4$/i);
    expect(l.descW).toBeGreaterThanOrEqual(Math.min(150, vw * 0.4));   // the event's own line is still read
    expect(l.left).toBeGreaterThanOrEqual(-0.5);
    expect(l.right).toBeLessThanOrEqual(vw + 0.5);
    expect(l.rows).toBe(1);
    expect(l.h).toBeLessThan(24);   // one line, not wrapped
    expect(l.fs).toBeGreaterThanOrEqual(11);
    await back.locator('.courses [data-course="wall"]').click();
    l = await line();
    expect(l.text).toMatch(vw > 360 ? /^Your best 88\.2 · Pro$/i : /^Best 88\.2 · Pro$/i);   // another tier is always named
    expect(l.descW).toBeGreaterThanOrEqual(Math.min(150, vw * 0.4));
    expect(l.right).toBeLessThanOrEqual(vw + 0.5);
    await back.locator('.courses [data-course="lineup"]').click();
    await expect(pb).toBeHidden();
    expect(errors2).toEqual([]);
    await back.close();
  });
}

test('first visit: the first landing gives back today’s title, Play today’s and all', async ({ browser }) => {
  const page = await browser.newPage(PHONE);
  const errors = await boot(page);
  await expect(page.locator('[data-daily-play]')).toBeHidden();
  // A landing recorded by the funnel (as the results do), then home: the title is today's.
  await page.evaluate(() => { const f = window.__coldgas.funnel; f.jumpEnd(f.jumpStart('show', 'assist'), { course: 'show', tier: 'assist', landed: true, score: 90 }); });
  await page.evaluate(() => window.__coldgas.toTitle());
  await expect(page.locator('[data-daily-play]')).toBeVisible();
  await expect(page.locator('[data-title-extra] .xc-daily .xc-goal')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.hasAttribute('data-first-title'))).toBe(false);
  // The chips have their edge back (the beta's green, Judges' hairline).
  const edges = await page.evaluate(() => ['.beta-chip', '.ai-chip'].map((s) => +getComputedStyle(document.querySelector(s)).borderTopColor.match(/[\d.]+/g)[3]));
  for (const a of edges) expect(a).toBeGreaterThan(0.1);
  expect(errors).toEqual([]);
  await page.close();
});
