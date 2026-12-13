// 0171: after a second landed run, the results offer "Add to Home Screen" once, quietly.
//
// The game is installable (0054, 0081) but nothing ever says so, and iOS Safari never prompts. One line under the
// results' Retry row, only on a landed Jump's card, only once the device has landed two (src/metrics/funnel.js counts
// them), never on the title, in a run, a drill or Free Drive. Chromium: an Install button over the captured
// `beforeinstallprompt`. iOS Safari: the words "Share → Add to Home Screen". Already installed, or shown once,
// dismissed or installed before: nothing, ever again (localStorage `coldgas_install_hint`). No nagging, no "come back".
//
// Captured early (the event fires once, soon after load), so this rides the entry chunk; it is a few hundred bytes.

export const HINT_KEY = 'coldgas_install_hint';
export const HINT_AFTER = 2;   // landed runs on this device before the line may show
export const HINT_DWELL = 1500;   // ms on screen (it rises in over 0.4 s + 0.6 s) before it counts as seen
const DONE = ['shown', 'dismissed', 'installed'];

/** iOS Safari itself (Chrome, Firefox and Edge on iOS name themselves; their share sheets differ). */
export const iosSafari = ({ ua = '', maxTouchPoints = 0 } = {}) =>
  (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1)) && /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua);

/**
 * Which line, if any, this card shows. Pure.
 * @param {object} o
 * @param {boolean} o.landed     this card is a landed Jump of the player's own (not a drill, the reference or a wreck)
 * @param {number}  o.landings   landed Jumps on this device, this one included
 * @param {boolean} o.standalone already running installed
 * @param {string|null} o.stored the remembered flag
 * @param {'prompt'|'ios'|'none'} o.platform   a captured install prompt, iOS Safari, or neither
 * @returns {'install'|'ios'|null}
 */
export function hintFor({ landed = false, landings = 0, standalone = false, stored = null, platform = 'none' } = {}) {
  if (!landed || standalone || DONE.includes(stored) || !(landings >= HINT_AFTER)) return null;
  if (platform === 'prompt') return 'install';
  if (platform === 'ios') return 'ios';
  return null;
}

const local = () => { try { return globalThis.localStorage || null; } catch { return null; } };

/**
 * @param {object} o
 * @param {HTMLElement|null} o.el   [data-install-hint] on the results sheet
 * @param {(name: string) => void} [o.play]   obs.play
 * @param {Storage|null} [o.store]
 * @param {Window} [o.win]
 * @param {(f: () => void, ms: number) => unknown} [o.wait]   setTimeout
 */
export function createInstallHint({ el, play = () => {}, store = local(), win = globalThis, wait = (f, ms) => setTimeout(f, ms) } = {}) {
  let deferred = null;   // the captured beforeinstallprompt
  let drawn = 0;   // which sync drew the line (a later sync makes an earlier dwell stale)
  const read = () => { try { return store?.getItem(HINT_KEY) ?? null; } catch { return null; } };
  const write = (v) => { try { store?.setItem(HINT_KEY, v); } catch { /* memory only: this page still won't show it twice */ } };
  let memo = read();
  const remember = (v) => { memo = v; write(v); };
  const standalone = () => {
    try { return !!win.navigator?.standalone || !!win.matchMedia?.('(display-mode: standalone), (display-mode: fullscreen)').matches; } catch { return false; }
  };
  const nav = win.navigator || {};
  const ios = iosSafari({ ua: nav.userAgent || '', maxTouchPoints: nav.maxTouchPoints || 0 });

  win.addEventListener?.('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; });   // ours to offer after value, never on load
  win.addEventListener?.('appinstalled', () => { deferred = null; remember('installed'); hide(); });

  const text = el?.querySelector('[data-install-text]');
  const go = el?.querySelector('[data-install-go]');
  const x = el?.querySelector('[data-install-x]');
  // On screen: not hidden itself and not inside a hidden screen (a Retry inside the dwell leaves it unseen, and unspent).
  const onScreen = () => !!el && !el.hidden && (typeof el.getClientRects !== 'function' || el.getClientRects().length > 0);
  // Seen once: remembered and counted, at most once a page.
  let counted = false;
  function seen() {
    if (counted) return;
    counted = true;
    if (memo !== 'dismissed' && memo !== 'installed') remember('shown');
    play('install-hint-shown');
  }
  function hide() {
    if (!el) return;
    drawn++;
    // A keyboard player's focus was on the line: hand it to the sheet's first action, never to <body>.
    const doc = el.ownerDocument;
    const had = doc && typeof el.contains === 'function' && el.contains(doc.activeElement);
    el.hidden = true;
    if (had) el.closest?.('.sheet')?.querySelector('[data-next]:not([hidden]), [data-again]')?.focus();
  }
  go?.addEventListener('click', async () => {
    const e = deferred;
    if (!e) return;
    seen();
    play('install-tap');
    deferred = null;   // a prompt can be used once
    hide();
    try {
      await e.prompt();
      const choice = await e.userChoice;
      if (choice?.outcome === 'accepted') remember('installed');
    } catch { /* the browser said no; it stays 'shown' */ }
  });
  x?.addEventListener('click', () => { seen(); remember('dismissed'); hide(); });

  return {
    /** The results sheet of a decided card: show the line or keep it hidden. Returns what it drew. */
    sync({ landed = false, landings = 0 } = {}) {
      const kind = el ? hintFor({ landed, landings, standalone: standalone(), stored: memo, platform: deferred ? 'prompt' : ios ? 'ios' : 'none' }) : null;
      if (!kind) { hide(); return null; }
      el.dataset.kind = kind;
      if (text) text.textContent = kind === 'ios' ? 'Share → Add to Home Screen' : 'COLD GAS on your home screen';
      if (go) go.hidden = kind !== 'install';
      if (x) x.textContent = kind === 'ios' ? 'Got it' : 'Not now';
      el.hidden = false;
      // Once seen (on screen through the dwell, or a tap on it), the next card never draws it again.
      const mine = ++drawn;
      wait(() => { if (mine === drawn && onScreen()) seen(); }, HINT_DWELL);
      return kind;
    },
    hide,
  };
}
