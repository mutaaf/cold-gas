import { test, expect } from '@playwright/test';
import { metDaily } from './met-daily.js';

// 0218: on the keys a Lineup Daily is the hand's own day (src/daily.js formOf): no modelled keyboard player lands the one
// thumb's 720, so the title asks for a full turn, and the reference's clean 360 meets it. 2026-11-28 is a mark-lineup day
// (tests/e2e/challenge.spec.js flies it on one thumb).
const DAY = new Date('2026-11-28T15:00:00Z');
const ready = (page) => page.waitForFunction(() => window.__coldgas?.physicsReady?.(), null, { timeout: 90_000 });

test('a Lineup Daily on the keys asks for a full turn near the mark, and a clean 360 meets it', async ({ browser }) => {
  test.setTimeout(180_000);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await metDaily(ctx);   // 0477: the day's goal, not the starter
  const page = await ctx.newPage();
  await page.clock.setFixedTime(DAY);
  await page.route('**/coldgas/api/**', (r) => r.abort());
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/coldgas/?gfx=low');
  await ready(page);
  const card = page.locator('[data-title-extra] .xc-daily');
  await expect(card.locator('.xc-goal')).toHaveText('Roll a full turn and land within 16 ft of the mark', { useInnerText: true });
  await expect(card.locator('[data-daily-hint]')).toHaveCount(0);   // the one thumb's "Slide up on the run-up" is not the keys'
  await page.screenshot({ path: test.info().outputPath('daily-lineup-keys-1440.png') });
  await card.locator('[data-daily-play]').click();
  const r = await page.evaluate(() => {
    const g = window.__coldgas, S = g.S;
    S.autopilot = g.createAutopilot(g.stage.course);
    g.skipCountdown();
    for (let i = 0; i < 4000 && !S.card; i++) g.liveStep(0.1);
    S.autopilot = null;
    for (let i = 0; i < 4000 && S.mode !== 'results'; i++) g.liveStep(0.1);
    return { course: S.run?.course, rotations: S.card?.facts?.rotations, padMiss: S.card?.facts?.padMiss };
  });
  expect(r.course).toBe('lineup');
  expect(r.rotations).toBe(1);
  expect(r.padMiss).toBeLessThanOrEqual(5);
  await expect(page.locator('[data-daily-line]')).toHaveText(/^Daily ✓ complete · streak 1$/);
  // 0137: tomorrow (11-29, a roll-lineup day) in the form the keys will fly it, once, under the Daily's line
  await expect(page.locator('[data-daily-next]')).toHaveText('Tomorrow · The Lineup: roll a full turn over the row and land clean');
  expect(errors).toEqual([]);
  await ctx.close();
});

// 0137 on a small phone: a met Daily (2026-11-27, mark-show: the reference lands 1.5 m from the mark) names tomorrow's
// (11-28, mark-lineup) in the one thumb's form, and Retry stays on the screen under it.
test('a met Daily on a 360 px phone names tomorrow’s, and Retry stays on the screen', async ({ browser }) => {
  test.setTimeout(180_000);
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true });
  await metDaily(ctx);   // 0477: the day's goal, not the starter
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date('2026-11-27T15:00:00Z'));
  await page.route('**/coldgas/api/**', (r) => r.abort());
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/coldgas/?gfx=low&play=jump&course=show');
  await ready(page);
  await page.waitForFunction(() => !!window.__coldgas.S.run, null, { timeout: 30_000 });
  await page.evaluate(() => {
    const g = window.__coldgas, S = g.S;
    S.autopilot = g.createAutopilot(g.stage.course);
    g.skipCountdown();
    for (let i = 0; i < 4000 && !S.card; i++) g.liveStep(0.1);
    S.autopilot = null;
    for (let i = 0; i < 4000 && S.mode !== 'results'; i++) g.liveStep(0.1);
  });
  await expect(page.locator('[data-daily-line]')).toHaveText('Daily ✓ complete · streak 1');
  const next = page.locator('[data-daily-next]');
  await expect(next).toHaveText('Tomorrow · The Lineup: roll two turns and land within 13 ft of the mark');
  await expect(page.locator('.results .retry-btn')).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: test.info().outputPath('daily-next-360.png') });
  expect(errors).toEqual([]);
  await ctx.close();
});

