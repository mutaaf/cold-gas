import { describe, it, expect, afterEach, vi } from 'vitest';
import { clipSupport, clipWindow, pickType, acceptClip, pickShareFile, createClipRecorder, verifyClip, CLIP_VERIFY_MS, CLIP_MIN_BYTES, CLIP_STOP_MS, CLIP_MAX_MS, CLIP_S } from '../../src/share-clip.js';
import { shareRun } from '../../src/share-card.js';
import { createRun, stepRun, armAftermath, aftermath, FRAME_EVERY } from '../../src/sim/run.js';
import { createAutopilot } from '../../src/sim/autopilot.js';
import { slowTarget } from '../../src/render/replay.js';

// 0504: Share sends the replay as a short clip where the phone can record one, the still card everywhere else. The clip
// is chosen, checked and timed out here; the e2e (share-clip.spec.js) presses Share on a landed run.

const makeFile = (parts, name, o) => new File(parts, name, o);
// A MediaRecorder stand-in: isTypeSupported from a list; start/stop fire as a real one does (dataavailable, then stop).
function fakeMR({ types = ['video/mp4'], bytes = 40_000, err = false, neverStop = false } = {}) {
  const made = [];
  class MR extends EventTarget {
    static isTypeSupported(t) { return types.some((x) => t === x || t.startsWith(`${x};`) && types.includes(t)) || types.includes(t); }
    constructor(stream, o) { super(); this.stream = stream; this.o = o; this.state = 'inactive'; made.push(this); }
    start() { this.state = 'recording'; if (err) queueMicrotask(() => this.dispatchEvent(new Event('error'))); }
    stop() {
      if (this.state === 'inactive') return;
      this.state = 'inactive';
      if (neverStop) return;
      queueMicrotask(() => {
        const ev = new Event('dataavailable'); ev.data = new Blob([new Uint8Array(bytes)], { type: this.o.mimeType.split(';')[0] });
        this.dispatchEvent(ev); this.dispatchEvent(new Event('stop'));
      });
    }
  }
  return { MR, made };
}
const flush = () => new Promise((r) => setTimeout(r, 0));
const okNav = { share: async () => {}, canShare: () => true };
const proto = { captureStream() {} };

describe('0504 clip support: feature-detected, and off where the player asked for less', () => {
  it('picks MP4 first, then WebM; nothing without a recorder', () => {
    expect(pickType(fakeMR({ types: ['video/mp4', 'video/webm'] }).MR)).toBe('video/mp4');
    expect(pickType(fakeMR({ types: ['video/webm;codecs=vp9', 'video/webm'] }).MR)).toBe('video/webm;codecs=vp9');
    expect(pickType(undefined)).toBe('');
  });
  it('needs a recorder, captureStream, a share sheet that takes a video file; off under Save-Data, reduced motion, shedding', () => {
    const { MR } = fakeMR();
    const base = { MR, canvasProto: proto, nav: okNav, makeFile };
    expect(clipSupport(base)).toEqual({ ok: true, type: 'video/mp4', why: '' });
    expect(clipSupport({ ...base, MR: undefined }).why).toBe('no-recorder');
    expect(clipSupport({ ...base, canvasProto: {} }).why).toBe('no-capture');
    expect(clipSupport({ ...base, nav: { share: okNav.share } }).why).toBe('no-share');
    expect(clipSupport({ ...base, nav: { ...okNav, canShare: () => false } }).why).toBe('no-share-files');
    expect(clipSupport({ ...base, nav: { ...okNav, canShare: () => { throw new Error('x'); } } }).ok).toBe(false);
    expect(clipSupport({ ...base, saveData: true }).why).toBe('save-data');
    expect(clipSupport({ ...base, reducedMotion: true }).why).toBe('reduced-motion');
    expect(clipSupport({ ...base, shedding: true }).why).toBe('shedding');
  });
  it('a clip under 1 s or 20 kB is refused', () => {
    const big = new Blob([new Uint8Array(CLIP_MIN_BYTES)]);
    expect(acceptClip(big, 1000)).toBe(true);
    expect(acceptClip(big, 999)).toBe(false);
    expect(acceptClip(new Blob([new Uint8Array(CLIP_MIN_BYTES - 1)]), 5000)).toBe(false);
    expect(acceptClip(null, 5000)).toBe(false);
  });
});

