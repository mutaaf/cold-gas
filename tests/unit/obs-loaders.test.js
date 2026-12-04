// 0446 + 0447: one visitor whose content blocker stopped Box Office (the owner's analytics, /boxoffice/) showed up in
// /obs/digest as two new P0 faults: "fetch /boxoffice/e/i/v0/e/ network error" (21 PostHog uploads) and "resource
// failed: SCRIPT" (its loader and lazy scripts). src/obs wraps every fetch and hears every failed <script>, so it
// counted another service's transport as the game's. The owner-allowed same-origin loaders (Box Office's /boxoffice/,
// Marquee's /ads/, AGENTS.md §3.3) are not the game: the game never waits on them, and a blocker or a dropped upload
// there is not a fault to heal. The game's own fetches and scripts are still reported exactly as before.
import { describe, it, expect, vi, afterEach } from 'vitest';

function fakePage(fetchImpl) {
  const handlers = new Map();
  const target = { addEventListener: (t, fn) => handlers.set(t, [...(handlers.get(t) || []), fn]), removeEventListener() {} };
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} });
  vi.stubGlobal('document', { ...target, visibilityState: 'visible' });
  vi.stubGlobal('addEventListener', target.addEventListener);
  vi.stubGlobal('removeEventListener', () => {});
  vi.stubGlobal('location', { href: 'https://mutaafaziz.com/coldgas/', origin: 'https://mutaafaziz.com', hostname: 'mutaafaziz.com', search: '' });
  if (typeof globalThis.ErrorEvent !== 'function') vi.stubGlobal('ErrorEvent', class ErrorEvent {});
  vi.stubGlobal('fetch', fetchImpl);
  const fire = (type, e) => { for (const fn of handlers.get(type) || []) fn(e); };
  return { fire };
}
async function boot(fetchImpl) {
  const page = fakePage(fetchImpl);
  vi.resetModules();
  const { obs } = await import('../../src/obs/index.js');
  obs.init({ deviceClass: 'phone-lo', send: false });
  return { ...page, obs, msgs: () => obs.snapshot().errors.map((e) => e.msg) };
}
const settle = () => new Promise((r) => setTimeout(r, 0));
const blocked = () => Promise.reject(new TypeError('Failed to fetch'));
const scriptFailed = (src) => ({ type: 'error', target: { tagName: 'SCRIPT', src } });

describe('0446/0447: the owner-allowed loaders are not the game', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

  it('a blocked Box Office upload is not a net fault; a failed game fetch still is', async () => {
    const { msgs } = await boot(blocked);
    for (let i = 0; i < 3; i++) globalThis.fetch('/boxoffice/e/i/v0/e/?ip=0&_=1733330000000', { method: 'POST' }).catch(() => {});
    globalThis.fetch('https://mutaafaziz.com/boxoffice/flags/?v=2').catch(() => {});
    globalThis.fetch('/ads/v1/fill?slot=title').catch(() => {});
    await settle();
    expect(msgs()).toEqual([]);
    globalThis.fetch('/coldgas/api/board?day=1').catch(() => {});
    await settle();
    expect(msgs()).toEqual(['fetch /api/board network error']);
  });

  it('a Box Office 5xx is not ours either; the game\'s 5xx is', async () => {
    const { msgs } = await boot(async (u) => ({ status: 502, url: String(u) }));
    await globalThis.fetch('/boxoffice/e/i/v0/e/');
    await settle();
    expect(msgs()).toEqual([]);
    await globalThis.fetch('/coldgas/api/obs/digest');
    await settle();
    expect(msgs()).toEqual(['fetch /api/obs/digest N']);
  });

  it('a blocked loader or lazy script (/boxoffice/, /ads/) is not "resource failed"; the game\'s own script is', async () => {
    const { fire, msgs } = await boot(async () => ({ status: 200 }));
    fire('error', scriptFailed('https://mutaafaziz.com/boxoffice/v1/insights.js'));
    fire('error', scriptFailed('https://mutaafaziz.com/boxoffice/static/recorder.js?v=1.200.0'));
    fire('error', scriptFailed('https://mutaafaziz.com/ads/v1/ads.js'));
    expect(msgs()).toEqual([]);
    fire('error', scriptFailed('https://mutaafaziz.com/coldgas/assets/theatre-AbCd1234.js'));
    expect(msgs()).toEqual(['resource failed: SCRIPT']);
  });

  it('reads a Request or a URL the same as a string, and a stylesheet the same as a script', async () => {
    const { fire, msgs } = await boot(blocked);
    globalThis.fetch(new Request('https://mutaafaziz.com/boxoffice/e/i/v0/e/', { method: 'POST' })).catch(() => {});
    globalThis.fetch(new URL('/boxoffice/decide/', 'https://mutaafaziz.com/')).catch(() => {});
    await settle();
    fire('error', { type: 'error', target: { tagName: 'LINK', rel: 'stylesheet', href: 'https://mutaafaziz.com/boxoffice/static/toolbar.css' } });
    expect(msgs()).toEqual([]);
  });

  it('only the root loaders on our own origin: a game path that merely contains the word, or another host, is still reported', async () => {
    const { fire, msgs } = await boot(blocked);
    globalThis.fetch('https://elsewhere.example/boxoffice/e/').catch(() => {});
    await settle();
    expect(msgs()).toHaveLength(1);
  });

  it('only the root loaders: a game path that merely contains the word is still reported', async () => {
    const { fire, msgs } = await boot(blocked);
    globalThis.fetch('/coldgas/boxoffice/e/').catch(() => {});
    await settle();
    fire('error', scriptFailed('https://mutaafaziz.com/coldgas/ads/x.js'));
    expect(msgs()).toHaveLength(2);
  });
});
