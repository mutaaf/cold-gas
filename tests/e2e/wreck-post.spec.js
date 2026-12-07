import { test, expect } from '@playwright/test';

// Ticket 0204: a wreck isn't offered to the board. The critic's sheet read 35.0 "Wrecked" with "Post · would be #1
// today" beside the initials. Now a run whose card says it crashed shows no Post, asks the board no rank (no dry
// request), and Home never asks "Leave without posting?". A landed run keeps Post and its rank (0141:
// network.spec.js 'double-click Post…', and the landed case here at both sizes). The crash is the Show reference as a jump of the
// player's own, every input zeroed from the release + 0.125 s (wreck-hud.spec.js's: it ends flipped, Wrecked); the
// sim is stepped from the test (liveStep), so the canvas isn't drawn.
// 0294: a UTC day whose Daily is on the Show (mark-show; tests/unit/comeback.test.js asserts it), so the wreck is on its course.
const SHOW_DAY = new Date(20770 * 86_400_000 + 3_600_000);
test.describe.configure({ mode: 'parallel' });
test.slow();   // a boot and a whole flight on software GL

for (const [w, h, touch] of [[390, 844, true], [1280, 720, false]]) {
  test(`${w}×${h}: a wreck's sheet offers no Post, no rank, and Home doesn't ask to post it`, async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width: w, height: h }, ...(touch ? { hasTouch: true, isMobile: true } : {}) });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', () => { throw new Error('no browser dialogs'); });
    let drys = 0, posts = 0;
    await page.route(/\/api\/scores$/, (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      if (route.request().postDataJSON()?.dry === true) drys++; else posts++;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rank: 1, dry: true, card: { total: 35 }, course: 'show', tier: 'assist' }) });
    });
    await page.route(/\/api\/judge\/stream$/, (route) => route.abort());
    await page.clock.setFixedTime(SHOW_DAY);   // 0294: today's Daily is on the Show, the wreck's course
    await page.goto('/coldgas/?gfx=low&course=show');
    await page.waitForFunction(() => window.__coldgas?.physicsReady?.(), null, { timeout: 60_000 });
    const card = await page.evaluate(() => {
      const g = window.__coldgas, S = g.S;
      g.stage.render = () => {};
      g.startRun('jump');
      const ap = g.createAutopilot(g.stage.course);
      S.autopilot = (run) => {
        const i = ap(run);
        if (S.released && run.tick - S.releaseTick >= 0.125 * 240) for (const k of g.inputKeys) i[k] = 0;
        return i;
      };
      g.skipCountdown();
      for (let i = 0; i < 4000 && S.run.phase !== 'done'; i++) g.liveStep(0.05);
      S.autopilot = null;   // the player's own run from here (an autopilot's run is never offered the board)
      g.fastForward();
      return { kind: S.runKind, total: S.card?.total, verdict: S.card?.verdict, crashed: !!S.card?.facts?.crashed, jumped: !!S.card?.facts?.jumped };
    });
    const txt = JSON.stringify(card);
    expect(card.kind, txt).toBe('jump');
    expect(card.crashed, txt).toBe(true);
    expect(card.verdict, txt).toBe('Wrecked');
    expect(card.jumped, txt).toBe(true);
    expect(card.total, txt).toBeGreaterThan(0);   // a score the old sheet would have offered the board
    await page.waitForFunction(() => ['results', 'replay'].includes(window.__coldgas.S.mode), null, { timeout: 30_000 });
    // Give a dry request the time it would have taken to land on the button.
    await page.waitForTimeout(1500);
    await expect(page.locator('[data-r-post]')).toBeHidden();
    await expect(page.locator('[data-r-post-btn]')).toBeHidden();
    expect(await page.evaluate(() => document.querySelector('.results')?.innerText || '')).not.toMatch(/would be #\d/);
    expect(drys).toBe(0);
    // 0294: a wreck is not a missed Daily. No Daily line on the sheet, the streak untouched, and the funnel counts daily-wreck
    // once, never daily-miss (or done, or the old daily-run).
    await expect(page.locator('[data-daily-line]')).toHaveCount(0);
    const daily = await page.evaluate(() => ({ streak: localStorage.getItem('coldgas_daily'), play: window.__coldgas.obs.payload().play }));
    expect(daily.streak).toBe(null);
    expect(daily.play['daily-wreck']).toBe(1);
    expect(Object.keys(daily.play).filter((k) => /^daily-(miss|done|run)$/.test(k))).toEqual([]);
    // Home goes straight to the title: nothing unposted to ask about.
    await page.keyboard.press('KeyH');
    await expect.poll(() => page.evaluate(() => window.__coldgas.S.mode)).toBe('title');
    await expect(page.locator('[data-leave]')).toBeHidden();
    expect(posts).toBe(0);
    expect(errors).toEqual([]);
    await page.close();
  });
}

