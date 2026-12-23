// The judges' words, checked against the card (0282). A model writes the remarks; `scoreRun` made the numbers. Any
// number a remark states, in digits ("3.7", "48%", "4 ms") or spelled out up to ninety-nine ("thirty-six"), must be
// one the player can be told. A number with a unit after it ("thirty-six seconds", "26.8 meters", "48%") is held to the
// facts of that quantity only (the hang's seconds, the heights and distances and their feet, …): pooling every value
// would let a 2.7 s hang said as "twenty-seven seconds" pass on a 26.9 m climb. A bare number may be any value on the
// card (facts, judges, categories, total), its src/units.js conversion, or a number in the facts the model was given
// (src/worker/ai/prompt.js userPrompt: "28 m", "five parked EVs"). A remark that states anything else is unfaithful, and
// the sheet shows the same judge's own line from `localWords` instead; the model's text stays under Inspect the call
// (invariant 5½). Pure: no DOM.
//
// 0372: a remark is unfaithful too when the card has no touchdown and the remark gives one a quality ("the perfect sink
// rate and attitude"). A Lineup car that ends on the row never set a wheel down (0369), but the brief still reads it
// "Touchdown sink 0 m/s, tilt 0 degrees", a textbook landing to a model; "perfect" is no number for the check above.
import { M_TO_FT, KG_TO_LB, MPS_TO_MPH, MPS_TO_KMH } from './units.js';
import { LINEUP_BOXES } from './sim/courses.js';

