import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

// 0504: where the phone can record one, Share sends the replay's last moments as a short clip (one video File beside the
// challenge link); without a recorder it sends today's still card. A stand-in MediaRecorder that supports only WebM writes
// a real 1.5 s VP8 file (fixtures/clip.webm, 32 kB) when stopped, so the clip passes the page's own check that the browser
// can open it, and the type shared is the one isTypeSupported chose. It also notes the mode each recorder was made in: none may exist
// before the results (no frame recorded in a run).
test.slow();
const CLIP = readFileSync(new URL('./fixtures/clip.webm', import.meta.url)).toString('base64');

async function boot(page, { recorder = true } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU|ReadPixels|Failed to load resource/i.test(m.text())) errors.push(m.text()); });
  await page.addInitScript(({ recorder, clip }) => {
    window.__shared = [];
    window.__recorders = [];
    navigator.canShare = (d) => !!d;
    navigator.share = async (d) => { window.__shared.push({ url: d.url, text: d.text, files: (d.files || []).map((f) => ({ type: f.type, name: f.name, size: f.size })) }); };
    if (!recorder) { delete window.MediaRecorder; return; }
    window.MediaRecorder = class extends EventTarget {
      static isTypeSupported(t) { return t === 'video/webm'; }
      constructor(stream, o) { super(); this.o = o; this.state = 'inactive'; window.__recorders.push({ mode: window.__coldgas?.S?.mode, type: o.mimeType, bps: o.videoBitsPerSecond, w: stream?.getVideoTracks?.()[0]?.getSettings?.().width }); }
      start() { this.state = 'recording'; }
      stop() {
        if (this.state === 'inactive') return;
        this.state = 'inactive';
        setTimeout(() => {
          const e = new Event('dataavailable'); e.data = new Blob([Uint8Array.from(atob(clip), (c) => c.charCodeAt(0))], { type: 'video/webm' });
          this.dispatchEvent(e); this.dispatchEvent(new Event('stop'));
        }, 50);
      }
    };
  }, { recorder, clip: CLIP });
  await page.route('**/coldgas/api/**', (r) => r.abort());
  await page.goto('/coldgas/?gfx=low');
  await page.waitForFunction(() => window.__coldgas?.physicsReady?.(), null, { timeout: 60_000 });
  // SwiftShader hitches: keep the resolution governor from reading this page as shedding (that turns the clip off).
  await page.evaluate(() => { const g = window.__coldgas.obs.governor; if (g) { g.feed = () => 0; g.bad = 0; g.lastDown = -Infinity; } });
  return errors;
}
// The reference flies the player's own Jump (so the card has a challenge link), stepped from the test to the sheet.
const fly = (page) => page.evaluate(() => {
  const g = window.__coldgas, S = g.S;
  S.holdLive = true;
  g.startRun('jump', true);
  S.autopilot = g.createAutopilot(g.stage.course);
  g.skipCountdown();
  for (let i = 0; i < 4000 && !S.card; i++) g.liveStep(0.1);
  S.autopilot = null;
  for (let i = 0; i < 4000 && S.mode !== 'results'; i++) g.liveStep(0.1);
  S.holdLive = false;
  return { mode: S.mode, landed: !!S.card.facts.jumped && !S.card.facts.crashed, clip: g.shareClip.state, recorders: window.__recorders.length };
});

