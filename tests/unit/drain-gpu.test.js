// 0053: the title's first frame waited 2.2 s on the main thread for the GPU's queue (the environment bake and every
// compiled program), because three's first use of a program asks the GPU for an answer. drainGPU polls a fence with a
// zero timeout between tasks, so the queue drains while the page answers input.
import { describe, it, expect } from 'vitest';
import { drainGPU } from '../../src/render/settle.js';

const C = { SYNC_GPU_COMMANDS_COMPLETE: 0x9117, ALREADY_SIGNALED: 0x911a, TIMEOUT_EXPIRED: 0x911b, CONDITION_SATISFIED: 0x911c, WAIT_FAILED: 0x911d };
function fakeGL(pending, log = []) {
  let left = pending;
  return {
    ...C, log,
    fenceSync(cond, flags) { log.push(`fence ${cond === C.SYNC_GPU_COMMANDS_COMPLETE} ${flags}`); return { id: 1 }; },
    flush() { log.push('flush'); },
    clientWaitSync(sync, flags, timeout) {
      log.push(`wait ${timeout}`);
      if (timeout !== 0) throw new Error('a blocking wait');
      return left-- > 0 ? C.TIMEOUT_EXPIRED : C.ALREADY_SIGNALED;
    },
    deleteSync() { log.push('delete'); },
  };
}

describe('drainGPU', () => {
  it('never blocks: polls the fence with a zero timeout and hands the thread back between polls', async () => {
    const gl = fakeGL(3);
    const sleep = () => { gl.log.push('sleep'); return Promise.resolve(); };
    await expect(drainGPU(gl, { sleep })).resolves.toBe('drained');
    expect(gl.log).toEqual(['fence true 0', 'flush', 'wait 0', 'sleep', 'wait 0', 'sleep', 'wait 0', 'sleep', 'wait 0', 'delete']);
  });

  it('an idle GPU costs one poll and no sleep', async () => {
    const gl = fakeGL(0);
    let slept = 0;
    await expect(drainGPU(gl, { sleep: async () => { slept++; } })).resolves.toBe('drained');
    expect(slept).toBe(0);
  });

  it('stops when told to (the 4 s cap), and frees the fence', async () => {
    const gl = fakeGL(1e9);
    let n = 0;
    await expect(drainGPU(gl, { sleep: async () => { n++; }, stopped: () => n >= 5 })).resolves.toBe('stopped');
    expect(gl.log.at(-1)).toBe('delete');
  });

  it('a WebGL1 context (no fences) resolves at once', async () => {
    await expect(drainGPU({ flush() {} }, { sleep: async () => {} })).resolves.toBe('none');
    await expect(drainGPU(null, { sleep: async () => {} })).resolves.toBe('none');
  });

  it('a lost context never throws or hangs', async () => {
    const lost = { ...fakeGL(0), fenceSync: () => null };
    await expect(drainGPU(lost, { sleep: async () => {} })).resolves.toBe('lost');
    const failed = { ...fakeGL(0), clientWaitSync: () => C.WAIT_FAILED };
    await expect(drainGPU(failed, { sleep: async () => {} })).resolves.toBe('lost');
    const throws = { ...fakeGL(0), clientWaitSync: () => { throw new Error('lost'); } };
    await expect(drainGPU(throws, { sleep: async () => {} })).resolves.toBe('lost');
  });
});

import { warmPasses } from '../../src/render/settle.js';

function fakeComposer(names, log) {
  const rb = { id: 'A' }, wb = { id: 'B' };
  const passes = names.map((name) => ({
    name, enabled: name !== 'off', needsSwap: name !== 'scene-noswap', renderToScreen: false,
    render(r, write, read) { log.push(`${name} ${write.id}<-${read.id}${this.renderToScreen ? ' screen' : ''}`); },
  }));
  return {
    readBuffer: rb, writeBuffer: wb, renderToScreen: true, passes,
    isLastEnabledPass(i) { for (let j = i + 1; j < passes.length; j++) if (passes[j].enabled) return false; return true; },
  };
}
const fakeRenderer = (log) => {
  let t = 'canvas';
  return { getRenderTarget: () => t, setRenderTarget(x) { t = x; log.push(`target ${x === null ? 'null' : x.id ?? x}`); } };
};

