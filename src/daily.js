// The daily jump (pure, no DOM, no network): one objective a day on the existing events, the same for
// everyone, picked from the UTC date; judged from the run's scorecard (src/sim/judge.js scoreRun: its
// facts, total and tier), never from anything the sim doesn't already measure; and a streak of
// consecutive UTC days completed, kept on this device only (localStorage `coldgas_daily`).
//
// The bars are set on the players who fly each course the way they fly it (0135: scripts/daily-reach.mjs prints the
// table, tests/unit/daily-reach.test.js holds a 30 % floor): the Show and the Wall on one thumb (a phone, Assist, careful),
// the Lineup on two thumbs (classic touch, Assist), Pro on the keys. Measured n 150, seed 12345:
//   mark-show    within 3.5 m of the mark   44 %  (3 m was 11 %: the careful thumb's touchdowns sit at 3.0–3.7 m)
//   gas-show     more than 25 % gas left    51 %  (see below; 97 % after 0190, so 0200: more than 26 %, 63 %; 0478: more than 28 %, 37 %)
//   hang-wall    upside down 7 s, clean     41 %  (0452; it was soft-wall, 0.8 m/s or softer: 89 % after 0190) · stick-wall 84+ 69 % (100 % before 0182 and
//                after 0190, so 0200: 94+, 45 %) · ninety-show 90+ 69 %
//   pro-wall     72+ on Pro or Advanced     43 %  on the Wall (85+ before 0182 counted the Wall's mark); it was on the Show, where 9 % of Pro flights score
//                85+ and only 33 % clear the row and land clean at all (the row is Pro's hardest part), so no bar there
//                is both a stretch and in reach
//   skim-show    roofs by under 1.5 m       78 %  · skim-mark-show under 2 m and within 2 m 51 % (0452; it was scratch-show, 100 %)
//   roll-lineup  two turns, clean           51 %  (0198; a clean 360 was 150/150 on one thumb)
//   mark-lineup  two turns within 4 m       35 %  (0198; within 7 m was 150/150; within 1.2 m of any landing, 5 %)
// The gas bar (0134, then 0135): on one thumb the computer flies the push-off and the carry; what a thumb chooses is when
// to hold the pad. Kept down from the tap through the let-go it lands with 33–37 %; picked up after the fall has begun,
// at any height, 23–27 %. 0134 set the bar in that gap (> 30 %), which only 19–23 % of careful thumbs met. > 25 % is met
// by every thumb held from the tap and by about a third of those that let go: in the model the let-go thumbs all come
// back on the descent warning and land in two clusters, 24 % (64 of 109) and 26 % (40), split by nothing they choose, so
// for them the day is partly luck. Holding from the tap is the sure way. A 1–2 % change in the flight's gas swings this
// day's reach a lot: tests/unit/daily-reach.test.js will catch the downside.
// The Lineup sat on the floor on two thumbs (at other seeds, n 80, mark-lineup 26–31 %, roll-lineup 29–44 %). Since 0181
// a phone flies it on one thumb, and the careful one-thumb population meets both (150/150 each, the bars unchanged): the
// computer flies the kickflip, so these two days were a phone's easy days, and Pro (keys) is where the Lineup is hard. The Pro day is measured on the keys; classic-touch Pro (a phone on Pro) is not modelled.
// 0198: the Lineup's days now ask for the one thumb's choice (0191): the second turn, slid up for on the run-up. The careful
// population takes the call half the time (flyThumbLineup P.twice; daily-reach.mjs prints it: 76/150). Called, 76/76 land
// two clean turns; onto the mark, 53 of them are within 4 m (the never-aimed 720 is at 4.3 m, the held-from-Go 360 meets
// neither day). Phone-first: on keys or two thumbs the roll is flown by hand, and no modelled player of theirs lands a 720
// (flyTouch: 0/150 land two turns; with the roll held through a second turn, 0/60; a keys Assist/Pro sweep of run-up speed, LIFT
// hold and roll: 4 of 48 rolled two turns, none landed). 0218: so by hand (keys, a pad, two thumbs) a Lineup day asks for
// what a hand can fly (each objective's `hand` form, formOf): one clean turn over the row, and one clean turn near the mark
// (5 m on keys or a pad, 10 m on two thumbs). Measured n 150, seed 12345, on the keys (flyKeysLineup, Assist: ↑ to their
// own speed or, a seventh, held to the line as the guide says, Space at the line, ← or → by the roll-out cue, Shift by its
// cue; scripts/daily-reach.mjs prints it) and on two thumbs (flyTouch):
//   roll-lineup  by hand: a clean 360    keys 51 %   two thumbs 37 %
//   mark-lineup  by hand: near the mark  keys 33 % (5 m)   two thumbs 31 % (10 m; 7 m was 27 %, 5 m 21 %)
// Pro on the keys gets the same form and is not measured here. A keys player who holds ↑ to the line, as the go hint says,
// crashes into the row on the Lineup (0/150 land): that is the guide's to fix, not the Daily's.
// What a miss can change (0139, 0150): the gas, skim, mark and ninety days' misses name the choice that meets it, in the device's words. Measured on the
// careful one-thumb population (human-phone.mjs 150 --scheme=thumb --skill=careful --daily, seed as committed):
//   held from the tap · slid 27/29 met · no slide 10/10    lifted, pressed again · no slide 31/31 (all at 26 %) · slid 5/80
// so the hold is the sure way, and a slide after a lift is what costs the day.
import { one } from './units.js';
import { coachWords } from './pointer.js';
import { SHOW_MARK_RING, SHOW_MARK_FULL } from './sim/judge.js';
import { landedCard } from './stunt-name.js';

