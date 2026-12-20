// 0222: Box Office (the owner's analytics, AGENTS.md §3.3) stays off the wire in a run, like Marquee: its loader is
// injected only on a calm screen once the game asks (after the title is up), PostHog's session recorder is stopped for the
// countdown, a run, a drill and Free Drive and started again on the title, the results and a replay, and an event named
// in a run waits for the next calm screen (or the page going).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const fresh = async () => { vi.resetModules(); return import('../../src/insights.js'); };

function page({ hostname = 'mutaafaziz.com', search = '' } = {}) {
  const listeners = {};
  const on = (t, f) => { (listeners[t] ??= []).push(f); };
  const scripts = [];
  const doc = {
    hidden: false,
    createElement: () => ({ dataset: {} }),
    body: { appendChild: (s) => scripts.push(s) },
    addEventListener: on,
  };
  const win = { location: { hostname, search }, addEventListener: on };
  const fire = (t) => { for (const f of listeners[t] || []) f(); };
  return { win, doc, scripts, fire };
}
const posthog = () => {
  const calls = [];
  return { calls, stopSessionRecording: () => calls.push('stop'), startSessionRecording: () => calls.push('start') };
};

describe('Box Office off the wire in a run (0222)', () => {
  let saved;
  beforeEach(() => { saved = globalThis.window; vi.useFakeTimers(); });
  afterEach(() => { globalThis.window = saved; vi.useRealTimers(); });

  it('the loader: production only (or ?boxoffice=), the calm screens only', async () => {
    const m = await fresh();
    expect(m.LOADER_SRC).toBe('/boxoffice/v1/insights.js');
    expect(m.wantLoader({ hostname: 'mutaafaziz.com', search: '' })).toBe(true);
    expect(m.wantLoader({ hostname: 'localhost', search: '' })).toBe(false);
    expect(m.wantLoader({ hostname: '127.0.0.1', search: '?boxoffice=1' })).toBe(true);
    for (const mode of ['title', 'results']) expect(m.mayLoad(mode), mode).toBe(true);
    for (const mode of ['countdown', 'live', 'replay', 'drive']) expect(m.mayLoad(mode), mode).toBe(false);
    for (const mode of ['title', 'results', 'replay']) expect(m.calm(mode), mode).toBe(true);
    for (const mode of ['countdown', 'live', 'drive']) expect(m.calm(mode), mode).toBe(false);
  });

  it('is not injected before the game asks, and a Jump before it asks waits for the results', async () => {
    const m = await fresh();
    const p = page();
    let mode = 'title';
    const ins = m.createInsights({ win: p.win, doc: p.doc, mode: () => mode });
    ins.sync();
    expect(p.scripts).toHaveLength(0);   // stage.ready hasn't come: nothing at parse time
    mode = 'countdown'; ins.sync();
    ins.load();                           // the idle moment lands in a run
    mode = 'live'; ins.sync();
    expect(p.scripts).toHaveLength(0);
    mode = 'results'; ins.sync();
    expect(p.scripts).toHaveLength(0);    // the results must stay up a moment first
    vi.advanceTimersByTime(m.CALM_MS);
    expect(p.scripts.map((s) => s.src)).toEqual(['/boxoffice/v1/insights.js']);
    mode = 'title'; ins.sync(); ins.load();
    vi.advanceTimersByTime(m.CALM_MS);
    expect(p.scripts).toHaveLength(1);    // once
  });

  it('a title that lasts no frames ("Next jump", the Daily) never lets the loader into the countdown', async () => {
    const m = await fresh();
    const p = page();
    let mode = 'results';
    const ins = m.createInsights({ win: p.win, doc: p.doc, mode: () => mode });
    mode = 'live'; ins.sync(); ins.load();
    mode = 'title'; ins.sync();           // toTitle() …
    mode = 'countdown'; ins.sync();       // … then startRun() in the same tick
    vi.advanceTimersByTime(m.CALM_MS * 2);
    expect(p.scripts).toHaveLength(0);
    mode = 'results'; ins.sync();
    vi.advanceTimersByTime(m.CALM_MS);
    expect(p.scripts).toHaveLength(1);
  });

  it('the PostHog watch is per run: a late PostHog after a first watch timed out is still stopped', async () => {
    const m = await fresh();
    const p = page();
    let mode = 'title';
    const ins = m.createInsights({ win: p.win, doc: p.doc, mode: () => mode });
    ins.load(); vi.advanceTimersByTime(m.CALM_MS);
    vi.advanceTimersByTime(61_000);       // no PostHog for a minute: the first watch ends
    mode = 'countdown'; ins.sync();
    const ph = posthog();
    p.win.posthog = ph;
    vi.advanceTimersByTime(500);
    expect(ph.calls).toEqual(['stop']);
  });

  it('a recorder that is not running is left alone: never stopped, never started', async () => {
    const m = await fresh();
    const p = page();
    const ph = posthog();
    ph.sessionRecordingStarted = () => false;
    p.win.posthog = ph;
    let mode = 'title';
    const ins = m.createInsights({ win: p.win, doc: p.doc, mode: () => mode });
    for (mode of ['countdown', 'live', 'results', 'title']) ins.sync();
    expect(ph.calls).toEqual([]);
  });

  it('never on localhost without ?boxoffice=', async () => {
    const m = await fresh();
    const p = page({ hostname: 'localhost' });
    const ins = m.createInsights({ win: p.win, doc: p.doc, mode: () => 'title' });
    ins.load(); ins.sync();
    expect(p.scripts).toHaveLength(0);
  });

  it('stops the recorder for a run and starts it again on the results, only on a change', async () => {
    const m = await fresh();
    const p = page();
    const ph = posthog();
    p.win.posthog = ph;
    let mode = 'title';
    const ins = m.createInsights({ win: p.win, doc: p.doc, mode: () => mode });
    ins.load(); ins.sync();
    expect(ph.calls).toEqual([]);         // the title: PostHog's own default stands
    for (mode of ['countdown', 'live']) ins.sync();
    expect(ph.calls).toEqual(['stop']);
    mode = 'results'; ins.sync();
    mode = 'replay'; ins.sync();
    expect(ph.calls).toEqual(['stop', 'start']);
    mode = 'drive'; ins.sync();
    mode = 'title'; ins.sync();
    expect(ph.calls).toEqual(['stop', 'start', 'stop', 'start']);
  });

  it('PostHog arriving mid-run is stopped at once by the watch, never by the frame loop', async () => {
    const m = await fresh();
    const p = page();
    let mode = 'title';
    const ins = m.createInsights({ win: p.win, doc: p.doc, mode: () => mode });
    ins.load(); vi.advanceTimersByTime(m.CALM_MS);   // injected on the title; PostHog not here yet (the loader's stub only)
    p.win.posthog = [];
    mode = 'countdown'; ins.sync();
    mode = 'live'; ins.sync();
    const ph = posthog();
    p.win.posthog = ph;                   // array.js lands in the run
    vi.advanceTimersByTime(500);
    expect(ph.calls).toEqual(['stop']);
    mode = 'results'; ins.sync();
    expect(ph.calls).toEqual(['stop', 'start']);
  });

  it('a recorder call that throws never reaches the game', async () => {
    const m = await fresh();
    const p = page();
    p.win.posthog = { stopSessionRecording() { throw new Error('x'); }, startSessionRecording() { throw new Error('y'); } };
    let mode = 'title';
    const ins = m.createInsights({ win: p.win, doc: p.doc, mode: () => mode });
    mode = 'live';
    expect(() => ins.sync()).not.toThrow();
  });

  it('an event named in a run waits for the results, in order; the page going lets it out', async () => {
    const m = await fresh();
    const p = page();
    const sent = [];
    globalThis.window = { location: p.win.location, boxoffice: { track: (n, props) => sent.push([n, props]) } };
    let mode = 'title';
    const ins = m.createInsights({ win: p.win, doc: p.doc, mode: () => mode });
    m.track('session_start', { returning: 0 });
    expect(sent.map(([n]) => n)).toEqual(['session_start']);
    mode = 'countdown'; ins.sync();
    m.track('game_start', { course: 'show', tier: 'assist' });
    mode = 'live'; ins.sync();
    m.track('first_input', { ms_since_load: 900 });
    expect(sent).toHaveLength(1);
    mode = 'results'; ins.sync();
    expect(sent).toEqual([['session_start', { returning: 0 }], ['game_start', { course: 'show', tier: 'assist' }], ['first_input', { ms_since_load: 900 }]]);
    // A run left by closing the tab: the held event still goes.
    mode = 'countdown'; ins.sync();
    m.track('game_start', { course: 'wall', tier: 'pro' });
    p.doc.hidden = true; p.fire('visibilitychange');
    expect(sent.at(-1)[0]).toBe('game_start');
    // Back in the run: events wait again.
    p.doc.hidden = false; p.fire('visibilitychange');
    m.track('first_input', { ms_since_load: 1 });
    expect(sent).toHaveLength(4);
    p.fire('pagehide');
    expect(sent).toHaveLength(5);
  });
});