// The other side (0141 unchanged): the same reference flown clean as the player's own jump keeps Post and its rank, and
// (0364) on fresh storage that Post is one tap with three suggested letters.
// Ticket 0272, folded in here so the suite's test count (and CI's shard cut) stays put: first a run that never leaves the
// wall (the Show with nothing held: "No climb", ≈ 12 points). It is no mark: the run line is neutral ("No jump · not a mark
// yet"), never the "first mark" pill, and it isn't kept as this device's best. So the landed reference flown next reads
// "Your first mark on this event", not "New best +x" measured from the stall.
for (const [w, h, touch] of [[390, 844, true], [1280, 720, false]]) {
  test(`${w}×${h}: a landed jump's sheet still offers Post with its rank`, async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width: w, height: h }, ...(touch ? { hasTouch: true, isMobile: true } : {}) });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const sent = [];
    await page.route(/\/api\/scores$/, (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      const body = route.request().postDataJSON();
      if (body?.dry !== true) sent.push(body);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rank: 1, ...(body?.dry === true ? { dry: true } : {}), card: { total: 90 }, course: 'show', tier: 'assist' }) });
    });
    await page.route(/\/api\/judge\/stream$/, (route) => route.abort());
    await page.goto('/coldgas/?gfx=low&course=show');
    await page.waitForFunction(() => window.__coldgas?.physicsReady?.(), null, { timeout: 60_000 });
    const line = () => page.evaluate(() => ({ state: document.querySelector('[data-runline]')?.dataset.state, text: document.querySelector('[data-r-pb]')?.textContent }));
    const stall = await page.evaluate(() => {
      const g = window.__coldgas, S = g.S;
      g.stage.render = () => {};
      g.startRun('jump');
      S.autopilot = () => { const i = {}; for (const k of g.inputKeys) i[k] = 0; return i; };   // nothing held, ever
      g.skipCountdown();
      for (let i = 0; i < 8000 && S.run.phase !== 'done'; i++) g.liveStep(0.05);
      S.autopilot = null;
      g.fastForward();
      return { total: S.card?.total, verdict: S.card?.verdict, jumped: !!S.card?.facts?.jumped, crashed: !!S.card?.facts?.crashed };
    });
    const st = JSON.stringify(stall);
    expect(stall, st).toMatchObject({ jumped: false, crashed: false });
    expect(stall.total, st).toBeGreaterThan(0);   // a score the old line called "Your first mark"
    await page.waitForFunction(() => ['results', 'replay'].includes(window.__coldgas.S.mode), null, { timeout: 30_000 });
    expect(await line(), st).toEqual({ state: 'neutral', text: 'No jump · not a mark yet' });
    await expect(page.locator('[data-r-post-btn]')).toBeHidden();
    await page.waitForTimeout(500);   // the ghost store settles (ghostLoaded → saveBest)
    expect(await page.evaluate(() => { const b = window.__coldgas.S.ghosts.show; return b && !b.ref ? b.total : null; }), st).toBeNull();
    const crashed = await page.evaluate(() => {
      const g = window.__coldgas, S = g.S;
      g.startRun('jump'); S.autopilot = g.createAutopilot(g.stage.course); g.skipCountdown();
      for (let i = 0; i < 4000 && S.run.phase !== 'done'; i++) g.liveStep(0.05);
      S.autopilot = null;
      g.fastForward();
      return !!S.card?.facts?.crashed;
    });
    expect(crashed).toBe(false);
    await page.waitForFunction(() => ['results', 'replay'].includes(window.__coldgas.S.mode), null, { timeout: 30_000 });
    expect(await line()).toEqual({ state: 'first', text: 'Your first mark on this event' });
    await expect(page.locator('[data-r-post-btn]')).toBeVisible();
    await expect(page.locator('[data-r-post-rank]')).toContainText('would be #1', { timeout: 10_000 });
    // 0364: a first Post is one tap. Fresh storage (nothing remembered on this device): the button already carries three
    // suggested letters, the field stays shut (no keyboard), and one tap posts them, counted once, and remembers them.
    const before = await page.evaluate(() => {
      const input = document.querySelector('#initials');
      window.__iniFocused = false;
      input.addEventListener('focus', () => { window.__iniFocused = true; });
      return {
        stored: localStorage.getItem('coldgas_initials'), focused: document.activeElement === input,
        field: !document.querySelector('[data-r-post-field]').hidden, edit: !document.querySelector('[data-r-post-edit]').hidden,
        ini: document.querySelector('[data-r-post-ini]').textContent,
      };
    });
    expect(before.stored).toBe(null);
    expect(before.focused).toBe(false);
    expect(before.field).toBe(false);
    expect(before.edit).toBe(true);   // Change: type your own instead
    expect(before.ini).toMatch(/^ · [A-Z]{3}$/);
    const suggestion = before.ini.slice(3);
    await page.locator('[data-r-post-btn]').click();
    await expect(page.locator('[data-r-submit-msg]')).toHaveText('Posted · #1 today', { timeout: 10_000 });
    expect(sent.length).toBe(1);
    expect(sent[0].initials).toBe(suggestion);
    const after = await page.evaluate(() => ({
      stored: localStorage.getItem('coldgas_initials'), focused: window.__iniFocused,
      post: window.__coldgas.obs.payload().play.post,
    }));
    expect(after).toEqual({ stored: suggestion, focused: false, post: 1 });
    expect(errors).toEqual([]);
    await page.close();
  });
}