export const DAY_MS = 86_400_000;
const COURSE = { show: 'The Show', wall: 'The Wall', lineup: 'The Lineup' };
const len = (m, d = 0) => one('len', m, d);
const rate = (mps) => one('rate', mps, 1);
const landed = (f) => !!f.jumped && !f.crashed;
const cleanOver = (f) => landed(f) && !!f.crossedRow && !f.contact;
const r1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
// The Pro Wall's bar (0182, SIM_VERSION 31): the Wall's mark now counts, and Pro on the keys lands a median 9.3 m off it,
// so 85+ fell from 43 % to 15 % of Pro flights (23/150). 72+ is met by the same 43 % (65/150) on the new scale.
const PRO_WALL = 72;
// 0467: the Pro day's miss when the run was flown on Assist. The sheet never says "try again" under it (Retry keeps the
// tier, so it can never meet it): it names the goal and offers the day's tier (src/comeback.js results, isTierMiss).
const TIER_MISS = 'fly it on Pro or Advanced';
// 0200: the gas and stick bars, re-set on the careful one-thumb population after 0190 (scripts/daily-reach.mjs n 150, seed
// 12345, on c34f51c): more than 25 % gas was met by 145/150 and 84+ on the Wall by 150/150. More than 26 % is 95/150 (63 %:
// every thumb held from the tap lands with 32–33 %, the let-go thumbs split 26 / 27 %); 94+ is 67/150 (45 %: the thumbs
// whose slide brought the Wall in inside 3.3 m; the bullseye's 2 m is the same on every course, courses.js pad.rings).
// 0478: more than 28 %. The one-thumb slide now brings the Show's touchdown onto the mark, and a thumb that let go and slid
// sets down sooner with more gas: more than 26 % went to 128/150 (85 %: 26 % 22, 27 % 58, 28 % 15, 29 % 13, 30 % 1, 32 % 28,
// 33 % 13), a gift. More than 28 % is 55/150 (37 %): every thumb held from the tap, and the slid thumbs that came in best;
// no rounded value within a point of the bar holds more than 15 % of the flights (28 %: 10 %, 29 %: 9 %; 0454's rule).
const GAS = 28;
const STICK = 94;
// 0452: the Wall's hang day, upside down at least this long (s); the Show's skim-and-mark day, under this over the roofs and
// within it of the mark (m: the 2 m bullseye, SHOW_MARK_RING).
const HANG = 7;
const SKIM_MARK = SHOW_MARK_RING;
// The Lineup's mark day (0198): two turns within this of the mark (m).
const LINEUP_MARK = 4;
// 0218: the same day by hand: one clean turn within this of the mark (m). Keys and a pad 5 m; two thumbs (classic touch,
// and the iPhone app's Lineup) land clean less often (37 % against the keys' 61 %), so theirs is 10 m: past the outer ring.
const handMark = (ctx) => (ctx?.device === 'touch' ? 10 : 5);
// The Lineup's facts carry no crossedRow: clean there is landed, no contact with the row, and not on its roof.
const cleanLineup = (f) => landed(f) && !f.contact && !f.flipped;

