// The share clip (0504): where the phone can record one, Share sends the run's own replay as a short silent clip (the
// carry, the roll and the stick, or the crash), and the still card (src/share-card.js) everywhere else. Nothing leaves
// the device but through the phone's own share sheet: no host, no upload, no score or sim change.
//
// What is recorded: the replay that already plays behind the results sheet, as drawn (the stage's canvas copied into a
// small 2D canvas each frame, ≤ 720 px on its long side), over the window that ends a second after the run was decided.
// The replay starts at the run-up, so the window is the run's last ≈ 5 s of screen time (the slow-motion counted), not
// its first: the start line is not what anyone posts. Recording starts when the replay reaches that window and stops at
// its end, at a loop or a jump of the replay clock, or after CLIP_MAX_MS. It never runs outside the results (setMode
// cancels it), never delays the sheet (it starts on a later frame), and is off under Save-Data, reduced motion and while
// the resolution governor is shedding. A clip under 1 s or 20 kB, a recorder error, or a recorder that never stops
// within 8 s is dropped, and Share sends the still card.
import { FRAME_EVERY } from './sim/run.js';
import { slowTarget } from './render/replay.js';

export const CLIP_S = 5;                // s of screen time the clip covers
export const CLIP_TAIL_S = 1;           // s of the run's aftermath after its decided end (the stick settling, the wreck sliding)
export const CLIP_MAX_MS = 9000;        // a recording never runs longer than this (the window, plus a wreck's slow-motion beat)
export const CLIP_GAP_MS = 1000;        // frames this far apart (paused, an ad break, a hidden tab): the take is dropped
export const CLIP_VERIFY_MS = 6000;     // a clip the browser hasn't opened within this is dropped ('slow'); the still card meanwhile
export const CLIP_MIN_MS = 1000;        // shorter than this: the still card
export const CLIP_MIN_BYTES = 20_000;   // smaller than this: the still card (a recorder that wrote nothing real)
export const CLIP_STOP_MS = 8000;       // a recorder that hasn't delivered within this of the stop is dropped
export const CLIP_LONG = 720;           // px on the clip's long side
export const CLIP_BPS = 2_500_000;      // bit/s
export const CLIP_FPS = 30;
// Preferred first: MP4 (Safari, and what feeds take), then WebM (Chromium, Firefox).
export const CLIP_TYPES = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];

/** The container type a File of this recorder type is shared as ('video/mp4' or 'video/webm'). Pure. */
export const baseType = (t) => String(t || '').split(';')[0].trim();
export const clipExt = (t) => (baseType(t) === 'video/mp4' ? 'mp4' : 'webm');

/** The recorder type to ask for, or '' where none is supported. Pure over the MediaRecorder class it's given. */
export function pickType(MR) {
  if (typeof MR !== 'function' || typeof MR.isTypeSupported !== 'function') return '';
  for (const t of CLIP_TYPES) { try { if (MR.isTypeSupported(t)) return t; } catch { /* next */ } }
  return '';
}

/**
 * Whether this page may record a clip now, and in which type. Pure over what it's given: the MediaRecorder class, the
 * stage canvas (captureStream), navigator (share, canShare with a file of that type), the player's asks (Save-Data,
 * reduced motion) and the governor's state. Returns { ok, type, why }.
 */
export function clipSupport({ MR, canvasProto, nav, saveData = false, reducedMotion = false, shedding = false, makeFile } = {}) {
  if (saveData) return { ok: false, type: '', why: 'save-data' };
  if (reducedMotion) return { ok: false, type: '', why: 'reduced-motion' };
  if (shedding) return { ok: false, type: '', why: 'shedding' };
  if (typeof canvasProto?.captureStream !== 'function') return { ok: false, type: '', why: 'no-capture' };
  if (typeof nav?.share !== 'function' || typeof nav?.canShare !== 'function') return { ok: false, type: '', why: 'no-share' };
  const type = pickType(MR);
  if (!type) return { ok: false, type: '', why: 'no-recorder' };
  let can = false;
  try { can = !!nav.canShare({ files: [makeFile([''], `coldgas.${clipExt(type)}`, { type: baseType(type) })] }); } catch { can = false; }
  if (!can) return { ok: false, type: '', why: 'no-share-files' };
  return { ok: true, type, why: '' };
}

/**
 * The replay frames the clip covers, as [from, to] on the replay clock (frame indices, 60 Hz). `to` is CLIP_TAIL_S past
 * the frame the run was decided on (`endTick`, the aftermath's first tick; the last frame when there was none); `from`
 * walks back CLIP_S of screen time at the replay's own slow-motion (replay.js slowTarget). Pure.
 */