export const WORD_KEYS = ['headline', 'engineer', 'coordinator', 'designer'];

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const WORD = new Map([...ONES.map((w, i) => [w, i]), ...TENS.map((w, i) => [w, i * 10]).filter(([w]) => w), ['hundred', 100]]);
const TEN_RE = TENS.filter(Boolean).join('|'), ONE_RE = ONES.slice(1, 10).join('|');
// Digits (a thousands comma and a decimal point allowed), or a spelled number: "thirty-six", "thirty six", "forty", "five".
const NUM_RE = new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?)|\\b(?:(${TEN_RE})(?:[-\\s](${ONE_RE}))?|(${[...ONES, 'hundred'].join('|')}))\\b`, 'gi');
// The unit right after a number, as the quantity it names (longest first: "m/s" before "m", "ms" before "m").
const UNITS = [
  [/^\s*(?:km\/h|kph|mph|m\/s|ft\/s|feet per second|metres? per second|meters? per second|miles per hour)/i, 'speed'],
  [/^\s*-?\s*(?:ms|milliseconds?)\b/i, 'ms'],
  [/^\s*-?\s*(?:s|secs?|seconds?)\b/i, 'time'],
  [/^\s*-?\s*(?:m|metres?|meters?|ft|feet|foot)\b/i, 'len'],
  [/^\s*(?:%|-?\s*per\s*cents?\b|-?\s*percent\b)/i, 'pct'],
  [/^\s*(?:°|-?\s*degrees?\b|-?\s*deg\b)/i, 'angle'],
  [/^\s*-?\s*g\b/i, 'g'],
];
const unitAt = (rest) => { for (const [re, q] of UNITS) if (re.test(rest)) return q; return null; };

// Every number stated in a piece of text: { n, q (the quantity its unit names, or null), at (its index) }.
export function statedNumbers(text) {
  const s = String(text || ''), out = [];
  for (const m of s.matchAll(NUM_RE)) {
    let n;
    if (m[1]) n = Number(m[1].replace(/,(?=\d{3}\b)/g, '').replace(/,$/, ''));
    else if (m[2]) n = WORD.get(m[2].toLowerCase()) + (m[3] ? WORD.get(m[3].toLowerCase()) : 0);
    else n = WORD.get(m[4].toLowerCase());
    if (Number.isFinite(n)) out.push({ n, q: unitAt(s.slice(m.index + m[0].length, m.index + m[0].length + 24)), at: m.index });
  }
  return out;
}
export const numbersIn = (text) => statedNumbers(text).map((x) => x.n);

// Which quantity each fact is, so a number with a unit is held to its own quantity, and converted only as src/units.js
// would convert it (never every factor on every value: a judge's 9.7 × 3.6 would excuse "thirty-six").
const LEN = ['height', 'launchHeight', 'apex', 'apexOverRoof', 'brakeH', 'padMiss', 'clearance'];
const KMH = ['launchKmh', 'entryKmh', 'splashKmh'];
const MPS = ['sink'];
const TIME = ['invertedS', 'mudS', 'zeroToSixty', 'tAir', 'airS'];
const MS = ['wheelSpreadMs'];
const PCT = ['airPct', 'progressPct', 'damagePct', 'integrity'];
const ANGLE = ['rollDeg', 'pitchDeg', 'tiltDeg', 'headingDeg'];
const G = ['maxG', 'brakeG'];
const KG = ['massKg', 'gasKg'];
// Always fine to say: none, one, two, ten (Perfect 10), a hundred (per cent, out of 100), a roll's degrees.
const ALWAYS = [0, 1, 2, 10, 100, 180, 360, 720];

const num = (v) => typeof v === 'number' && Number.isFinite(v);
// The values a remark may state for this card, by quantity (`any` for a bare number), and the facts the model read.
export function allowedNumbers(card, brief = '') {
  const pools = { any: new Set(ALWAYS), time: new Set(), ms: new Set(), len: new Set(), speed: new Set(), pct: new Set([100]), angle: new Set([90, 180, 360, 720]), g: new Set() };
  const add = (q, v) => { if (num(v)) { pools[q].add(Math.abs(v)); pools.any.add(Math.abs(v)); } };
  const f = card?.facts || {};
  const walk = (o) => { for (const v of Object.values(o || {})) { if (v && typeof v === 'object') walk(v); else add('any', v); } };
  walk(f);
  for (const k of LEN) if (num(f[k])) { add('len', f[k]); add('len', f[k] * M_TO_FT); }
  for (const k of MPS) if (num(f[k])) { add('speed', f[k]); add('speed', f[k] * M_TO_FT); add('speed', f[k] * MPS_TO_MPH); add('speed', f[k] * MPS_TO_KMH); }
  for (const k of KMH) if (num(f[k])) { add('speed', f[k]); add('speed', f[k] / MPS_TO_KMH * MPS_TO_MPH); add('speed', f[k] / MPS_TO_KMH); }
  for (const k of TIME) add('time', f[k]);
  for (const k of MS) add('ms', f[k]);
  for (const k of PCT) add('pct', f[k]);
  for (const v of Object.values(f.damageZones || {})) add('pct', v);
  for (const k of ANGLE) add('angle', f[k]);
  for (const k of G) add('g', f[k]);
  for (const k of KG) if (num(f[k])) add('any', f[k] * KG_TO_LB);
  // The Lineup's row (0379): the brief's SYSTEM line says it is "five parked EVs" (the Show's user prompt already does), and
  // the game's own headline names it ("The Lineup · 360 · over five"). A bare five only, and only on the Lineup.
  if (courseOf(card) === 'lineup') pools.any.add(LINEUP_BOXES.length);
  add('any', card?.total);
  for (const j of card?.judges || []) add('any', j.score);
  walk(card?.categories);
  if (card?.multiplier) add('any', card.multiplier);
  // The facts as the model read them: "28 m" is a length, "3.7 s" a time, "five parked EVs" a bare five.
  for (const { n, q } of statedNumbers(brief)) add(q || 'any', n);
  return Object.fromEntries(Object.entries(pools).map(([k, v]) => [k, [...v]]));
}

// A stated number is the card's when it is within ±10 % or ±0.5 (whichever is larger) of an allowed value of its quantity.
const near = (n, v) => Math.abs(Math.abs(n) - v) <= Math.max(0.1 * v, 0.5);
const ok = (x, allowed) => (allowed[x.q] || allowed.any).some((v) => near(x.n, v));
// The first number in `text` the card doesn't back, or null.
const firstBad = (text, allowed) => statedNumbers(text).find((x) => !ok(x, allowed)) || null;
export const faithful = (text, allowed) => !firstBad(text, allowed);

// 0372: the card had no touchdown: a Lineup run that ended on the row with no wheel down (0369's row hit). The Show and
// the Wall print their touchdown only for a card that has one, so this is the Lineup's alone. A Lineup card names no
// course (src/sim/judge.js scoreLineup); the Show's and the Wall's carry theirs in `facts.course`, as the brief reads it.
export const noTouchdown = (card) => !!card?.facts && (card.course ?? card.facts.course ?? 'lineup') === 'lineup'
  && card.facts.jumped === false && !!card.facts.contact;

// A quality given to a touchdown, in either order, inside one clause (up to four words between, a number with its unit
// counting as words: "a perfect 0 m/s sink"): "perfect sink rate", "a stable sink rate and level attitude", "Touchdown
// parameters were perfect", "landed it cleanly", "nailed the landing". Unless the clause says there was none ("never a
// clean landing", "the landing was not perfect").
const QUALITY = 'perfect(?:ly)?|clean(?:er|est|ly)?|soft(?:er|est|ly)?|stable|steady|level|textbook|smooth(?:er|est|ly)?|flawless(?:ly)?|gentle|gentler|gently|ideal(?:ly)?|precise(?:ly)?|controlled|impeccable|immaculate|pristine|optimal|nominal|excellent|superb|great|beautiful(?:ly)?|graceful(?:ly)?|flat|neat(?:ly)?|tidy|solid|good|fine|exemplary|spot[\\s-]on|feather-?light|nailed|stuck';
const TOUCHDOWN = 'touch-?downs?|touched\\s+down|landings?|landed|set-?downs?|set\\s+down|sink(?:\\s+rates?)?|attitudes?|tilt|heading';
const SEP = '[\\s\\-—–:]+';
const GAP = `(?:${SEP}[\\w’'./%°-]+){0,4}?${SEP}`;
const PRAISE_RE = new RegExp(`\\b(?:(?:${QUALITY})${GAP}(?:${TOUCHDOWN})|(?:${TOUCHDOWN})${GAP}(?:${QUALITY}))\\b`, 'gi');
const NONE_RE = /\b(?:no|not|never|without|nor|none|lacked|lacking|anything but)\b|n[’']t\b/i;
// Where a remark first praises a touchdown, or -1. Each candidate is tried at every start (overlaps included), and is
// not praise when its own words or its clause so far deny it.
function praiseAt(text) {
  const s = String(text || '');
  PRAISE_RE.lastIndex = 0;
  for (let m; (m = PRAISE_RE.exec(s));) {
    const clause = s.slice(0, m.index).split(/[.;!?,]|\bbut\b/i).pop();
    if (!NONE_RE.test(clause) && !NONE_RE.test(m[0])) return m.index;
    PRAISE_RE.lastIndex = m.index + 1;
  }
  return -1;
}
export const praisesTouchdown = (text) => praiseAt(text) >= 0;

// 0376: a remark is unfaithful when it names an event the card isn't. The brief gives the Lineup no `Event:` line
// (src/worker/ai/prompt.js, frozen; 0195), so the model calls the kickflip "the Show". Read the course as noTouchdown
// does: a Lineup card names none. On the Lineup, the Show and the Wall are wrong; on the Wall, the Show and the Lineup;
// on the Show, only the Lineup (and, in the headline, the Wall: 0497). A card of any other course is never checked.
// A name is the event's proper name: "the" and the event's capitalised word ("The Show", "on the Wall", "THE LINEUP"),
// as the model writes it. Plain words are not names: "what a show", "WHAT A SHOW!", "the show of force", "up the wall",
// "OFF THE WALL", "clean over the lineup" (the Show's own row of cars), "STOLE THE ENTIRE SHOW".
const EVENTS = ['show', 'wall', 'lineup'];
const courseOf = (card) => (card?.facts ? (card.course ?? card.facts.course ?? 'lineup') : null);
const WRONG = { lineup: ['show', 'wall'], wall: ['show', 'lineup'], show: ['lineup'] };
// 0497: the headline is not a remark. It stands where the sheet prints the event's name, so on a Show card "the Wall" as
// a name there ("TOTAL FAILURE ON THE WALL", "The Wall delivers") is the wrong event, whatever the brief calls the curl
// (0195, frozen). The idioms still say where the car went ("UP THE WALL AND OVER THE ROW", "OFF THE WALL LANDING").
// The eyebrow is set in capitals (styles.css), so any case of "the wall" reads as the name there: "Total failure on the wall".
const WRONG_HEAD = { ...WRONG, show: ['lineup', 'wall'] };
const HEAD_WALL_RES = [/\bthe\s+wall\b(?!-|\s+of\b)/gi];
const NAME_RES = {
  show: [/\b[Tt]he\s+Show\b(?!-|\s+of\b)/g, /\bTHE\s+SHOW\b(?!-|\s+OF\b)/g],
  wall: [/\b[Tt]he\s+Wall\b(?!-|\s+of\b)/g, /\bTHE\s+WALL\b(?!-|\s+OF\b)/g],
  lineup: [/\b[Tt]he\s+Line-?up\b(?!\s+of\b)/g, /\bTHE\s+LINE-?UP\b(?!\s+OF\b)/g],
};
// The idioms before a name: "stole the (whole) show", "steal the show", "run the show", "off the wall", "hit the wall".
const IDIOM_RE = { show: /\b(?:st(?:eal|eals|ealing|ole|olen)|run|runs|running|ran)\s+$/i, wall: /\b(?:up|off|hit|hits|hitting|against)\s+$/i };
// Where a remark first names an event this card isn't, or -1.
function eventAt(text, card, head = false) {
  const wrong = (head ? WRONG_HEAD : WRONG)[courseOf(card)];
  if (!wrong) return -1;
  const s = String(text || '');
  let first = -1;
  for (const ev of wrong) for (const re of (head && ev === 'wall' && courseOf(card) === 'show' ? HEAD_WALL_RES : NAME_RES[ev])) for (const m of s.matchAll(re)) {
    // An idiom may put a word between "the" and the event ("STOLE THE ENTIRE SHOW" never matches; "stole the Show" does).
    if (IDIOM_RE[ev]?.test(s.slice(0, m.index))) continue;
    if (first < 0 || m.index < first) first = m.index;
    break;
  }
  return first;
}
export const namesOtherEvent = (text, card, head = false) => EVENTS.includes(courseOf(card)) && eventAt(text, card, head) >= 0;

// Why a remark is unfaithful to this card ('number', 'touchdown' or 'event'), and where (the first wrong thing), or null.
function untrue(text, allowed, none, card, head = false) {
  const bad = firstBad(text, allowed), found = [];
  if (bad) found.push({ why: 'number', at: bad.at });
  const at = none ? praiseAt(text) : -1;
  if (at >= 0) found.push({ why: 'touchdown', at });
  const ev = eventAt(text, card, head);
  if (ev >= 0) found.push({ why: 'event', at: ev });
  return found.reduce((a, b) => (!a || b.at < a.at ? b : a), null);
}

// 0382: a headline that adds nothing to the verdict. The sheet prints the verdict right under its eyebrow, so "A PERFECT
// TEN PERFORMANCE" over "Perfect 10" says the result twice. Read both without case or punctuation, "10" as "ten", and
// drop from the headline the card's own event name, filler words and the words that only label a result ("performance",
// "verdict", "landing", "failure"), and the same from the verdict ("Rough landing" is "rough", "Stuck it" is "stuck").
// 0448: an echo is a headline that HOLDS the verdict, not only one equal to it. Words are compared by stem (a trailing
// -s, -ed, -ing or -ion off: "stalls", "stalled" and "perfection" read "stall", "stall", "perfect"), and a headline
// that shares a verdict word is an echo when at most one word differs between them, counting both the headline's
// words the verdict hasn't ("delivers" in "THE SHOW DELIVERS PERFECT TEN") and the verdict's the headline hasn't ("ten"
// in "THE SHOW PERFECTION"). "THE SHOW STUCK THE LANDING" over "Stuck it" is an echo; "A PERFECT DESCENT" over
// "Perfect 10" (two differ) and "A FLAWLESS DISPLAY OF CONTROL" (shares none) say something. Nothing left is an echo too.
// Only the headline is read this way: a judge may say "Perfect 10." in a remark. Not part of untrue(): a streaming
// headline can't be an echo until it's done.
const ECHO_FILLER = new Set(['the', 'a', 'an', 'on', 'in', 'for', 'at', 'of', 'from', 'it', 'performance', 'verdict', 'landing', 'failure']);
const echoWords = (text) => String(text || '').toLowerCase().replace(/['’]s\b/g, '').replace(/\bline[\s-]+up\b/g, 'lineup')
  .replace(/\b10(?:\.0+)?(?:\s*\/\s*10)?\b/g, 'ten').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
// The verdicts' irregular verbs, read as the verdict's own form ("STICKS THE LANDING" is "stuck").
// No prototype: a headline word named like an Object property ("constructor") is a word, not a method (0451 review).
const ECHO_ALIAS = Object.assign(Object.create(null), { stick: 'stuck', sticks: 'stuck', sticking: 'stuck', fall: 'fell', falls: 'fell', falling: 'fell', fallen: 'fell', come: 'came', comes: 'came', coming: 'came' });
const cut = (w) => {
  const es = /^(.{3,}(?:sh|ch|x|ss|z))es$/.exec(w);   // "crashes", "splashes"
  const m = es ?? (w.endsWith('ss') ? null : /^(.{3,}?)(?:ion|ing|ed|s)$/.exec(w));
  const s = m ? m[1] : w;
  return s.length > 3 && s.endsWith('e') ? s.slice(0, -1) : s;   // "survive", "survived" and "survives" read alike
};
// 0451: the alias is read on the stem as well, so the model's non-words ("STICKED", "FALLED", "COMED") read as the verdict.
const stem = (word) => {
  if (ECHO_ALIAS[word]) return cut(ECHO_ALIAS[word]);
  const s = cut(word), a = ECHO_ALIAS[s] ?? ECHO_ALIAS[`${s}e`];
  return a ? cut(a) : s;
};
// Possessives and plurals of the event's name ("THE SHOW'S", "LINEUPS") are the event's name.
const stemsOf = (text, event) => new Set(echoWords(text).filter((w) => !ECHO_FILLER.has(w) && w !== event).map(stem).filter((w) => w !== event));
// The headline's words the verdict hasn't, the verdict's the headline hasn't, and how many they share.
function echoDiff(headline, card) {
  const event = courseOf(card), h = stemsOf(headline, event), v = stemsOf(card.verdict, event);
  let shared = 0, extra = 0;
  for (const w of h) if (v.has(w)) shared++; else extra++;
  return { h: h.size, shared, extra, missing: v.size - shared };
}
// 0451: a headline made only of praise and result words is the verdict in other words ("THE SHOW SUCCESSFUL STUNT",
// "Perfect Execution of THE SHOW", "Perfection in The Show" over "Stuck it"): it says the stunt went well and nothing
// of what was flown. Any other word says something ("A PERFECT DESCENT", "A FLAWLESS VERTICAL ASCENT", "OVER THE ROW").
// "landing" and "performance" are already filler (0382). Small and explicit on purpose: growing it needs a ticket.
const GENERIC = new Set(['perfect', 'perfection', 'perfectly', 'flawless', 'flawlessly', 'masterful', 'masterfully', 'great', 'nice', 'solid', 'clean',
  'cleanly', 'success', 'successful', 'successfully', 'complete', 'completion', 'completed', 'execution', 'executed', 'stunt',
  'run', 'job', 'done', 'nailed', 'flight',
  // The 0451 bounce probe's keep "THE SHOW STUNNING SUCCESS" and its kin. Not "display": "A FLAWLESS DISPLAY OF" would
  // then wait a word while it streams, and that 0382 keep must type as before.
  'stunning', 'stunningly', 'impressive', 'impressively', 'amazing', 'incredible', 'spectacular', 'brilliant',
  'excellent', 'superb', 'triumph', 'triumphant', 'incredibly', 'spectacularly', 'brilliantly', 'outstanding', 'phenomenal',
  'fantastic', 'magnificent', 'epic', 'stellar'].map(stem));
const genericOnly = (stems) => [...stems].every((w) => GENERIC.has(w));
// 0451 bounce 2: a linking word names nothing flown either. "Perfection in The Show" was swapped ("in" is filler) and
// "Perfection During THE SHOW" kept, so the praise-only test reads past prepositions and conjunctions. Only here: the
// 0382/0448 echo count (echoDiff) is unchanged. "OVER THE ROW" still names the row; "up" and "down" say where it went.
const LINK = new Set(['during', 'throughout', 'over', 'with', 'without', 'across', 'through', 'after', 'before', 'and', 'or', 'but',
  'into', 'onto', 'upon', 'under', 'above', 'by', 'to', 'within', 'amid', 'as', 'then', 'yet', 'so', 'while', 'at',
  'beyond', 'along', 'around', 'despite', 'until', 'till', 'toward', 'towards', 'past', 'beside', 'against', 'behind',
  'below', 'beneath', 'near', 'inside', 'outside', 'via', 'among', 'like', 'nor']);
const praiseStems = (text, event) => new Set(echoWords(text).filter((w) => !ECHO_FILLER.has(w) && !LINK.has(w) && w !== event)
  .map(stem).filter((w) => w !== event));
// The verdict's own words say nothing more either: "PERFECTLY STUCK THROUGHOUT THE SHOW" over "Stuck it" (self-review).
const praiseOnly = (text, card) => {
  const event = courseOf(card), v = stemsOf(card.verdict, event);
  const h = praiseStems(text, event);
  return { size: h.size, only: [...h].every((w) => GENERIC.has(w) || v.has(w)) };
};
const onlyPraises = (headline, card) => {
  const p = praiseOnly(headline, card);
  return p.size > 0 && p.only;
};
export function echoesVerdict(headline, card) {
  if (!headline || !card?.verdict || !card.facts || !echoWords(headline).length) return false;
  const d = echoDiff(headline, card);
  return !d.h || (d.shared > 0 && d.extra + d.missing <= 1) || onlyPraises(headline, card);
}
// While the headline streams: could what is shown so far still become an echo ("THE SHOW PERFECT" of "Perfect 10",
// "THE SHOW DELIVERS" of "THE SHOW DELIVERS PERFECT TEN")? Words still to come can supply the verdict's, never take
// back one the headline has already added, so it can while at most one added word is on screen. 0451: or while every
// word on screen is a praise or a result word ("Perfect Execution of" may still end "THE SHOW").
const mayEcho = (shown, card) => {
  if (!card?.verdict || !card.facts) return false;
  return echoDiff(shown, card).extra <= 1 || praiseOnly(shown, card).only;
};

// 0458: a headline that names nothing about the run: "THE PANEL" (the section's own label, the fallback model's Wall
// headline on 2026-12-09), "THE JUDGES", "OUR VERDICT", "THE RESULTS ARE IN", "TONIGHT'S STUNT". It names no event, nothing
// flown (the row, the ledge, the climb, the hang, the carry, a roll, the pad, the jets, a crash, …) and states no number.
// Read as the critic read it (docs/critique/2026-12-09-0800/headline-all.mjs.txt FLOWN), widened to what a stunt or a
// wreck can be called; a word here only has to name something real about a run, never to be true of this one (the
// number, touchdown and event checks do that). "Over" and "under" say where the car went (over the row, under the ledge:
// 0451's "OVER AND UNDER" keep), and the game's own crash lines ("down too hard", "down, not done",
// "let go too low") as whole phrases: a bare "down" or "let go" is praise ("HANDS DOWN BRILLIANT", "LET GO OF DOUBT"). Only the headline: a remark is a judge's voice and may be general.
const FLOWN_RE = new RegExp(`\\b(?:${[
  'shows?', 'showstop\\w*', 'walls?', 'line[-\\s]?ups?', 'rows?', 'roofs?', 'evs?', 'cars?', 'semis?', 'trucks?', 'vans?', 'cabs?',
  'sedans?', 'pickups?', 'crossovers?', 'ledges?', 'curl\\w*', 'decks?', 'concrete', 'steel', 'kickers?', 'ramps?', 'run-?ups?',
  'edges?', 'climb\\w*', 'ascen\\w*', 'descen\\w*', 'vertical\\w*', 'hang\\w*', 'hung', 'cliffhang\\w*', 'invert\\w*', 'upside',
  'release\\w*', 'let-?go', 'carr(?:y|ies|ied|ying)', 'clear(?:s|ed|ing|ance)?', 'over', 'under', 'roll\\w*', 'turns?',
  'spin(?:s|ning)?', 'rotat\\w*', 'twist\\w*', 'flip\\w*', 'kickflip\\w*', 'barrel\\w*', 'loop\\w*', 'orbit\\w*', 'somersault\\w*',
  'cartwheel\\w*', 'corkscrew\\w*', 'tumbl\\w*', 'tanks?', 'splash\\w*', 'water', 'wet', 'pool', 'dunk\\w*', 'plung\\w*', 'mud\\w*',
  'marks?', 'bullseye', 'rings?', 'pads?', 'dots?', 'targets?', 'touch\\w*', 'land(?:s|ed|ing|ings)?', 'set-?down', 'sink\\w*',
  'stick\\w*', 'stuck', 'down,?\\s+(?:not\\s+done|too\\s+hard)', 'let\\s+go\\s+too\\s+low', 'wheels?', 'tyres?', 'tires?', 'air\\w*', 'aloft', 'apex', 'peaks?', 'heights?', 'highs?', 'higher',
  'highest', 'sky\\w*', 'gravity', 'physics', 'momentum', 'arcs?', 'fl(?:y|ies|ying|ew|own|ight)\\w*', 'jump\\w*', 'leap\\w*',
  'launch\\w*', 'lift\\w*', 'soar\\w*', 'hover\\w*', 'float\\w*', 'glid\\w*', 'rocket\\w*', 'blast\\w*', 'ride\\w*', 'div(?:e|es|ed|ing)',
  'nose-?dives?', 'drop(?:s|ped|ping)?', 'fall\\w*', 'fell', 'stall\\w*', 'bounc\\w*', 'ground\\w*', 'thrust\\w*', 'thrusters?',
  'jets?', 'nozzles?', 'valves?', 'nitrogen', 'gas', 'burn\\w*', 'retro\\w*', 'boost\\w*', 'brak\\w*', 'g-?force\\w*', 'speed\\w*',
  'fast\\w*', 'control\\w*', 'precis\\w*', 'crash\\w*', 'wreck\\w*', 'smash\\w*', 'crunch\\w*', 'crumpl\\w*', 'dent\\w*', 'debris',
  'metal', 'impact\\w*', 'contact', 'collision\\w*', 'flop\\w*', 'flam\\w*', 'carnage', 'destr\\w*', 'demoli\\w*', 'written',
  'write-?off', 'total+ed', 'scrap\\w*', 'damage\\w*', 'integrity', 'near[-\\s]miss\\w*',
].join('|')})\\b`, 'i');
const namesSomething = (text) => FLOWN_RE.test(String(text || '')) || statedNumbers(text).length > 0;
// 0458 bounce: the card's own event name, as a name ("THE SHOW", not "UP THE WALL"), taken out of a headline. What is
// left is what the headline says about the run: "Simply Perfect: THE SHOW" says "Simply Perfect:", which names nothing.
function withoutOwnName(text, card) {
  const s = String(text || ''), res = NAME_RES[courseOf(card)];
  if (!res) return s;
  const idiom = IDIOM_RE[courseOf(card)];
  let out = s;
  // An idiom before it is not the name (the same reading as eventAt): "UP THE WALL" still says where the car went.
  for (const re of res) out = out.replace(re, (m, at, str) => (idiom?.test(str.slice(0, at)) ? m : ' '));
  return out;
}
export function namesNothing(headline, card) {
  if (!headline || !card?.facts || !String(headline).trim()) return false;
  // Nothing but marks ("🔥🔥🔥", "—", "!!!") names nothing either.
  if (!namesSomething(headline)) return true;
  // 0458 bounce: the event's own name with only praise beside it ("Brilliance Amid THE SHOW") names nothing flown. The
  // name alone ("THE LINEUP") is left to the echo check (0382), which already swaps it.
  const rest = withoutOwnName(headline, card);
  return /[\p{L}\p{N}]/u.test(rest) && rest !== String(headline) && !namesSomething(rest);
}
// While it streams (0458 review): a headline that names nothing so far is held until it does, so "THE RESULTS ARE IN" is
// never typed and then taken back. A headline that has opened on a praise word ("A FLAWLESS DISPLAY OF") is left to
// type as before (the 0382 keep); its swap, if it ends naming nothing, waits for it to close.
const OPENERS = new Set(['perfect', 'perfectly', 'flawless', 'flawlessly', 'masterful', 'masterfully', 'great', 'nice', 'solid', 'clean',
  'cleanly', 'successful', 'successfully', 'stunning', 'stunningly', 'impressive', 'impressively', 'amazing', 'incredible',
  'incredibly', 'spectacular', 'spectacularly', 'brilliant', 'brilliantly', 'excellent', 'superb', 'outstanding', 'phenomenal',
  'fantastic', 'magnificent', 'epic', 'stellar', 'triumphant', 'commanding', 'bold', 'daring', 'masterly'].map(stem));
const holdUnnamed = (shown, card) => namesNothing(shown, card) && !echoWords(shown).some((w) => OPENERS.has(stem(w)));

// Which of the four remarks state a number the run didn't make, praise a touchdown it never made (0372), or name an
// event the card isn't (0376). Truth only: an echoed headline (0382) is true, and faithfulWords decides what to show.
export function checkWords(words, card, brief = '') {
  return checkReasons(words, card, brief).map((x) => x.key);
}
function checkReasons(words, card, brief) {
  const allowed = allowedNumbers(card, brief), none = noTouchdown(card), out = [];
  for (const k of WORD_KEYS) {
    const u = words?.[k] ? untrue(words[k], allowed, none, card, k === 'headline') : null;
    if (u) out.push({ key: k, why: u.why });
  }
  return out;
}

// The words to show: each unfaithful remark swapped for the same judge's own line. `replaced` names the swapped keys,
// `reasons` why each was ('number', 'touchdown', 'event', 'echo' or 'empty' (0458), in the same order).
export function faithfulWords(words, card, local, brief = '') {
  if (!words) return { words, replaced: [], reasons: [] };
  const found = checkReasons(words, card, brief);
  let own = null;
  // 0458 bounce: a reply with no headline at all (a small model skips the HEADLINE line; parseWords makes it '') would
  // leave the sheet's placeholder, "The panel", up as the eyebrow. It is filled with the game's line, reason 'empty'.
  const missing = card?.facts && !String(words.headline ?? '').trim();
  if (missing) {
    if ((own = local(card)).headline) found.unshift({ key: 'headline', why: 'empty' });
  } else if (!found.some((x) => x.key === 'headline') && echoesVerdict(words.headline, card) && !echoesVerdict((own = local(card)).headline, card)) {
    // 0382: a true headline that only repeats the verdict is swapped too, but only for a line that says more (a wreck's or
    // a splash's own headline is its verdict as well).
    found.unshift({ key: 'headline', why: 'echo' });
  } else if (!found.some((x) => x.key === 'headline') && namesNothing(words.headline, card) && !namesNothing((own ??= local(card)).headline, card)) {
    // 0458: a true headline that names nothing on the run ("THE PANEL") is swapped for the game's line, which names the event.
    found.unshift({ key: 'headline', why: 'empty' });
  }
  const replaced = found.map((x) => x.key), reasons = found.map((x) => x.why);
  if (!replaced.length) return { words, replaced, reasons };
  own ??= local(card);
  const out = { ...words };
  for (const k of replaced) out[k] = own[k];
  return { words: out, replaced, reasons };
}

// The words as they stream (the docked strip types them onto the sheet). Until the call is `done`, the last word is
// still growing ("thirty" may become "thirty-six", "3." become "3.7"), so it is never shown: each remark shows only
// what is already closed. A remark that has stated a wrong number stops just before it, and stays there until the
// final words land (the judge's own line).
// 0460: words a live headline never ends on (the stub of a phrase), held with any run of them until the next word lands.
const DANGLING = /(?:^|\s)(?:(?:the|a|an|and|or|on|onto|of|off|over|for|to|into|at|in|with|from|by|under|above)\s+)*(?:the|a|an|and|or|on|onto|of|off|over|for|to|into|at|in|with|from|by|under|above)\s*$/i;
let liveMemo = { card: null, brief: null, allowed: null, none: false };
export function liveFaithful(words, card, brief = '', done = false) {
  if (!words) return words;
  if (liveMemo.card !== card || liveMemo.brief !== brief) liveMemo = { card, brief, allowed: allowedNumbers(card, brief), none: noTouchdown(card) };
  const out = { ...words };
  let headCut = false;
  WORD_KEYS.forEach((k, i) => {
    if (!out[k]) return;
    // 0460: the headline is closed once the call is done or a remark has begun; its last word has landed then.
    const ended = done || (k === 'headline' && WORD_KEYS.slice(i + 1).some((j) => words[j]));
    const closed = ended ? out[k] : out[k].replace(/\S*$/, '');
    // 0376: "on the" may become "on the Show"; hold a trailing "the" until its next word lands.
    // 0448: on the Lineup, "line" may become "line up" (the event's name), so it waits for its next word too.
    // 0460: on the headline, so does a trailing preposition, article or "and": "Perfect Landing On" may become "… On THE SHOW".
    const shown = ended ? closed : closed.replace(k === 'headline' ? DANGLING : /\bthe\s*$/i, '').replace(courseOf(card) === 'lineup' ? /\bline\s*$/i : /$^/, '');
    const bad = untrue(shown, liveMemo.allowed, liveMemo.none, card, k === 'headline');
    if (bad && k === 'headline') headCut = true;
    out[k] = (bad ? shown.slice(0, bad.at) : shown).trimEnd();
  });
  // 0460: a headline cut as untrue is held whole, never its stub ("Perfect Landing On" before THE SHOW): the eyebrow stays
  // "The panel" until faithfulWords puts the game's line there.
  if (headCut) out.headline = '';
  // 0382: a headline that is (or may still become) the verdict again is never typed onto the eyebrow; once it's closed
  // (a later remark has begun, or the call is done) an echo stays held. faithfulWords then puts the game's line there.
  if (out.headline) {
    const closed = done || WORD_KEYS.slice(1).some((k) => words[k]);
    if (closed ? echoesVerdict(words.headline, card) || namesNothing(words.headline, card) : mayEcho(out.headline, card) || holdUnnamed(out.headline, card)) out.headline = '';
  }
  return out;
}

// The receipt's line when a remark was swapped, with why (faithfulWords' `reasons`; none means numbers, as 0282).
export function replacedLine(n, reasons = []) {
  const why = new Set(reasons.length ? reasons : ['number']);
  const head = n === 1 ? '1 remark replaced with the game’s own line: it' : `${n} remarks replaced with the game’s own lines: they`;
  if (why.size > 1) {
    if (why.has('event')) return `${head} got the run wrong`;
    if (why.has('empty')) return `${head} said nothing about the run or what it didn’t do`;
    return why.has('echo') ? `${head} repeated the verdict or said what the run didn’t do` : `${head} said what the run didn’t do`;
  }
  if (why.has('echo')) return `${head} only repeated the verdict`;
  if (why.has('empty')) return `${head} said nothing about the run`;
  if (why.has('touchdown')) return `${head} praised a landing the run never made`;
  if (why.has('event')) return `${head} named the wrong event`;
  return n === 1 ? `${head} stated a number the run didn’t make` : `${head} stated numbers the run didn’t make`;
}