// Each objective: the course it's flown on, the line the title shows, and `check(card)` → { ok, miss }
// (`miss` is the results line's reason when it isn't done: specific, with the number).
export const OBJECTIVES = [
  { id: 'mark-show', course: 'show', goal: () => `Land within ${len(3.5, 1)} of the mark`,
    check: (c, f) => (!landed(f) ? miss('no clean landing yet') : f.padMiss <= 3.5 ? done() : miss(`${len(f.padMiss, 1)} off the mark`, true)),
    hint: aimHint },
  { id: 'gas-show', course: 'show', goal: () => `Clear the row with more than ${GAS} % gas left`,
    check: (c, f) => (!cleanOver(f) ? miss('clear the row and land clean first') : f.airPct > GAS ? done() : miss(`${f.airPct} % gas left, need ${GAS + 1} %`, true)),
    hint: (ctx) => (thumbOn(ctx) ? 'hold the pad from the tap to the ground; letting go and then sliding costs gas'
      : `shorter ${coachWords(ctx).boost} bursts and one late ${ctx.tier === 'assist' ? coachWords(ctx).land : coachWords(ctx).lift}`),
    // The card's line is short enough to share the streak's row with its pips at 320 px; the countdown's tip says it whole.
    titleHint: (ctx, whole) => (!thumbOn(ctx) ? '' : whole ? 'Hold the pad from the tap to the ground' : 'Hold the pad from the tap') },
  // 0452: the hang, the Wall's choice a thumb makes. The soft day before it ("0.8 m/s or softer") was the computer's: LAND
  // sets the Wall down at 0.8 or 0.9 m/s wherever the thumb is (134/150 met it, nobody chose anything). How long the car
  // hangs upside down is the thumb's: the wait on the ledge before the tap. The careful thumbs' three waits hang 5.8–6.1 s
  // (0.2 s), 6.4–6.7 s (0.8 s) and 7.6–7.9 s (2 s): 7 s sits in the gap, and a thumb that taps as soon as it stops misses.
  { id: 'hang-wall', course: 'wall', goal: () => `Hang upside down ${HANG} s, then land clean`,
    check: (c, f) => (!landed(f) ? miss('no clean landing yet') : f.invertedS >= HANG ? done() : miss(`${r1(f.invertedS)} s upside down, need ${HANG} s`, true)),
    // One thumb: two seconds (the 0.8 s wait hangs 6.4–6.7 s, short of 7). By hand the climb is flown differently (the Assist
    // reference hangs 5.2 s), so no number: the miss line already says how long it hung and the 7 s it needs.
    hint: (ctx) => (thumbOn(ctx) ? 'wait two seconds on the ledge before you tap' : `stay longer on the ledge before ${coachWords(ctx).release}`),
    titleHint: (ctx, whole) => (!thumbOn(ctx) ? '' : whole ? 'Wait two seconds on the ledge before you tap' : 'Wait on the ledge, then tap') },
  { id: 'pro-wall', course: 'wall', tier: 'pro', goal: () => `Score ${PRO_WALL}+ on Pro or Advanced`,
    check: (c) => (c.tier === 'assist' ? miss(TIER_MISS) : c.total >= PRO_WALL ? done() : miss(`${r1(c.total)}, need ${PRO_WALL}`)) },
  { id: 'skim-show', course: 'show', goal: () => `Clear the roofs by under ${len(1.5, 1)} and land clean`,
    check: (c, f) => (!cleanOver(f) ? miss('clear the row and land clean first') : f.clearance < 1.5 ? done() : miss(`cleared by ${len(f.clearance, 1)}`, true)),
    // 0150: the opposite thumb to the gas day's. Held from the tap, the computer carries the car 4.5 m over the roofs; let go
    // within 0.6 s of the tap and kept off, 1.3 m (a cliff between 0.6 and 0.7 s: lifted later, 4.5 m again; pressed again
    // 0.25 s later, 3.2–4.5 m). "Right after the tap" is the window. On keys and classic touch (human-show.mjs 150 assist
    // --cues=new --daily, seed as committed): BOOST held to its cue never meets it (0/60); a short burst with LAND from
    // 4 m meets it 11/14, everyone else 12/136.
    hint: (ctx) => (thumbOn(ctx) ? 'let go of the pad right after the tap and stay off it; held, it carries you high'
      : `one short ${coachWords(ctx).boost} burst, not to the cue, and ${ctx.tier === 'assist' ? coachWords(ctx).land : coachWords(ctx).lift} late, once you’re low over the pad`),
    titleHint: (ctx, whole) => (!thumbOn(ctx) ? '' : whole ? 'Let go right after the tap and stay off the pad' : 'Let go right after the tap'),
    // The sheet's NEXT RUN line would teach the hold (the 'mark' and 'clean' lines); on a missed skim it says this instead.
    coach: (ctx) => (thumbOn(ctx) ? 'For the Daily: let go of the pad right after the tap and stay off it' : ''),
    // Its fix contradicts holding the pad, so the sheet's "hold the pad" items say the Daily's line instead (dailyItems).
    swapHold: true },
  // 0198: the Lineup's two days ask for the choice the one thumb has there (0191): the second turn, called on the run-up.
  // Held from Go and never moved, the computer flies a clean 360 1.3 m off the mark, and that met both old bars (a clean
  // 360; within 7 m) 150/150: the streak counted a run nobody flew. Measured below (n 150, seed 12345).
  { id: 'roll-lineup', course: 'lineup', goal: () => 'Roll two turns over the row and land clean',
    check: (c, f) => (!cleanLineup(f) ? miss('no clean landing yet') : f.rotations >= 2 ? done() : turnsMiss(f)),
    hint: twiceHint, titleHint: twiceTitle, coach: twiceCoach,
    hand: () => ({ goal: () => 'Roll a full turn over the row and land clean', check: (c, f) => handTurn(f) || done() }) },
  // 0200: 94+, the slide onto the dot (84+ was every careful thumb's: the computer sets the Wall down, 85 wherever it lands).
  // A clean landing off the bullseye is what holds a careful flight under it, so that miss names the aim, as ninety's does;
  // only within an aim's reach (the careful thumbs: 85.7 at 6.6 m, 96.7 inside 1.8 m, so the mark is worth ≈ 11 points): a
  // naive Wall at 60, 11 m off, can't aim its way to 94.
  // 0453: the words name the mark (every device has one; the amber dot is the thumb's), not "stick": the sheet says "Stuck it" from 84 and "Perfect 10" from 92 (judge.js), so
  // "Stick it: score 94+" told 83 of 150 careful thumbs the sheet called stuck that they hadn't stuck it.
  { id: 'stick-wall', course: 'wall', goal: () => `Land on the mark: score ${STICK}+`,
    check: (c, f) => (c.total >= STICK && landed(f) ? done()
      : miss(`${r1(c.total)}, need ${STICK}`, landed(f) && c.total >= STICK - 12 && f.padMiss > SHOW_MARK_FULL && !(f.sink > 1.5) && !(f.tiltDeg > 15))),
    hint: aimHint },
  { id: 'ninety-show', course: 'show', goal: () => 'Score 90 or more',
    // 0150: a clean flight off the mark is what holds a careful flight under 90 (one thumb with no slide: 85.7–86.0 at
    // 6 m; with the slide, 95.7 at 2.4 m), so that miss names the aim. A crash, a scrape on the row, a hard or tilted
    // touchdown, or a landing on the mark keeps "try again": the aim isn't what cost it. 0360: "on the mark" is inside the
    // 2 m bullseye (SHOW_MARK_RING; it was 3.5 m), since 2.1–3.5 m now costs 2–4 points; 0482: within 1 m (SHOW_MARK_FULL),
    // since inside the ring 1–2 m now costs up to 2.7.
    check: (c, f) => (c.total >= 90 ? done() : miss(`${r1(c.total)}, need 90`, cleanOver(f) && f.padMiss > SHOW_MARK_FULL && !(f.sink > 1.5) && !(f.tiltDeg > 15))),
    hint: aimHint },
  // 0198: two turns onto the mark. A 360 can't carry the mark day: the held-from-Go thumb's is already 1.3 m off, and an
  // aimed one beats 1.2 m 8 times in 150. Called and never aimed, the 720 sets down 4.3 m off (wherever it was called);
  // aimed, it comes in (1.5 m onto the dot, Gold: tests/unit/thumb-lineup.test.js), so the bar sits just inside that.
  { id: 'mark-lineup', course: 'lineup', goal: () => `Roll two turns and land within ${len(LINEUP_MARK)} of the mark`,
    check: (c, f) => (!cleanLineup(f) ? miss('no clean landing yet') : !(f.rotations >= 2) ? turnsMiss(f)
      : f.padMiss <= LINEUP_MARK ? done() : miss(`${len(f.padMiss, 1)} off the mark`, true)),
    hint: (ctx, r) => (r?.turns ? twiceHint(ctx) : aimHint(ctx)),
    titleHint: (ctx, whole) => (!thumbOn(ctx) ? '' : whole ? 'Slide up on the run-up, then onto the amber dot' : 'Slide up on the run-up'),
    coach: twiceCoach,
    hand: (ctx) => {
      const m = handMark(ctx);
      return { goal: () => `Roll a full turn and land within ${len(m)} of the mark`,
        check: (c, f) => handTurn(f) || (f.padMiss <= m ? done() : miss(`${len(f.padMiss, 1)} off the mark`, true)) };
    } },
  // 0452: two choices in one flight. The scratch day before it ("clear the row without a scratch") was every careful thumb's
  // (150/150: a clean flight over the row is undamaged; a scratch comes only with contact, which already fails "clear the
  // row"). Skimming is letting go right after the tap (held, the computer carries the car 4.5 m over the roofs; let go, 1.3–1.5
  // m), and the mark is the slide onto the amber dot once the thumb presses again: so the thumb that held from the tap, and
  // the one that let go and never slid, both miss. Each miss names its own choice (`aim`: the slide's).
  { id: 'skim-mark-show', course: 'show', goal: () => `Skim the roofs under ${len(SKIM_MARK, 1)}, land within ${len(SKIM_MARK, 1)} of the mark`,
    check: (c, f) => (!cleanOver(f) ? miss('clear the row and land clean first')
      : !(f.clearance < SKIM_MARK) ? miss(`cleared by ${len(f.clearance, 1)}`, true)
        : f.padMiss <= SKIM_MARK ? done() : { ok: false, miss: `${len(f.padMiss, 1)} off the mark`, fix: true, aim: true }),
    hint: (ctx, r) => (r?.aim ? aimHint(ctx) : thumbOn(ctx) ? 'let go of the pad right after the tap, then press again as it falls and slide onto the amber dot'
      : `one short ${coachWords(ctx).boost} burst, not to the cue, and ${ctx.tier === 'assist' ? coachWords(ctx).land : coachWords(ctx).lift} late, once you’re low over the pad`),
    titleHint: (ctx, whole) => (!thumbOn(ctx) ? '' : whole ? 'Let go right after the tap, then press again onto the amber dot' : 'Let go, then onto the dot'),
    // Held from the tap, the sheet's NEXT RUN line would teach the hold; on a skim miss it says the let-go instead (as skim's).
    coach: (ctx, r) => (thumbOn(ctx) && !r?.aim ? 'For the Daily: let go of the pad right after the tap, then press again as it falls' : ''),
    swapHold: true },
];
function done() { return { ok: true, miss: '' }; }
// `fix`: the miss is the objective's own number, so its hint (what to change) applies; not a "land clean first".
function miss(why, fix = false) { return fix ? { ok: false, miss: why, fix } : { ok: false, miss: why }; }
const thumbOn = (ctx) => ctx?.device === 'touch' && ctx.scheme === 'thumb';
// Onto the mark, in the device's words (0150: mark-show and ninety-show): one thumb slides onto the amber dot, the rest lean.
function aimHint(ctx) { return thumbOn(ctx) ? 'hold the pad in the air and slide onto the amber dot, following it down' : coachWords(ctx).aim; }
// 0198: one turn where the day asks two. `turns`: the hint names the call, not the aim. On one thumb the call is a slide up
// on the run-up; by hand the day is the `hand` form's (0218), so this miss is the one thumb's only.
const turnsMiss = (f) => ({ ok: false, miss: `rolled ${f.rollDeg}°, need 720°`, fix: true, turns: true });
// 0218: by hand, a clean landing with at least one full turn (a 720 counts too); null when it has both.
const handTurn = (f) => (!cleanLineup(f) ? miss('no clean landing yet') : f.rotations >= 1 ? null : miss(`rolled ${f.rollDeg}°, need 360°`));
function twiceHint(ctx) { return thumbOn(ctx) ? 'slide up on the run-up for two turns' : ''; }
function twiceTitle(ctx, whole) { return !thumbOn(ctx) ? '' : whole ? 'Slide up on the run-up for two turns' : 'Slide up on the run-up'; }
// The sheet's NEXT RUN line on a one-turn Lineup day: the coach would teach the mark, the day wants the call.
function twiceCoach(ctx, r) { return thumbOn(ctx) && r?.turns ? 'For the Daily: slide up on the run-up for two turns' : ''; }