export function clipWindow(frames, endTick, course) {
  const n = frames?.length || 0;
  if (!n) return null;
  const perFrame = FRAME_EVERY / 240;
  const end = endTick >= 0 ? Math.min(n - 1, Math.floor(endTick / FRAME_EVERY)) : n - 1;
  const to = Math.min(n - 1, end + Math.round(CLIP_TAIL_S / perFrame));
  let from = to, s = 0;
  while (from > 0 && s < CLIP_S) { s += perFrame / slowTarget(frames[from], course); from--; }
  return { from, to };
}

/** Whether a finished recording is worth sharing: long and large enough. Pure. */
export const acceptClip = (blob, ms) => !!blob && (blob.size || 0) >= CLIP_MIN_BYTES && ms >= CLIP_MIN_MS;

/**
 * What Share sends: the clip as a File when one is ready and the platform takes it, else the still card's Blob as a File
 * (or null). `clip` is a ready Blob or null; a clip still recording is never waited for (the share sheet must open inside
 * the tap). Returns { file, kind: 'clip' | 'still' } or null.
 */
export async function pickShareFile({ clip, cardPromise, total = 0, canShare, makeFile }) {
  const can = (f) => { try { return !!canShare?.({ files: [f] }); } catch { return false; } };
  if (clip) {
    const file = makeFile([clip], `coldgas-${total.toFixed(1)}.${clipExt(clip.type)}`, { type: baseType(clip.type) || 'video/mp4' });
    if (can(file)) return { file, kind: 'clip' };
  }
  try {
    const blob = await cardPromise;
    if (!blob) return null;
    const file = makeFile([blob], `coldgas-${total.toFixed(1)}.jpg`, { type: blob.type || 'image/jpeg' });
    if (can(file)) return { file, kind: 'still' };
  } catch { /* no card */ }
  return null;
}

/**
 * Whether the browser can open the clip it just wrote (0504: Safari has written truncated MP4s): a detached <video> must
 * read its metadata, with a picture, within CLIP_VERIFY_MS. (A recorder's WebM often reports no duration until seeked, so
 * the length is the recorder's own clock, acceptClip.) Resolves true, 'unplayable' (an error, or no picture) or 'slow' (no
 * answer within CLIP_VERIFY_MS: a starved device; 6 s costs nothing, Share sends the still card until the clip is ready).
 * Never throws.
 */
export function verifyClip(blob, { doc = globalThis.document, URL_ = globalThis.URL, later = (f, ms) => setTimeout(f, ms), clear = (h) => clearTimeout(h) } = {}) {
  return new Promise((res) => {
    let url = '', v = null, done = false, timer = null;
    const end = (ok) => {
      if (done) return; done = true;
      try { clear(timer); } catch { /* none */ }
      try { v.removeAttribute('src'); v.load(); } catch { /* gone */ }
      try { if (url) URL_.revokeObjectURL(url); } catch { /* gone */ }
      res(ok);
    };
    try {
      v = doc.createElement('video');
      v.muted = true; v.preload = 'metadata';
      v.addEventListener('loadedmetadata', () => end(v.videoWidth > 0 && v.videoHeight > 0 ? true : 'unplayable'));
      v.addEventListener('error', () => end('unplayable'));
      url = URL_.createObjectURL(blob);
      v.src = url;
      timer = later(() => end('slow'), CLIP_VERIFY_MS);
    } catch { end('unplayable'); }
  });
}

/**
 * The recorder (DOM). `support()` is asked at arm(); `frame(source, t)` runs after each replay frame is drawn (main.js
 * frameBody), copying the stage into the small canvas while recording; `cancel()` drops everything (a new run, Home, a
 * mode that isn't the results). `clip()` is the ready Blob or null. `state` is idle | armed | recording | stopping |
 * verifying | ready | failed.
 */
