// Error signatures: the same fault gets the same id on every device, so a thousand players hitting
// one bug is one row with n = 1000, not a thousand rows. Pure (no DOM), shared by the client, the
// Worker's validation and the unit tests.
//
//   sig = hash(message | top frame with line:col | build)   one fault in one build
//   key = hash(message | top frame without line:col)         the same fault across builds
//
// The message is normalised first (numbers, hex ids, quoted values, URLs and anything that looks
// like a key are replaced), and the frame keeps only the function and the file's own name (the
// bundler's content hash and any query string are dropped). Nothing personal survives: no host, no
// path, no user data.

// FNV-1a over UTF-16 code units, twice with different offsets → 12 hex digits (48 bits).
function fnv(s, h) {
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
export function hash12(s) {
  const a = fnv(s, 0x811c9dc5), b = fnv(s, 0x050c5d1f);
  return (a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0')).slice(0, 12);
}

// Anything that could be a secret: provider key shapes and long opaque tokens.
const SECRET_RE = /\b(?:sk|pk|xai|gsk|AIza|key|ant)[-_A-Za-z0-9]{12,}|\b[A-Za-z0-9+/=_-]{32,}\b/g;
export const redact = (s) => String(s).replace(SECRET_RE, '[redacted]');

// One line, ≤ 160 chars, variable parts folded so that occurrences group.
export function normMessage(msg) {
  return redact(String(msg ?? '').split('\n')[0])
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s'")]+/gi, '<url>')
    .replace(/(["'`])(?:(?!\1).){41,}\1/g, '$1…$1')          // long quoted values (short ones name the property)
    .replace(/\b0x[0-9a-f]+\b/gi, '<hex>')
    .replace(/\b[0-9a-f]{8,}\b/gi, '<hex>')
    .replace(/-?\b\d+(?:\.\d+)?(?:e[-+]?\d+)?\b/gi, 'N')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

// A file's own name: no scheme, host, path, query or bundler hash (`index-B4x_9kQa.js` → `index.js`).
export function normFile(f) {
  let s = String(f || '').replace(/[?#].*$/, '');
  s = s.slice(s.lastIndexOf('/') + 1) || s;
  s = s.replace(/-[A-Za-z0-9_]{8}(\.(?:m?js|wasm))$/, '$1');
  return s.replace(/[^\w.-]/g, '').slice(0, 48) || '?';
}

// Chrome/V8:   "    at fn (https://x/coldgas/assets/index-AB12cd34.js:12:345)" / "    at https://x/a.js:1:2"
// Firefox/Safari: "fn@https://x/coldgas/assets/index-AB12cd34.js:12:345"
// WASM:        "    at wasm://wasm/0012abcd:wasm-function[421]:0x1f2e"
const V8 = /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?\s*$/;
const GECKO = /^\s*(.*?)@(.+?):(\d+):(\d+)\s*$/;
const WASM = /wasm-function\[(\d+)\]/;
export function parseFrames(stack, max = 6) {
  const out = [];
  if (!stack) return out;
  for (const line of String(stack).split('\n')) {
    if (out.length >= max) break;
    const w = WASM.exec(line);
    if (w) { out.push({ fn: `wasm-function[${w[1]}]`, file: 'rapier.wasm', line: 0, col: 0 }); continue; }
    const m = V8.exec(line) || GECKO.exec(line);
    if (!m) continue;
    const fn = (m[1] || '').replace(/^async /, '').replace(/^Object\./, '').replace(/[^\w$.<>[\]-]/g, '').slice(0, 40) || '<anon>';
    out.push({ fn, file: normFile(m[2]), line: +m[3] || 0, col: +m[4] || 0 });
  }
  return out;
}
const fmt = (f, lc) => (f ? `${f.fn}@${f.file}${lc ? `:${f.line}:${f.col}` : ''}` : '');

// → { sig, key, msg, fr, st } for an error-like value. `build` is the client's build id.
export function signature(err, build = 'dev', kind = 'error') {
  const raw = err && typeof err === 'object' ? (err.message ?? String(err)) : String(err);
  const name = err && typeof err === 'object' && err.name && err.name !== 'Error' ? `${err.name}: ` : '';
  const msg = normMessage(name + raw) || kind;
  const frames = parseFrames(err && err.stack);
  const top = frames[0];
  const fr = fmt(top, true).slice(0, 120);
  return {
    sig: hash12(`${msg}|${fr}|${build}`),
    key: hash12(`${msg}|${fmt(top, false)}`),
    msg,
    fr,
    st: frames.map((f) => fmt(f, true)).join(' < ').slice(0, 400),
  };
}

// Which subsystem a stack belongs to, from its files (the lazy chunks keep their names).
const MODULES = [
  [/rapier|wasm-function|engine(-web)?\.js|\.wasm/, 'physics'],
  [/rocket/, 'rocket'],
  [/theatre|aurora|stream\.js/, 'judge'],
  [/terrain\.worker|endless-world|tilegen|roadchunk/, 'world'],
  [/audio/, 'audio'],
  [/nerds/, 'nerds'],
  [/SMAAPass|film|EffectComposer|three\.module|WebGLRenderer/, 'render'],
];
export function moduleOf(stack) {
  const s = String(stack || '').split('\n').slice(0, 4).join('\n');
  for (const [re, m] of MODULES) if (re.test(s)) return m;
  return 'app';
}

export const MODULE_IDS = ['app', 'render', 'webgl', 'shader', 'physics', 'audio', 'judge', 'world', 'rocket', 'net', 'lazy', 'nerds', 'drive', 'frame', 'page'];
// What players do, as counts (obs.play; src/worker/obs.js stores them as `play:<name>` per day). The
// funnel: a visit (new, or back on a later UTC day) → a run → landed or wrecked → posted / shared.
// howto-skip: Skip on the how-to card before a Jump. run-quit: a Jump run left before its card (Pause → Home or
// Restart, a drill or Free Drive opened mid-run, the page closed with it live); once per run (0130).
// 0138: a Jump run's decided card also counts how it was flown (ctl-*: the one-thumb pad, the classic touch stick
// and buttons, a keyboard or a gamepad; fly-*: the flight tier) and, for a wreck, what wrecked it (wreck-*: the
// coach's first finding, folded by wreckCause). Counts only, once per run.
// 0136: the Daily, tapped → finished → met: daily-start (a tap on Play today's or Play again), then daily-done or daily-miss
// on every finished run on the Daily's course, however it was started (a plain Jump or a Retry there counts toward the
// Daily too, as the streak does), so read done / (done + miss) as the met rate, and start as the taps. daily-run, the old name for a miss counted beside it for one release, is retired (0499: its room on the beacon went to quit-idle|moving).
// 0294: a wreck on the Daily's course is neither: it counts daily-wreck (and draws no Daily line), so done and miss are landed runs only.
// 0143: the visits that never reach a run. jump-tap: the title's Jump tapped, once per page load, before any run.
// title-left: the page went (pagehide or hidden) on the title, never past it this load (at most once), beside its one
// reason (LEAVE_EVENTS: the how-to card open, a start still waiting, the title not drawn yet, or nothing); title-back: that
// load came back and played after all (leaves = title-left − title-back). src/obs/title-leave.js.
export const LEAVE_EVENTS = ['left-howto', 'left-starting', 'left-booting', 'left-title'];
// 0445: beside each title-left, how long the title had been up on the page's visible clock: dwell-fast (< 3 s: a bounce,
// a slow load or a wrong click; a leave before the title was drawn is 0 s), dwell-mid (3 to 10 s), dwell-long (> 10 s:
// read and chose not to play). A load that came back and played takes it back with <bucket>-back, as title-back does.
// Counts only: the bucket's name, never the time.
export const DWELL_EVENTS = ['dwell-fast', 'dwell-mid', 'dwell-long'];
const DWELL_BACK_EVENTS = DWELL_EVENTS.map((k) => `${k}-back`);
export const dwellOf = (ms) => (ms < 3000 ? 'dwell-fast' : ms <= 10000 ? 'dwell-mid' : 'dwell-long');
export const CTL_EVENTS = ['ctl-thumb', 'ctl-classic', 'ctl-keys', 'ctl-pad'];
export const FLY_EVENTS = ['fly-assist', 'fly-pro', 'fly-advanced'];
// 0276: a brake wreck counts the coach's own id (wreck-no-brake|late-brake|late-land: each has its own fix). The old fold,
// wreck-brake, counted beside them for one release, is retired (0499; read it as the three summed). A decided card on one of the three courses
// also counts on-<course> and landed-<course> or wrecked-<course> (COURSE_EVENTS): numbers only, nothing about the player.
export const WRECK_EVENTS = ['wreck-short', 'wreck-ran-out', 'wreck-roll', 'wreck-flipped', 'wreck-fell-off', 'wreck-climb', 'wreck-release', 'wreck-other',
  'wreck-no-brake', 'wreck-late-brake', 'wreck-late-land', 'wreck-lift'];
const RUN_COURSES = ['show', 'wall', 'lineup'];
// 0295: a run left before its card also says where: on the run-up (`drive`: the countdown too, and a Lineup hop under
// 0.15 s that settles back), on the curl (`ramp`: the Wall's and the Show's), or after the release (`air`, and the
// touchdown's roll-out before the card is decided). From the run's own phase, never a clock; numbers only.
export const QUIT_EVENTS = ['quit-runup', 'quit-climb', 'quit-air'];
export const quitPhase = (run) => run?.phase === 'ramp' ? 'quit-climb' : ['air', 'landed', 'done'].includes(run?.phase) ? 'quit-air' : 'quit-runup';
// 0499: a run-up quit also says why it might have been: quit-moving (the car had reached 10 mph, however: GO, the rear jets
// on Shift / LAND, a LIFT burn; a player who drove and then left), else quit-idle (no accelerate input was ever applied: the
// pad never held, no GO key, no rear jets, the countdown). Between the two (pressed, but under 10 mph) counts neither. From the run's own input log and telemetry, never a clock; counts only.
// Short names on purpose (the beacon's budget, see RETURN_EVENTS); they're only ever counted beside quit-runup.
export const RUNUP_EVENTS = ['quit-idle', 'quit-moving'];
export const RUNUP_MOVING = 4.4704;   // 10 mph in m/s
export function runupOf(run) {
  if (!run || quitPhase(run) !== 'quit-runup') return null;
  if ((run.t?.maxSpeed ?? 0) >= RUNUP_MOVING) return 'quit-moving';
  const log = run.inputLog || [];
  let pressed = false;
  // [tick, throttle×100, brake, steer, pitch, roll, yaw, lift, thrust×100, …] (src/sim/run.js KEYS): GO or the rear jets.
  for (let i = 0; i < log.length && !pressed; i++) pressed = log[i][1] > 0 || log[i][8] > 0;
  return pressed ? null : 'quit-idle';
}
// 0384: done and miss also name the Daily (daily-done-<id> / daily-miss-<id>) so the miss rate reads per goal. The ids are
// src/daily.js's OBJECTIVES ids, listed here because this file is the Worker's allow-list and the boot chunk's, and
// daily.js would bring the judge and the coach's words into both; tests/unit/comeback.test.js fails if they drift.
export const DAILY_IDS = ['mark-show', 'hang-show', 'hang-wall', 'pro-wall', 'skim-show', 'roll-lineup', 'stick-wall', 'ninety-show', 'mark-lineup', 'skim-mark-show',
  // 0477: a device's first Daily, the gentle one (src/daily.js STARTER), not one of the day's OBJECTIVES.
  'starter'];
export const DAILY_EVENTS = ['done', 'miss'].flatMap((k) => DAILY_IDS.map((id) => `daily-${k}-${id}`));
export const COURSE_EVENTS = ['on', 'landed', 'wrecked'].flatMap((k) => RUN_COURSES.map((c) => `${k}-${c}`));
// 0303: what a landed player pressed on the results card, beside `retry` and `share` (counted already): Next jump or Home.
// Only from a landed Jump's card (src/main.js cardLanded), never a wreck's card, the pause sheet or the HUD's quick Home.
export const CARD_EVENTS = ['card-next', 'card-home'];
// 0171: the results' one quiet "Add to Home Screen" line (src/install-hint.js): drawn, and its Install tapped.
export const INSTALL_EVENTS = ['install-hint-shown', 'install-tap'];
// 0365: what a `visit-return` followed (src/obs/last-end.js: the last decided run landed or wrecked, or a Post). Short names
// on purpose: every name at its cap must stay under a quarter of the Worker's 8 kB body (tests/unit/obs-run-end.test.js),
// these three left 5 characters of it, and 0499's two (with daily-run and wreck-brake retired) leave 2.
export const RETURN_EVENTS = ['return-landed', 'return-wreck', 'return-post'];
export const PLAY_EVENTS = ['visit-new', 'visit-return', 'howto', 'howto-skip', 'run', 'run-quit', 'run-landed', 'run-wrecked', 'retry',
  'post', 'post-fail', 'share', 'board-open', 'challenge-open', 'challenge-run', 'daily-start', 'daily-miss', 'daily-done', 'daily-wreck', 'drive', 'sandbox',
  'jump-tap', 'title-left', 'title-back', 'words-replaced', ...LEAVE_EVENTS, ...DWELL_EVENTS, ...DWELL_BACK_EVENTS, ...CTL_EVENTS, ...FLY_EVENTS, ...WRECK_EVENTS, ...COURSE_EVENTS, ...QUIT_EVENTS, ...RUNUP_EVENTS, ...DAILY_EVENTS, ...CARD_EVENTS, ...INSTALL_EVENTS, ...RETURN_EVENTS];
// The coach's finding ids (src/sim/coach.js) → the wreck's cause. Into the row; a hard touchdown (never braked,
// braked or landed late); braked but ran out at the bottom; the roll-out or the attitude; on its roof; off the
// curl's side; the release; the Lineup's lift that never got over the roofs. Anything else (the mark, the gas, clean, no coach) is `other`.
const WRECK_OF = {
  short: 'short', 'no-brake': 'no-brake', 'late-brake': 'late-brake', 'late-land': 'late-land', 'ran-out': 'ran-out',
  'late-roll': 'roll', 'no-roll': 'roll', 'over-roll': 'roll', tilt: 'roll', flipped: 'flipped', 'fell-off': 'fell-off',
  'no-release': 'release', 'early-release': 'release', 'stopped-climb': 'climb',
  // 0367: the Lineup's own two. Its row hit is the Show's (into the row); never over the roofs is its own.
  row: 'short', 'no-lift': 'lift',
  // 0362: Pro's LIFT held from the line past the kickflip's height is the lift's too.
  'held-lift': 'lift',
  // 0455: LIFT held from Go off the Show or the Wall's pad.
  'pad-lift': 'lift',
};
export const wreckCause = (items) => `wreck-${WRECK_OF[items?.[0]?.id] || 'other'}`;
// Every name a wreck counts: its one cause (a brake finding is its own id since 0276; the wreck-brake fold is retired, 0499).
export const wreckCauses = (items) => [wreckCause(items)];
// A decided card's course counts (0276): [] for a course outside the three (a guard; every Jump is on one of them).
export const courseOf = (course, wrecked) =>
  (RUN_COURSES.includes(course) ? [`on-${course}`, `${wrecked ? 'wrecked' : 'landed'}-${course}`] : []);
// How a run was flown: the device in use (src/input.js lastDevice) and, on touch, the scheme on screen.
export function ctlOf(device, scheme) {
  if (device === 'touch') return scheme === 'thumb' ? 'ctl-thumb' : 'ctl-classic';
  return device === 'pad' ? 'ctl-pad' : 'ctl-keys';
}
export const flyOf = (tier) => (FLY_EVENTS.includes(`fly-${tier}`) ? `fly-${tier}` : 'fly-assist');
export const KIND_IDS = ['error', 'rejection', 'trap', 'ctxlost', 'shader', 'fetch', 'lazy', 'audio', 'worker', 'frame', 'unclean'];
