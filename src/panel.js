// Board client and the judges' local lines. The AI call itself lives in src/ai/ (streamed and
// shown in the theatre). Offline, or when a provider fails, the panel speaks from local lines
// picked from the same facts, so the game never waits on the network.
import { postRetry, fetchWithDeadline } from './net.js';
import { ON_PORTAL } from './portal/flag.js';
import { postLocal, readRows, boardRows, rankOf } from './portal/board.js';
import { stuntName, landedCard, courseOf, EVENT_NAME, ON_MARK } from './stunt-name.js';
import { HANG_AT } from './sim/run.js';

// A portal build has no server (src/portal/offline.js): the board is this device's (src/portal/board.js), scored from
// the run's own card. Off the portals none of this runs.
const portalLs = () => { try { return globalThis.localStorage; } catch { return null; } };

// `?.`: Node (scripts/vectors-lib.mjs, the native port's goldens) imports the local lines with no Vite env.
const API = `${import.meta.env?.BASE_URL ?? '/coldgas/'}api`;
// The server scores the run from its telemetry (no replay: a few ms), but a 503 is retried twice: give it
// room, never leave "Posting…" up forever.
const POST_MS = 15_000, BOARD_MS = 8000;
export const COURSE_IDS = ['show', 'wall', 'lineup'];

// A board entry: the input log, the run's telemetry `t` (the same object the judges get) and the course.
// Never a score: the Worker scores `t` with scoreRun after its plausibility checks (src/worker/index.js).
export async function postScore({ log, t, initials, course, card = null }) {
  if (ON_PORTAL) return portalLs() ? postLocal(portalLs(), { card, initials, course }) : { ok: false, status: 0 };
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), POST_MS);
  try {
    const res = await postRetry(`${API}/scores`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: ctl.signal,
      body: JSON.stringify({ log, t, initials, course }),
    });
    return { ok: res.ok, status: res.status, ...(await res.json().catch(() => ({}))) };
  } catch { return { ok: false, status: 0, timeout: ctl.signal.aborted }; } finally { clearTimeout(timer); }
}

// The rank this run would get on today's board for its course, asked before posting (0141): the Worker runs
// every check of a real post with `dry: true` and stores nothing (src/worker/index.js). One try, a short
// deadline, no retry: a slow or failed answer is null, and the button stays plain "Post".
export const DRY_MS = 6000;
// The deadline is our own cancel (an AbortError), not fetchWithDeadline's TimeoutError: a slow optional label
// is not a board failure, and obs records only real post failures against /api/scores.
export async function dryRank({ log, t, course, card = null }, { signal = null, ms = DRY_MS } = {}) {
  if (ON_PORTAL) return card && portalLs() ? rankOf(readRows(portalLs()), card, { course }) : null;
  const ctl = new AbortController();
  const stop = () => ctl.abort();
  const timer = setTimeout(stop, ms);
  if (signal) { if (signal.aborted) stop(); else signal.addEventListener('abort', stop, { once: true }); }
  try {
    const res = await fetchWithDeadline(`${API}/scores`, {
      ms: ms + 1000, signal: ctl.signal, method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ log, t, course, dry: true }),
    });
    if (!res.ok) return null;
    const body = await res.json().catch(() => null);
    const rank = body?.dry === true ? body.rank : null;
    return Number.isInteger(rank) && rank >= 1 ? rank : null;
  } catch { return null; } finally { clearTimeout(timer); signal?.removeEventListener('abort', stop); }
}
// The button's words for that rank: "would be #1 today", or nothing when there's no answer.
export const rankLabel = (rank) => (Number.isInteger(rank) && rank >= 1 ? `would be #${rank} today` : '');

// What the player reads after a post (`res` from postScore).
export function postMessage(res) {
  if (res.ok && res.local) return `Saved on this device · #${res.rank} today`;
  if (res.ok) return `Posted · #${res.rank} today`;
  if (res.status === 429) return 'Slow down a little.';
  if (res.timeout || res.status === 0) return 'The board didn’t answer. Try again.';
  switch (res.error) {
    case 'update': return 'This page is out of date: reload to post.';
    case 'no jump': return 'Only a landed jump goes on the board.';
    case 'implausible': case 'bad run': return 'The board couldn’t check this run.';
    case 'initials': return 'Three letters.';
    default: return 'The board is offline.';
  }
}

