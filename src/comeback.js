// Reasons to come back (src/challenge.js, src/daily.js): the title's card (a challenge someone sent you,
// else today's objective and your streak), the challenger's run as the ghost, the results' one-line
// verdicts ("You beat ABC by 2.1", "Daily ✓ complete · streak 4") and the link a Share carries.
// Owns two mounts and nothing else: [data-title-extra] (under the title's primary actions) and
// [data-daily-result] (on the results sheet, under the score). src/main.js wires it with a few calls.
import './comeback.css';
import { decodeChallenge, encodeChallenge, vsFromHash, challengeUrl, compare, raceLine, createReplay, replayAsync, coarsen,
  COARSE_STEPS, VS_TARGET_CHARS, VS_MAX_CHARS } from './challenge.js';
import { stuntName, dareText, landedCard } from './stunt-name.js';
import { getMedals } from './medals.js';
import { obs } from './obs/index.js';
import { isCrash } from './rookie.js';
import { objectiveFor, deviceObjective, saveStarterDay, STARTER, evaluate, loadStreak, saveStreak, streakNow, complete, courseName, dayNumber, DAY_MS, missLine, isTierMiss, tierLine, titleHint, goalOf, tomorrowLine, inviteLine, firstMetLine } from './daily.js';
import { packFrames } from './ghost.js';
import { freeWorld } from './sim/world.js';
import { onUnits } from './units.js';
import { NO_ROOM_EVENT, ROOM_EVENT } from './ads.js';

