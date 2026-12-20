import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// 0090: a page nobody has touched yet (a deep link: ?play=jump, ?play=reveal) never builds the audio context.
// Chrome logs "The AudioContext was not allowed to start" for a context made or resumed before any user activation,
// and holds it silent anyway; the first pointerdown/keydown (src/main.js) builds it inside the gesture instead.
let made = 0;
class FakeContext {
  constructor() { made++; this.state = 'running'; this.sampleRate = 8000; this.currentTime = 0; this.destination = node(); }
  resume() { return Promise.resolve(); }
  suspend() { return Promise.resolve(); }
  createBuffer(_c, n) { return { getChannelData: () => new Float32Array(n) }; }
}
function node() {
  const param = () => ({ value: 0, setTargetAtTime() {} });
  const n = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (t[k] = k === 'connect' ? () => n : k === 'start' || k === 'stop' ? () => {} : param())) });
  return n;
}
for (const m of ['createGain', 'createDynamicsCompressor', 'createOscillator', 'createBiquadFilter', 'createBufferSource']) FakeContext.prototype[m] = node;

const activation = { hasBeenActive: false, isActive: false };
beforeEach(() => {
  made = 0; activation.hasBeenActive = false; activation.isActive = false;
  vi.resetModules();
  vi.stubGlobal('window', { AudioContext: FakeContext });
  vi.stubGlobal('navigator', { userActivation: activation });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('the audio context waits for a user activation (0090)', () => {
  it('before any gesture, initAudio builds nothing and the state stays none', async () => {
    const audio = await import('../../src/audio.js');
    audio.initAudio(); audio.resumeAudio(); audio.initAudio();
    expect(made).toBe(0);
    expect(audio.audioState()).toBe('none');
  });

  it('once the page has been activated, initAudio builds it once', async () => {
    const audio = await import('../../src/audio.js');
    audio.initAudio();
    activation.hasBeenActive = true; activation.isActive = true;
    audio.initAudio(); audio.initAudio();
    expect(made).toBe(1);
    expect(audio.audioState()).toBe('running');
  });

  it('a browser without navigator.userActivation keeps the old behaviour', async () => {
    vi.stubGlobal('navigator', {});
    const audio = await import('../../src/audio.js');
    audio.initAudio();
    expect(made).toBe(1);
  });
});