describe('0504 the window: the run\'s last moments, not the run-up', () => {
  for (const course of ['show', 'wall', 'lineup']) {
    it(`${course}: ends a second after the decided end and covers ${CLIP_S} s of screen time at the replay's slow-motion`, () => {
      const run = armAftermath(createRun(course)), ap = createAutopilot(course);
      while (run.phase !== 'done') stepRun(run, ap(run));
      aftermath(run);
      const frames = run.frames, endTick = run.after?.startTick ?? -1;
      const w = clipWindow(frames, endTick, course);
      const end = endTick >= 0 ? Math.floor(endTick / FRAME_EVERY) : frames.length - 1;
      expect(w.to).toBe(Math.min(frames.length - 1, end + 60));
      let s = 0;
      for (let i = w.from + 1; i <= w.to; i++) s += FRAME_EVERY / 240 / slowTarget(frames[i], course);
      expect(s).toBeGreaterThanOrEqual(CLIP_S - 0.05);
      expect(s).toBeLessThan(CLIP_S + 0.1);
      // the reference's take-off (the car well off the ground) is inside the clip on the Lineup; on the ledge courses the
      // clip holds the touchdown: the decided end is inside it
      expect(w.from).toBeLessThan(end);
      expect(w.from).toBeGreaterThan(0);
    });
  }
  it('no frames: no window', () => { expect(clipWindow([], -1, 'show')).toBeNull(); });
});

describe('0504 what Share sends', () => {
  const card = new Blob(['jpeg'], { type: 'image/jpeg' });
  it('a ready clip goes as the one file, in its own type', async () => {
    const clip = new Blob([new Uint8Array(30_000)], { type: 'video/mp4' });
    const p = await pickShareFile({ clip, cardPromise: Promise.resolve(card), total: 91.7, canShare: () => true, makeFile });
    expect(p.kind).toBe('clip');
    expect(p.file.type).toBe('video/mp4');
    expect(p.file.name).toBe('coldgas-91.7.mp4');
  });
  it('no clip, or a clip the sheet won\'t take: the still card', async () => {
    const clip = new Blob([new Uint8Array(30_000)], { type: 'video/webm' });
    const a = await pickShareFile({ clip: null, cardPromise: Promise.resolve(card), total: 80, canShare: () => true, makeFile });
    expect(a.kind).toBe('still');
    expect(a.file.type).toBe('image/jpeg');
    const b = await pickShareFile({ clip, cardPromise: Promise.resolve(card), total: 80, canShare: (d) => !d.files[0].type.startsWith('video'), makeFile });
    expect(b.kind).toBe('still');
    expect(await pickShareFile({ clip: null, cardPromise: Promise.reject(new Error('x')), total: 80, canShare: () => true, makeFile })).toBeNull();
  });
});