describe('warmPasses', () => {
  it('draws each enabled pass as the composer would, one per task, then puts the target back', async () => {
    const log = [];
    const c = fakeComposer(['scene', 'bloom', 'off', 'output', 'aa'], log);
    const r = fakeRenderer(log);
    const n = await warmPasses(c, r, { drain: async () => { log.push('drain'); } });
    expect(n).toBe(4);
    expect(log.filter((x) => !x.startsWith('target'))).toEqual([
      'scene B<-A', 'drain', 'bloom A<-B', 'drain', 'output B<-A', 'drain', 'aa A<-B screen', 'drain',
    ]);
    expect(r.getRenderTarget()).toBe('canvas');
    // the composer's own buffers keep their order: the real first frame starts from the same read/write
    expect(c.readBuffer.id).toBe('A');
    expect(c.writeBuffer.id).toBe('B');
  });

  it('reveals around each pass, in the same task, and puts it back even when a pass throws', async () => {
    const log = [];
    const c = fakeComposer(['scene', 'bloom'], log);
    const r = fakeRenderer(log);
    const reveal = () => { log.push('reveal'); return () => log.push('hide'); };
    await warmPasses(c, r, { drain: async () => { log.push('drain'); }, reveal });
    expect(log.filter((x) => !x.startsWith('target'))).toEqual(['reveal', 'scene B<-A', 'hide', 'drain', 'reveal', 'bloom A<-B screen', 'hide', 'drain']);
    const log2 = [];
    const c2 = fakeComposer(['scene'], log2);
    c2.passes[0].render = () => { throw new Error('lost'); };
    await expect(warmPasses(c2, fakeRenderer(log2), { drain: async () => {}, reveal: () => () => log2.push('hide') })).rejects.toThrow('lost');
    expect(log2).toContain('hide');
  });

  it('stops when told to and still puts the target back', async () => {
    const log = [];
    const c = fakeComposer(['scene', 'bloom', 'output'], log);
    const r = fakeRenderer(log);
    let k = 0;
    const n = await warmPasses(c, r, { drain: async () => { k++; }, stopped: () => k >= 1 });
    expect(n).toBe(1);
    expect(r.getRenderTarget()).toBe('canvas');
  });

  it('a pass that throws still puts the target back', async () => {
    const log = [];
    const c = fakeComposer(['scene'], log);
    c.passes[0].render = () => { throw new Error('lost'); };
    const r = fakeRenderer(log);
    await expect(warmPasses(c, r, { drain: async () => {} })).rejects.toThrow('lost');
    expect(r.getRenderTarget()).toBe('canvas');
  });

  it('no composer (the low tier draws straight to the canvas): nothing', async () => {
    await expect(warmPasses(null, {}, { drain: async () => {} })).resolves.toBe(0);
  });
});

import { settlePrograms } from '../../src/render/settle.js';

const fakeProgram = (log, name, fail = false) => ({ getUniforms() { log.push(name); if (fail) throw new Error('lost'); } });

describe('settlePrograms', () => {
  it('checks each program in its own task, yielding between them', async () => {
    const log = [];
    const programs = ['a', 'b', 'c'].map((n) => fakeProgram(log, n));
    const n = await settlePrograms(programs, { yieldTask: async () => { log.push('|'); } });
    expect(n).toBe(3);
    expect(log).toEqual(['a', '|', 'b', '|', 'c', '|']);
  });
  it('reads the list live: a program made while it yields is checked too', async () => {
    const log = [];
    const programs = [fakeProgram(log, 'a')];
    await settlePrograms(programs, { yieldTask: async () => { if (programs.length === 1) programs.push(fakeProgram(log, 'late')); } });
    expect(log).toEqual(['a', 'late']);
  });
  it('a program that throws (a lost context) never stops the rest', async () => {
    const log = [];
    await expect(settlePrograms([fakeProgram(log, 'a', true), fakeProgram(log, 'b')], { yieldTask: async () => {} })).resolves.toBe(2);
    expect(log).toEqual(['a', 'b']);
  });
  it('stops when told to', async () => {
    const log = [];
    let stop = false;
    await settlePrograms(['a', 'b'].map((n) => fakeProgram(log, n)), { yieldTask: async () => { stop = true; }, stopped: () => stop });
    expect(log).toEqual(['a']);
  });
  it('from an index: only the programs a compile just added', async () => {
    const log = [];
    await settlePrograms(['a', 'b', 'c'].map((n) => fakeProgram(log, n)), { yieldTask: async () => {}, from: 2 });
    expect(log).toEqual(['c']);
  });
  it('no list: none', async () => { await expect(settlePrograms(null, { yieldTask: async () => {} })).resolves.toBe(0); });
});