// A row as the board draws it, or null if it can't be drawn. The board renders what it can: one
// malformed row from the server never blanks (or throws in) the whole list.
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
const TIER_LABEL = { assist: 'Assist', pro: 'Pro', advanced: 'Advanced' };
export function boardRow(r) {
  if (!r || typeof r !== 'object') return null;
  const total = num(r.total);
  if (total === null) return null;
  const f = r.facts && typeof r.facts === 'object' ? r.facts : {};
  const row = {
    initials: String(r.initials ?? '???').replace(/[^A-Z]/gi, '').slice(0, 3).toUpperCase() || '???',
    verdict: String(r.verdict ?? '').slice(0, 40) || 'Judged',
    facts: { rollDeg: num(f.rollDeg) ?? 0, sink: num(f.sink) ?? 0 },
    total,
  };
  if (TIER_LABEL[r.tier]) row.tier = TIER_LABEL[r.tier];
  if (COURSE_IDS.includes(r.course)) row.course = r.course;
  return row;
}

// The board's rows (null: offline), for one course (every course without one). `signal` cancels it (a
// newer request has taken over).
export async function fetchBoard(board = 'today', { signal, course = null } = {}) {
  if (ON_PORTAL) return portalLs() ? boardRows(readRows(portalLs()), { kind: board, course: COURSE_IDS.includes(course) ? course : null }).map(boardRow).filter(Boolean) : null;
  try {
    const q = `board=${board === 'all' ? 'all' : 'today'}${COURSE_IDS.includes(course) ? `&course=${course}` : ''}`;
    const res = await fetchWithDeadline(`${API}/scores?${q}`, { ms: BOARD_MS, signal });
    if (!res.ok) return null;
    const rows = (await res.json())?.rows;
    return Array.isArray(rows) ? rows.map(boardRow).filter(Boolean) : null;
  } catch { return null; }
}

// --- Local lines -------------------------------------------------------------------------
// The receipt for local lines (0083, invariant 5½): "AI unavailable", why, and "local lines".
export const LOCAL_WHY = {
  stale: 'A new version is live: the AI judges come back from the title',
  chunk: 'The judges’ chunk didn’t load',
  breaker: 'The judges are resting',
};
// A portal build (src/portal/): no server, so never an AI call. Not in LOCAL_WHY, which the native port's vectors carry.
export const PORTAL_WHY = 'The AI panel is not in this version';
export function localMeta(reason) {
  return { ok: false, local: reason, error: LOCAL_WHY[reason] || (reason === 'portal' ? PORTAL_WHY : LOCAL_WHY.chunk), model: '', where: '' };
}

const pick = (arr, seed) => arr[Math.abs(Math.round(seed * 997)) % arr.length];
// 0379: a landed card's own headline is what was flown (stunt-name.js: the event and the trick), never the verdict the
// sheet already prints under it ("STUCK IT" over "Stuck it"). Of the finish, only "on the mark": the share card's
// "stuck it" is the verdict again. A verdict that names a miss ("Rolled over") stays.
// 0442: every other local headline is the event and what happened, in the stunt name's form ("The Show · hung at the
// ledge"), never the verdict the sheet prints under it ("STALLED ON THE WALL" over "Stalled on the wall"). Each says
// more than the verdict, with the event's name dropped too (check-words.js echoesVerdict reads it that way).
const at = (card, what) => `${EVENT_NAME[courseOf(card)] || 'The range'} · ${what}`;
// A verdict that names a miss on a card no branch below caught (a Lineup that came down but didn't settle upright).
const MISSED = {
  'Rolled over': 'off its wheels at the end', Crash: 'down too hard', Contact: 'into the row', Wrecked: 'written off',
  'Fell off the wall': 'off the side of the deck', 'Stalled on the wall': 'stopped on the curl', 'No climb': 'never reached the curl',
  'Came down on the deck': 'let go too low', 'Short of the row': 'didn’t carry the row', 'No jump': 'never left the ground',
  Splash: 'into the tank',
};
const ownHeadline = (card) => {
  if (!landedCard(card)) return MISSED[card.verdict] ? at(card, MISSED[card.verdict]) : stuntName(card);
  const miss = card.facts?.padMiss;
  return stuntName(card, { short: true }) + (Number.isFinite(miss) && miss <= ON_MARK ? ' · on the mark' : '');
};