describe('0504 the recorder: starts in the window, stops at its end, drops what it can\'t trust', () => {
  const canvas = () => ({ width: 780, height: 1688, getContext: () => ({ drawImage() {} }), captureStream: () => ({ getTracks: () => [{ stop() {} }] }) });
  function rig(mr, { verify = async () => true } = {}) {
    const timers = [], clock = { t: 0 };
    const doc = { createElement: canvas };
    const rec = createClipRecorder({ MR: mr.MR, support: () => ({ ok: true, type: 'video/mp4' }), now: () => clock.t, doc, verify,
      later: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clear: () => {} });
    // frames 100 ms apart from replay frame a to b (inclusive), as the page draws them
    const play = (a, b, step = 6) => { for (let t = a; t <= b; t += step) { rec.frame(src, t); clock.t += 100; } };
    return { rec, timers, clock, play };
  }
  const src = { width: 780, height: 1688 };

  it('records only inside the window, at ≤ 720 px, and is ready after a clean stop and a playable file', async () => {
    const mr = fakeMR();
    const { rec, play } = rig(mr);
    expect(rec.arm({ from: 100, to: 400 })).toBe(true);
    play(40, 94);
    expect(rec.state).toBe('armed');
    expect(mr.made.length).toBe(0);   // nothing before the window
    play(100, 100);
    expect(rec.state).toBe('recording');
    expect(mr.made[0].o).toMatchObject({ mimeType: 'video/mp4', videoBitsPerSecond: 2_500_000 });
    play(106, 400);
    expect(rec.state).toBe('stopping');
    await flush(); await flush();
    expect(rec.state).toBe('ready');
    expect(rec.clip().type).toBe('video/mp4');
    expect(rec.clip().size).toBe(40_000);
  });
  it('a short recording, a tiny one, an error, an unplayable file, or a recorder that never stops: no clip', async () => {
    for (const [opts, to, why, verify] of [[{}, 30, 'short'], [{ bytes: 100 }, 300, 'short'], [{ err: true }, 300, 'error'], [{}, 300, 'unplayable', async () => false], [{}, 300, 'unplayable', async () => 'unplayable'], [{}, 300, 'slow', async () => 'slow'], [{}, 300, 'unplayable', async () => { throw new Error('x'); }]]) {
      const mr = fakeMR(opts);
      const { rec, play } = rig(mr, verify ? { verify } : {});
      rec.arm({ from: 0, to });
      play(0, 0);
      await flush();
      if (rec.state === 'recording') { play(6, to); await flush(); await flush(); }
      expect(rec.state, why).toBe('failed');
      expect(rec.why).toBe(why);
      expect(rec.clip()).toBeNull();
    }
    const mr = fakeMR({ neverStop: true });
    const { rec, timers, play } = rig(mr);
    rec.arm({ from: 0, to: 300 });
    play(0, 300);
    await flush();
    expect(rec.state).toBe('stopping');
    const t = timers.find((x) => x.ms === CLIP_STOP_MS);
    expect(t).toBeTruthy();
    t.f();
    expect(rec.state).toBe('failed');
    expect(rec.why).toBe('timeout');
    expect(rec.clip()).toBeNull();
  });
  it('never runs past its cap; a loop, a jump of the replay or a gap in the frames drops the take and waits for the window', async () => {
    const mr = fakeMR();
    const { rec, play } = rig(mr);
    rec.arm({ from: 100, to: 100_000 });
    play(100, 100 + CLIP_MAX_MS / 100, 1);
    expect(rec.state).toBe('stopping');
    await flush(); await flush();
    expect(rec.state).toBe('ready');
    const mr2 = fakeMR();
    const r2 = rig(mr2);
    r2.rec.arm({ from: 100, to: 400 });
    r2.play(150, 160);
    r2.play(10, 10);   // Replay pressed
    expect(r2.rec.state).toBe('armed');
    expect(mr2.made[0].state).toBe('inactive');
    await flush();
    expect(r2.rec.state).toBe('armed');   // the dropped take's stop doesn't land as a clip
    r2.play(100, 100);
    expect(r2.rec.state).toBe('recording');
    r2.clock.t += 5000;   // paused, an ad break, a hidden tab: no frames for 5 s
    r2.play(106, 106);
    expect(r2.rec.state).toBe('armed');
  });
  it('a clip the sheet refused is dropped for the next Share', async () => {
    const mr = fakeMR();
    const { rec, play } = rig(mr);
    rec.arm({ from: 0, to: 300 });
    play(0, 300);
    await flush(); await flush();
    expect(rec.clip()).not.toBeNull();
    rec.refused();
    expect(rec.clip()).toBeNull();
    expect(rec.why).toBe('refused');
  });
  it('cancel (a new run, Home) drops everything; without support it never arms', async () => {
    const mr = fakeMR();
    const { rec, play } = rig(mr);
    rec.arm({ from: 0, to: 300 });
    play(0, 0);
    rec.cancel();
    await flush();
    expect(rec.state).toBe('idle');
    expect(rec.clip()).toBeNull();
    const off = createClipRecorder({ MR: mr.MR, support: () => ({ ok: false, why: 'save-data' }) });
    expect(off.arm({ from: 0, to: 10 })).toBe(false);
    expect(off.why).toBe('save-data');
    off.frame(src, 5);
    expect(off.state).toBe('idle');
  });
});