// 0218: the form of an objective for the way it is flown (ctx as src/pointer.js). An objective with a `hand` form (the
// Lineup's: the second turn is the one thumb's call, and by hand no modelled player lands a 720) asks keys, a pad and two
// thumbs for that instead: its own goal and check, the rest (hints, the coach) as the objective's. No ctx: the one thumb's
// (a phone's, and every caller from before 0218).
export const formOf = (obj, ctx) => (obj?.hand && ctx && !thumbOn(ctx) ? { ...obj, ...obj.hand(ctx) } : obj);
// The line the title shows for today's objective, flown this way.
export const goalOf = (obj, ctx) => formOf(obj, ctx).goal();

// The results' line for a missed Daily (0139): the reason with its number, then what to change in this device's words
// (ctx as src/pointer.js: { device, scheme, tier, course }) when the objective has one, else "try again".
// 0457: `nextAims`, the sheet's NEXT RUN line names the aim (src/pointer.js pointerAims): a miss whose fix is the aim is
// then its number alone, so the sheet says the fix once. Any other fix (gas, skim, hang, the call) keeps its hint.
export function missLine(obj, r, ctx, nextAims = false) {
  const hint = r?.fix && obj?.hint ? obj.hint(ctx || {}, r) : '';
  if (hint && nextAims && hint === aimHint(ctx || {})) return `Daily: ${r.miss}`;
  return hint ? `Daily: ${r.miss} · ${hint}` : `Daily: ${r.miss} — try again`;
}
// 0467: a Daily missed only because of the tier it was flown on (the Pro day flown on Assist): the sheet offers the tier.
// missLine stays as it is (the native port's vectors pin it, client.json): the web sheet draws tierLine in its place, the goal
// with the tier's button beside it, never "try again".
export const isTierMiss = (obj, r) => !!obj?.tier && !!r && !r.ok && r.miss === TIER_MISS;
export const tierLine = (obj) => `Daily · ${obj.goal()}`;
// 0459: a first visit's sheet (the title showed the Daily as its header only, 0264). A miss isn't graded: it names today's
// goal once, as an invitation, with no number to reach and no hint (NEXT RUN coaches); a met day names the goal it met.
const lower = (t) => t.charAt(0).toLowerCase() + t.slice(1);
export const inviteLine = (obj, ctx) => `Today’s Daily on ${courseName(obj.course)}: ${lower(goalOf(obj, ctx))}`;
export const firstMetLine = (obj, ctx, streak) => `Daily ✓ ${lower(goalOf(obj, ctx))} · streak ${streak}`;
// The sheet's NEXT RUN line on a missed Daily whose fix the coach would contradict (0150: skim on one thumb), else ''.
// ctx: the words of the run to come (src/main.js pointerCtx).
export const dailyCoach = (obj, r, ctx) => (r && !r.ok && r.fix && obj?.coach ? obj.coach(ctx || {}, r) : '');
// Whether that line also replaces the sheet's "hold the pad" items: only where the day's fix contradicts holding (skim).
// On the Lineup (0198) the call and the aim are both held, so the coach's aim stays.
export const dailySwapsHold = (obj) => !!obj?.swapHold;
// The sheet's "What happened" items under such a line: a fix that says to hold the pad says the Daily's line instead.
export const dailyItems = (items, line) => (!line ? items : (items || []).map((it) => (/\bhold(ing)? (on to )?the pad\b/i.test(it.fix || '') ? { ...it, fix: `${line}.` } : it)));
// The title card's hint for today's objective on this device ('' when there is none); `whole`: the countdown tip's wording.
export const titleHint = (obj, ctx, whole = false) => (obj?.titleHint ? obj.titleHint(ctx || {}, whole) : '');