export function localWords(card) {
  const f0 = card.facts;
  // A set's splash tank (0340): the run ended in the water, whatever else happened on the way.
  if (f0.splash) {
    return { headline: at(card, 'into the tank'), engineer: `Into the tank at ${f0.splashKmh} km/h. Water in the fans, the ducts and the battery bay: that car dries out for a week.`, coordinator: f0.jumped ? `${f0.padMiss} m past the mark and into the water. The crowd loved it. I did not.` : 'You drove it into the tank. Nobody asked for that one.', designer: 'A beautiful arc, into the wrong element.', source: 'local' };
  }
  if (f0.damagePct >= 60) {
    return { headline: at(card, f0.jumped ? 'written off on landing' : courseOf(card) === 'lineup' ? 'written off on the run-up' : courseOf(card) === 'show' ? 'written off on the curl' : 'written off on the wall'), engineer: `The damage sensor reads ${f0.damagePct}%. That car does not drive home: it goes back on a flatbed.`, coordinator: 'Big, brave, and expensive. Land the next one in one piece.', designer: 'The shape was the point. You bent it.', source: 'local' };
  }
  if (card.facts.course === 'wall') return wallWords(card);
  if (card.facts.course === 'show') return showWords(card);
  const f = card.facts, s = f.sink + f.tiltDeg + f.padMiss;
  // 0369: a car that left the ground and ended on the row before its wheels came down (verdict Contact, not No jump) hit
  // the row; it is never told it never left the ground. Some of these rose over the roofs first: no word on the height.
  if (!f.jumped && f.contact && card.verdict !== 'No jump') {
    return { headline: at(card, 'into the row'), engineer: `Hull contact with the parked row${f.launchKmh > 0 ? ` after a take-off at ${f.launchKmh} km/h` : ''}, before the wheels came down. That ends the evaluation.`, coordinator: 'The row is there to be cleared, not hit. Go again.', designer: 'The row was the frame. You hit the frame.', source: 'local' };
  }
  if (!f.jumped) {
    return { headline: at(card, 'never left the ground'), engineer: 'The car never left the ground long enough to measure. Nothing to grade.', coordinator: 'The ramp is right there. Hit it with intent and give me something.', designer: 'Restraint is a virtue. This was too much of it.', source: 'local' };
  }
  if (f.contact) {
    return { headline: at(card, 'clipped the row'), engineer: `Hull contact with a parked vehicle at ${f.apex} m apex. That ends the evaluation.`, coordinator: 'You had the nerve. You needed another metre of altitude.', designer: 'The line was there. The clearance was not.', source: 'local' };
  }
  if (f.flipped || f.crashed) {
    return { headline: at(card, 'over the bar, off its wheels'), engineer: `Touchdown at ${f.sink} m/s with ${f.tiltDeg}° of tilt. The suspension never had a chance.`, coordinator: 'Big air, big rotation, and then gravity collected its fee.', designer: 'Everything before the ground was beautiful.', source: 'local' };
  }
  const engineer = f.sink < 1.5 && f.wheelSpreadMs < 40
    ? pick([`Four wheels inside ${f.wheelSpreadMs} ms at ${f.sink} m/s. That is a production-grade landing.`, `Sink rate ${f.sink} m/s, tilt ${f.tiltDeg}°. I would sign that off.`], s)
    : pick([`Touchdown at ${f.sink} m/s with ${f.wheelSpreadMs} ms between first and last wheel. Tighten the retro burn.`, `${f.tiltDeg}° of tilt at contact. Level earlier and let the computer settle it.`], s);
  const coordinator = f.rotations >= 2
    ? `A ${f.rollDeg}° double over a semi. I have waited my whole career for that.`
    : f.rotations === 1
      ? pick([`${f.apex} metres and a full ${f.rollDeg}° roll. That is the shot.`, `Clean roll, ${f.clearance} m over the roofs. The crowd felt that one.`], s)
      : 'You flew it, but you did not roll it. Give me the rotation.';
  const designer = f.airPct > 40
    ? pick([`${f.airPct}% of the air still in the tanks. Nothing wasted, nothing missing.`, `Quiet, exact, ${f.airPct}% in reserve. That is how it should feel.`], s)
    : pick([`Effective, but ${f.airPct}% left in the tanks tells me it was loud in places.`, `The shape was right. The burn was heavy.`], s);
  return muddy({ headline: ownHeadline(card), engineer, coordinator, designer, source: 'local' }, f);
}
// A set's mud (0340): a roll-out that ploughed through it gets the Designer's word on it (the time is the run's own).
export const MUD_SAID = 0.5;
function muddy(words, f) {
  if (!(f.mudS >= MUD_SAID) || f.crashed) return words;
  return { ...words, designer: `Then ${f.mudS} s ploughing through the mud. Somebody fetch a hose.` };
}

