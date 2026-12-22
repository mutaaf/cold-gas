// The first jump, taught by playing it (0248). Pure: no DOM, no storage, no clock. src/main.js reads the run each live
// frame into a situation, asks `guideStep` which hint is due, and draws its words (`guideWords`) on the cue line.
//
// One hint at a time, only when its input is due, gone the moment it's done: no card, no pause, no sentence over five
// words. The steps follow the flight; each has a "due" and a "done" reading of the situation, and a done step never
// shows again in that run. `from` starts the guide at a later step (a wreck's next attempt picks up where the last one
// missed). It runs on a player's first runs only, on one-thumb touch, keys and a pad (two-thumb touch keeps its cues).
//
// Nothing here flies anything: the Assist flight computer's own help (auto-land, LAND's roll-out, the line hold, the
// carry over the row) is what makes the landing achievable. No sim or scorer change.

// The steps, in flight order. The Show and the Wall: go → keep → tap → roll → land → aim. The Lineup: go → line → roll →
// land (one thumb has no line to call: the computer lifts there, and lands it: 0181).
// 0263: `aim` is the one thumb's only input that moves the score in the air. Assist's auto-land takes LAND before the
// roll-out ends, so on one thumb "Hold to land" is never due; from then on a hold changes one thing, the touchdown slide
// (the pad's HOLD · AIM, src/thumb-words.js), and the guide teaches that while the sight is up and the slide can still act.
export const STEPS = { show: ['go', 'keep', 'tap', 'roll', 'land', 'aim'], lineup: ['go', 'line', 'roll', 'land'] };
export const stepsFor = (course) => (course === 'lineup' ? STEPS.lineup : STEPS.show);

// The words per device. ≤ 5 words each, the device's own controls (src/pointer.js names them the same way).
// 0275: on keys the roll step also says to let go of ↑: held on from "Keep holding ↑" it waits for a fresh press
// (src/input.js carries it), but a newcomer should know the hands are off.
// 0470: on one thumb the Show's and the Wall's roll has no words. A press there only starts LAND sooner (Assist's auto-land
// flies the roll-out either way, src/thumb-words.js), and the pad already says "Hold · Land": "Let it roll" under it gave the
// newcomer two opposite orders in the same frame. The pad is the one voice from the release to the roll-out. The same on the
// Lineup: the computer rolls, the pad says "Lifting", "Rolling", and turns to "Hold · Land" as the roll ends (thumb.rolled),
// before the guide's roll step is done (|rollAccum| > 5.6): a "Let it roll" there would clash too (review).
const WORDS = {
  thumb: { go: 'Hold to go', keep: 'Keep holding', tap: 'Tap to let go', roll: '', land: 'Hold to land', line: '', aim: 'Hold, slide to the dot' },
  key: { go: 'Hold ↑ to go', keep: 'Keep holding ↑', tap: 'Space to let go', roll: 'Let go of ↑', land: 'Hold Shift to land', line: 'Space at the line', aim: '↑↓: lean to the pad' },
  pad: { go: 'Hold RT to go', keep: 'Keep holding RT', tap: 'A to let go', roll: 'Let it roll', land: 'Hold B to land', line: 'A at the line', aim: 'Stick ↕: lean to pad' },
};
// 0496: the lean names its one key, chosen once from which side of the pad the HUD's touchdown marker is on along the run.
// + pitch is nose down: ↑ (src/input.js `out.pitch = -ay`, ArrowUp ay −1) and a stick pushed up (axes[1] < 0) are nose down,
// ↓ and a stick pulled back are nose up. Nose up carries the touchdown back toward the take-off: the fix for a long one.
// "↑↓: lean" left the key to a guess, and the guess the guide had primed ("Hold ↑ to go") flew a long newcomer 21.8 m off.
const LEAN_WORDS = {
  key: { long: '↓: nose up to pad', short: '↑: nose down to pad' },
  pad: { long: 'Stick ↓: nose up', short: 'Stick ↑: nose down' },
};
// The Lineup's roll is the player's on keys and a pad.
const LINEUP_ROLL = { key: '← → to roll', pad: 'Stick to roll' };

// Which way of flying this is: 'thumb' | 'key' | 'pad', or '' where the guide doesn't run (two-thumb touch, a tier the
// one thumb doesn't fly, the reference, a drill).
export function guideMode({ device, scheme }) {
  if (device === 'touch') return scheme === 'thumb' ? 'thumb' : '';
  return device === 'pad' ? 'pad' : device === 'key' ? 'key' : '';
}

