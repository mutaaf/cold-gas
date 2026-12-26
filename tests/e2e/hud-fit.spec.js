import { test, expect } from '@playwright/test';

// The telemetry strip keeps its height when the figures set a little wider (2026-10-23, red main):
// CI's Chromium drew the mono figures a hair wider than the author's, a value and its unit split onto
// two lines (655 / lb at 678×340, 16.5 / ft at 814×380, 27.9 ft/s at 393×659), the strip grew a row and
// stood into the phase tab (sideways) or the cue line (upright, full set), which are placed for its
// one-row height. Here the figures are set to a fixed width whatever this Chromium's own (the mono
// advance taken to 0.6375 em: Geist Mono's 0.6 em and 0.6 px at 16 px, about what CI's did), the
// readings are the ones CI caught, and the strip must keep to its row and clear of both.
test.describe.configure({ mode: 'parallel' });
const touch = (viewport) => ({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
const MONO = '.h-strip b, .h-strip .h-unit, .h-strip .h-alt, .h-strip [data-tank-bar], .h-strip [data-u="press"]';
const ADVANCE = 0.6375;   // em

// A notched phone sideways, as scripts/hud-audit.mjs forces it (the `s` viewports).
const NOTCH = ':root { --safe-t: 0px !important; --safe-l: 47px !important; --safe-r: 47px !important; --safe-b: 21px !important; }';

async function flyAt(browser, viewport, hud, { notch = false, course = '' } = {}) {
  const page = await browser.newPage(touch(viewport));
  await page.addInitScript((m) => { try { localStorage.setItem('coldgas_hud', m); } catch { /* storage blocked */ } }, hud);
  if (notch) await page.addInitScript((css) => addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = css; document.head.append(st); }), NOTCH);
  await page.goto(`/coldgas/?gfx=low${course ? `&course=${course}` : ''}`);
  await page.waitForFunction(() => !!window.__coldgas?.stage && window.__coldgas.physicsReady(), null, { timeout: 60_000 });
  await page.evaluate(() => { window.__coldgas.setTier('assist'); window.__coldgas.startRun('jump'); window.__coldgas.skipCountdown(); });
  await page.waitForFunction(() => window.__coldgas.S.mode === 'live', null, { timeout: 60_000 });
  // The page's own mono advance (fonts loaded), then letter-spacing to make up the fixed width.
  const extra = await page.evaluate(async (want) => {
    await document.fonts.ready;
    const cx = document.createElement('canvas').getContext('2d');
    cx.font = `16px ${getComputedStyle(document.querySelector('.h-strip b')).fontFamily}`;
    return Math.max(0, want - cx.measureText('0'.repeat(20)).width / 20 / 16);
  }, ADVANCE);
  await page.addStyleTag({ content: `${MONO} { letter-spacing: ${extra.toFixed(4)}em !important; }` });
  return page;
}

// N₂'s second line as on a full tank (its longest), whenever the run is measured.
const FULL_TANK = { '[data-2="kg"]': '297 kg', '[data-tank-bar]': '10.0k', '[data-2="bar"]': '690\u00a0bar' };
// Sets the readings and measures in one task (no frame runs between them to redraw the HUD).
const measure = (page, { readings, air, damage }) => page.evaluate(({ readings, air, damage }) => {
  window.__coldgas.S.paused = true;
  const hud = document.querySelector('.hud');
  if (air) hud.setAttribute('data-air', ''); else hud.removeAttribute('data-air');
  if (damage) hud.setAttribute('data-damage', damage);
  for (const [sel, t] of Object.entries(readings)) document.querySelectorAll(sel).forEach((e) => { e.textContent = t; });
  const box = (sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, height: r.height }; };
  return { strip: box('[data-hud-box="strip"]'), mission: box('[data-hud-box="mission"]'), cue: box('[data-cue]') };
}, { readings: { ...FULL_TANK, ...readings }, air, damage });

// 678×340: a folding phone closed, sideways (a 239 px band). 814×380 with the notch: the wreck on the
// ground CI caught (281 px; G steps out and the damage cell stands in its place).
for (const [name, viewport, opts, state] of [
  ['678×340', { width: 678, height: 340 }, {}, { readings: { '[data-speed]': '11', '[data-alt]': '32.2', 'b[data-air]': '655' } }],
  ['814×380 notch, wrecked', { width: 814, height: 380 }, { notch: true },
    { damage: 'wreck', readings: { '[data-speed]': '13', '[data-alt]': '16.5', 'b[data-air]': '655', '[data-dmg-word2]': 'Wrecked', '[data-dmg-pct2]': '66' } }],
]) {
  test(`${name} compact: wider figures keep the band one row, under the phase tab`, async ({ browser }) => {
    const page = await flyAt(browser, viewport, 'compact', opts);
    const m = await measure(page, state);
    expect(m.strip.height, JSON.stringify(m)).toBeLessThanOrEqual(48);
    expect(m.strip.top, JSON.stringify(m)).toBeGreaterThanOrEqual(m.mission.bottom - 1);
    await page.close();
  });
}

test('393×659 full: wider figures keep the strip clear of the cue line', async ({ browser }) => {
  const page = await flyAt(browser, { width: 393, height: 659 }, 'full');
  const m = await measure(page, { air: true, readings: { '[data-speed]': '25', '[data-alt]': '60.8', '[data-sink]': '27.9', 'b[data-air]': '564' } });
  expect(m.strip.bottom, JSON.stringify(m)).toBeLessThanOrEqual(m.cue.top + 1);
  await page.close();
});