export const courseName = (id) => COURSE[id] || id;
// 0137: the sheet's quiet line once today's Daily is met: tomorrow's course and goal, in the form it will be flown on this
// device (ctx as goalOf) and the player's units. A plain fact: no countdown, nothing about a streak.
export function tomorrowLine(obj, ctx) {
  const goal = goalOf(obj, ctx);
  return `Tomorrow · ${courseName(obj.course)}: ${goal.charAt(0).toLowerCase()}${goal.slice(1)}`;
}

// --- dates (UTC) ------------------------------------------------------------------------------------
export const dayNumber = (ms) => Math.floor(ms / DAY_MS);
export const dayKey = (ms) => new Date(dayNumber(ms) * DAY_MS).toISOString().slice(0, 10);
export const keyToDay = (key) => (/^\d{4}-\d{2}-\d{2}$/.test(key || '') ? dayNumber(Date.parse(`${key}T00:00:00Z`)) : NaN);

// A 32-bit integer mix (deterministic in every engine: integer ops only).
function mix(n) {
  let h = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return h >>> 0;
}
// The objective for a UTC day: a seeded walk from EPOCH that never gives the same objective two days
// running (each day steps to one of the other N − 1). Days before EPOCH take the plain hash.
export const EPOCH = 20454;   // 2026-01-01
let memo = { day: EPOCH, i: mix(EPOCH) % OBJECTIVES.length };
export function objectiveIndex(day) {
  const N = OBJECTIVES.length;
  if (!Number.isFinite(day)) return 0;
  if (day <= EPOCH) return mix(day) % N;
  let { day: d, i } = day >= memo.day ? memo : { day: EPOCH, i: mix(EPOCH) % N };
  while (d < day) { d++; i = (i + 1 + (mix(d) % (N - 1))) % N; }
  if (day >= memo.day) memo = { day, i };
  return i;
}
export const objectiveFor = (ms) => OBJECTIVES[objectiveIndex(dayNumber(ms))];