// 0467: the Pro day (2026-12-12, pro-wall) on a phone, reached the way 12-12's new player did: the Show landed, Next jump to the
// Wall, landed on Assist. Retry keeps the tier and can never meet the day, so the sheet names the goal (no "try again") with one
// quiet button that flies the Wall on Pro; that run's sheet grades the Daily on Pro.
test('the Pro day landed on Assist offers Pro on the sheet, never "try again"', async ({ browser }) => {
  test.setTimeout(240_000);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await metDaily(ctx);   // 0477: the day's goal, not the starter
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date('2026-12-12T15:00:00Z'));
  await page.route('**/coldgas/api/**', (r) => r.abort());
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/coldgas/?gfx=low&play=jump&course=show');
  await ready(page);
  const toSheet = (tier) => page.evaluate((tier) => {
    const g = window.__coldgas, S = g.S;
    S.autopilot = g.createAutopilot(g.stage.course);
    g.skipCountdown();
    for (let i = 0; i < 4000 && !S.card; i++) g.liveStep(0.1);
    if (tier) S.card.tier = tier;   // the card is decided at the run's end and shown after (the autopilot flies Assist)
    S.autopilot = null;
    for (let i = 0; i < 4000 && S.mode !== 'results'; i++) g.liveStep(0.1);
    return { course: S.run?.course, tier: S.card?.tier, flyTier: S.flyTier, mode: S.mode };
  }, tier);
  await page.waitForFunction(() => !!window.__coldgas.S.run, null, { timeout: 30_000 });
  expect((await toSheet()).course).toBe('show');
  await page.locator('[data-next]').tap();
  await page.waitForFunction(() => window.__coldgas.S.run?.course === 'wall' && window.__coldgas.S.mode !== 'results', null, { timeout: 30_000 });
  expect(await toSheet()).toMatchObject({ course: 'wall', tier: 'assist', mode: 'results' });
  const line = page.locator('[data-daily-line]');
  await expect(line).toHaveText('Daily · Score 72+ on Pro or Advanced');
  const tierBtn = page.locator('[data-daily-tier]');
  await expect(tierBtn).toHaveText('Try it on Pro');
  await expect(tierBtn).toBeInViewport({ ratio: 1 });
  // One filled button on the sheet (Next jump), and the score above the Daily line.
  // (Retry is styled down to a second voice beside Next: .second, 0257.)
  expect(await page.locator('.results .btn.primary:not(.second):visible').count()).toBe(1);
  const [score, lb] = await Promise.all([page.locator('.results [data-r-total]').boundingBox(), line.boundingBox()]);
  expect(score.y).toBeLessThan(lb.y);
  await page.screenshot({ path: test.info().outputPath('daily-pro-tier-390.png') });
  await tierBtn.tap();
  await page.waitForFunction(() => window.__coldgas.S.run?.course === 'wall' && window.__coldgas.S.mode !== 'results', null, { timeout: 30_000 });
  expect(await page.evaluate(() => window.__coldgas.S.tier)).toBe('pro');
  const pro = await toSheet('pro');
  expect(pro).toMatchObject({ course: 'wall', flyTier: 'pro', tier: 'pro' });
  await expect(line).toHaveText(/^Daily (✓ complete · streak 1|: \d+\.\d, need 72 — try again)$/);
  await expect(page.locator('[data-daily-tier]')).toHaveCount(0);
  expect(await page.evaluate(() => window.__coldgas.obs.payload().play['daily-start'])).toBe(1);
  expect(errors).toEqual([]);
  await ctx.close();
});