// A razr's cover screen sideways (424×360) with two thumbs: the band between the stick and the right
// thumb's column was 110 px, the air's two readings (FALL, GAS) needed ≈ 122 at the least, and the
// gas's "lb" stood past the band's glass onto the scene (3.6–4.1:1 over the Lineup's lane line, red main
// 2026-11-30). Every word on the band and on the phase tab stays on its own glass, at a fall as wide
// as it gets in a flight, and the band stays clear of the stick and of every slot (on the Lineup,
// whose LIFT stands in slot B at the band's right end in the air).
test('424×360 compact, two thumbs, in the air: every reading on its own glass', async ({ browser }) => {
  const page = await flyAt(browser, { width: 424, height: 360 }, 'compact', { course: 'lineup' });
  await page.evaluate(() => window.__coldgas.touch.set('scheme', 'classic'));
  await page.waitForTimeout(350);   // the HUD's own transitions
  const m = await page.evaluate(() => {
    window.__coldgas.S.paused = true;
    document.querySelector('.hud').setAttribute('data-air', '');
    const set = { '[data-sink]': '27.9', 'b[data-air]': '655', '[data-clock]': '+00:12.3' };
    for (const [sel, t] of Object.entries(set)) document.querySelectorAll(sel).forEach((e) => { e.textContent = t; });
    const shown = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
    const spills = [];
    for (const box of document.querySelectorAll('[data-hud-box="strip"], [data-hud-box="mission"]')) {
      if (!shown(box)) continue;
      const b = box.getBoundingClientRect();
      const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (!n.textContent.trim() || !shown(n.parentElement)) continue;
        const rg = document.createRange(); rg.selectNodeContents(n);
        for (const r of rg.getClientRects()) {
          if (r.width < 1) continue;
          if (r.left < b.left - 0.5 || r.right > b.right + 0.5) spills.push(`${box.dataset.hudBox} "${n.textContent.trim()}" ${r.left.toFixed(1)}–${r.right.toFixed(1)} on ${b.left.toFixed(1)}–${b.right.toFixed(1)}`);
        }
      }
    }
    const strip = document.querySelector('[data-hud-box="strip"]').getBoundingClientRect();
    const hits = [...document.querySelectorAll('[data-stick], .tbtn')].filter(shown).filter((e) => {
      const r = e.getBoundingClientRect();
      return Math.min(r.right, strip.right) - Math.max(r.left, strip.left) > 0 && Math.min(r.bottom, strip.bottom) - Math.max(r.top, strip.top) > 0;
    }).map((e) => e.dataset.slot || e.className.baseVal || e.className);
    return { spills, hits, scheme: document.querySelector('[data-touch]')?.dataset.scheme, hud: document.documentElement.dataset.hud };
  });
  expect(m.hud).toBe('compact');
  expect(m.scheme).toBe('classic');
  expect(m.spills).toEqual([]);
  expect(m.hits).toEqual([]);
  await page.close();
});

// 0185: on a phone upright (390×844, the rail), the phase line under the clock sat on the head's hairline: its line box
// (the page's 21.75 px line height) ran the label's box 1 px past the head's foot, onto the SPEED row's rule. Every phase
// of both timelines (and the crash words that stand in for them) keeps 6 px clear of the rule, and the head keeps its 47 px
// (the rail's cells and the descent are placed for it, and the HUD cover must not rise).
test('390×844 compact rail: the phase label clears the head\'s hairline by 6 px, every phase', async ({ browser }) => {
  for (const course of ['show', 'lineup']) {
    const page = await flyAt(browser, { width: 390, height: 844 }, 'compact', { course: course === 'show' ? '' : course });
    const m = await page.evaluate(() => {
      window.__coldgas.S.paused = true;
      const head = document.querySelector('[data-hud-box="mission"]'), strip = document.querySelector('[data-hud-box="strip"]');
      const lis = [...document.querySelectorAll('.h-timeline li')];
      const out = [];
      const one = (label) => {
        const h = head.getBoundingClientRect(), s = lis.find((li) => li.dataset.state === 'now').querySelector('span').getBoundingClientRect();
        out.push({ label, gap: +(h.bottom - s.bottom).toFixed(2), head: h.height, strip: +(strip.getBoundingClientRect().top - h.bottom).toFixed(2) });
      };
      for (const li of lis) {
        lis.forEach((x) => { x.dataset.state = x === li ? 'now' : ''; });
        one(li.textContent.trim());
      }
      const last = lis[lis.length - 1], word = last.querySelector('span').lastChild, keep = word.nodeValue;
      for (const cr of ['Wrecked', 'Fell off', 'Stalled']) { word.nodeValue = ` ${cr}`; one(cr); }
      word.nodeValue = keep;
      return { hud: document.documentElement.dataset.hud, out };
    });
    expect(m.hud).toBe('compact');
    expect(m.out.length).toBeGreaterThanOrEqual(8);
    for (const r of m.out) {
      expect(r.gap, `${course} ${JSON.stringify(r)}`).toBeGreaterThanOrEqual(6);
      expect(r.head, `${course} ${JSON.stringify(r)}`).toBeCloseTo(47, 1);
      expect(Math.abs(r.strip), `${course} ${JSON.stringify(r)}`).toBeLessThanOrEqual(1);
    }
    await page.close();
  }
});
