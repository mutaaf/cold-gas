import { test, expect } from '@playwright/test';

// 0501: a landing that is a new personal best gives Share the weight of a button on its card: ≥ 44 px tall, ≥ 96 px
// wide, Beat's outline, in view under the thumb, nothing over it. Every other card (the same score again, a wreck)
// keeps Share a chip, byte for byte. Next and Beat don't move between the two. No timer, no motion, no prompt; the tap
// is the same share. Runs are stepped from the test: the reference flies the player's Jump (deterministic, so a second
// flight ties the first: not a new best), full throttle with no release wrecks.
test.slow();

async function boot(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.__shares = 0;
    navigator.canShare = (d) => !!d;
    navigator.share = async () => { window.__shares++; };
  });
  await page.route('**/coldgas/api/**', (r) => r.abort());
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
  return { total: S.card.total, landed: !!S.card.facts.jumped && !S.card.facts.crashed, pb: !!S.pb };
}, { crash });
// The action row: every child's class list (the non-best snapshot), and the boxes of Next, Beat and Share.
const rowState = (page) => page.evaluate(() => {
  const r = document.querySelector('.results .top-actions-row');
  const box = (sel) => { const b = r.querySelector(sel).getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; };
  const share = r.querySelector('[data-share]'), sb = share.getBoundingClientRect();
  const hit = document.elementFromPoint(sb.left + sb.width / 2, sb.top + sb.height / 2);
  const anim = getComputedStyle(share);
  return {
    classes: [...r.children].map((e) => `${e.tagName}.${e.className}`),
    next: box('[data-next]'), again: box('[data-again]'), share: box('[data-share]'),
    shareClass: share.className, onTop: !!hit && share.contains(hit), vh: innerHeight, vw: innerWidth,
    motion: { animation: anim.animationName, transition: anim.transitionDuration },
  };
});
// The sheet slides in: read the row once it has stopped moving.
async function settled(page) {
  let a = await rowState(page);
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(150);
    const b = await rowState(page);
    if (JSON.stringify(a) === JSON.stringify(b)) return b;
    a = b;
  }
  return a;
}
// The same card without its best: Share's class off, measured, then back on (Next and Beat must not have moved).
async function withoutBest(page) {
  await page.evaluate(() => document.querySelector('.results .top-actions-row [data-share]').classList.remove('pb'));
  const s = await settled(page);
  await page.evaluate(() => document.querySelector('.results .top-actions-row [data-share]').classList.add('pb'));
  return s;
}
const still = (a, b) => { for (const k of ['next', 'again']) expect(Math.abs(a[k].y - b[k].y) + Math.abs(a[k].x - b[k].x), k).toBeLessThanOrEqual(2); };
const inView = (s) => s.share.y >= 0 && s.share.x >= 0 && s.share.y + s.share.h <= s.vh && s.share.x + s.share.w <= s.vw;

test('390×844 touch: a new best makes Share a 44 px button in view; a tie and a wreck keep the chip; Next and Beat hold still', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const errors = await boot(page);
  const one = await fly(page);
  expect(one).toMatchObject({ landed: true, pb: true });
  const best = await settled(page);
  await page.screenshot({ path: test.info().outputPath('share-best-390.png') });
  expect(best.share.h).toBeGreaterThanOrEqual(44);
  expect(best.share.w).toBeGreaterThanOrEqual(96);
  expect(inView(best)).toBe(true);
  expect(best.onTop).toBe(true);
  expect(best.motion.animation).toBe('none');
  expect(await page.locator('[data-screen="results"]').getAttribute('data-more')).toBeNull();   // More closed
  still(best, await withoutBest(page));   // Next and Beat hold still with or without the best's Share
  // 360×640: the chip shares Next and Beat's line there, so the button keeps the chip's width (they keep theirs) and
  // takes the 44 px height; still in view, still on top.
  await page.setViewportSize({ width: 360, height: 640 });
  const small = await settled(page), smallOff = await withoutBest(page);
  expect(small.share.h).toBeGreaterThanOrEqual(44);
  expect(small.share.w).toBeGreaterThanOrEqual(smallOff.share.w - 1);
  expect(inView(small) && small.onTop).toBe(true);
  still(small, smallOff);
  await page.setViewportSize({ width: 390, height: 844 });
  // The tap is the same share: once.
  await page.locator('.results .top-actions-row [data-share]').tap();
  await expect.poll(() => page.evaluate(() => window.__shares)).toBe(1);
  // The same jump again ties the best: not a new best, the chip as before.
  const two = await fly(page);
  expect(two).toMatchObject({ landed: true, pb: false });
  expect(two.total).toBeCloseTo(one.total, 6);
  const tie = await settled(page);
  expect(tie.share.h).toBeLessThan(44);
  expect(tie.shareClass).toBe('btn ghost');
  expect(best.shareClass).toBe('btn ghost pb');
  expect(tie.classes.filter((c) => /\bpb\b/.test(c))).toEqual([]);
  // A best card's row differs from the tie's only by Share's one class.
  expect(best.classes.map((c) => c.replace(/ pb$/, ''))).toEqual(tie.classes);
  // A wreck: no best, the chip.
  expect((await fly(page, { crash: true })).landed).toBe(false);
  expect((await settled(page)).classes.filter((c) => /\bpb\b/.test(c))).toEqual([]);
  expect(errors).toEqual([]);
  await page.close();
});

test('1280×720: a new best makes Share a 44 px button beside Next and Beat, which hold still; a tie keeps the chip', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors = await boot(page);
  await page.keyboard.press('KeyG');   // a key: the device is the keyboard
  await page.keyboard.press('KeyG');
  expect(await fly(page)).toMatchObject({ landed: true, pb: true });
  const best = await settled(page);
  await page.screenshot({ path: test.info().outputPath('share-best-1280.png') });
  expect(best.share.h).toBeGreaterThanOrEqual(44);
  expect(best.share.w).toBeGreaterThanOrEqual(96);
  expect(inView(best) && best.onTop).toBe(true);
  still(best, await withoutBest(page));
  expect(await fly(page)).toMatchObject({ landed: true, pb: false });
  const tie = await settled(page);
  expect(tie.share.h).toBeLessThan(44);
  expect(tie.shareClass).toBe('btn ghost');
  expect(errors).toEqual([]);
});
