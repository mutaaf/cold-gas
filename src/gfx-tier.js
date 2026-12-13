// The graphics tier a device boots with before its own history (src/obs/ledger.js) moves it.
// Pure: everything it reads is passed in, so tests/unit/gfx-tier.test.js can play any device.
//
// One look everywhere (0097): a phone or a tablet boots 'high' like a desktop, so it draws the same
// scene: the same shadows (2048), film look (atmosphere, height fog, lamp halos, vignette), the wet
// slab's reflection, the plume mist and the geometry detail, at the same pixel-ratio cap (2). What a
// device can't afford is taken from its pixels first: the resolution governor steps the drawing
// buffer down in-session, and the ledger boots a slow device at a lower resolution; only a device
// still slow at the resolution floor drops a tier (src/obs/ledger.js chooseBoot).
// Core counts are not a signal: Safari caps `hardwareConcurrency` (an iPhone or iPad reports 4 or
// fewer) and has no `deviceMemory`. Only a device that reports very little memory (Android's
// `deviceMemory` ≤ 2 GB) starts 'low', the floor.

// 'phone' | 'tablet' | 'desktop'. iPadOS reports a Mac UA but has touch points; Android tablets
// leave "Mobile" out of the UA; any other coarse pointer on a page ≥ 600 CSS px short side is
// a tablet too. The page's own size, not `screen`: a book-style folding phone reports its outer
// screen (466×678) in every pose, open too (0103, measured); `screen` is only the fallback.
export function deviceKind({ ua = '', maxTouchPoints = 0, coarse = false, screenW = 0, screenH = 0, viewW = 0, viewH = 0 } = {}) {
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1)) return 'tablet';
  if (/iPhone|iPod/.test(ua)) return 'phone';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'phone' : 'tablet';
  if (!coarse) return 'desktop';
  const [w, h] = viewW && viewH ? [viewW, viewH] : [screenW || 0, screenH || 0];
  return Math.min(w, h) >= 600 ? 'tablet' : 'phone';
}

export const isIOS = ({ ua = '', maxTouchPoints = 0 } = {}) => /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);

// → { tier: 'low' | 'mid' | 'high', reason }
// 0084: a device that asked to save data (Data Saver, `navigator.connection.saveData`, the Save-Data hint) starts on the
// floor, whatever its class: fewer bytes and less battery is what it asked for. ?gfx= still wins (src/obs/ledger.js
// chooseBoot), and this is the ledger's ceiling, so the device's own history can't step it back up while it asks.
export function pickDeviceTier({ coarse = false, ua = '', maxTouchPoints = 0, deviceMemory, saveData = false } = {}) {
  if (saveData === true) return { tier: 'low', reason: 'data saver' };
  const touch = coarse || isIOS({ ua, maxTouchPoints });
  if (!touch) return { tier: 'high', reason: 'fine pointer' };
  if (!isIOS({ ua, maxTouchPoints }) && deviceMemory && deviceMemory <= 2) return { tier: 'low', reason: `touch device with ${deviceMemory} GB` };
  return { tier: 'high', reason: `${isIOS({ ua, maxTouchPoints }) ? 'iOS ' : ''}touch device: the desktop look, resolution governed` };
}

// The edge filter after the OutputPass on the composer tiers → 'smaa' | 'fxaa': the one thing besides
// the pixel count a touch device draws differently from a desktop. 0037 gave phones FXAA because SMAA
// raised their flicker; 0097 re-measured it on the high look (flicker.mjs --phone --gl=swiftshader, same
// machine, main vs each filter): SMAA still raised 14 regions over main (show-wide wall 29 → 50 ‰,
// drive-road other 4 → 25 ‰), FXAA lowered most of them (show-wide car 96 → 37 ‰). So touch keeps FXAA.
export const AA_TOUCH = 'fxaa';
export function pickAA({ tier = 'high', touch = false } = {}) {
  if (tier !== 'high') return 'fxaa';
  return touch ? AA_TOUCH : 'smaa';
}

// The browser's own readings, for the two functions above.
export function readDevice(nav = globalThis.navigator, win = globalThis) {
  return {
    ua: nav?.userAgent || '', maxTouchPoints: nav?.maxTouchPoints || 0, deviceMemory: nav?.deviceMemory,
    saveData: nav?.connection?.saveData === true,
    coarse: !!win?.matchMedia?.('(pointer: coarse)').matches,
    screenW: win?.screen?.width || 0, screenH: win?.screen?.height || 0, viewW: win?.innerWidth || 0, viewH: win?.innerHeight || 0,
  };
}

// A software rasterizer (SwiftShader, llvmpipe, WARP: no usable GPU, a blocklisted driver, CI)
// draws every pixel on the CPU, where canvas MSAA costs about a third of the frame rate (the Show
// on SwiftShader: 9.7 fps without it, 6.2 with). 'low' skips MSAA there.
export const isSoftwareRenderer = (renderer = '') => /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer);

// The renderer's name from a throwaway context. Firefox names it in RENDERER (and warns about the
// debug extension); Chromium and WebKit answer "WebKit WebGL" there and name it in the extension.
export function probeRenderer(doc = globalThis.document, ua = globalThis.navigator?.userAgent || '') {
  try {
    const gl = doc.createElement('canvas').getContext('webgl2') || doc.createElement('canvas').getContext('webgl');
    if (!gl) return '';
    const ext = /Firefox\//.test(ua) ? null : gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch { return ''; }
}

// 0179: the stage's WebGL context, asked for twice at most. The first ask is today's (canvas MSAA only on
// 'low' off a software rasterizer, and the discrete GPU preferred); a device that gives it takes exactly
// that path. Both are hints a browser may refuse (MDN getContext), and a hybrid-GPU laptop or a phone out of
// contexts refuses them more often than a plain request, so on a throw it asks once more with neither, one tier
// down so the frame budget fits the lighter context. When the hints were what it refused, three has already
// asked the canvas bare to word its error ("…with your selected attributes"), so that canvas now holds a context
// with the browser's defaults (MSAA on) and would hand it back whatever we ask: the retry then goes on a fresh
// canvas from `replace(canvas)`. Any other refusal left no context, so the same canvas is asked again.
// A second throw is marked `retried` for the caller's beacon.
// make(options) → renderer (new THREE.WebGLRenderer); pure otherwise, for tests/unit/gfx-tier.test.js.
const TIER_DOWN = { high: 'mid', mid: 'low', low: 'low' };
export function openContext(make, { canvas, tier = 'high', software = false, replace = (c) => c } = {}) {
  let first;
  try {
    return { renderer: make({ canvas, antialias: tier === 'low' && !software, powerPreference: 'high-performance' }), tier, retried: false, first: null };
  } catch (err) { first = err; }
  try {
    const fresh = /selected attributes/.test(first?.message || '') ? replace(canvas) : canvas;
    return { renderer: make({ canvas: fresh, antialias: false }), tier: TIER_DOWN[tier] || 'low', retried: true, first };
  } catch (err) {
    try { err.retried = true; } catch { /* a frozen throw: the caller still sees it */ }
    throw err;
  }
}
