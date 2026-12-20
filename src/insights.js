// Box Office usage analytics (owner's decision, 2026-11-12; AGENTS.md §3.3). The game injects the same-origin loader
// /boxoffice/v1/insights.js off localhost; it relays to the owner's PostHog through mutaafaziz.com (IPs truncated,
// GPC/DNT honoured, inputs masked in replays). `track()` is the game's only way to name an event to it: queue-safe
// before the loader lands, a no-op when it never does, and never a throw into the game.
// Props are numbers and enums only: no initials, no free text, no ids. The vocabulary is src/metrics/events.js (0245).
//
// 0222: Box Office stays off the wire in a run, like Marquee (src/ads.js, 0117). The loader is injected only once the
// title is up and physics is ready (main.js calls load() at idle, beside the ads), and only on the title or the results,
// never in a countdown, a run, a drill, a replay or Free Drive (a quick Jump waits for the next calm screen). PostHog's
// session recorder is stopped for the countdown, a run, a drill and Free Drive, and started again on the title, the
// results and a replay; an event named in a run waits here until the next calm screen (or the page going).
//
// Never in a portal build (0228: no Box Office there; src/portal/insights.js). On localhost (a preview, the e2e suite)
// nothing is queued for a loader that will never come: an event goes only to a `window.boxoffice` that is already
// there (a test's stub), and the loader is injected only with ?boxoffice= in the URL (a test that serves a stand-in).
import { ON_PORTAL } from './portal/flag.js';

export const LOADER_SRC = '/boxoffice/v1/insights.js';
/** How long a title or results screen must stay up before the loader goes in (0222). */
export const CALM_MS = 1500;
const LOCAL = /^(localhost|127\.0\.0\.1|)$/;

/** Is the loader worth injecting here? Not on a local preview or a test server, unless the URL asks for it. */
export function wantLoader(loc) {
  return /[?&]boxoffice=/.test(loc?.search || '') || !LOCAL.test(loc?.hostname || '');
}
/** May the loader be injected in this mode? The calm screens only: the title and the results. */
export function mayLoad(mode) {
  return mode === 'title' || mode === 'results';
}
/** Is this mode calm (nothing of the run on screen)? Events wait for one; the recorder records only in one. */
export function calm(mode) {
  return mode === 'title' || mode === 'results' || mode === 'replay';
}

// Events named in a run (held = true) wait here; a calm screen or the page going lets them out, in order.
let held = false;
const waiting = [];
const HOLD_MAX = 64;

function send(name, props) {
  try {
    const w = globalThis.window;
    if (!w || ON_PORTAL) return;
    if (LOCAL.test(w.location?.hostname || '') && !w.boxoffice) return;
    (w.boxoffice ??= { q: [], track(...a) { this.q.push(a); } }).track(name, props);
  } catch { /* analytics never breaks the game */ }
}

export function track(name, props) {
  if (ON_PORTAL) return;
  if (held) { if (waiting.length < HOLD_MAX) waiting.push([name, props]); return; }
  send(name, props);
}

function release() {
  held = false;
  while (waiting.length) { const [n, p] = waiting.shift(); send(n, p); }
}

/**
 * The loader and the recorder, steered by the game's mode.
 * @param {object} [o]
 * @param {Window} [o.win]
 * @param {Document} [o.doc]
 * @param {() => string} [o.mode]   the game's mode (S.mode)
 */
export function createInsights({ win = globalThis.window, doc = globalThis.document, mode = () => 'title' } = {}) {
  const wanted = !ON_PORTAL && !!win && wantLoader(win.location);
  let asked = false, injected = false, stopped = false, watch = 0, watchN = 0;
  // PostHog's own object once it has loaded (the loader's stub has no recorder calls).
  const ph = () => { const p = win?.posthog; return p && typeof p.stopSessionRecording === 'function' && typeof p.startSessionRecording === 'function' ? p : null; };
  function recorder(m) {
    const p = ph();
    if (!p) return false;
    try {
      // Stop only a recorder that is running, and start only one this module stopped: a recorder the owner's config or
      // remote settings keep off stays off.
      const running = typeof p.sessionRecordingStarted === 'function' ? !!p.sessionRecordingStarted() : true;
      if (!calm(m) && !stopped && running) { p.stopSessionRecording(); stopped = true; }
      else if (calm(m) && stopped) { p.startSessionRecording(); stopped = false; }
    } catch { /* analytics never breaks the game */ }
    return true;
  }
  // PostHog arrives a moment after the loader (it fetches its own script), maybe after a run has started: a cheap timer,
  // never the frame loop, applies the mode the moment it's there. A loader that never brings it (GPC/DNT) ends the watch.
  function watchFor() {
    if (watch) return;
    watchN = 0;   // the cap is per watch: a later run gets its own minute
    watch = setInterval(() => {
      if (recorder(mode()) || ++watchN > 120) { clearInterval(watch); watch = 0; }
    }, 500);
  }
  // A calm screen must stay up a moment before the loader goes in: "Next jump" and the Daily pass through a title that
  // lasts no frames on their way to a countdown, and a Jump tapped at once must not start the download either.
  let pending = 0;
  function inject() {
    if (injected || pending || !asked || !wanted || !mayLoad(mode())) return;
    pending = setTimeout(() => { pending = 0; if (mayLoad(mode())) append(); }, CALM_MS);
  }
  function append() {
    if (injected) return;
    injected = true;
    try {
      const s = doc.createElement('script');
      s.async = true; s.src = LOADER_SRC;
      s.dataset.boxoffice = '';
      doc.body.appendChild(s);
    } catch { /* analytics never breaks the game */ }
    watchFor();
  }
  // The page going (or hidden: a phone may never come back) lets everything out; back in a run, events wait again.
  function onVis() { if (doc?.hidden) release(); else if (!calm(mode())) held = true; }
  try {
    win?.addEventListener?.('pagehide', release);
    doc?.addEventListener?.('visibilitychange', onVis);
  } catch { /* no events here */ }
  return {
    /** The title is up and physics is ready: the loader may come at the next calm screen (now, on one). */
    load() { asked = true; inject(); },
    /** Call on every mode change. */
    sync() {
      const m = mode();
      if (calm(m)) release(); else held = true;
      if (!recorder(m) && injected) watchFor();
      inject();
    },
    get injected() { return injected; },
  };
}