// 0477: the first Daily a device meets is the gentle one. Every human who finished a Daily in the funnel's first weeks missed
// it (0 daily-done): the goals above are mastery stretches, right for the fortieth day and discouraging on the first. Until
// this device has met a Daily, its Daily is the starter, on the day's own course: land it, as the rest of the game reads a
// landing (stunt-name.js landedCard: the beat, the PB, the medals; short of the row or down on the deck is not one; a wreck is not
// a miss either, 0294). Met, it starts the streak at 1 and stays the device's Daily for the
// rest of that UTC day; the next day is the day's real goal. OBJECTIVES and objectiveIndex are untouched, so the shared Daily,
// the funnel's per-goal ids and the native vectors don't move; the starter's own ids are daily-done-starter / -miss-starter.
export const STARTER = 'starter';
export const starterFor = (course) => ({ id: STARTER, course, goal: () => `Land it on ${courseName(course)}`,
  check: (c) => (landedCard(c) ? done() : miss('no clean landing yet')) });
export const objectiveForDevice = (ms, hasMet) => (hasMet ? objectiveFor(ms) : starterFor(objectiveFor(ms).course));
// Whether this device has met a Daily (`s`: readStreak's) before today: a completed day that isn't today's starter.
// `starterDay`: the UTC day key the starter was met on (stored apart, so readStreak's shape, which the vectors pin, is unchanged).
export const hasMetDaily = (s, starterDay, ms) => !!s?.last && starterDay !== dayKey(ms);