// 0468: the sheet's "Try it on Pro" on a one-thumb phone. The countdown names the full pad (never the one thumb's amber dot),
// the Pro is lent for the Daily (Retry keeps it, Home gives the one thumb back, nothing saved), and a wrecked lent run offers
// one quiet "Back to Assist" that flies the one thumb on the same course.
test('on a phone, "Try it on Pro" names the full pad and lends Pro for the Daily only', async ({ browser }) => {
  test.setTimeout(540_000);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await metDaily(ctx);   // 0477: the day's goal, not the starter
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date('2026-12-12T15:00:00Z'));
  await page.route('**/coldgas/api/**', (r) => r.abort());
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/coldgas/?gfx=low&play=jump&course=show');
  await ready(page);
  // `crash`: the sheet of a wreck (the card is decided at the run's end and shown after; the autopilot lands).
  const toSheet = (tier, crash = false) => page.evaluate(([tier, crash]) => {
    const g = window.__coldgas, S = g.S;
    S.autopilot = g.createAutopilot(g.stage.course);
    g.skipCountdown();
    for (let i = 0; i < 4000 && !S.card; i++) g.liveStep(0.1);
    if (tier) S.card.tier = tier;
    if (crash) { S.card.facts.crashed = true; S.card.verdict = 'Wrecked'; }
    S.autopilot = null;
    for (let i = 0; i < 4000 && S.mode !== 'results'; i++) g.liveStep(0.1);
    return { course: S.run?.course, tier: S.card?.tier, flyTier: S.flyTier, mode: S.mode };
  }, [tier, crash]);
  const started = (course) => page.waitForFunction((c) => window.__coldgas.S.run?.course === c && window.__coldgas.S.mode !== 'results', course, { timeout: 30_000 });
  const state = () => page.evaluate(() => ({ tier: window.__coldgas.S.tier, flyTier: window.__coldgas.S.flyTier, scheme: document.querySelector('[data-touch]').dataset.scheme, saved: localStorage.getItem('coldgas_tier') }));
  const lendBack = page.locator('.results [data-lend-back]');
  const filled = () => page.locator('.results .btn.primary:not(.second):visible').count();
  // Every cue line shown from here on.
  const cues = () => page.evaluate(() => window.__cues.splice(0));
  await page.waitForFunction(() => !!window.__coldgas.S.run, null, { timeout: 30_000 });
  expect((await toSheet()).course).toBe('show');
  await page.locator('[data-next]').tap();
  await started('wall');
  expect(await toSheet()).toMatchObject({ course: 'wall', tier: 'assist', mode: 'results' });
  expect((await state()).scheme).toBe('thumb');
  await page.evaluate(() => {
    window.__cues = [];
    const el = document.querySelector('[data-cue]');
    new MutationObserver(() => { if (el.textContent) window.__cues.push(el.textContent); }).observe(el, { childList: true, characterData: true, subtree: true });
  });
  await page.locator('[data-daily-tier]').tap();
  await started('wall');
  expect(await state()).toMatchObject({ tier: 'pro', flyTier: 'pro', scheme: 'classic' });
  expect((await state()).saved).not.toBe('pro');
  // The countdown's line names the pad (read from the cues recorded: the live cue moves on to "Hold GO to drive" at Go).
  await page.waitForFunction(() => window.__cues.some((c) => /\bGO\b/.test(c) && /\bRELEASE\b/.test(c)), null, { timeout: 10_000 });
  await page.screenshot({ path: test.info().outputPath('daily-pro-countdown-390.png') });
  expect(await toSheet('pro', true)).toMatchObject({ course: 'wall', flyTier: 'pro', mode: 'results' });
  const shown = await cues();
  expect(shown.length).toBeGreaterThan(0);
  for (const c of shown) expect(c).not.toMatch(/amber dot|holding the pad/i);
  // The wreck's sheet: Retry filled, "Back to Assist" quiet beside it.
  await expect(lendBack).toBeVisible();
  await expect(lendBack).toHaveText('Back to Assist');
  expect(await filled()).toBe(1);
  await page.screenshot({ path: test.info().outputPath('daily-pro-wreck-390.png') });
  // Retry keeps the lent Pro.
  await page.locator('.results .top-actions-row [data-again]').tap();
  await page.waitForFunction(() => window.__coldgas.S.mode === 'countdown' || window.__coldgas.S.mode === 'live', null, { timeout: 30_000 });
  expect(await state()).toMatchObject({ tier: 'pro', flyTier: 'pro', scheme: 'classic' });
  expect(await toSheet('pro')).toMatchObject({ course: 'wall', flyTier: 'pro', mode: 'results' });
  await expect(lendBack).toBeHidden();
  // Home gives the one thumb back; Pro was never saved.
  await page.locator('.results .top-actions-row [data-home]').tap();
  await page.locator('[data-leave-go]').tap();   // the landed Pro jump is board-eligible: "Leave without posting?"
  await page.waitForFunction(() => window.__coldgas.S.mode === 'title', null, { timeout: 30_000 });
  expect(await state()).toMatchObject({ tier: 'assist' });   // (the pad itself reads classic with no run on: syncScheme)
  expect(await page.evaluate(() => window.__coldgas.touch.get().scheme)).toBe('thumb');
  expect((await state()).saved).not.toBe('pro');
  await expect(page.locator('.title [data-assist-state]')).toHaveText('On');
  await expect(page.locator('.title [data-controls-label]')).toHaveText('One-thumb');
  // 0490: the Retry's landed Pro met the day, so the Wall on Assist now reads complete: no "Try it on Pro", no "try again".
  await page.evaluate(() => window.__coldgas.startRun('jump'));
  await started('wall');
  expect(await toSheet()).toMatchObject({ course: 'wall', tier: 'assist' });
  await expect(page.locator('[data-daily-line]')).toHaveText(/^Daily ✓ complete · streak \d+$/);
  await expect(page.locator('[data-daily-tier]')).toHaveCount(0);
  // Again on a day not yet met (the device as metDaily set it): the Wall on Assist, Pro from the sheet, wrecked, Back to Assist
  // flies one thumb on the Wall.
  await page.evaluate(() => localStorage.setItem('coldgas_daily', JSON.stringify({ last: '2026-01-01', streak: 1, best: 1 })));
  await page.locator('.results .top-actions-row [data-again]').tap();
  await started('wall');
  expect(await toSheet()).toMatchObject({ course: 'wall', tier: 'assist' });
  await page.locator('[data-daily-tier]').tap();
  await started('wall');
  expect(await toSheet('pro', true)).toMatchObject({ flyTier: 'pro' });
  await lendBack.tap();
  await page.waitForFunction(() => window.__coldgas.S.mode === 'countdown' || window.__coldgas.S.mode === 'live', null, { timeout: 30_000 });
  expect(await state()).toMatchObject({ tier: 'assist', flyTier: 'assist', scheme: 'thumb' });
  expect(await page.evaluate(() => window.__coldgas.S.run.course)).toBe('wall');
  // Adapt's step-down off a lent Pro (three wrecks on it), then Undo: Pro is lent again, never saved; Home gives Assist back.
  expect(await toSheet()).toMatchObject({ course: 'wall', tier: 'assist' });
  await page.locator('[data-daily-tier]').tap();
  await started('wall');
  for (let k = 0; k < 3; k++) {
    if (k) {
      await page.locator('.results .top-actions-row [data-again]').tap();
      await page.waitForFunction(() => window.__coldgas.S.mode === 'countdown' || window.__coldgas.S.mode === 'live', null, { timeout: 30_000 });
    }
    expect(await toSheet('pro', true)).toMatchObject({ flyTier: 'pro', mode: 'results' });
  }
  await expect(page.locator('[data-adapt-undo]')).toBeVisible();
  expect((await state()).tier).toBe('assist');
  await page.locator('[data-adapt-undo]').tap();
  expect(await state()).toMatchObject({ tier: 'pro' });
  expect((await state()).saved).not.toBe('pro');
  await page.locator('.results .top-actions-row [data-home]').tap();
  await page.waitForFunction(() => window.__coldgas.S.mode === 'title', null, { timeout: 30_000 });
  expect((await state()).tier).toBe('assist');
  expect((await state()).saved).not.toBe('pro');
  expect(errors).toEqual([]);
  await ctx.close();
});