test('390×844 touch: the replay\'s last moments are recorded behind the sheet, and Share sends them as one video file with the challenge link', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const errors = await boot(page);
  const r = await fly(page);
  expect(r).toMatchObject({ mode: 'results', landed: true, clip: 'armed', recorders: 0 });   // the sheet is up; nothing recorded yet
  // The replay behind the sheet starts at the run-up; bring it to the clip's window rather than wait the run out.
  const win = await page.evaluate(() => { const g = window.__coldgas; g.S.replayT = g.shareClip.win.from; return g.shareClip.win; });
  expect(win.to).toBeGreaterThan(win.from);
  // Software GL on a busy runner is far slower than a phone, and two of the recorder's timing rules can trip on it: a
  // frame drawn over 1 s apart drops the take, and the page's check that the clip opens has CLIP_VERIFY_MS (6 s) to read its
  // metadata. A dropped take that has let the replay pass the window would wait for the replay to loop, so bring it back to
  // the window. A check that ran out of time ('slow': CI has drawn a frame only every 300–500 ms) is armed again. The fixture
  // is a known-good WebM, so 'unplayable' (the <video> errored or showed no picture) fails at once, as does any other failure.
  // If the clip never comes, the error says why: the recorder's states, the replay clock and the longest frame gap, each second.
  await page.evaluate(() => {
    const g = window.__coldgas, log = (window.__clipLog = []);
    let gap = 0, last = performance.now(), key = '';
    const raf = () => { const n = performance.now(); gap = Math.max(gap, n - last); last = n; requestAnimationFrame(raf); };
    requestAnimationFrame(raf);
    let sec = 0;
    setInterval(() => {
      const c = g.shareClip, k = `${c.state}|${c.why}`, s = Math.floor(performance.now() / 1000);
      if (k !== key || s !== sec) { key = k; sec = s; log.push(`${k}@${Math.round(g.S.replayT)}/${g.S.mode}/gap${Math.round(gap)}`); gap = 0; }
      if (log.length > 120) log.shift();
    }, 50);
  });
  await page.waitForFunction(() => {
    const g = window.__coldgas, c = g.shareClip;
    if (c.state === 'failed' && c.why !== 'slow') throw new Error(`clip failed: ${c.why}`);
    if (c.state === 'failed') { window.__rearmed = (window.__rearmed || 0) + 1; c.arm(c.win); g.S.replayT = c.win.from; }
    if (c.state === 'armed' && g.S.replayT >= c.win.to) g.S.replayT = c.win.from;
    return c.state === 'ready';
  }, null, { timeout: 60_000, polling: 100 }).catch(async (e) => {
    const why = await page.evaluate(() => ({ win: window.__coldgas.shareClip.win, rearmed: window.__rearmed || 0, log: window.__clipLog }));
    throw new Error(`${e.message}\nclip log: ${JSON.stringify(why)}`);
  });
  const recs = await page.evaluate(() => window.__recorders);
  // (a slow software-GL frame can drop a take and start it again; every recorder is made on the results, never in the run)
  expect(recs.length).toBeGreaterThanOrEqual(1);
  expect(recs.every((x) => x.mode === 'results')).toBe(true);
  expect(recs[0]).toMatchObject({ bps: 2_500_000 });
  expect(recs[0].type).toBe('video/webm');
  if (recs[0].w) expect(recs[0].w).toBeLessThanOrEqual(720);
  await page.locator('[data-screen="results"] [data-share]').first().tap();
  await page.waitForFunction(() => window.__shared.length > 0);
  const shared = await page.evaluate(() => window.__shared);
  expect(shared).toHaveLength(1);
  expect(shared[0].files).toHaveLength(1);
  expect(shared[0].files[0]).toMatchObject({ type: 'video/webm', size: 31_834 });
  expect(shared[0].files[0].name).toMatch(/^coldgas-\d+\.\d\.webm$/);
  expect(shared[0].url).toContain('#vs=');
  // Retry: the clip is dropped with the run, and the countdown and the run record nothing.
  await page.evaluate(() => { window.__coldgas.startRun('jump', true); });
  await page.waitForFunction(() => ['countdown', 'live'].includes(window.__coldgas.S.mode));
  expect(await page.evaluate(() => ({ state: window.__coldgas.shareClip.state, clip: window.__coldgas.shareClip.clip(), n: window.__recorders.length }))).toEqual({ state: 'idle', clip: null, n: recs.length });
  expect(errors).toEqual([]);
  await page.close();
});

test('390×844 touch: no MediaRecorder: the still card as before', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const errors = await boot(page, { recorder: false });
  const r = await fly(page);
  expect(r).toMatchObject({ mode: 'results', clip: 'idle' });
  expect(await page.evaluate(() => window.__coldgas.shareClip.why)).toBe('no-recorder');
  await page.locator('[data-screen="results"] [data-share]').first().tap();
  await page.waitForFunction(() => window.__shared.length > 0, null, { timeout: 30_000 });
  const shared = await page.evaluate(() => window.__shared);
  expect(shared[0].files).toHaveLength(1);
  expect(shared[0].files[0].type).toBe('image/jpeg');
  expect(shared[0].url).toContain('#vs=');
  expect(errors).toEqual([]);
  await page.close();
});
