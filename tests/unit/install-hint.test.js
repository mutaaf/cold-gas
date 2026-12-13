// 0171: after a second landed run the results offer "Add to Home Screen" once, quietly. The decision is pure (hintFor);
// the tiny controller remembers it in localStorage and counts install-hint-shown / install-tap in the funnel.
import { describe, it, expect } from 'vitest';
import { hintFor, iosSafari, createInstallHint, HINT_KEY } from '../../src/install-hint.js';
import { PLAY_EVENTS } from '../../src/obs/signature.js';
import { cleanObs } from '../../src/worker/obs.js';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1';
const IPAD_DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';

describe('hintFor: which line a card shows', () => {
  const base = { landed: true, landings: 2, standalone: false, stored: null, platform: 'prompt' };
  it('the second landed run on Chromium offers Install; on iOS Safari the share words', () => {
    expect(hintFor(base)).toBe('install');
    expect(hintFor({ ...base, platform: 'ios' })).toBe('ios');
    expect(hintFor({ ...base, landings: 7 })).toBe('install');
  });
  it('never after one landed run, after a wreck, or where nothing can install', () => {
    expect(hintFor({ ...base, landings: 1 })).toBe(null);
    expect(hintFor({ ...base, landings: 0 })).toBe(null);
    expect(hintFor({ ...base, landed: false })).toBe(null);
    expect(hintFor({ ...base, platform: 'none' })).toBe(null);
    expect(hintFor()).toBe(null);
  });
  it('never once shown, dismissed or installed, and never when already standalone', () => {
    for (const stored of ['shown', 'dismissed', 'installed']) expect(hintFor({ ...base, stored })).toBe(null);
    expect(hintFor({ ...base, standalone: true })).toBe(null);
    expect(hintFor({ ...base, stored: 'junk' })).toBe('install');
  });
});

describe('iosSafari', () => {
  it('is Safari on iPhone and iPad (desktop-class UA with touch), not Chrome on iOS, Android or a Mac', () => {
    expect(iosSafari({ ua: IPHONE })).toBe(true);
    expect(iosSafari({ ua: IPAD_DESKTOP, maxTouchPoints: 5 })).toBe(true);
    expect(iosSafari({ ua: IPAD_DESKTOP, maxTouchPoints: 0 })).toBe(false);
    expect(iosSafari({ ua: IPHONE_CHROME })).toBe(false);
    expect(iosSafari({ ua: ANDROID })).toBe(false);
  });
});

// Tiny fakes: an element with children found by attribute, a window that dispatches named events, a Storage.
function fakeEl() {
  const kids = {};
  const node = (name) => ({ hidden: false, textContent: '', listeners: {}, addEventListener(t, f) { this.listeners[t] = f; }, click() { return this.listeners.click?.(); }, name });
  for (const k of ['data-install-text', 'data-install-go', 'data-install-x']) kids[k] = node(k);
  return { hidden: true, dataset: {}, kids, querySelector: (sel) => kids[sel.slice(1, -1)] || null };
}
function fakeWin({ ua = ANDROID, standalone = false } = {}) {
  const ls = {};
  return {
    navigator: { userAgent: ua, maxTouchPoints: 5, standalone },
    matchMedia: () => ({ matches: false }),
    addEventListener(t, f) { ls[t] = f; },
    fire(t, e = {}) { ls[t]?.(e); },
  };
}
function fakeStore(init = {}) {
  const m = { ...init };
  return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, m };
}
const NOW = (f) => f();   // the dwell passes at once (its own test below defers it)
const promptEvent = (outcome = 'accepted') => {
  const e = { prevented: false, prompted: 0, preventDefault() { this.prevented = true; }, prompt() { this.prompted++; return Promise.resolve(); }, userChoice: Promise.resolve({ outcome }) };
  return e;
};

