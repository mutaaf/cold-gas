import { test, expect } from '@playwright/test';

// 0248: the first jump is taught by playing it. On a newcomer's Jump the cue line says the one thing due now (one
// thumb: "Hold to go" with the pad breathing and a Skip chip, "Keep holding", "Tap to let go", "Hold to
// land"), each gone once done; the first landing gets its own beat ("First landing"), then the calm sheet with Next
// jump and Retry and no Post form; a wreck says one line and offers Retry alone, and the next attempt's guide picks up
// at the step it missed. A thumb is scripted through the one-thumb control (window.__coldgas.thumb) on the live clock,
// stepped from the test; the guide's state is read each step, the DOM where a person would look.
test.slow();

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

async function boot(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { if (!localStorage.getItem('coldgas_howto')) localStorage.setItem('coldgas_howto', 'new'); });
  await page.addInitScript(`window.padText = ${PAD_TEXT};`);
  await page.addInitScript(`window.stripShown = ${STRIP_SHOWN};`);
  await page.goto('/coldgas/?gfx=low');
  await page.waitForFunction(() => window.__coldgas?.physicsReady?.(), null, { timeout: 60_000 });
  await page.evaluate(() => { window.__coldgas.stage.render = () => {}; });
  return errors;
}

// A newcomer's Jump to its first hint: on the mark, hands off for half a second.
const toFirstHint = (page) => page.evaluate(() => {
  const g = window.__coldgas, S = g.S;
  S.holdLive = true;
  g.startRun('jump');
  g.skipCountdown();
  for (let i = 0; i < 10; i++) g.liveStep(0.05);
  const cue = document.querySelector('[data-cue]');
  const pad = document.querySelector('[data-onethumb]');
  return { shown: S.guide?.shown, cue: cue.textContent, skip: cue.classList.contains('on') && !!cue.querySelector('[data-guide-skip]'), breathing: pad.hasAttribute('data-guide'), pad: window.padText(), anim: getComputedStyle(pad).animationName, strip: window.stripShown() };
});
// 0265: the telemetry cells a person sees in the HUD's line (data-ch), in order.
const STRIP_SHOWN = `() => [...document.querySelectorAll('.h-strip > .h-cell')].filter((el) => el.offsetParent !== null && getComputedStyle(el).display !== 'none').map((el) => el.dataset.ch)`;
// 0366: the one-thumb pad's two lines, as drawn (verb · act).
const PAD_TEXT = `() => [document.querySelector('[data-thumb-verb]').textContent, document.querySelector('[data-thumb-act]').textContent]`;
// Then the thumb: held up the curl, a tap on the ledge (or never, `tap: false`), hands off in the air; the hints seen.
// 0263 `obey`: at the aim hint the thumb presses and slides onto the sight's amber dot as the pad draws it
// ([data-thumb-aim] data-ex / data-ey, px down the glass), re-read every 0.3 s.
const flyThumb = (page, { tap = true, obey = false } = {}) => page.evaluate(({ tap, obey }) => {
  const g = window.__coldgas, S = g.S, th = g.thumb;
  const seen = [], cue = document.querySelector('[data-cue]'), sight = document.querySelector('[data-thumb-aim]');
  let aimCue = '', aiming = false, every = 0, waited = 0, rampStrip = null, ledge = null, airStrip = null;
  // 0472: a thumb that never lets go: from the hang's first still tick, the pad ring every 0.5 s of sim and the cue line
  // at hang + 1 s and + 14 s (after the cue's 400 ms hold of wall clock, as a person would read it).
  let hangAt = -1, lastSlot = -1;
  const hang = { ring: [], cue: {} };
  const arc = document.querySelector('[data-thumb-arc]');
  const readCue = () => { const t = performance.now() + 450; while (performance.now() < t) { /* the cue's hold */ } g.liveStep(0); return cue.classList.contains('on') ? cue.textContent : ''; };
  const driveStrips = new Set();
  const note = () => {
    // 0265: the line on the flat run-up shows the speed alone. 0449: from the first frame on the curl (the climb, the
    // hang) the whole line is up, and the height reads in the HUD's own unit at the ledge; then the air's line.
    if (S.run.phase === 'drive') driveStrips.add(window.stripShown().join(','));
    if (!rampStrip && S.run.phase === 'ramp') rampStrip = window.stripShown();
    if (!ledge && S.run.phase === 'ramp' && S.run.car.pos.y >= 25) {
      // The HUD's height at the ledge, in the unit it shows. Its number glides on the wall clock (src/ui.js) and this loop
      // steps the sim faster than that: hold the car here for 0.5 s of frames (dt 0 steps no tick) so the glide arrives.
      for (let i = 0; i < 5; i++) { const t = performance.now() + 110; while (performance.now() < t) { /* a frame */ } g.liveStep(0); }
      const alt = +document.querySelector('[data-alt]').textContent, unit = document.querySelector('[data-ch="alt"] [data-u="len"]').textContent;
      ledge = { alt, unit, strip: window.stripShown() };
    }
    if (!airStrip && S.run.phase === 'air') airStrip = window.stripShown();
    if (!tap && hangAt < 0 && S.run.phase === 'ramp' && S.run.hang) hangAt = S.run.tick;
    if (!tap && hangAt >= 0 && S.run.phase === 'ramp') {
      const slot = Math.floor((S.run.tick - hangAt) / 120);
      if (slot !== lastSlot) {
        lastSlot = slot;
        hang.ring.push({ s: slot / 2, k: parseFloat(arc.style.strokeDasharray), on: document.querySelector('[data-onethumb]').hasAttribute('data-hang') });
        if (slot === 2 || slot === 28) hang.cue[slot / 2] = readCue();
      }
    }
    const s = S.guide?.shown || '';
    if (s && seen.at(-1) !== s) seen.push(s);
    // The cue line holds what it shows for 400 ms of wall clock (src/ui.js) and this loop steps the sim faster than
    // that: let the hold pass once when the aim hint is first due, then read the line on the next frame.
    if (s === 'aim' && waited === 1 && !aimCue) aimCue = cue.textContent;
    if (s === 'aim' && !waited) { waited = 1; const t = performance.now() + 450; while (performance.now() < t) { /* the cue's hold */ } }
    if (obey && s === 'aim' && !aiming) { aiming = true; if (!th.held) th.down(); }
    if (aiming && S.run.phase === 'air' && every++ % 6 === 0 && sight.hasAttribute('data-on')) th.move(+sight.dataset.ex || 0, -(+sight.dataset.ey || 0));
  };
  const step = (n = 1) => { for (let i = 0; i < n && S.mode === 'live'; i++) { g.liveStep(0.05); note(); } };
  th.down(); step();
  const padHeld = window.padText();   // 0366: the thumb is down: the pad's own words again
  for (let i = 0; i < 2000 && S.mode === 'live' && !(S.run.phase === 'ramp' && S.run.t.progress >= 0.92); i++) step();
  step(8);
  if (tap) { th.up(); step(); th.down(); step(); th.up(); }
  for (let i = 0; i < 4000 && S.mode === 'live' && !S.card; i++) step();
  if (!tap || aiming) th.up();
  const beatEl = document.querySelector('[data-beat]');
  step(6);   // the aftermath's first frames: the beat is up
  const beat = { shown: !beatEl.hidden, first: beatEl.hasAttribute('data-first'), verdict: beatEl.querySelector('[data-beat-verdict]').textContent, eyebrow: beatEl.querySelector('[data-beat-eyebrow]').textContent };
  for (let i = 0; i < 4000 && S.mode !== 'results'; i++) g.liveStep(0.1);
  S.holdLive = false;
  return { hang, seen, padHeld, beat, aimCue, driveStrips: [...driveStrips], rampStrip, ledge, airStrip, landed: !!S.card.facts.jumped && !S.card.facts.crashed, verdict: S.card.verdict, total: S.card.total, miss: S.card.facts.padMiss, guideDone: S.guide?.done ?? null };
}, { tap, obey });
// 0366: the newcomer's longer words stay inside the round pad (every corner of each line's box inside the circle, with
// room for the border), at ≥ 11 px, and the pad stays a ≥ 44 px target. Measured on the 132 px pad (390×844), the 116 px
// pad of a short phone (375×667) and the 120 px pad of a landscape phone (844×390), then the phone again.
async function expectPadFits(page) {
  for (const [width, height] of [[390, 844], [375, 667], [844, 390], [390, 844]]) {
    await page.setViewportSize({ width, height });
    const m = await page.evaluate(() => {
      const pad = document.querySelector('[data-onethumb]').getBoundingClientRect();
      const cx = pad.left + pad.width / 2, cy = pad.top + pad.height / 2;
      const line = (sel) => {
        const el = document.querySelector(sel), r = el.getBoundingClientRect();
        const dx = Math.max(Math.abs(r.left - cx), Math.abs(r.right - cx)), dy = Math.max(Math.abs(r.top - cy), Math.abs(r.bottom - cy));
        return { px: parseFloat(getComputedStyle(el).fontSize), reach: Math.hypot(dx, dy) };
      };
      return { size: Math.min(pad.width, pad.height), verb: line('[data-thumb-verb]'), act: line('[data-thumb-act]') };
    });
    expect(m.size).toBeGreaterThanOrEqual(44);
    for (const t of [m.verb, m.act]) {
      expect(t.px).toBeGreaterThanOrEqual(11);
      expect(t.reach, `${width}×${height}, a ${m.size} px pad`).toBeLessThanOrEqual(m.size / 2 - 4);
    }
  }
}
const shown = (page, sel) => page.evaluate((sel) => [...document.querySelectorAll(sel)].some((el) => el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden'), sel);

test('phone, one thumb: each hint at its beat and gone once done, then the first landing’s beat and the calm sheet', async ({ browser }) => {
  const page = await browser.newPage(PHONE);
  const errors = await boot(page);
  const first = await toFirstHint(page);
  // 0366: idle on a first run-up, the pad says the hold accelerates; held, it says Climb as always.
  expect(first).toMatchObject({ shown: 'go', cue: 'Hold to goSkip', skip: true, breathing: true, pad: ['Hold to', 'Accelerate'] });
  expect(first.anim).toBe('guide-breathe');
  // 0265: a newcomer's run-up shows one number, the speed; the rest of the line comes up at launch.
  expect(first.strip).toEqual(['spd']);
  await expectPadFits(page);
  const run = await flyThumb(page);
  expect(run.padHeld).toEqual(['Holding', 'Climb']);
  expect(run.driveStrips).toEqual(['spd']);
  expect(run.rampStrip).toEqual(['spd', 'alt', 'g', 'n2']);   // 0449: the climb and the hang show the height and the G
  expect(run.ledge?.strip).toEqual(['spd', 'alt', 'g', 'n2']);
  expect(run.ledge).toMatchObject({ unit: 'ft' });
  expect(run.ledge.alt).toBeGreaterThanOrEqual(80);   // the ledge, 25 m up, reads on the HUD as it did on the broadcast
  expect(run.airStrip).toEqual(['sink', 'g', 'n2']);   // the line in the air, as a returning player's (the tape has the height)
  expect(run.seen.slice(0, 3)).toEqual(['keep', 'tap', 'roll']);
  expect(run.seen.every((s) => ['keep', 'tap', 'roll', 'land', 'aim'].includes(s))).toBe(true);
  expect(new Set(run.seen).size).toBe(run.seen.length);   // each once, in order
  // 0263: after the roll-out, the one thing a thumb does in the air (auto-land has LAND): aim the touchdown.
  expect(run.seen.at(-1)).toBe('aim');
  expect(run.aimCue).toBe('Hold, slide to the dot');
  expect(run.landed).toBe(true);
  expect(run.beat).toMatchObject({ shown: true, first: true, verdict: 'First landing' });
  expect(run.beat.eyebrow).toContain(run.verdict);
  // The calm sheet: Next jump, then Retry (Beat <score>), then Share; no Post form, no ad, nothing over it.
  const sheet = page.locator('[data-screen="results"]');
  await expect(sheet).toHaveAttribute('data-calm', '');
  await expect(page.locator('.results [data-next]')).toBeVisible();
  await expect(page.locator('.results .top-actions-row [data-again]')).toBeVisible();
  expect(await shown(page, '[data-r-post]')).toBe(false);
  expect(await shown(page, '[data-ai-modal]')).toBe(false);
  // A landed newcomer is a newcomer no more: the next Jump has no guide, the title is today's.
  await page.evaluate(() => { const g = window.__coldgas; g.toTitle(); g.startRun('jump'); });
  await page.waitForFunction(() => ['countdown', 'live'].includes(window.__coldgas.S.mode));
  expect(await page.evaluate(() => window.__coldgas.S.guide)).toBeNull();
  // 0366: a returning player's idle run-up keeps today's Hold · Climb.
  expect(await page.evaluate(() => {
    const g = window.__coldgas; g.S.holdLive = true; g.skipCountdown();
    for (let i = 0; i < 10; i++) g.liveStep(0.05);
    g.S.holdLive = false;
    return [window.padText(), window.stripShown()];
  })).toEqual([['Hold', 'Climb'], ['spd', 'alt', 'g', 'n2']]);   // 0265: and the whole line from the start
  await page.evaluate(() => window.__coldgas.toTitle());
  await expect(page.locator('[data-screen="title"]')).not.toHaveAttribute('data-first', '');
  expect(errors).toEqual([]);
  await page.close();
});

test('phone: a first jump that never lets go: one line, Retry alone, and the next attempt’s guide starts at the ledge', async ({ browser }) => {
  const page = await browser.newPage(PHONE);
  const errors = await boot(page);
  await toFirstHint(page);
  const run = await flyThumb(page, { tap: false });
  expect(run.landed).toBe(false);
  // 0472: the hang's limit is seen before it ends the run: over its last 8 s the ring (amber, data-hang) drains
  // monotonically, and the cue line has changed by hang + 14 s (a held thumb is told to lift, then tap, with the count).
  const last8 = run.hang.ring.filter((r) => r.s >= 12);
  expect(run.hang.ring.at(-1).s).toBeGreaterThanOrEqual(19.5);
  expect(last8.length).toBeGreaterThanOrEqual(15);
  for (let i = 1; i < last8.length; i++) expect(last8[i].k, JSON.stringify(last8)).toBeLessThanOrEqual(last8[i - 1].k);
  expect(last8.at(-1).k).toBeLessThan(last8[0].k - 50);
  expect(last8.every((r) => r.on)).toBe(true);
  expect(run.hang.ring.find((r) => r.s === 1)?.on).toBe(false);
  expect(run.hang.cue[1]).toBe('Tap to let go');
  expect(run.hang.cue[14]).toBe('Lift, then tap · 6');
  expect(run.beat.shown).toBe(false);
  await expect(page.locator('[data-screen="results"]')).toHaveAttribute('data-first-wreck', '');
  await expect(page.locator('[data-pointer-text]')).toHaveText('Tap on the ledge');
  const visible = await page.evaluate(() => [...document.querySelectorAll('.results .top-actions-row > .btn')].filter((b) => b.getClientRects().length && getComputedStyle(b).display !== 'none').map((b) => b.innerText.trim()));
  expect(visible).toEqual(['Retry']);
  await page.locator('.results .top-actions-row [data-again]').tap();
  await page.waitForFunction(() => ['countdown', 'live'].includes(window.__coldgas.S.mode));
  const again = await page.evaluate(() => {
    const g = window.__coldgas, S = g.S;
    S.holdLive = true; g.skipCountdown();
    for (let i = 0; i < 10; i++) g.liveStep(0.05);
    return { shown: S.guide?.shown ?? null, done: S.guide?.done, skip: !!document.querySelector('[data-cue].on [data-guide-skip]') };
  });
  expect(again.done & 0b11).toBe(0b11);   // go and keep were done last time: not taught again
  expect(again.shown).toBe('');
  expect(again.skip).toBe(false);
  // A drill from Practice is never the lesson, and its sheet isn't the first wreck's.
  const drill = await page.evaluate(() => {
    const g = window.__coldgas, S = g.S;
    g.toTitle();
    document.querySelector('[data-practice-open]').click();
    document.querySelector('[data-drill]').click();
    return { kind: S.runKind, guide: S.guide };
  });
  expect(drill).toEqual({ kind: 'drill', guide: null });
  expect(errors).toEqual([]);
  await page.close();
});

test('Skip ends the guide for good; keys get it in their own words', async ({ browser }) => {
  const page = await browser.newPage(PHONE);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = await boot(page);
  const hint = await toFirstHint(page);
  expect(hint.skip).toBe(true);
  // 0366: under reduced motion the newcomer's pad still says it, with no pulse (a still outline).
  expect(hint.pad).toEqual(['Hold to', 'Accelerate']);
  expect(hint.anim).toBe('none');
  // (The live clock is the test's: the cue line would let the line go after its 0.6 s without the next frame's ask.)
  await page.evaluate(() => document.querySelector('[data-cue] [data-guide-skip]').click());
  expect(await page.evaluate(() => ({ guide: window.__coldgas.S.guide, saved: localStorage.getItem('coldgas_guide') }))).toEqual({ guide: null, saved: 'skip' });
  await page.evaluate(() => { const g = window.__coldgas; g.toTitle(); g.startRun('jump'); });
  await page.waitForFunction(() => ['countdown', 'live'].includes(window.__coldgas.S.mode));
  expect(await page.evaluate(() => window.__coldgas.S.guide)).toBeNull();
  await page.close();
  // A keyboard, a first visit: the same moments in its keys.
  const desk = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const e2 = await boot(desk);
  await desk.keyboard.press('KeyG'); await desk.keyboard.press('KeyG');   // the device is the keyboard
  const k = await toFirstHint(desk);
  expect(k.shown).toBe('go');
  expect(k.cue).toContain('Hold ↑ to go');
  // 0472: keys on the ledge, still (↑ up the curl, ↓ to stop on it) and no Space: the tap's line counts the hang's last seconds.
  await desk.keyboard.down('ArrowUp');
  await desk.evaluate(() => { const g = window.__coldgas, S = g.S; for (let i = 0; i < 2000 && S.mode === 'live' && !(S.run.phase === 'ramp' && S.run.t.progress >= 0.88); i++) g.liveStep(0.05); });
  await desk.keyboard.up('ArrowUp');
  await desk.keyboard.down('ArrowDown');
  const keyHang = await desk.evaluate(() => {
    const g = window.__coldgas, S = g.S, cue = document.querySelector('[data-cue]');
    let at = -1;
    for (let i = 0; i < 800 && S.mode === 'live' && S.run.phase === 'ramp' && (at < 0 || S.run.tick - at < 240 * 14); i++) { g.liveStep(0.05); if (at < 0 && S.run.hang) at = S.run.tick; }
    const t = performance.now() + 450; while (performance.now() < t) { /* the cue's hold */ }
    g.liveStep(0);
    return { hung: at >= 0, phase: S.run.phase, cue: cue.textContent };
  });
  await desk.keyboard.up('ArrowDown');
  expect(keyHang).toEqual({ hung: true, phase: 'ramp', cue: 'Space to let go · 6' });
  expect(errors).toEqual([]);
  expect(e2).toEqual([]);
  await desk.close();
});

test('phone, one thumb: a newcomer who slides onto the dot as the aim hint says lands nearer the mark, for no less', async ({ browser }) => {
  test.setTimeout(600_000);   // two SwiftShader boots and two whole flights (LESSONS 2026-11-03: a boot can take 67 s)
  const runs = {};
  for (const obey of [false, true]) {
    const page = await browser.newPage(PHONE);
    const errors = await boot(page);
    await toFirstHint(page);
    runs[obey] = await flyThumb(page, { obey });
    expect(runs[obey].seen.at(-1)).toBe('aim');
    expect(runs[obey].landed).toBe(true);
    expect(errors).toEqual([]);
    await page.close();
  }
  expect(runs[true].miss).toBeLessThan(runs[false].miss - 2);   // Node: 0.7–1.7 m against 5.6–5.9 m
  expect(runs[true].miss).toBeLessThanOrEqual(2.5);
  expect(runs[true].total).toBeGreaterThanOrEqual(runs[false].total);
});

// 0470: on one thumb the release never gives two opposite orders. Every frame from the tap on the ledge to the touchdown, the
// cue line, the pad and the landing ladder's box are read as drawn: never a hands-off line ("Let it roll") with a pad or a
// box that asks for the thumb ("Hold · Land", "Slide · Aim"). Hands off after the tap, and with the thumb pressed right
// after it. And the tap's own hint goes on the frame the tap is taken, not 600 ms later.
const flyClash = (page, { press }) => page.evaluate(({ press }) => {
  const g = window.__coldgas, S = g.S, th = g.thumb;
  const cue = document.querySelector('[data-cue]'), box = document.querySelector('[data-d-state]');
  const line = () => (cue.classList.contains('on') ? cue.textContent.trim() : '');
  const step = () => g.liveStep(0.05);
  // From the ledge on, each 50 ms step takes 50 ms of page time, so the cue line's 400 ms hold (src/ui.js cue_) runs as on a
  // phone. Its 600 ms expiry never fires inside this loop (ui.tickCue is the frame loop's), so a stale line would stay: stricter.
  const real = () => { const t = performance.now() + 50; while (performance.now() < t) { /* a frame */ } step(); };
  S.holdLive = true;
  g.startRun('jump'); g.skipCountdown();
  th.down(); step();
  for (let i = 0; i < 2000 && S.mode === 'live' && !(S.run.phase === 'ramp' && S.run.t.progress >= 0.92); i++) step();
  th.up();
  for (let i = 0; i < 12; i++) real();   // on the ledge, the thumb off, as a person reads it
  const before = line();
  th.down(); step();   // the tap (a press on the ledge): on its first frame its hint is done, and gone
  const afterTap = line();
  th.up(); real();
  if (press) { th.down(); }
  const frames = [], clashes = [];
  for (let i = 0; i < 400 && S.mode === 'live' && !S.card && S.run.phase !== 'landed'; i++) {
    real();
    const words = line(), pad = window.padText().join(' · '), ladder = box && box.getClientRects().length ? box.textContent.trim() : '';
    frames.push(words);
    if (/let it roll|let go of/i.test(words) && (/^(hold|slide)/i.test(pad) || /hold/i.test(ladder))) clashes.push(`${S.run.tick} "${words}" / ${pad} / ${ladder}`);
  }
  th.up();
  for (let i = 0; i < 4000 && S.mode !== 'results'; i++) g.liveStep(0.1);
  S.holdLive = false;
  return { before, afterTap, clashes, frames: frames.length, saidRoll: frames.some((w) => /let it roll/i.test(w)), landed: !!S.card?.facts.jumped && !S.card.facts.crashed };
}, { press });

test('phone, one thumb: from the release to the touchdown, one order at a time (0470)', async ({ browser }) => {
  test.setTimeout(600_000);   // two SwiftShader boots and two whole flights (LESSONS 2026-11-03: a boot can take 67 s)
  for (const press of [false, true]) {
    const page = await browser.newPage(PHONE);
    const errors = await boot(page);
    const r = await flyClash(page, { press });
    expect(r.before, 'the ledge hint is up before the tap').toBe('Tap to let go');
    expect(r.afterTap, 'the tap\'s hint goes on the tap').not.toBe('Tap to let go');
    expect(r.frames).toBeGreaterThan(20);
    expect(r.clashes, press ? 'pressed after the tap' : 'hands off').toEqual([]);
    expect(r.saidRoll).toBe(false);   // on one thumb the pad is the roll's one voice
    expect(r.landed).toBe(true);
    expect(errors).toEqual([]);
    await page.close();
  }
});