function wallWords(card) {
  const f = card.facts, s = f.height + f.sink + f.padMiss;
  if (f.fellOff) return { headline: at(card, 'off the side of the deck'), engineer: 'Lateral drift exceeded the deck width at height. Keep it on the centreline before you add speed.', coordinator: 'The wall doesn’t forgive a wandering line. Straighten up and go again.', designer: 'Symmetry first. Everything else follows.', source: 'local' };
  // 0442: a climb that got to the ledge (HANG_AT, where the one-thumb pad says "on the ledge") and never let go is a hang
  // with no release, not a hesitation: the player held GO all the way, as told. Below the ledge the climb words are true.
  if (!f.jumped && f.progressPct >= Math.round(HANG_AT * 100)) return { headline: at(card, 'hung at the ledge'), engineer: `${f.progressPct}% of the curl, ${f.height} m up${f.invertedS > 0 ? ` and ${f.invertedS} s upside down` : ''}. The climb was done; the release never came.`, coordinator: 'Let go at the ledge. Holding on is where the run ends.', designer: 'The hang is the setup. Nobody remembers a setup.', source: 'local' };
  if (!f.jumped) return { headline: at(card, f.progressPct >= 5 ? `stopped at ${f.progressPct}% of the curl` : 'never reached the curl'), engineer: `${f.progressPct}% of the curl at ${f.entryKmh} km/h entry. The fan holds you; the motors have to lift you.`, coordinator: 'Commit to the climb. Hold GO all the way to the ledge.', designer: 'Hesitation reads from the grandstand.', source: 'local' };
  if (f.landedOnRamp) return { headline: at(card, 'let go too low'), engineer: 'You released too low; the car fell back onto the curl. Release at the ledge.', coordinator: 'So close. Ride it higher before you let go.', designer: 'The landing belongs on the pad, not the ramp.', source: 'local' };
  if (f.flipped || f.crashed) return { headline: at(card, 'down, not done'), engineer: `Touchdown at ${f.sink} m/s with ${f.tiltDeg}° of tilt. Finish the roll before you land.`, coordinator: `${f.height} m up and ${f.invertedS} s inverted. The hard part was right.`, designer: 'Everything before the ground was beautiful.', source: 'local' };
  const engineer = f.sink < 1.5 && f.wheelSpreadMs < 60
    ? pick([`${f.sink} m/s at contact after a ${f.launchHeight} m drop. That is a controlled descent.`, `Four wheels inside ${f.wheelSpreadMs} ms, ${f.maxG} g peak on the curl. Clean.`], s)
    : pick([`Touchdown at ${f.sink} m/s, ${f.tiltDeg}° of tilt. Hold LAND longer and let it level.`, `${f.wheelSpreadMs} ms between first and last wheel. Level before contact.`], s);
  const coordinator = f.invertedS > 0.8
    ? `${f.invertedS} seconds upside down at ${f.height} metres. That is the shot.`
    : pick([`Up the curl, over the ledge, ${Math.max(f.rollDeg, f.pitchDeg)}° to upright. The crowd felt that.`, `Hang it longer under the ledge next time. Make them wait.`], s);
  const designer = f.airPct > 30
    ? `${f.airPct}% of the nitrogen left. Restraint, not panic.`
    : `${f.airPct}% gas left. Effective, but the burn was heavy.`;
  return { headline: ownHeadline(card), engineer, coordinator, designer, source: 'local' };
}

// The Show: the Wall's lines, plus the carry over the row.
function showWords(card) {
  const f = card.facts, words = wallWords(card);
  if (!f.jumped || f.fellOff || f.landedOnRamp) return words;
  if (f.contact) return { ...words, headline: at(card, 'onto the roofs'), engineer: `Released at ${f.launchHeight} m, but the car came down on a parked vehicle. Boost harder off the ledge.`, coordinator: `${f.invertedS} s inverted, then into the roofs. The carry is the stunt.`, designer: 'The row was the frame. You hit the frame.' };
  if (!f.crossedRow) return { ...words, headline: at(card, 'didn’t carry the row'), coordinator: 'Let go, then light the rear jets: you have to carry out over all five.' };
  return muddy({ ...words, coordinator: pick([`${f.invertedS} seconds upside down at ${f.height} metres, then ${f.clearance} m over the roofs. That is the show.`,
    `Off the ledge and over the semi in one flight. The crowd got all of it.`], f.height + f.sink) }, f);
}