// Judge a run against an objective. Only a run on the objective's course counts; `card` is scoreRun's.
// `ctx`: how it was flown (0218: picks the objective's form; none is the one thumb's).
export function evaluate(obj, card, course, ctx) {
  if (!obj || !card || course !== obj.course) return null;
  return formOf(obj, ctx).check(card, card.facts || {});
}

// --- the streak ---------------------------------------------------------------------------------------
// Stored: { last: 'YYYY-MM-DD' (the last UTC day completed), streak, best }. The streak shown is alive
// while the last completed day is today or yesterday (UTC), else it has lapsed to 0.
export function readStreak(raw) {
  try {
    const o = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!o || !Number.isFinite(keyToDay(o.last))) return { last: '', streak: 0, best: 0 };
    const n = (x) => (Number.isInteger(x) && x >= 0 && x < 100000 ? x : 0);
    return { last: o.last, streak: n(o.streak), best: Math.max(n(o.best), n(o.streak)) };
  } catch { return { last: '', streak: 0, best: 0 }; }
}
export function streakNow(s, ms) {
  const today = dayNumber(ms), last = keyToDay(s.last);
  const doneToday = last === today;
  return { streak: doneToday || last === today - 1 ? s.streak : 0, doneToday, best: s.best };
}
// Today completed: counted once a day; yesterday's streak carries on, a gap starts again at 1.
export function complete(s, ms) {
  const today = dayNumber(ms), last = keyToDay(s.last);
  if (last === today) return s;
  const streak = last === today - 1 ? s.streak + 1 : 1;
  return { last: dayKey(ms), streak, best: Math.max(s.best || 0, streak) };
}

const KEY = 'coldgas_daily';
export function loadStreak(storage = globalThis.localStorage) {
  try { return readStreak(storage?.getItem(KEY)); } catch { return readStreak(null); }
}
export function saveStreak(s, storage = globalThis.localStorage) {
  try { storage?.setItem(KEY, JSON.stringify(s)); } catch { /* storage blocked */ }
}
// 0477: the day the starter was met ('' when never), and today's Daily for this device from what it has stored.
const STARTER_KEY = 'coldgas_daily_starter';
export function loadStarterDay(storage = globalThis.localStorage) {
  try { const k = storage?.getItem(STARTER_KEY) || ''; return Number.isFinite(keyToDay(k)) ? k : ''; } catch { return ''; }
}
export function saveStarterDay(ms, storage = globalThis.localStorage) {
  try { storage?.setItem(STARTER_KEY, dayKey(ms)); } catch { /* storage blocked */ }
}
export const deviceObjective = (ms, storage = globalThis.localStorage) =>
  objectiveForDevice(ms, hasMetDaily(loadStreak(storage), loadStarterDay(storage), ms));