// `lean` (0496): the aim's side on keys and a pad, 'long' | 'short' (the guide's `g.lean`, latched once); '' keeps 0493's line.
export function guideWords(step, mode, course, lean = '') {
  if (!step || !WORDS[mode]) return '';
  if (step === 'roll' && course === 'lineup' && LINEUP_ROLL[mode]) return LINEUP_ROLL[mode];
  if (step === 'aim' && lean && LEAN_WORDS[mode]) return LEAN_WORDS[mode][lean] || WORDS[mode].aim;
  return WORDS[mode][step] || '';
}

// 0470: the step whose words are on the cue line (`said`) has just been done, by the player's own input or the flight: its
// line is stale now, and main.js clears it this frame rather than letting it outlive the press by its 600 ms.
export function cueStale(g, said) {
  const i = said ? g.steps.indexOf(said) : -1;
  return i >= 0 && (g.done & (1 << i)) !== 0;
}

/** A guide for one run. `from`: the first step to teach (0 = all). */
export function newGuide(course, from = 0) {
  const steps = stepsFor(course);
  let done = 0;
  for (let i = 0; i < Math.min(from, steps.length); i++) done |= 1 << i;
  return { course, steps, done, shown: '', reached: Math.min(from, steps.length), leanIdle: false, lean: '' };
}

// 0493: a lean counts only as a fresh press: the pitch and roll inputs were at rest at some frame with the car upright in
// the air, and then moved. Tilted (the roll-out, the climb) re-arms nothing. Returns the `leaned` reading.
export function leanPress(g, upright, moving) {
  if (!upright) { g.leanIdle = false; return false; }
  if (!moving) { g.leanIdle = true; return false; }
  return g.leanIdle;
}

// The situation, read from the run each frame (main.js fills one object and reuses it):
//   phase      run.phase ('drive' | 'ramp' | 'air' | 'landed' | 'done')
//   ledge      on the Wall's ledge, where the release is due (one thumb: thumbStage 'ledge'; keys: progress ≥ 0.92)
//   held       the go control is held (the thumb, ↑, RT)
//   released   let go of the Wall (or the tap was taken), or the Lineup's lift-off called
//   nearLine   the Lineup: the car is near the lift line
//   rising     in the air, still going up (vy > 0)
//   tilted     the Show and the Wall: off the Wall and not yet rolled upright (up.y < 0.85, the cue line's own reading)
//   rolled     the Lineup: the roll has started (|rollAccum| > 0.3 rad)
//   rolledOut  the Lineup: the roll is nearly round (|rollAccum| > 5.6 rad)
//   landOn     LAND is flying (held, the thumb's hold, or auto-land)
//   landHeld   the player flew LAND (held it, or the thumb's hold): auto-land alone doesn't teach the landing (0263)
//   computerRolls  the Lineup on one thumb: the computer lifts and rolls
//   aimable    0263: the one thumb (the only way of flying with a sight); keys and a pad have no aim step
//   sight      the pad's AIM sight is up (src/thumb-aim.js: the fly stage, in the air, roof up past thumb.aimUy)
//   aimRoom    the slide can still move the touchdown: above THUMB.aimFloor + THUMB.aimFade (src/onethumb.js)
//   slid       the thumb is down and slid out of the dead zone (thumb.aim)
//   leanable   0493: keys or a pad (no sight), not Advanced: their aim is a lean, nose up or down, that carries the HUD's
//              touchdown marker onto the rings
//   leanRoom   0493: above LEAN_FLOOR (5 m, the NEXT RUN line's own height, src/pointer.js 'mark')
//   offRing    0493: the projected touchdown (landing.prediction, the HUD's marker) is off the 7 m ring
//   leanLong   0496: which side of the pad that touchdown is along the run: true past it (long), false short of it, null
//              unknown or mostly to the side. Read when the lean's step shows and latched in `g.lean` while it's up (src/main.js)
//   leaned     0493: a fresh pitch input in the air, the car upright (leanPress: one that began after the hands were off
//              while upright, so a ↑ still held from the climb on Pro or a stick resting off-centre never does it)
// 0263: where the aim step is taught: where a slide onto the dot pays. On the Show the slide is a place both ways (0164,
// 0165) and a guided thumb that follows the dot lands 0.7–1.7 m from the mark against 5.6–5.9 m hands off. On the Wall
// the slide up or down is a raw pitch over the computer's own approach (0190), and the same thumb landed no nearer
// (6.5–12.6 m against 6.5–10.5 m): no hint there until that law is a place too. Keys and a pad have no sight.
// 0493: keys and a pad get their own aim on the Show: a lean toward the pad, after the roll-out, above 5 m, while the HUD's
// touchdown marker is off the 7 m ring. A keys newcomer who obeyed every other line landed 15 m off; leaning toward the
// marker is the input that moves it (human-show: 7.1 m median against 15.4 m). Auto-land holds `landOn` all the way down,
// so unlike `land` this step never waits on it. The Wall and the Lineup stay without one.
// Pitch only (review): over the row a held roll key wrecks the newcomer (← or → held 0.6–1.5 s from the hint: rolled into
// the row or a tank), while ↑ or ↓ held from the hint to the ground lands clean either way (nose up 74.7, 3.1 m over the
// roofs; nose down 67.0, long), and taps of ↓ land 6.5–7 m off for 81–84. The Show's miss is along the run, so the nose is the
// lever; the hint shows from the roll-out, over the row, where it still has the height to act.
const AIM_COURSES = { show: true };
export const LEAN_FLOOR = 5;   // m above the ground (the car's CoM less its ride height, as the thumb's aimRoom reads it)
export const LEAN_RING = 7;    // m: the pad's outer ring (courses.js SHOW.pad.rings)
const DUE = {
  go: (s) => s.phase === 'drive' && !s.held && !s.released,
  keep: (s) => (s.phase === 'drive' || s.phase === 'ramp') && s.held && !s.ledge && !s.released,
  tap: (s) => s.ledge && !s.released,
  line: (s) => !s.computerRolls && s.phase === 'drive' && s.nearLine && !s.released,
  roll: (s, course) => s.phase === 'air' && (course === 'lineup' ? !s.rolled || s.computerRolls : s.tilted) && !s.landOn,
  land: (s, course) => s.phase === 'air' && !s.rising && !s.landOn && (course === 'lineup' ? s.rolledOut || s.computerRolls : !s.tilted),
  aim: (s, course) => AIM_COURSES[course] && s.phase === 'air'
    && (s.aimable ? s.sight && s.aimRoom && !s.slid : !!s.leanable && !s.tilted && s.leanRoom && s.offRing && !s.leaned),
};
const DONE = {
  go: (s) => s.held || s.released || s.phase !== 'drive',
  keep: (s) => s.ledge || s.released || s.phase === 'air',
  tap: (s) => s.released || s.phase === 'air',
  line: (s) => s.released || s.phase === 'air' || !!s.computerRolls,
  roll: (s, course) => s.landOn || (course === 'lineup' ? s.rolledOut || (!s.computerRolls && s.rolled) : s.phase === 'air' && !s.tilted),
  land: (s) => !!s.landHeld,
  aim: (s, course) => !AIM_COURSES[course] || (s.aimable ? s.sight && !!s.slid : !s.leanable || !!s.leaned),
};

