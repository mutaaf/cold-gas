// Let the GPU drain before the stage's first frame, without blocking the page (0053). Pure: no three, no DOM.
//
// Everything the title's first load hands the GPU (the environment bake, every program compiled by compileAsync) is
// queued; the first call that needs an answer from it (three's first use of a program asks for its info log) waits on
// the main thread for the whole queue. On SwiftShader, which has no KHR_parallel_shader_compile for compileAsync to
// poll, that was one 2.2 s wait inside the first frame's 5.2 s task, and a tap waited behind it. A WebGL2 fence put
// after the queue and polled with a zero timeout (clientWaitSync never blocks then) lets the queue drain while the
// page answers input; the first frame then finds the work done.
//
// gl: the WebGL2 context (a WebGL1 one has no fences: resolves at once)
// sleep(): hands the main thread back for a while; stopped(): true once the stage needn't wait any more
// → 'drained' | 'stopped' | 'none' (no fences) | 'lost' (the fence couldn't be read: a lost context)
export async function drainGPU(gl, { sleep, stopped = () => false }) {
  if (!gl || typeof gl.fenceSync !== 'function') return 'none';
  let sync;
  try {
    sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) return 'lost';
    gl.flush();
  } catch { return 'lost'; }
  try {
    for (;;) {
      let s;
      try { s = gl.clientWaitSync(sync, 0, 0); } catch { return 'lost'; }
      if (s === gl.ALREADY_SIGNALED || s === gl.CONDITION_SATISFIED) return 'drained';
      if (s === gl.WAIT_FAILED) return 'lost';
      if (stopped()) return 'stopped';
      await sleep();
    }
  } finally {
    try { gl.deleteSync(sync); } catch { /* lost context */ }
  }
}

// Draw the composer's passes once, one pass per task, draining the GPU between them (0053), before the stage's first
// visible frame. Each pass compiles its own programs exactly as the real frame will (the bloom's blurs, the output
// pass, the edges; the scene's shadow depth programs in the RenderPass), and on a software rasterizer the draws'
// pipelines are built here too, so the first frame finds nothing left to make. The composer's own buffers keep their
// order (the swaps are local) and the bound render target is put back. The last pass draws to the canvas (its programs
// are keyed for the screen), which is still transparent then (src/styles.css #stage before `.on`), so nothing shows.
// Stops early, and still puts everything back, once `stopped()`.
// reveal(): called right before each pass draws, returns what puts it back, called right after, in the same task (the
// stage shows its hidden objects so their shadow depth programs are made too: the ghost, idle plumes).
// → how many passes it drew
export async function warmPasses(composer, renderer, { drain, stopped = () => false, reveal = () => () => {} }) {
  if (!composer || !renderer) return 0;
  const prev = renderer.getRenderTarget();
  let read = composer.readBuffer, write = composer.writeBuffer, n = 0;
  const passes = composer.passes;
  try {
    for (let i = 0; i < passes.length && !stopped(); i++) {
      const pass = passes[i];
      if (pass.enabled === false) continue;
      pass.renderToScreen = composer.renderToScreen && composer.isLastEnabledPass(i);
      const restore = reveal();
      try { pass.render(renderer, write, read, 0, false); } finally { restore(); }
      n++;
      if (pass.needsSwap) { const t = read; read = write; write = t; }
      renderer.setRenderTarget(prev);
      await drain();
    }
  } finally {
    renderer.setRenderTarget(prev);
  }
  return n;
}


// Settle each program's first use in its own task (0053). three's first use of a program (onFirstUse: its info log,
// its link status, its uniforms) waits for the driver to finish linking it; without KHR_parallel_shader_compile the
// first frame (or the warm-up's scene pass) did that for every program in one task. After drainGPU, one per task
// costs one link each, and the page answers input in between. Already-used programs cost nothing (three caches).
// programs: renderer.info.programs (read live); from: the first index to check (the ones a compile just added)
// → how many it checked
export async function settlePrograms(programs, { yieldTask, stopped = () => false, from = 0 }) {
  if (!programs) return 0;
  let n = 0;
  for (let i = from; i < programs.length && !stopped(); i++) {
    try { programs[i].getUniforms(); } catch { /* a lost context: the restore path recompiles */ }
    n++;
    await yieldTask();
  }
  return n;
}