const OLD = 'This challenge is from an older version of the game. Here’s a normal jump.';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const utcLabel = (ms) => { const d = new Date(dayNumber(ms) * DAY_MS); return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`; };
const TIER = { assist: 'Assist', pro: 'Pro', advanced: 'Advanced' };

/**
 * @param {object} o
 * @param {HTMLElement|null} o.mount        [data-title-extra]
 * @param {HTMLElement|null} o.resultMount  [data-daily-result]
 * @param {string} o.base                   the game's address (origin + base path)
 * @param {(id: string) => void} o.selectCourse
 * @param {() => string} o.getTier
 * @param {(t: string) => void} o.setTier
 * @param {(t: string) => void} [o.lendTier]   0469: a Daily's tier through main's lend rule (one thumb borrows it, the keys save it)
 * @param {() => void} o.jump               a Jump, as the title's own button does it
 * @param {() => void} [o.play]             0251: a Jump at once (Take the challenge: no card in front of it)
 * @param {() => Promise<unknown>} o.ready  physics (and the stage) up
 * @param {(blobOrText: object) => void} o.share   share-card's shareRun, bound to this run's card
 * @param {(msg: string, ms?: number) => void} o.toast
 * @param {(course: string, tier?: string, flown?: boolean) => object} [o.how]   the device's words (src/pointer.js ctx) for a
 *                                          course; `flown`: as the run on the sheet was flown (its card's device and scheme)
 * @param {(text: string) => void} [o.tip]  the next countdown's tip (0139: today's hint on a Play today's)
 * @param {() => void} [o.fitted]          0475: after every fit of the title card
 * @param {() => number} [o.now]
 * @param {(name: string, props: object) => void} [o.metric]   0245: the funnel's challenge_open / challenge_play
 * @param {() => string} [o.course]          the course on the stage (a link that can't be read names none)
 * @param {(course: string, tier: string) => void} [o.daily]   0467: from the results, a Jump on today's Daily's course at once, on that tier (0468: lent to one thumb)
 * @param {boolean} [o.starter]           0477: until this device has met a Daily, its Daily is the starter (src/daily.js
 *                                          deviceObjective; src/main.js sets it). Without it, every device gets the day's goal.
 */
export function createComeback(o) {
  const now = o.now || (() => Date.now());
  // Today's Daily for this device (0477: the starter until one is met). Tomorrow's is always the day's goal: a met starter
  // makes the next day's the real one.
  const today = () => (o.starter ? deviceObjective(now()) : objectiveFor(now()));
  // The challenge: { dec, state: 'checking' | 'ready' | 'bad', rp, ghost, total }. `armed` once taken:
  // the challenger rides as the ghost in every run on its course until "Not now".
  let ch = null, armed = false;
  let decoded = Promise.resolve();   // 0476: see boot
  let last = null;   // { run, card, link: Promise<string> } for the run on the results sheet
  let missed = null;   // 0457: { obj, r, how } of the missed Daily on the sheet, redrawn by nextRun
  let shownDay = dayNumber(now());
  let shownHint = '', shownGoal = '';   // the hint (0139) and the goal (0218: its form follows the device) last drawn
  // 0139: today's hint for this device, flown at the tier Play today's would set ('' when there is none, or done).
  // The words of today's run on this device, at the tier Play today's would set (0218: the objective's form follows them).
  const todayHow = (obj) => o.how?.(obj.course, obj.tier && o.getTier() === 'assist' ? obj.tier : o.getTier());
  const todayHint = (whole = false) => {
    const obj = today();
    if (streakNow(loadStreak(), now()).doneToday) return '';
    return titleHint(obj, todayHow(obj), whole);
  };

  // --- the title card ----------------------------------------------------------------------------
  function render() {
    const m = o.mount;
    if (!m) return;
    shownDay = dayNumber(now());
    if (ch && ch.state !== 'bad') {
      const d = ch.dec, who = d.initials || 'Someone';
      // 0251: the very stunt and tier to beat: "ABC · 82.4 · The Show · 360 · Pro" (the trick once the run is re-flown here).
      const stunt = ch.name || courseName(d.course);
      m.innerHTML = `<div class="xc xc-vs" role="group" aria-label="Challenge">
        <p class="xc-k"><span>Challenge</span></p>
        <p class="xc-goal" data-vs-goal><b class="xc-who">${who}</b> · <b class="xc-num">${d.score.toFixed(1)}</b> · ${stunt} · ${TIER[d.tier] || 'Assist'}<span class="xc-sub"> — ${ch.mine == null ? 'beat it' : `${compare(ch.mine, ch.total, d.initials).text.replace(/^You/, 'you')} (your best)`}</span></p>
        <div class="xc-row"><button type="button" class="btn xc-go xc-take" data-vs-take>${ch.mine == null ? 'Take the challenge' : 'Race again'}</button><button type="button" class="btn link xc-x" data-vs-dismiss>${ch.mine == null ? 'Not now' : 'Done'}</button></div>
      </div>`;
      m.querySelector('[data-vs-take]').setAttribute('aria-description', `${d.initials || 'Their'} run rides beside you as the ghost`);
      m.querySelector('[data-vs-take]').addEventListener('click', take);
      m.querySelector('[data-vs-dismiss]').addEventListener('click', dismiss);
    } else {
      const obj = today(), st = streakNow(loadStreak(), now());
      // 0139: today's hint takes the streak words' place in their row (no new row: the title has no height to spare on a
      // phone); the words stay for a screen reader. It steps aside with the row when the card is tight.
      const hint = shownHint = todayHint();
      shownGoal = goalOf(obj, todayHow(obj));
      const streakWords = st.streak ? `${st.streak}-day streak` : 'Start a streak today';
      const pips = Array.from({ length: 7 }, (_, i) => `<i${i < Math.min(7, st.streak) ? ' class="on"' : ''}></i>`).join('');
      m.innerHTML = `<div class="xc xc-daily${st.doneToday ? ' done' : ''}" role="group" aria-label="Today’s daily jump">
        <div class="xc-text">
          <p class="xc-k"><span>Daily · ${utcLabel(now())}</span><span class="xc-dot" aria-hidden="true">·</span><span>${courseName(obj.course)}</span>${st.doneToday ? '<span class="xc-tick">✓ Done</span>' : ''}</p>
          <p class="xc-goal"><span class="xc-ck">${st.doneToday ? 'Daily ✓' : 'Daily'} · ${courseName(obj.course)}</span>${shownGoal}</p>
          <p class="xc-streak xc-sub"><span class="xc-pips" aria-hidden="true">${pips}</span>${hint ? `<span class="vh">${streakWords}</span><span class="xc-hint" data-daily-hint>${hint}</span>` : `<span>${streakWords}</span>`}</p>
        </div>
        <button type="button" class="btn xc-go" data-daily-play>${st.doneToday ? 'Play again' : 'Play today’s'}</button>
      </div>`;
      m.querySelector('[data-daily-play]').addEventListener('click', () => {
        obs.play('daily-start');   // 0136: the funnel's first step, tapped → finished (done | miss)
        o.selectCourse(obj.course);
        // 0469: through main's lend rule, as the sheet's "Try it on Pro" (0468): one thumb on a phone borrows the day's tier,
        // the keys save it. o.setTier stands in where no lend is passed.
        if (obj.tier && o.getTier() === 'assist') (o.lendTier || o.setTier)(obj.tier);
        const tip = todayHint(true);
        if (tip) o.tip?.(tip);   // and once more as the run counts down (the card may have stepped aside on a short screen)
        o.jump();
      });
    }
    fit();
  }

  // The title is anchored to the bottom and must never rise under the top bar (scripts/title-audit.mjs).
  // The card takes the room there is: whole; then compact (one line and its button) with the tagline
  // and the eyebrow stepping aside; then not at all. Measured from layout (offsetTop), not the rise-in
  // transforms, so the answer is the same during the title's entrance as after it.
  // 0142: the title's ad banner is the first thing to step aside. Before a banner is placed (and when it first draws), ads.js
  // asks for room (ROOM_EVENT): there is room only when the whole card fits as it is and the title can rise by the banner's
  // height under the top bar. And when a shown banner later leaves the card no room (a rotation, a resize), the title sends
  // it off (NO_ROOM_EVENT) before the Daily packs to one line and loses its goal and its streak.
  function fit() {
    place();
    o.fitted?.();   // 0475: the card as drawn, for the next first paint's held slot (src/main.js rememberTitleSlot)
  }
  function place() {
    const m = o.mount, title = m?.closest('.title');
    if (!title) return;
    for (let level = 0; level <= 3; level++) {
      if (level) title.dataset.extraFit = String(level); else delete title.dataset.extraFit;
      if (level === 3 || !overflows(title)) return;
      if (!level && shownAd(title)) {
        title.dispatchEvent(new CustomEvent(NO_ROOM_EVENT));
        if (!overflows(title)) return;
      }
    }
  }
  const shownAd = (title) => [...title.querySelectorAll('.ad-banner[data-filled]')].some((e) => e.offsetHeight > 1);
  // The title's highest child (layout, not the rise-in transforms; an undrawn ad frame is out of the flow) and the top bar's foot.
  function measure(title) {
    const tb = title.getBoundingClientRect();
    let top = Infinity;
    for (const k of title.children) if (k.offsetHeight > 1 && !(k.classList.contains('ad-banner') && !('filled' in k.dataset))) top = Math.min(top, tb.top + k.offsetTop);
    let bar = 0;
    for (const e of document.querySelectorAll('.top .brand, .top-actions')) { const r = e.getBoundingClientRect(); if (r.height > 1) bar = Math.max(bar, r.bottom); }
    return { tb, top, bar };
  }
  function overflows(title) {
    if (title.hidden || !title.getClientRects().length) return false;
    const { tb, top, bar } = measure(title);
    return top < bar + 4 || tb.bottom > innerHeight + 1 || o.mount.getBoundingClientRect().right > innerWidth + 1;
  }
  function roomFor(title, h) {
    if (title.dataset.extraFit || overflows(title)) return false;
    const { top, bar } = measure(title);
    return top - h >= bar + 4;
  }
  if (o.mount) {
    const title = o.mount.closest('.title');
    title?.addEventListener(ROOM_EVENT, (e) => { if (!roomFor(title, Number(e.detail?.h) || 0)) e.preventDefault(); });
    if (typeof ResizeObserver === 'function' && title) {
      let busy = false;
      new ResizeObserver(() => { if (busy) return; busy = true; requestAnimationFrame(() => { busy = false; fit(); }); }).observe(title);
    }
    addEventListener('resize', fit);
    document.fonts?.ready?.then(fit);
    onUnits(() => render());
    // A new UTC day while the title is up: today's objective changes under it.
    setInterval(() => { if (dayNumber(now()) !== shownDay) render(); }, 30_000);
  }

  // --- a challenge link ------------------------------------------------------------------------------
  // Returns true when the boot hash is a challenge (the page holds on the title for its card; `?play=jump`
  // then doesn't skip the title). A payload that can't be read, or is from another SIM_VERSION, says so
  // gently and falls back to a normal jump (`fallback`).
  function boot(hash, fallback) {
    const payload = vsFromHash(hash);
    if (!payload) return false;
    let opened = false, known;
    // 0476: settles once the link is read (the card is up and race() can take a tap) or found bad (its fallback has run).
    decoded = new Promise((r) => { known = r; });
    const bad = (dec = null) => {
      if (!opened) { opened = true; o.metric?.('challenge_open', { course: dec?.course || o.course?.() || 'show', stale: 1 }); }
      ch = null; armed = false; render(); o.toast(OLD, 4200); fallback(); known();
    };
    decodeChallenge(payload).then(async (dec) => {
      if (!dec || dec.stale) return bad(dec);
      ch = { dec, state: 'checking', rp: null, ghost: null };
      obs.play('challenge-open');
      opened = true; o.metric?.('challenge_open', { course: dec.course, stale: 0 });
      o.selectCourse(dec.course);
      render();
      known();
      await o.ready();
      if (!ch || ch.dec !== dec || ch.state !== 'checking') return;
      ch.rp = createReplay(dec.log, dec.course, dec.simVersion);
      // Re-fly it a slice at a time (the title keeps its frames); a tap on Take finishes it at once.
      // ≤ 8 ms of engine ticks per slice, then the frame gets the thread back.
      for (;;) {
        if (ch?.dec !== dec || ch.state !== 'checking') break;
        const t0 = performance.now();
        let done = false;
        while (!(done = ch.rp.step(16)) && performance.now() - t0 < 8);
        if (done) break;
        await new Promise((r) => setTimeout(r, 0));
      }
      if (ch?.dec === dec && ch.state === 'checking') { if (settle()) render(); else bad(); }
    }).catch(() => bad());
    return true;
  }
  // The replay is done: believe the payload only if the run scores what it says it scored here.
  function settle() {
    const { dec, rp } = ch;
    rp.step();
    const card = rp.card();
    freeWorld(rp.run.car.world);
    if (!card || Math.abs(card.total - dec.score) > 0.05 || card.tier !== dec.tier) {
      ch.state = 'bad'; armed = false;
      return false;
    }
    ch.ghost = packFrames(rp.run.frames, card.total, false, dec.course);
    ch.total = card.total;
    ch.card = card;
    ch.name = stuntName(card, { short: true });
    ch.state = 'ready';
    ch.rp = null;
    return true;
  }
  let taking = false;
  async function take() {
    if (!ch || taking) return;
    if (ch.state === 'checking') {
      // Tapped before the engine is up (a slow phone's first seconds): wait for it, then finish the replay here.
      if (!ch.rp) {
        taking = true;
        o.pending?.(true);   // the button says "Starting…" while it waits (0154)
        try { await o.ready(); } finally { taking = false; o.pending?.(false); }
        if (!ch || ch.state !== 'checking') return take();
        ch.rp ??= createReplay(ch.dec.log, ch.dec.course, ch.dec.simVersion);
      }
      if (!settle()) { render(); o.toast(OLD, 4200); o.metric?.('challenge_play', { course: ch?.dec.course || o.course?.() || 'show', stale: 1 }); o.jump(); return; }
    }
    armed = true;
    o.metric?.('challenge_play', { course: ch.dec.course, stale: 0 });
    o.selectCourse(ch.dec.course);
    // 0251: the same stunt: the sender's tier for the race (every tier is open), the player's own back on Not now / Done.
    if (o.getTier() !== ch.dec.tier) { ch.prevTier ??= o.getTier(); o.setTier(ch.dec.tier, { auto: true, persist: false }); }
    (o.play || o.jump)();
  }
  // 0465: the title's Jump while a challenge's card is up and its course is on the stage is the race Take starts: a friend who
  // taps the loudest button flies against the challenger, not alone. True when it took the tap (a plain Jump otherwise:
  // another course picked, Not now tapped, no challenge, or one that can't be read).
  function race(course) {
    if (!ch || ch.state === 'bad' || ch.dec.course !== course) return false;
    take();
    return true;
  }
  function dismiss() {
    if (ch?.prevTier && o.getTier() === ch.dec.tier) o.setTier(ch.prevTier, { auto: true });
    ch = null; armed = false;
    render();
    o.mount?.querySelector('[data-daily-play]')?.focus();
  }

  // 0139: the device, the touch scheme or the tier changed. Redraw the daily card only if its hint or goal did: a redraw replaces
  // the card's buttons, and a device switch is noted on the very pointerdown or keydown that is pressing one.
  function refresh() {
    if (!o.mount || (ch && ch.state !== 'bad')) return;
    const obj = today();
    if (todayHint() !== shownHint || goalOf(obj, todayHow(obj)) !== shownGoal) render();
  }

  // The challenger's frames for the ghost in a run on its course, once taken.
  const ghost = (course) => (armed && ch?.state === 'ready' && ch.dec.course === course ? ch.ghost : null);

  // --- the results ------------------------------------------------------------------------------------
  // `first` (0459): flown before this device had landed a Jump, under the first title's folded Daily (src/main.js).
  function results(run, card, { autopilot = false, drill = false, first = false } = {}) {
    const m = o.resultMount;
    last = null;
    missed = null;
    if (m) m.replaceChildren();
    if (autopilot || drill || !run || !card) return null;
    last = { run, card, link: prepare(run, card) };
    last.link.catch(() => {});
    const lines = [];
    let vs = null;
    if (ghost(run.course)) {
      obs.play('challenge-run');
      // 0251: like for like (the same event and tier) or no verdict; the recipient's own best on that event and tier beside it.
      vs = raceLine({ course: run.course, tier: card.tier, total: card.total }, { course: ch.dec.course, tier: ch.dec.tier, total: ch.total, initials: ch.dec.initials });
      if (vs.comparable) ch.mine = Math.max(ch.mine ?? -Infinity, card.total);   // the title's card shows where you stand
      const prior = getMedals(run.course, card.tier).best, best = Math.max(prior ?? -Infinity, card.total);
      const state = !vs.comparable ? 'other' : vs.won ? 'won' : vs.tie ? 'tie' : 'behind';
      lines.push(`<div class="xr xr-vs" data-state="${state}"><p class="xr-line"><span data-vs-line>${vs.text}</span><span class="xr-best" data-vs-best>Your best ${best.toFixed(1)}</span></p><button type="button" class="btn ${vs.won ? 'primary' : 'ghost'} xr-send" data-vs-send>Send it back</button></div>`);
    }
    const obj = today(), how = o.how?.(run.course, card.tier, true);   // how it was flown (0139)
    // 0294: a wreck is not a missed Daily. On the Daily's course it counts daily-wreck once and draws no line: the player who
    // has just crashed isn't handed a second "you failed" about a mode they didn't choose, and done / miss stay landed runs.
    const wreck = obj.course === run.course && isCrash(card);
    if (wreck) obs.play('daily-wreck');
    const r = wreck ? null : evaluate(obj, card, run.course, how);   // 0218: judged in the form that way of flying was shown
    // 0490: today met before this run. A later miss the same day is no miss: no "try again" (nor 0467's tier line) over a Daily
    // the title already shows done, and no daily-miss counted, so the per-goal miss rate reads only real misses.
    const held = r && !r.ok ? streakNow(loadStreak(), now()) : null;
    if (held?.doneToday) lines.push(`<p class="xr xr-daily ok" data-daily-line>Daily ✓ complete · streak ${held.streak}</p>`);
    else if (r) {
      // 0136: a finished Daily on its course is met (daily-done) or missed (daily-miss). daily-run meant a miss
      // before daily-miss existed; it is still counted on a miss for one release so the digest's history reads on.
      if (r.ok) obs.play('daily-done');
      else { obs.play('daily-miss'); obs.play('daily-run'); }
      obs.play(`daily-${r.ok ? 'done' : 'miss'}-${obj.id}`);   // 0384: which Daily, so the miss rate reads per goal
      let text, next = '';
      if (r.ok) {
        const before = loadStreak(), s = complete(before, now());
        // 0477: today stays the starter. Written first: if the streak's write then fails, the device still sees the starter,
        // never a met "Daily ✓" over a goal it didn't fly.
        if (obj.id === STARTER && !streakNow(before, now()).doneToday) saveStarterDay(now());
        saveStreak(s);
        text = first ? firstMetLine(obj, how, s.streak) : `Daily ✓ complete · streak ${s.streak}`;
        // 0137: the run that meets today's names tomorrow's (UTC), once: a Play again met the same day doesn't repeat it.
        if (!streakNow(before, now()).doneToday) {
          const t = objectiveFor(now() + DAY_MS);
          next = `<p class="xr xr-next" data-daily-next>${tomorrowLine(t, todayHow(t))}</p>`;
        }
      } else if (first) text = inviteLine(obj, how);   // 0459: an invitation, never redrawn by nextRun
      else if (isTierMiss(obj, r)) {
        // 0467: missed only on the tier (the Pro day flown on Assist). Retry keeps the tier and can never meet it, so the line
        // names the goal and one quiet button flies the day on its tier (as Play today's sets it); never "try again".
        text = tierLine(obj);
        if (o.daily) next = `<button type="button" class="btn link xr-tier" data-daily-tier>Try it on ${TIER[obj.tier]}</button>`;
      } else { text = missLine(obj, r, how); missed = { obj, r, how }; }   // 0139: what to change, in the words of how it was flown
      lines.push(`<p class="xr xr-daily${r.ok ? ' ok' : ''}" data-daily-line>${text}</p>${next}`);
    }
    render();   // the title's card under the sheet: where the challenge stands, the daily done, the streak
    if (!m || !lines.length) return vs;
    m.innerHTML = lines.join('');
    m.querySelector('[data-daily-tier]')?.addEventListener('click', (e) => {
      if (e.currentTarget.disabled) return;
      e.currentTarget.disabled = true;   // once: a double tap (or one during the break) counts and sets nothing twice
      obs.play('daily-start');   // the player chose the Daily here, as with Play today's (0136)
      // The player's own tier, not a challenge's borrowed one (0251: never saved); Advanced is kept, Assist steps up to the day's.
      const own = ch?.prevTier ?? o.getTier(), want = obj.tier && own === 'assist' ? obj.tier : own;
      if (ch?.prevTier) ch.prevTier = null;   // given back here, so Not now / Done has nothing to restore over it
      o.daily(obj.course, want);   // the tier is set as the sheet goes (0468: lent, not saved, to a one-thumb phone)
    }, { once: true });
    m.querySelector('[data-vs-send]')?.addEventListener('click', () => {
      // 0251: the recipient's run as the new challenge, with the dare: "Beat 84.5 on The Show · 360".
      const text = landedCard(card) ? `Beat ${card.total.toFixed(1)} on ${stuntName(card, { short: true })}` : dareText(card);
      o.share({ card, url: last?.card === card ? last.link : Promise.resolve(o.base), text });
    });
    return vs;
  }

  // The challenge link for a finished run (Share and Send it back carry it). Lossless when it fits the
  // target length; else the coarsest step that still flies the same verdict within a point (re-flown
  // here, and sent with the score it really scores); else the long lossless link (browsers take it);
  // else the plain address.
  async function prepare(run, card) {
    let initials = '';
    try { initials = localStorage.getItem('coldgas_initials') || ''; } catch { /* storage blocked */ }
    const src = { log: run.inputLog, course: run.course, score: card.total, tier: card.tier, initials };
    const url = (p) => challengeUrl(o.base, run.course, p);
    const exact = await encodeChallenge(src);
    if (exact.length <= VS_TARGET_CHARS) return url(exact);
    for (const step of COARSE_STEPS) {
      const log = coarsen(run.inputLog, step);
      if ((await encodeChallenge({ ...src, log })).length > VS_TARGET_CHARS) continue;
      const rp = await replayAsync(log, run.course);
      const c2 = rp.card();
      if (c2 && c2.verdict === card.verdict && Math.abs(c2.total - card.total) <= 1) return url(await encodeChallenge({ ...src, log, score: c2.total, tier: c2.tier }));
    }
    return exact.length <= VS_MAX_CHARS ? url(exact) : o.base;
  }
  // 0457: the sheet's NEXT RUN line arrives a beat after this one. When it names the aim, a missed Daily whose fix is the
  // aim drops its hint and keeps the number, so the sheet says "slide onto the amber dot" once (src/daily.js missLine).
  function nextRun(aims) {
    const el = missed && o.resultMount?.querySelector('[data-daily-line]');
    if (el) el.textContent = missLine(missed.obj, missed.r, missed.how, !!aims);
  }
  // What a Share of `card` links to (a promise: it may still be packing).
  const linkFor = (card) => (last?.card === card ? last.link : Promise.resolve(o.base));

  render();
  return {
    boot, ghost, race, results, nextRun, linkFor, render, refresh, fit,
    decoded: () => decoded,
    get active() { return armed; },
    // e2e
    get state() { return ch ? { state: ch.state, armed, initials: ch.dec.initials, score: ch.dec.score, course: ch.dec.course, tier: ch.dec.tier, name: ch.name || '' } : null; },
    decode: (url) => decodeChallenge(vsFromHash(String(url).replace(/^[^#]*/, ''))),
  };
}
