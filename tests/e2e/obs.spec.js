import { test, expect } from '@playwright/test';
import { wreckCause, wreckCauses } from '../../src/obs/signature.js';

// Observability and self-heal (src/obs/): errors are captured with stable signatures, a lost WebGL
// context is restored and the stage rebuilt, a physics trap stops the run instead of freezing the
// page, and For nerds → Health shows all of it.
const ready = (page) => page.waitForFunction(() => window.__coldgas?.physicsReady?.(), null, { timeout: 60_000 });
const frameCount = (page) => page.evaluate(() => window.__coldgas.stage.renderer.info.render.frame);

test('an injected error is captured once per signature, counted, batched and shown in Health', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.goto('/coldgas/?gfx=low');
  await ready(page);
  await page.evaluate(() => {
    for (let i = 0; i < 2; i++) setTimeout(() => { throw new Error(`obs-e2e injected boom ${i + 7}`); }, 10 * i);
    Promise.reject(new Error('obs-e2e rejected 42'));
  });
  await expect.poll(() => page.evaluate(() => window.__coldgas.obs.snapshot().errors.find((e) => /injected boom/.test(e.msg))?.n ?? 0)).toBe(2);
  const snap = await page.evaluate(() => window.__coldgas.obs.snapshot());
  const boom = snap.errors.find((e) => /injected boom/.test(e.msg));
  expect(boom.sig).toMatch(/^[0-9a-f]{12}$/);
  expect(boom.msg).toBe('obs-e2e injected boom N');   // the numbers fold: one signature for both
  expect(snap.errors.find((e) => /rejected/.test(e.msg))?.kind).toBe('rejection');
  expect(pageErrors.filter((m) => /injected boom/.test(m))).toHaveLength(2);
  // The batch that would go to POST /coldgas/api/obs: deduped, no URL beyond a file name, no build path.
  // (Frames: every one lands in the ring; the histogram skips > 1 s gaps, which software GL on CI
  // can produce on the title, and a batch carries it only past 60 frames.)
  expect(await page.evaluate(() => window.__coldgas.obs.frames.count)).toBeGreaterThan(0);
  const payload = await page.evaluate(() => window.__coldgas.obs.flush('test', { force: true }));
  const sent = payload.errs.find((e) => e.sig === boom.sig);
  expect(sent).toMatchObject({ n: 2, kind: 'error', key: expect.stringMatching(/^[0-9a-f]{12}$/) });
  expect(JSON.stringify(payload)).not.toMatch(/localhost|http/);
  if (payload.fr) expect(payload.fr.h.reduce((a, c) => a + c, 0)).toBe(payload.fr.n);
  // For nerds → Health.
  await page.keyboard.press('Backquote');
  // The panel is a lazy chunk, loaded behind software GL's slow frames on CI (nerds.spec waits the same way).
  await expect(page.locator('[data-nerds]')).toHaveAttribute('aria-pressed', 'true', { timeout: 45_000 });
  await expect(page.locator('[data-k="h.errs"]')).toContainText(/\d+ · \d+ signature/, { timeout: 10_000 });
  await expect(page.locator('[data-k="h.list"]')).toContainText('injected boom');
  await expect(page.locator('[data-k="h.tier"]')).toContainText('low');
  await expect(page.locator('[data-k="h.why"]')).toContainText('forced by ?gfx=low');
});

test('a lost WebGL context is restored, the renderer rebuilt, and the game keeps drawing', async ({ page }) => {
  test.slow();   // software GL: the restore waits 2 s before nudging, then recompiles every shader
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.goto('/coldgas/?gfx=low');
  await ready(page);
  await page.evaluate(() => { window.__coldgas.startRun('reveal'); window.__coldgas.skipCountdown(); });
  await page.evaluate(() => window.__coldgas.stage.renderer.getContext().getExtension('WEBGL_lose_context').loseContext());
  await expect.poll(() => page.evaluate(() => window.__coldgas.obs.glLost)).toBe(true);
  expect(await page.evaluate(() => window.__coldgas.S.paused)).toBe(true);   // the run waits for the GPU
  // heal.js nudges the context back after 2 s (a real reset comes back by itself).
  await expect.poll(() => page.evaluate(() => window.__coldgas.obs.snapshot().lastRecovery?.kind), { timeout: 20_000 }).toBe('webgl');
  const snap = await page.evaluate(() => window.__coldgas.obs.snapshot());
  expect(snap.lastRecovery.ok).toBe(true);
  expect(snap.glLost).toBe(false);
  expect(snap.errors.some((e) => e.kind === 'ctxlost' && e.mod === 'webgl')).toBe(true);
  // Drawing again: frames advance after resuming, and the page answers.
  await page.evaluate(() => document.querySelector('[data-resume]').click());
  const f0 = await frameCount(page);
  // (The first frames after a restore recompile every shader: seconds each on software GL under load.)
  await expect.poll(() => frameCount(page), { timeout: 90_000, message: await page.evaluate(() => JSON.stringify(window.__coldgas.obs.snapshot().errors)) }).toBeGreaterThan(f0 + 3);
  expect(await page.evaluate(() => window.__coldgas.stage.renderer.getContext().isContextLost())).toBe(false);
  expect(pageErrors).toEqual([]);
});