// 0469: the title's own "Play today's" on the Pro day lends Pro to one thumb the way the sheet's "Try it on Pro" does (0468):
// nothing saved, a wreck offers "Back to Assist", Retry keeps Pro, Home gives the one thumb back. The keys still save the tier.
test('on a phone, the title’s "Play today’s" lends the day’s Pro and Home gives the one thumb back', async ({ browser }) => {
  test.setTimeout(360_000);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await metDaily(ctx);   // 0477: the day's goal, not the starter
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date('2026-12-12T15:00:00Z'));
  await page.route('**/coldgas/api/**', (r) => r.abort());
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/coldgas/?gfx=low&play=jump&course=show');
  await ready(page);
  const toSheet = (tier, crash = false) => page.evaluate(([tier, crash]) => {
    const g = window.__coldgas, S = g.S;
    S.autopilot = g.createAutopilot(g.stage.course);
    g.skipCountdown();
    for (let i = 0; i < 4000 && !S.card; i++) g.liveStep(0.1);
    if (tier) S.card.tier = tier;
    if (crash) { S.card.facts.crashed = true; S.card.verdict = 'Wrecked'; }
    S.autopilot = null;
    for (let i = 0; i < 4000 && S.mode !== 'results'; i++) g.liveStep(0.1);
    return { course: S.run?.course, tier: S.card?.tier, flyTier: S.flyTier, mode: S.mode };
  }, [tier, crash]);
  const started = (course) => page.waitForFunction((c) => window.__coldgas.S.run?.course === c && window.__coldgas.S.mode !== 'results', course, { timeout: 30_000 });
  const state = () => page.evaluate(() => ({ tier: window.__coldgas.S.tier, flyTier: window.__coldgas.S.flyTier, lent: window.__coldgas.S.lentTier,
    scheme: document.querySelector('[data-touch]').dataset.scheme, saved: localStorage.getItem('coldgas_tier') }));
  const home = async () => {
    await page.locator('.results .top-actions-row [data-home]').tap();
    const leave = page.locator('[data-leave-go]');   // a landed, board-eligible jump asks "Leave without posting?"
    await Promise.race([leave.waitFor({ state: 'visible', timeout: 5_000 }).then(() => leave.tap()).catch(() => {}),
      page.waitForFunction(() => window.__coldgas.S.mode === 'title', null, { timeout: 5_000 }).catch(() => {})]);
    await page.waitForFunction(() => window.__coldgas.S.mode === 'title', null, { timeout: 30_000 });
  };
  const lendBack = page.locator('.results [data-lend-back]');
  await page.waitForFunction(() => !!window.__coldgas.S.run, null, { timeout: 30_000 });
  expect(await toSheet()).toMatchObject({ course: 'show', tier: 'assist', mode: 'results' });
  await home();
  expect(await page.evaluate(() => window.__coldgas.touch.get().scheme)).toBe('thumb');
  await expect(page.locator('.title [data-assist-state]')).toHaveText('On');
  const before = (await state()).saved;
  expect(before).not.toBe('pro');
  // The title's Daily card: Play today's flies the Wall on a lent Pro, the full pad, nothing saved.
  await page.locator('.title [data-daily-play]').tap();
  await started('wall');
  expect(await state()).toMatchObject({ tier: 'pro', flyTier: 'pro', scheme: 'classic', lent: 'assist', saved: before });
  // Wrecked on the lent Pro: Retry filled, one quiet "Back to Assist".
  expect(await toSheet('pro', true)).toMatchObject({ course: 'wall', flyTier: 'pro', mode: 'results' });
  await expect(lendBack).toBeVisible();
  await expect(lendBack).toHaveText('Back to Assist');
  expect(await page.locator('.results .btn.primary:not(.second):visible').count()).toBe(1);
  // Retry keeps the lent Pro.
  await page.locator('.results .top-actions-row [data-again]').tap();
  await page.waitForFunction(() => window.__coldgas.S.mode === 'countdown' || window.__coldgas.S.mode === 'live', null, { timeout: 30_000 });
  expect(await state()).toMatchObject({ tier: 'pro', flyTier: 'pro', scheme: 'classic', lent: 'assist' });
  expect(await toSheet('pro')).toMatchObject({ course: 'wall', flyTier: 'pro', mode: 'results' });
  // Home: Assist and the one thumb are back, Pro was never saved, and the plain Jump flies one thumb on Assist.
  await home();
  expect(await state()).toMatchObject({ tier: 'assist', lent: null, saved: before });
  await expect(page.locator('.title [data-assist-state]')).toHaveText('On');
  await expect(page.locator('.title [data-controls-label]')).toHaveText('One-thumb');
  await page.screenshot({ path: test.info().outputPath('title-after-lent-daily-390.png') });
  await page.evaluate(() => window.__coldgas.startRun('jump'));
  await page.waitForFunction(() => window.__coldgas.S.mode === 'countdown' || window.__coldgas.S.mode === 'live', null, { timeout: 30_000 });
  expect(await state()).toMatchObject({ tier: 'assist', flyTier: 'assist', scheme: 'thumb' });
  expect(errors).toEqual([]);
  await ctx.close();
});