describe('createInstallHint', () => {
  it('captures the prompt, shows once on the second landing, remembers it, and counts shown + tap', async () => {
    const el = fakeEl(), win = fakeWin(), store = fakeStore(), plays = [];
    const hint = createInstallHint({ wait: NOW, el, win, store, play: (n) => plays.push(n) });
    const e = promptEvent();
    win.fire('beforeinstallprompt', e);
    expect(e.prevented).toBe(true);   // no mini-infobar on load: offered after value

    expect(hint.sync({ landed: true, landings: 1 })).toBe(null);
    expect(el.hidden).toBe(true);
    expect(hint.sync({ landed: false, landings: 2 })).toBe(null);
    expect(hint.sync({ landed: true, landings: 2 })).toBe('install');
    expect(el.hidden).toBe(false);
    expect(el.kids['data-install-go'].hidden).toBe(false);
    expect(store.m[HINT_KEY]).toBe('shown');
    expect(plays).toEqual(['install-hint-shown']);

    await el.kids['data-install-go'].click();
    expect(e.prompted).toBe(1);
    expect(plays).toEqual(['install-hint-shown', 'install-tap']);
    expect(el.hidden).toBe(true);
    expect(store.m[HINT_KEY]).toBe('installed');

    // A third landing: nothing.
    expect(hint.sync({ landed: true, landings: 3 })).toBe(null);
    expect(el.hidden).toBe(true);
  });

  it('shown once is never drawn again, in this page or the next', () => {
    const store = fakeStore(), win = fakeWin();
    const a = createInstallHint({ wait: NOW, el: fakeEl(), win, store });
    win.fire('beforeinstallprompt', promptEvent());
    expect(a.sync({ landed: true, landings: 2 })).toBe('install');
    expect(a.sync({ landed: true, landings: 3 })).toBe(null);
    const win2 = fakeWin();
    const b = createInstallHint({ wait: NOW, el: fakeEl(), win: win2, store });
    win2.fire('beforeinstallprompt', promptEvent());
    expect(b.sync({ landed: true, landings: 4 })).toBe(null);
  });

  it('Not now remembers dismissed; iOS Safari gets the share words and no button', () => {
    const el = fakeEl(), store = fakeStore();
    const hint = createInstallHint({ wait: NOW, el, win: fakeWin({ ua: IPHONE }), store });
    expect(hint.sync({ landed: true, landings: 2 })).toBe('ios');
    expect(el.kids['data-install-text'].textContent).toBe('Share → Add to Home Screen');
    expect(el.kids['data-install-go'].hidden).toBe(true);
    el.kids['data-install-x'].click();
    expect(el.hidden).toBe(true);
    expect(store.m[HINT_KEY]).toBe('dismissed');
  });

  it('standalone sees nothing; a desktop browser with no prompt sees nothing', () => {
    expect(createInstallHint({ wait: NOW, el: fakeEl(), win: fakeWin({ ua: IPHONE, standalone: true }), store: fakeStore() }).sync({ landed: true, landings: 2 })).toBe(null);
    expect(createInstallHint({ wait: NOW, el: fakeEl(), win: fakeWin(), store: fakeStore() }).sync({ landed: true, landings: 2 })).toBe(null);
  });

  it('a line left inside its dwell (a quick Retry) is not spent: the next landed card draws it again', () => {
    const el = fakeEl(), win = fakeWin(), store = fakeStore(), plays = [], timers = [];
    const hint = createInstallHint({ el, win, store, play: (n) => plays.push(n), wait: (f) => timers.push(f) });
    win.fire('beforeinstallprompt', promptEvent());
    expect(hint.sync({ landed: true, landings: 2 })).toBe('install');
    el.hidden = true;   // gone before it was seen
    timers.shift()();
    expect(store.m[HINT_KEY]).toBeUndefined();
    expect(plays).toEqual([]);
    expect(hint.sync({ landed: true, landings: 3 })).toBe('install');
    timers.shift()();   // seen this time
    expect(store.m[HINT_KEY]).toBe('shown');
    expect(plays).toEqual(['install-hint-shown']);
    expect(hint.sync({ landed: true, landings: 4 })).toBe(null);
  });

  it('a stale dwell from an earlier card never counts the next one', () => {
    const el = fakeEl(), win = fakeWin(), store = fakeStore(), timers = [];
    const hint = createInstallHint({ el, win, store, wait: (f) => timers.push(f) });
    win.fire('beforeinstallprompt', promptEvent());
    hint.sync({ landed: true, landings: 2 });
    hint.hide();
    timers.shift()();
    expect(store.m[HINT_KEY]).toBeUndefined();
  });

  it('appinstalled hides it and remembers installed', () => {
    const el = fakeEl(), win = fakeWin(), store = fakeStore();
    const hint = createInstallHint({ wait: NOW, el, win, store });
    win.fire('beforeinstallprompt', promptEvent());
    hint.sync({ landed: true, landings: 2 });
    win.fire('appinstalled');
    expect(el.hidden).toBe(true);
    expect(store.m[HINT_KEY]).toBe('installed');
  });

  it('blocked storage throws nothing and still shows only once this page', () => {
    const bad = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
    const win = fakeWin();
    const hint = createInstallHint({ wait: NOW, el: fakeEl(), win, store: bad });
    win.fire('beforeinstallprompt', promptEvent());
    expect(hint.sync({ landed: true, landings: 2 })).toBe('install');
    expect(hint.sync({ landed: true, landings: 3 })).toBe(null);
  });
});

describe('the funnel names', () => {
  it('install-hint-shown and install-tap are play events the Worker keeps', () => {
    for (const n of ['install-hint-shown', 'install-tap']) expect(PLAY_EVENTS).toContain(n);
    const b = { v: 1, build: 'abc1234', dc: 'phone-lo', tier: 'high', scale: 0, first: true, errs: [], fr: null, rec: [], br: [], play: { 'install-hint-shown': 1, 'install-tap': 1 } };
    expect(cleanObs(b).play).toEqual({ 'install-hint-shown': 1, 'install-tap': 1 });
  });
});
