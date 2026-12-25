// 0494: a newcomer's first run-up that nobody touches. On a guided first Jump on one thumb, once 4 s of the run's own
// ticks pass with the thumb never down, the pad pulses once (0123's pulse) and the cue line says "Hold the pad" for 2 s.
// Pure: sim ticks in, a word out. Ticks only advance while the run is live (never in a pause, a hidden tab or the
// countdown), so neither can bring it on. Nothing here touches the sim, the input log or a score.
export const IDLE_AT = 4 * 240, IDLE_CUE = 2 * 240;   // ticks at 240 Hz

export function newIdle() { return { touched: false, fired: -1 }; }

// st: this run's state (newIdle()); ticks: live ticks since the run started; held: the thumb is down now;
// guided: the guide's first hint ("Hold to go") of a first attempt is up on one thumb.
// → 'fire' the one tick the pulse fires, 'cue' while its 2 s line is due, '' otherwise.
export function idleStep(st, ticks, held, guided) {
  if (held) st.touched = true;
  if (!guided || st.touched) return '';
  if (st.fired < 0) {
    if (ticks < IDLE_AT) return '';
    st.fired = ticks;
    return 'fire';
  }
  return ticks - st.fired < IDLE_CUE ? 'cue' : '';
}