export function createClipRecorder({ MR = globalThis.MediaRecorder, support, now = () => performance.now(), doc = globalThis.document,
  later = (f, ms) => setTimeout(f, ms), clear = (h) => clearTimeout(h), verify = (b) => verifyClip(b, { doc }) } = {}) {
  const r = { state: 'idle', why: '', type: '', win: null, blob: null, ms: 0 };
  let rec = null, small = null, g = null, stream = null, t0 = 0, lastNow = 0, lastT = -1, stopTimer = null, gen = 0, chunks = [];
  const stopTracks = () => { try { for (const tr of stream?.getTracks?.() || []) tr.stop(); } catch { /* gone */ } stream = null; };
  const fail = (why) => { r.state = 'failed'; r.why = why; r.blob = null; clear(stopTimer); stopTimer = null; stopTracks(); rec = null; };

  r.arm = (win) => {
    r.cancel();
    const s = support?.() || { ok: false, why: 'no-support' };
    if (!s.ok || !win) { r.state = 'idle'; r.why = s.why || 'no-window'; return false; }
    r.type = s.type; r.win = win; r.state = 'armed'; r.why = ''; lastT = -1;
    return true;
  };

  const start = (source) => {
    const w0 = source?.width || 0, h0 = source?.height || 0;
    if (!w0 || !h0) return fail('no-frame');
    const k = Math.min(1, CLIP_LONG / Math.max(w0, h0));
    small ??= doc.createElement('canvas');
    small.width = Math.max(2, Math.round((w0 * k) / 2) * 2); small.height = Math.max(2, Math.round((h0 * k) / 2) * 2);
    g = small.getContext('2d', { alpha: false });
    if (!g) return fail('no-2d');
    try {
      g.drawImage(source, 0, 0, small.width, small.height);
      stream = small.captureStream(CLIP_FPS);
      rec = new MR(stream, { mimeType: r.type, videoBitsPerSecond: CLIP_BPS });
    } catch { return fail('start'); }
    const my = ++gen;
    chunks = [];
    rec.addEventListener('dataavailable', (e) => { if (my === gen && e.data?.size) chunks.push(e.data); });
    rec.addEventListener('error', () => { if (my === gen) fail('error'); });
    rec.addEventListener('stop', () => {
      if (my !== gen || r.state !== 'stopping') return;
      clear(stopTimer); stopTimer = null; stopTracks(); rec = null;
      const blob = new Blob(chunks, { type: baseType(chunks[0]?.type) || baseType(r.type) });
      chunks = [];
      if (!acceptClip(blob, r.ms)) return fail('short');
      r.state = 'verifying';
      gen++;   // nothing from this recorder (a late error) may touch the take now
      const mine = gen;
      Promise.resolve(verify(blob)).catch(() => false).then((ok) => {
        if (mine !== gen) return;
        if (ok === true) { r.blob = blob; r.state = 'ready'; } else fail(ok === 'slow' ? 'slow' : 'unplayable');
      });
    });
    try { rec.start(); } catch { return fail('start'); }
    t0 = lastNow = now();
    r.state = 'recording';
  };
  const stop = () => {
    r.state = 'stopping';
    r.ms = now() - t0;
    const my = gen;
    stopTimer = later(() => { if (my === gen && r.state === 'stopping') { try { rec?.stop(); } catch { /* gone */ } gen++; fail('timeout'); } }, CLIP_STOP_MS);
    try { rec.stop(); } catch { fail('stop'); }
  };

  // One replay frame drawn, at replay clock t (frames). Allocation-free while recording.
  r.frame = (source, t) => {
    if (r.state === 'armed') {
      if (t >= r.win.from && t < r.win.to && (lastT < 0 || t >= lastT)) start(source);
      lastT = t;
      return;
    }
    if (r.state !== 'recording') return;
    // A loop or Replay pressed (the clip would cut), or a gap in the frames (paused, an ad break, a hidden tab: the clip would
    // hold a frozen frame, and a recorder left running in the background is where broken files come from): drop the take.
    const at = now(), jumped = t < lastT || at - lastNow > CLIP_GAP_MS;
    lastT = t; lastNow = at;
    if (jumped) { gen++; try { rec?.stop(); } catch { /* gone */ } stopTracks(); rec = null; r.state = 'armed'; return; }
    try { g.drawImage(source, 0, 0, small.width, small.height); } catch { /* a lost frame */ }
    if (t >= r.win.to || at - t0 >= CLIP_MAX_MS) stop();
  };
  r.cancel = () => {
    gen++;
    clear(stopTimer); stopTimer = null;
    if (rec && rec.state !== 'inactive') { try { rec.stop(); } catch { /* gone */ } }
    stopTracks(); rec = null; chunks = [];
    r.state = 'idle'; r.blob = null; r.win = null; r.ms = 0; lastT = -1;
  };
  r.clip = () => (r.state === 'ready' ? r.blob : null);
  // The share sheet refused the clip: this run's next Share sends the still card.
  r.refused = () => { if (r.state === 'ready') fail('refused'); };
  return r;
}