describe('0504 shareRun with a clip', () => {
  afterEach(() => vi.unstubAllGlobals());
  const show = { total: 94, verdict: 'Perfect 10', tier: 'assist', facts: { course: 'show', jumped: true } };
  const card = new Blob(['jpeg'], { type: 'image/jpeg' });
  const clip = new Blob([new Uint8Array(30_000)], { type: 'video/mp4' });
  const stub = (share) => { vi.stubGlobal('location', { origin: 'https://example.test' }); vi.stubGlobal('navigator', { share, canShare: () => true }); };

  it('sends the clip as the one file beside the challenge link, and says so', async () => {
    const sent = [], kinds = [];
    stub(async (d) => { sent.push(d); });
    const via = await shareRun({ card: show, url: 'https://example.test/coldgas/#vs=abc', cardPromise: Promise.resolve(card), clip, sent: (k) => kinds.push(k) });
    expect(via).toBe('file');
    expect(sent).toHaveLength(1);
    expect(sent[0].files).toHaveLength(1);
    expect(sent[0].files[0].type).toBe('video/mp4');
    expect(sent[0].url).toBe('https://example.test/coldgas/#vs=abc');
    expect(kinds).toEqual(['clip']);
  });
  it('no clip: the still card, as before', async () => {
    const sent = [], kinds = [];
    stub(async (d) => { sent.push(d); });
    expect(await shareRun({ card: show, url: 'https://example.test/coldgas/', cardPromise: Promise.resolve(card), clip: null, sent: (k) => kinds.push(k) })).toBe('file');
    expect(sent[0].files[0].type).toBe('image/jpeg');
    expect(kinds).toEqual(['still']);
  });
  it('a clip the sheet refuses falls back to the still card, never a failed share', async () => {
    const sent = [], kinds = [];
    stub(async (d) => { if (d.files?.[0]?.type.startsWith('video')) throw new TypeError('bad file'); sent.push(d); });
    expect(await shareRun({ card: show, url: 'https://example.test/coldgas/', cardPromise: Promise.resolve(card), clip, sent: (k) => kinds.push(k) })).toBe('file');
    expect(sent[0].files[0].type).toBe('image/jpeg');
    expect(kinds).toEqual(['still']);
  });
  it('a clip refused once the tap is spent (NotAllowedError) goes no further than the words; the next Share sends the card', async () => {
    let calls = 0, refused = 0;
    stub(async (d) => { calls++; if (d.files?.[0]?.type.startsWith('video')) { const e = new Error('x'); e.name = 'NotAllowedError'; throw e; } });
    await shareRun({ card: show, url: 'https://example.test/coldgas/', cardPromise: Promise.resolve(card), clip, refused: () => refused++ });
    expect(refused).toBe(1);
    expect(calls).toBe(2);   // the clip, then the words (the old link fallback), never a second file
  });
  it('cancelled from the sheet stays cancelled', async () => {
    stub(async () => { const e = new Error('x'); e.name = 'AbortError'; throw e; });
    expect(await shareRun({ card: show, url: 'https://example.test/coldgas/', cardPromise: Promise.resolve(card), clip })).toBe('cancelled');
  });
});

describe('0504 verifyClip: the browser must open the clip; a slow answer is told apart from a broken file', () => {
  // A detached <video> stand-in: fires what `fire` says once a src is set; `later` timers run when the test says.
  function rig(fire) {
    const timers = [], revoked = [];
    const v = Object.assign(new EventTarget(), { videoWidth: 0, videoHeight: 0, removeAttribute() {}, load() {} });
    Object.defineProperty(v, 'src', { set(u) { v._src = u; fire?.(v); }, get() { return v._src; } });
    const doc = { createElement: () => v };
    const URL_ = { createObjectURL: () => 'blob:x', revokeObjectURL: (u) => revoked.push(u) };
    return { v, timers, revoked, opts: { doc, URL_, later: (f, ms) => timers.push({ f, ms }) } };
  }
  const blob = new Blob(['x']);
  it('metadata with a picture: true, and the object URL is let go', async () => {
    const { opts, revoked } = rig((v) => { v.videoWidth = 720; v.videoHeight = 1280; v.dispatchEvent(new Event('loadedmetadata')); });
    expect(await verifyClip(blob, opts)).toBe(true);
    expect(revoked).toEqual(['blob:x']);
  });
  it('an error, or metadata with no picture: unplayable', async () => {
    expect(await verifyClip(blob, rig((v) => v.dispatchEvent(new Event('error'))).opts)).toBe('unplayable');
    expect(await verifyClip(blob, rig((v) => v.dispatchEvent(new Event('loadedmetadata'))).opts)).toBe('unplayable');
  });
  it('no answer within CLIP_VERIFY_MS (a starved device): slow, and a late answer changes nothing', async () => {
    const { v, timers, opts } = rig();
    const p = verifyClip(blob, opts);
    expect(timers.map((t) => t.ms)).toEqual([CLIP_VERIFY_MS]);
    expect(CLIP_VERIFY_MS).toBeGreaterThanOrEqual(5000);
    timers[0].f();
    v.videoWidth = 720; v.videoHeight = 1280; v.dispatchEvent(new Event('loadedmetadata'));
    expect(await p).toBe('slow');
  });
});