test('a physics trap mid-run stops the run with a toast instead of freezing the page', async ({ page }) => {
  // Four runs in one boot (the trap, 0130's quits, the landed R, 0138's Pro wreck): 42 s alone on software GL, and past
  // 90 s in e2e 3/4 beside lifecycle and network (main 9ba1aea and #458, both tries, each further along than it
  // started: slow, not stuck). Every assertion and wait inside stands.
  test.slow();
  await page.goto('/coldgas/?gfx=low');
  await ready(page);
  await page.evaluate(() => { window.__coldgas.startRun('jump'); window.__coldgas.skipCountdown(); });
  await page.waitForFunction(() => window.__coldgas.S.mode === 'live');
  // What a Rust panic inside the engine's WASM looks like from JS.
  await page.evaluate(() => { window.__coldgas.S.run.car.world.rw.step = () => { throw new WebAssembly.RuntimeError('unreachable'); }; });
  await page.waitForFunction(() => window.__coldgas.S.mode === 'title', null, { timeout: 15_000 });
  const snap = await page.evaluate(() => window.__coldgas.obs.snapshot());
  expect(snap.lastRecovery).toMatchObject({ kind: 'physics', ok: true });
  expect(snap.errors.find((e) => e.mod === 'physics')?.kind).toBe('trap');
  await expect(page.locator('[data-screen="title"]')).toBeVisible();
  // Not frozen: frames keep coming, and a new run flies.
  const f0 = await frameCount(page);
  await expect.poll(() => frameCount(page), { timeout: 15_000 }).toBeGreaterThan(f0 + 3);
  await page.evaluate(() => { window.__coldgas.startRun('jump'); window.__coldgas.skipCountdown(); });
  await page.waitForFunction(() => window.__coldgas.S.mode === 'live' && window.__coldgas.S.run.tick > 10, null, { timeout: 30_000 });

  // 0130, folded in here (no new boot: the shards have no minutes to spare): where a run ends when it's neither
  // landed nor wrecked. Every beacon's play counts are kept as the page hands them to flush.
  await page.evaluate(() => {
    const obs = window.__coldgas.obs, f = obs.flush;
    window.__beacons = [];
    window.__trapQuit = obs.payload().play['run-quit'] ?? 0;   // the trapped run: the game's fault, not a quit
    obs.flush('test', { force: true });   // what came before (the trapped run, this run's start) is sent
    obs.flush = (reason, o) => { const p = f(reason, o); window.__beacons.push({ reason, play: p?.play || {} }); return p; };
  });
  expect(await page.evaluate(() => window.__trapQuit)).toBe(0);
  const leave = () => page.evaluate(() => { dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })); return window.__beacons.at(-1); });
  // Pause → Home during a live Jump: one run-quit, no card.
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-screen="pause"]')).toBeVisible();
  await page.locator('[data-screen="pause"] [data-home]').click();
  await page.waitForFunction(() => window.__coldgas.S.mode === 'title');
  let b = await leave();
  expect(b.reason).toBe('pagehide');
  expect(b.play).toEqual({ 'run-quit': 1, 'quit-runup': 1, 'quit-idle': 1 });   // 0295: left on the run-up; 0499: never pressed GO
  // R in the aftermath (the card is decided, the sheet not up yet): that run landed, it wasn't left.
  await page.evaluate(() => {
    const cg = window.__coldgas;
    cg.startRun('jump'); cg.S.autopilot = cg.createAutopilot(cg.stage.course); cg.skipCountdown();
    for (let i = 0; i < 20000 && !cg.S.card; i++) cg.liveStep(1 / 60);
  });
  expect(await page.evaluate(() => ({ mode: window.__coldgas.S.mode, card: !!window.__coldgas.S.card }))).toEqual({ mode: 'live', card: true });
  await page.keyboard.press('KeyR');
  await page.waitForFunction(() => !window.__coldgas.S.card);   // the retry's new run
  await page.evaluate(() => window.__coldgas.toTitle());        // …left before its card
  b = await leave();
  expect(b.play).toMatchObject({ run: 2, 'run-landed': 1, 'run-quit': 1 });
  expect(b.play['ctl-keys']).toBe(1);   // 0138: the landed card says how it was flown (keys, one tier), no cause
  expect(Object.keys(b.play).filter((k) => k.startsWith('fly-'))).toHaveLength(1);
  expect(Object.keys(b.play).filter((k) => k.startsWith('wreck-'))).toEqual([]);
  expect(b.play['quit-runup']).toBe(1);   // 0295: the retry's run, left in its countdown
  expect(b.play['quit-idle']).toBe(1);    // 0499: nothing flown yet
  expect(b.play['quit-moving']).toBeUndefined();
  // 0295: Home after the release (the reference flies it up; the player leaves in the air): quit-air, once.
  await page.evaluate(() => {
    const cg = window.__coldgas;
    cg.startRun('jump'); cg.S.autopilot = cg.createAutopilot(cg.stage.course); cg.skipCountdown();
    for (let i = 0; i < 20000 && cg.S.run.phase !== 'air'; i++) cg.liveStep(1 / 60);
  });
  expect(await page.evaluate(() => ({ phase: window.__coldgas.S.run.phase, card: !!window.__coldgas.S.card }))).toEqual({ phase: 'air', card: false });
  await page.evaluate(() => window.__coldgas.toTitle());
  b = await leave();
  expect(b.play).toEqual({ run: 1, 'run-quit': 1, 'quit-air': 1 });
  // 0499: Home on the run-up after the car passed 10 mph (the reference drives it): quit-moving, not quit-idle, once.
  await page.evaluate(() => {
    const cg = window.__coldgas;
    cg.startRun('jump'); cg.S.autopilot = cg.createAutopilot(cg.stage.course); cg.skipCountdown();
    for (let i = 0; i < 20000 && cg.S.run.t.maxSpeed < 4.4704; i++) cg.liveStep(1 / 60);
  });
  expect(await page.evaluate(() => ({ phase: window.__coldgas.S.run.phase, fast: window.__coldgas.S.run.t.maxSpeed >= 4.4704 }))).toEqual({ phase: 'drive', fast: true });
  await page.evaluate(() => window.__coldgas.toTitle());
  b = await leave();
  expect(b.play).toEqual({ run: 1, 'run-quit': 1, 'quit-runup': 1, 'quit-moving': 1 });
  // The reference run left is never a player's quit; nor is a second Home from the title.
  await page.evaluate(() => { window.__coldgas.startRun('reveal'); window.__coldgas.skipCountdown(); window.__coldgas.toTitle(); window.__coldgas.toTitle(); });
  expect((await leave()).play).toEqual({});
  // A newcomer skips the how-to card, and the page goes with the run live: howto-skip, then run-quit, once each.
  await page.evaluate(() => localStorage.setItem('coldgas_howto', 'new'));
  await page.locator('[data-start]').click();
  await page.locator('[data-howto-skip]').click();
  await page.waitForFunction(() => ['countdown', 'live'].includes(window.__coldgas.S.mode));
  b = await leave();
  expect(b.play).toMatchObject({ howto: 1, 'howto-skip': 1, run: 1, 'run-quit': 1, 'quit-runup': 1 });   // a page close counts its phase once
  expect(b.play['run-landed'] ?? 0).toBe(0);
  expect((await leave()).play['run-quit'] ?? 0).toBe(0);   // once per run, however often the page hides
  // 0138: the landed run above (R in the aftermath, keys) said how it was flown; a wreck says what wrecked it too.
  // On Pro the reference flies it to the release, then hands the air to a player who does nothing (no autopilot on the
  // card, so the results' own coach runs; no Assist auto-land): it names the cause, once, and the page going adds nothing.
  await page.evaluate(() => {
    const cg = window.__coldgas;
    cg.setTier('pro');
    cg.startRun('jump');
    const ap = cg.createAutopilot(cg.stage.course);
    cg.S.autopilot = function (run) {
      const out = ap(run);
      if (run.phase === 'air') { for (const k of cg.inputKeys) out[k] = 0; cg.S.autopilot = null; }
      return out;
    };
    cg.skipCountdown(); cg.fastForward();
  });
  await page.waitForFunction(() => window.__coldgas.S.mode === 'results' && !!window.__coldgas.S.coach, null, { timeout: 30_000 });
  // The card's tier (from the log: the reference's own inputs) and the cause the results' coach names.
  const { tier, coachCause, course } = await page.evaluate(() => ({ tier: window.__coldgas.S.card.tier, coachCause: window.__coldgas.S.coach.items, course: window.__coldgas.S.run.course }));
  b = await leave();
  await page.evaluate(() => window.__coldgas.setTier('assist'));
  expect(b.play).toMatchObject({ run: 1, 'run-wrecked': 1, 'ctl-keys': 1, [`fly-${tier}`]: 1 });
  const keys = (p) => [...new Set(Object.keys(p).filter((k) => /^(ctl|fly|wreck)-/.test(k)).map((k) => k.split('-')[0]))].sort();
  expect(keys(b.play)).toEqual(['ctl', 'fly', 'wreck']);
  // The cause, and for a brake finding the coach's own id beside it (0276), each once.
  const causes = Object.keys(b.play).filter((k) => k.startsWith('wreck-')).sort();
  expect(causes).toEqual(wreckCauses(coachCause).sort());
  for (const c of causes) expect(b.play[c]).toBe(1);
  expect(causes).toContain(wreckCause(coachCause));   // the old fold, still counted for one release
  expect(causes).not.toContain('wreck-other');
  // 0276: the decided card's course, once.
  expect(b.play).toMatchObject({ [`on-${course}`]: 1, [`wrecked-${course}`]: 1 });
  expect(keys((await leave()).play)).toEqual([]);
});