/**
 * One frame of the guide: marks what's done and returns the step to show ('' for none). Allocation-free.
 * The Wall-only steps (keep, tap) don't apply on the Lineup and the Lineup's line doesn't on the Wall: stepsFor().
 */
export function guideStep(g, s) {
  const course = g.course;
  let show = '';
  for (let i = 0; i < g.steps.length; i++) {
    const bit = 1 << i, id = g.steps[i];
    if (g.done & bit) continue;
    if (DONE[id](s, course)) { g.done |= bit; if (i + 1 > g.reached) g.reached = i + 1; continue; }
    if (!show && DUE[id](s, course)) show = id;
  }
  // 0496: the lean's key is picked once, the first frame its step shows, and kept while it's up (a sign that flips near the
  // pad's line never swaps the key under a press; read afresh if the step goes and comes back). Keys and a pad only: the thumb's aim is the slide (aimable).
  // A step that goes (inside the ring, tilted) and comes back reads its side again: the touchdown may have crossed the pad (review).
  if (show !== 'aim') g.lean = '';
  else if (!g.lean && !s.aimable && s.leanLong != null) g.lean = s.leanLong ? 'long' : 'short';
  g.shown = show;
  return show;
}

// Where the next attempt picks up after a wreck: the first step this run didn't get done; with every step done (it came
// down hard all the same), the landing.
export function resumeFrom(g) {
  // 0263: the aim is never where an attempt resumes: a wreck in the air goes back to the landing (its line, its step).
  for (let i = 0; i < g.steps.length; i++) if (!(g.done & (1 << i))) return g.steps[i] === 'aim' ? g.steps.indexOf('land') : i;
  return g.steps.indexOf('land');
}

// The one line on a first jump's wreck (≤ 5 words): what to do sooner, from the step it missed.
export function wreckLine(g) {
  const step = g.steps[resumeFrom(g)];
  return { go: 'Hold to go', keep: 'Hold all the way up', tap: 'Tap on the ledge', line: 'Lift at the line', roll: 'Let it roll', land: 'Hold sooner to land', aim: 'Hold sooner to land' }[step] || 'Hold sooner to land';
}