// 0469: on the keys, and on touch with the classic pad, the title's "Play today's" on the Pro day still sets and saves Pro
// (0467's rule): only one thumb borrows it.
for (const how of ['keys', 'classic touch']) {
  test(`on ${how}, the title’s "Play today’s" on the Pro day saves Pro`, async ({ browser }) => {
    test.setTimeout(180_000);
    const touch = how !== 'keys';
    const ctx = await browser.newContext(touch ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 720 } });
    await metDaily(ctx);   // 0477: the day's goal, not the starter
    const page = await ctx.newPage();
    await page.clock.setFixedTime(new Date('2026-12-12T15:00:00Z'));
    await page.route('**/coldgas/api/**', (r) => r.abort());
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/coldgas/?gfx=low');
    await ready(page);
    const play = page.locator('.title [data-daily-play]');
    if (touch) {
      await page.evaluate(() => window.__coldgas.touch.set('scheme', 'classic'));
      await play.tap();
    } else {
      await page.keyboard.press('Shift');   // the keys are the last device
      await play.focus();
      await page.keyboard.press('Enter');
    }
    await page.waitForFunction(() => window.__coldgas.S.run?.course === 'wall', null, { timeout: 60_000 });
    expect(await page.evaluate(() => window.__coldgas.input.device()) === 'touch').toBe(touch);   // the tap counted as touch, the Enter didn't
    expect(await page.evaluate(() => ({ tier: window.__coldgas.S.tier, lent: window.__coldgas.S.lentTier, saved: localStorage.getItem('coldgas_tier') })))
      .toEqual({ tier: 'pro', lent: null, saved: 'pro' });
    expect(errors).toEqual([]);
    await ctx.close();
  });
}
