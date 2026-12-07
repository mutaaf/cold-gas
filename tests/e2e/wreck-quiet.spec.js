import { test, expect } from '@playwright/test';

// 0378: from the tick the crash sensor shuts the valves (src/sim/run.js, `car.valvesShut`), the live HUD stops coaching a
// car that can't fly. Before, on the critic's wreck at 390×844 the descent panel stayed up for 36 frames after WRECKED with
// "Roll out · now", "ROLL ← 180°", "Roll out: stick · let go early" and a BRAKE line, and LIFT was still drawn. Two wrecks,
// stepped at 1/60 s with the canvas off, on one phone page:
//  - Pro, classic touch: the Show reference to the first air tick, then nothing held (the critic's, 2026-11-29-2200).
//  - Assist, one thumb: the Lineup with GO held and LIFT held late, which flies into the row and wrecks in the air.
// After the latch, every frame: no descent panel, no cue that is an order, no live flight button or stick in the air, and the
// pad says "Wrecked". Before the latch (Pro) the panel was up: the hide is the latch's, not the flight's.
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const ORDER = /roll|brake|land|hold|aim|slide|let go|lift|boost|now/i;
let page;
test.afterEach(async () => { await page?.close(); page = null; });

test('a wreck in the air is called, not coached: no roll-out, brake or LAND, no live flight buttons (390×844 touch)', async ({ browser }) => {
  test.slow();
  page = await browser.newPage(PHONE);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/coldgas/api/judge/stream', () => {});
  await page.goto('/coldgas/?gfx=low');
  await page.waitForFunction(() => window.__coldgas?.physicsReady?.(), null, { timeout: 60_000 });
  await page.evaluate(() => {
    const g = window.__coldgas, S = g.S;
    g.stage.render = () => {};
    const txt = (q) => (document.querySelector(q)?.textContent || '').trim();
    const shown = (el) => { for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const cs = getComputedStyle(e); if (e.hidden || cs.display === 'none' || cs.visibility === 'hidden') return false; } return true; };
    const frame = () => {
      const r = S.run, touch = document.querySelector('[data-touch]');
      return {
        phase: r.phase, scheme: touch.dataset.scheme, course: r.course,
        panel: shown(document.querySelector('[data-descent]')), state: txt('[data-d-state]'), cue: txt('[data-cue].on'),
        pad: `${txt('[data-thumb-verb]')} ${txt('[data-thumb-act]')}`.trim(),
        live: [...document.querySelectorAll('[data-touch] .tbtn, [data-stick]')].filter(shown).map((b) => b.className),
      };
    };
    // Flies `autopilot` (to the first air tick only, with `stopAtAir`), then steps on; the hand comes off at the wreck.
    window.__fly = (autopilot, stopAtAir) => {
      g.startRun('jump'); S.autopilot = autopilot; g.skipCountdown(); S.holdLive = true;
      if (stopAtAir) { let i = 0; while (S.run.phase !== 'air' && i++ < 20000) g.liveStep(1 / 60); S.autopilot = null; }
      const before = [], after = [];
      for (let i = 0; i < 900 && S.mode === 'live'; i++) {
        const driven = !!S.autopilot;
        g.liveStep(1 / 60);
        // The hand comes off at the wreck; the frame drawn while the script still held it is the script's, not a player's.
        if (S.run.car.valvesShut && driven) { S.autopilot = null; continue; }
        (S.run.car.valvesShut ? after : before).push(frame());
      }
      S.holdLive = false;
      return { before, after };
    };
  });
  const pro = await page.evaluate(() => { const g = window.__coldgas; g.setTier('pro', { persist: false }); return window.__fly(g.createAutopilot('show'), true); });
  await page.evaluate(() => { const g = window.__coldgas; g.toTitle(); g.setTier('assist', { persist: false }); });
  await page.locator('.courses [data-course="lineup"]').tap();
  await expect(page.locator('.courses [data-course="lineup"]')).toHaveAttribute('aria-checked', 'true');
  const thumb = await page.evaluate(() => {
    const g = window.__coldgas;
    let t0 = -1;
    return window.__fly((run) => {
      const i = {}; for (const k of g.inputKeys) i[k] = 0; i.throttle = 1;
      if (run.car.pos.z > -3 && t0 < 0) t0 = run.tick;
      if (t0 >= 0 && run.tick - t0 < 90) i.lift = 1;
      return i;
    }, false);
  });
  const out = { pro, thumb };
  for (const [name, run] of [['pro', out.pro], ['thumb', out.thumb]]) {
    const air = run.after.filter((f) => f.phase === 'air');
    expect(air.length, `${name}: wrecked in the air`).toBeGreaterThan(3);
    for (const f of run.after) {
      expect(f.panel, `${name} ${f.phase}: the descent panel after the latch`).toBe(false);
      expect(f.cue, `${name} ${f.phase}: the cue after the latch`).not.toMatch(ORDER);
    }
    for (const f of air) expect(f.live, `${name}: live flight buttons in the air after the latch`).toEqual([]);
  }
  // Before the latch the Pro flight had its panel (the hide is the wreck's).
  expect(out.pro.before.some((f) => f.panel)).toBe(true);
  // One thumb: the pad calls the wreck on every frame after the latch.
  expect(out.thumb.after[0].course).toBe('lineup');
  expect(out.thumb.after[0].scheme).toBe('thumb');
  for (const f of out.thumb.after) expect(f.pad).toBe('Wrecked');
  expect(errors).toEqual([]);
});
