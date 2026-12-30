// COLD GAS — entry. Owns the state machine (title → countdown → live → results ⇄ replay), the
// fixed-step sim clock, and syncing the sim to the scene. Rendering lives in src/render/, the
// physics and judging in src/sim/ (pure, shared with the Worker).
// Latin subsets only: the copy is English, and every @font-face rule is inlined into index.html.
import '@fontsource/michroma/latin-400.css';
// Geist as one variable font (every weight from 200 to 500 in a single 29 kB latin file).
import '@fontsource-variable/geist/wght.css';
import '@fontsource/geist-mono/latin-400.css';
import './styles.css';
import * as THREE from 'three';
import { createStage } from './render/scene.js';
import { createPlumes } from './render/plumes.js';
import { createDirector } from './render/director.js';
import { aimCard, saveCamera, restoreCamera } from './render/card-shot.js';
import { cardFrame, overRow } from './card-moment.js';
import { landingImpact } from './render/impact.js';
import { createCrash } from './render/crash.js';
import { createSurfaceFx } from './render/surfaces.js';
import { makeGhost, ghostMat, wheelCenterY } from './render/cars.js';
import { createRun, stepRun, armAftermath, aftermathStep, aftermath, FRAME_EVERY, BODY_FRAME, BODY_STRIDE } from './sim/run.js';
import { freeWorld } from './sim/world.js';
import { physicsReady, physicsMemoryBytes } from './sim/engine.js';
import { loadPhysics } from './sim/engine-web.js';
import { DT, G, CAR, NOZZLES, WHEELS, bodyRates, worldPoint, newInput } from './sim/vehicle.js';
import { scoreRun, TIERS, WRECK_PCT } from './sim/judge.js';
import { createLandingHud } from './hud-landing.js';
import { hudPitch, createGWindow, tankBar, gasState } from './hud-telemetry.js';
import { createAutopilot } from './sim/autopilot.js';
import { COURSES, surface } from './sim/courses.js';
import { siteFloor } from './sim/complex.js';
import { SPEC } from './sim/spec.js';
import { bindInput, sample, sampleThumb, thumb, usingTouch, getNozzlePad, onDevice, lastDevice, resetInput, freshRun, pollPads, heldState, driving as drivingSettings, setDriving, onDriving, drivingState, onPadY, onPadA } from './input.js';
import { LEVEL_INFO } from './driving.js';
import { isCrash, nextStreak, offerRookie, rookieWhy, loadStreak, saveStreak } from './rookie.js';
import { loadPerf, savePerf, record, decide, outcomeOf, afterChange, coachLive, loadFlown, saveFlown, loadAdapt, saveAdapt, TIER_WORDS, factorText, stepDownBanner, offerWords } from './adapt.js';
import { deviceOf, howtoRows, pauseRows, deviceTitle, pickPointer, pointerAims, livePointer, coachWords, tipFor, controlsLine } from './pointer.js';
import { createPoseLerp, createBodiesLerp } from './render/interp.js';
import { newReplayPose, sampleReplay, stepReplayClock, slowTarget } from './render/replay.js';
import { createClipRecorder, clipSupport, clipWindow } from './share-clip.js';
import { thumbStage, THUMB, ON_DOT_TICKS } from './onethumb.js';
import { hangLeft, hangCount, withCount, HANG_COUNT_S } from './hang.js';
import { hangDay, dailyWaitCue, dailyWaiting } from './hang-daily.js';
import { padState, padWords } from './thumb-words.js';
// 0121 thumb mastery (own modules): the one-thumb touchdown sight on the pad, and the medals row.
import { mountThumbAim } from './thumb-aim.js';
import { showMedals, hideMedals, getMedals, titleBest, isNewBest } from './medals.js';
import { newGuide, guideStep, guideWords, guideMode, resumeFrom, wreckLine, cueStale, leanPress, LEAN_FLOOR, LEAN_RING } from './guide.js';
import { newIdle, idleStep } from './idle-nudge.js';
import { FIRST_COUNT, runLengthLine } from './run-length.js';
import { settings as touchSet, setSetting, onSettings, buzz, hasHaptics, enableTilt, disableTilt, calibrateTilt, tiltSeen, tiltSteer } from './touch-settings.js';
import { wallProgress, INPUT_KEYS } from './sim/run.js';
import { initAudio as initAudio0, updateAudio as updateAudio0, thud as thud0, setMuted, isMuted, chime as chime0, settle as settle0, crowd as crowd0, suspendAudio, resumeAudio, audioState, splash as splash0, setSurfaces as setSurfaces0 } from './audio.js';
import { syncWake, wakeHeld } from './wake.js';
import { createUI, crashStep } from './ui.js';
import { initFocusTrap } from './focus-trap.js';
import { wireUnitToggles, unitText } from './units.js';
import { toast } from './toast.js';
import { createComeback } from './comeback.js';   // [comeback] challenge links + the daily jump (src/comeback.js)
import { deviceObjective, evaluate as dailyEval, dailyCoach, dailyItems, dailySwapsHold, loadStreak as loadDaily, streakNow } from './daily.js';
import { withDeadline, lazyOnce, reimport, judgesOverran } from './net.js';
import { loadAI, aiLabel } from './ai/config.js';
import { packFrames, ghostAt, isBetter, newGhostPose, loadBest, saveBest, ghostEnabled, setGhostEnabled } from './ghost.js';
import { obs, guard, deviceClass } from './obs/index.js';
import { installHeal } from './obs/heal.js';
import { createRunEnd } from './obs/run-end.js';
import { createTitleLeave } from './obs/title-leave.js';
import { createAds } from './ads.js';
import { forgeWanted } from './render/forge-registry.js';
import { createPacer } from './pace.js';
import { pickDeviceTier, pickAA, deviceKind, readDevice, isIOS } from './gfx-tier.js';
import { readFold, drastic } from './fold.js';
import { refitHudMode } from './hud-mode.js';
import { deckOn, runUp } from './render/deck-look.js';
import { track, createInsights } from './insights.js';
import { createFunnel } from './metrics/funnel.js';
import { createInstallHint } from './install-hint.js';
import { ON_PORTAL } from './portal/flag.js';
import { createWedge, WEDGE_IDLE } from './wedge.js';
import { createZoomHold } from './zoom-hold.js';

// The rigid-body engine's WASM (src/sim/engine.js), asked for before anything heavy starts: it
// streams and compiles off the main thread while the stage builds (1.2 MB gzip, after first paint).
// The run's own modules (src/later.js: the coach, the drills, the instruments, the judges' settings, the share card,
// the board's client, the sheet's Post, the landing's beat) are their own chunk, asked for beside it, so the title's
// entry chunk is smaller (0053). A run waits on both (whenPhysics, gameReady).
let late = null;
// (`late` is set once lateIn has wired it, so a throw there leaves the chunk asked for again, never half-wired.)
const loadLate = lazyOnce((failed) => lazyChunk(failed, () => import('./later.js')).then((m) => { if (!late) { lateIn(m); late = m; } return m; }));
loadLate().catch(() => {});   // asked for now, beside the WASM; a start asks again after a failure (physics())
const physicsLoad = loadPhysics();   // the stage's, the ghosts' and the ads' wait: a failed run chunk never holds them
physicsLoad.catch(() => {});
const params = new URLSearchParams(location.search);
const device = readDevice();
const coarse = device.coarse;
// 0504: the share's clip (src/share-clip.js). Asked at each results: a recorder, captureStream, a share sheet that takes a
// video file; never under Save-Data or reduced motion, nor while the resolution governor is shedding (two hitching windows
// in a row, on the way to a step down, or a step down in the last minute).
const governorShedding = () => { const g = obs.governor; return !!g && (g.bad >= 2 || performance.now() - g.lastDown < 60_000); };
const shareClip = createClipRecorder({
  support: () => clipSupport({ MR: globalThis.MediaRecorder, canvasProto: globalThis.HTMLCanvasElement?.prototype, nav: navigator,
    saveData: device.saveData, reducedMotion, shedding: governorShedding(), makeFile: (p, n, o) => new File(p, n, o) }),
});
// Graphics defaults per device (src/gfx-tier.js): one look everywhere (0097). Desktops, phones and
// tablets start 'high'; only a phone reporting ≤ 2 GB starts 'low'. ?gfx= overrides.
// [obs] …then this device's own history (src/obs/ledger.js) moves it: down after a bad session, back up
// after several smooth ones. The reason shows in For nerds → Health.
const devicePick = pickDeviceTier(device);   // data saver starts 'low' too (0084)
let tier = obs.boot({ forced: params.get('gfx'), deviceTier: devicePick.tier, deviceReason: devicePick.reason }).tier;   // one down if the context needed a second ask (0179)
obs.init({ deviceClass: deviceClass(navigator, coarse, deviceKind(device)) });
// Audio is a breaker-guarded subsystem: if it throws, the game goes quiet instead of stopping.
const splashSound = guard('audio', splash0), setSurfaces = guard('audio', setSurfaces0);
const initAudio = guard('audio', initAudio0), updateAudio = guard('audio', updateAudio0), thud = guard('audio', thud0), chime = guard('audio', chime0), settle = guard('audio', settle0), crowd = guard('audio', crowd0);
// The audio graph is built on the first touch, click or key anywhere (a user gesture, so the
// context may start), not inside the Jump tap: building it can take a long task of its own. Every
// later gesture brings back a context that stopped (iOS 'interrupted' too), unless it should be quiet.
let lastGesture = performance.now();
// On a portal also touchend and click: iOS lets an AudioContext resume only in one of those (CrazyGames' requirements).
// pointerup too (0090): a touch gives the page its user activation on the lift, not the press, so a phone's first tap
// builds the graph there (src/audio.js waits for an activation).
for (const ev of ON_PORTAL ? ['pointerdown', 'pointerup', 'keydown', 'touchend', 'click'] : ['pointerdown', 'pointerup', 'keydown']) {
  addEventListener(ev, (e) => {
    if (e.repeat) return;
    lastGesture = performance.now();
    if (audioState() === 'none') initAudio();
    syncLife(true);   // inside the gesture: resumes only if it shouldn't be quiet
  }, { capture: true, passive: true });
}

let canvas = document.getElementById('stage');   // the stage's own after createStage (a retry may replace it, 0179)
let stage;
try {
  // [stage] ?course=wall|lineup practises one stunt; the Show (one flight off the Wall) is the default.
  stage = createStage(canvas, { tier, course: ['wall', 'lineup'].includes(params.get('course')) ? params.get('course') : 'show',
    aa: pickAA({ tier, touch: coarse || isIOS(device) }),
    backdrop: obs.breaker('rocket').allow(), onBackdropError: (err) => obs.fail('rocket', err),
    warm: params.get('warm') === '1' ? true : null });   // [stage] ?warm=1: warm the other courses even on software GL (e2e)
  canvas = stage.canvas;
  // [obs] 0179: the first context was refused and the plain second ask was given: the game runs a tier down (even
  // over a forced ?gfx=), and the beacon counts it as rec:webgl:ok, never as the webgl error a lost visit sends.
  if (stage.retried) {
    tier = obs.tier = stage.tier;
    obs.tierReason = 'the first WebGL context was refused; asked again plainly, a tier down'; obs.tierFrom = 'webgl-retry';
    if (obs.session) obs.session.tier = tier;
    obs.recovery('webgl', true, `context asked again without MSAA or a power preference: ${tier}`);
  }
} catch (err) {
  console.error(err);
  obs.error('webgl', err);
  // 0179: both asks refused. The beacon's recovery row ({ kind: 'webgl', ok: false }) is what says this was the second.
  if (err?.retried) obs.recovery('webgl', false, 'retried: true; context refused twice');
  obs.flush('boot', { force: true });
  document.body.insertAdjacentHTML('beforeend', '<p class="noscript">COLD GAS needs WebGL. Try a current browser.</p>');
  throw err;
}
const { scene, camera, hero } = stage;
// [stage] the other courses are warmed only on the title: a run's or a drive's frames need the time (0046).
stage.warmGate = () => S.mode === 'title' && !S.paused;
// Runs wait for the engine (a beat on a cold load, nothing after). Only the latest start asked for
// while it loads goes ahead, and only if nothing else happened meanwhile: every mode change (and
// opening Free Drive or the Sandbox) retires the token, so a Start tapped during the load can't fire
// later into a drive, and several taps start one run.
const physics = () => Promise.all([loadPhysics(), loadLate(), stage.ready]).catch((err) => { console.error(err); ui.cue_('The physics engine couldn’t load', 2400); throw err; });
let startToken = 0;
// While a start waits, the button the player pressed says so (0154): "Starting…" over its label (CSS, so it can't
// change size), aria-busy, and one polite status line, until the run begins, the start is retired or the load fails.
// On a phone over cellular that wait is 10 s and more after the 1.2 s cue has gone (0053). Which button: the one the
// player just pressed if it's still on screen (Jump, Play today's, Take the challenge, Watch the reference, a drill;
// the daily card's button found again if the card redrew it under the tap), else Jump if it's on screen (a deep link,
// or the how-to card's button, which closes as the start is asked for).
let pendingBtn = null, pressed = null, pressedAt = -1e9;
// 0168: the empty board's Jump closes the board under the finger; a quick second tap of a double-tap must not land on what
// was under it (the how-to card's Got it, or a title control). Registered first, so nothing else sees that tap.
let boardJumpAt = -1e9;
addEventListener('click', (e) => {
  if (e.isTrusted && performance.now() - boardJumpAt < 400 && !e.target?.closest?.('[data-board-jump]')) { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);
// The press owns "Starting…" for its whole click task, however long its own handlers run (Play today's on another course builds
// that set first: 1+ s on a slow phone), and for a second after the task ends (a start that waits on a promise).
addEventListener('click', (e) => {
  const b = e.target?.closest?.('button');
  if (b) { pressed = b; pressedAt = Infinity; setTimeout(() => { if (pressed === b) pressedAt = performance.now(); }, 0); }
}, true);
const startSay = document.querySelector('[data-start-say]');
const shown = (el) => (el?.getClientRects().length ? el : null);
function pendingTarget() {
  if (pressed && performance.now() - pressedAt < 1000) {
    if (pressed.isConnected) { if (shown(pressed)) return pressed; }
    else {
      const again = ['data-daily-play', 'data-vs-take'].find((a) => pressed.hasAttribute(a));
      if (again && shown(document.querySelector(`[${again}]`))) return document.querySelector(`[${again}]`);
    }
  }
  return shown(document.querySelector('[data-start]'));
}
function setPendingStart(on) {
  if (pendingBtn) { pendingBtn.removeAttribute('data-pending'); pendingBtn.removeAttribute('aria-busy'); pendingBtn = null; }
  const b = on ? pendingTarget() : null;
  if (b) { pendingBtn = b; b.setAttribute('data-pending', ''); b.setAttribute('aria-busy', 'true'); }
  if (startSay) startSay.textContent = on ? 'Starting…' : '';
}
const cancelPendingStart = () => { startToken++; if (pendingBtn || startSay?.textContent) setPendingStart(false); };
function whenPhysics(fn) {
  return (...args) => {
    cancelPendingStart();
    if (gameReady()) return fn(...args);
    const token = startToken;
    ui.cue_('Loading physics', 1200);
    setPendingStart(true);
    physics().then(() => { if (token === startToken) { setPendingStart(false); fn(...args); } })
      .catch(() => { if (token === startToken) setPendingStart(false); });
  };
}
const ui = createUI();
// The landing's beat (0199, src/beat.js): a landed run's verdict, its score counting up and the judges' cards going
// up one by one, over the live scene, before the sheet. Its numbers are the card's (closeCard); a tap skips it.
const beatRoot = document.querySelector('[data-beat]');
let beat = null;   // created with the run's chunk (lateIn, src/later.js): it only ever plays at a run's end
let beatShown = false;   // this run's beat has played: its sheet opens on the final score, without a second count
// The modal sheets hold focus while they're up and hand it back when they close (0054, src/focus-trap.js).
initFocusTrap([ui.screens.pause, ui.screens.controls, ui.screens.howto, ui.screens.assist, ui.screens.board,
  document.querySelector('[data-drive-pause]'), document.querySelector('[data-ai-modal]')]);
// Units (src/units.js): US by default, metric a tap away on any unit readout, or U.
wireUnitToggles();
// Every HUD instrument answers a tap: peak G, burn time, splits, attitude, the valves, the damage map.
// (Created when src/later.js is in: lateIn. A run never starts before it.)
let instruments = { close() {} };
// src/later.js is in (0053): what it carries that the page wires up once.
function lateIn(m) {
  beat = m.createBeat(beatRoot, { chime, settle, crowd, buzz });
  instruments = m.createInstruments(ui, { getRun: () => S.run });
  // Post to the board from the sheet (src/post.js): eligible for the player's own landed jump, not a wreck (0204), the
  // reference or a drill. The Worker scores it from the run's telemetry; the client never sends a score.
  poster = m.createPost({
    ctx: () => ({ run: S.run, card: S.card, eligible: m.postEligible(S) }),
    onLeaveOpen: () => { if (S.peek) peek(false); ui.openMore(false); },   // 0199: the calm sheet shows its Post with the question
    onLeavePost: () => theatreMod?.dockCall(),   // the sheet, to see the post land
  });
}
// The engine, the run's chunk and the stage all in: what whenPhysics and the e2e's __coldgas.physicsReady() wait on. The
// stage (stage.ready: the first frame is next) since 0053: its boot waits on the GPU between tasks now, so the engine can
// be up first, and a Jump must not start its countdown over a stage that hasn't faded in yet.
let titleDrawn = false;
const gameReady = () => physicsReady() && !!late && titleDrawn;

// The car's root sits at the physics centre of mass; the model hangs below it.
const carRoot = new THREE.Group();
hero.group.position.y = -hero.comY;
carRoot.add(hero.group);
scene.add(carRoot);
// The ghost of your best run rides alongside in the next attempt (src/ghost.js).
const ghostRoot = new THREE.Group();
const ghostModel = makeGhost(hero);
ghostModel.position.y = -hero.comY;
ghostRoot.add(ghostModel);
scene.add(ghostRoot);
ghostRoot.visible = false;   // its shader is still warmed with the scene's (stage.ready), so "Go" doesn't hitch
// The reference's ghost, warm-tinted, rides alongside too (in practice it starts exactly where you
// do). Same shader as the best-run ghost, so nothing new to compile.
const refGhostMat = ghostMat.clone();
refGhostMat.color.set(0xffd2a1);
const refGhostRoot = new THREE.Group();
const refGhostModel = makeGhost(hero);
refGhostModel.traverse((o) => { if (o.isMesh) o.material = refGhostMat; });
refGhostModel.position.y = -hero.comY;
refGhostRoot.add(refGhostModel);
scene.add(refGhostRoot);
refGhostRoot.visible = false;
const plumes = createPlumes(scene, carRoot, { maxMist: tier === 'low' ? 500 : tier === 'mid' ? 900 : 1800 });
const director = createDirector(camera);
// The landing HUD and its touchdown marker (src/hud-landing.js).
// Leaving the green band is a warning you can feel: one buzz (Android), once per change for the worse.
const landing = createLandingHud({ scene, onStatus: (s, prev) => { if ((s === 'amber' && prev === 'green') || (s === 'red' && prev !== 'red' && prev)) buzz('warn'); } });
// Crashes: sparks, chips, dents, torn-off parts, lamps, shake, slow motion, the crash cut and the
// crunch, all keyed to the sim's impact events (src/render/crash.js).
const crash = createCrash({ scene, hero, carRoot, director, tier,
  course: () => (S.mode === 'drive' && fd() ? fd().course : stage.course), floor: () => (S.mode === 'drive' && fd() ? fd().floor : 0) });
// A set's water and mud (0340): the splash-down, the wake and the mud off the tyres, from the car as drawn (live and
// replay), with its sound and, on a phone, its buzz (src/render/surfaces.js).
const surfFx = createSurfaceFx(scene, { tier });
let mudBuzzT = 0;
function surfaces(dt, pos, quat, vel, course, live) {
  const e = surfFx.update(dt, pos, quat, vel, course);
  setSurfaces(e.mud, e.water);
  if (e.splash > 0) {
    splashSound(e.splash);
    if (live) buzz('splash');
    if (!reducedMotion) director.shake(0.1 + 0.25 * e.splash);
  }
  if (live && e.mud > 0.2 && (mudBuzzT -= dt) <= 0) { mudBuzzT = 0.45; buzz('mud'); }
}

// --- State -------------------------------------------------------------------------------
const S = {
  mode: 'title',          // title | countdown | live | results | replay | drive (Free Drive, src/drive/)
  run: null, autopilot: null, card: null, words: null,
  assist: true, acc: 0, countT: 0, doneT: 0, paused: false,
  replayT: 0, replaySlow: 1, prevPhase: '', time: 0,   // the replay's clock (src/render/replay.js)
  impacts: 0, impact: null,   // touchdowns this run, and the last one's cues (src/render/impact.js)
  idleThrottles: new Float64Array(NOZZLES.length),
  tier: 'assist',             // flight tier for the next run: assist | pro | advanced (src/sim/judge.js TIERS)
  flyTier: 'assist',          // the tier of the run on screen: latched at its start, never changed mid-run (0079)
  drill: null, slowmo: 1, freezeT: 0, coach: null,   // practice (src/practice.js)
  countLen: 3,                // the countdown: 3 s from the title, 1 s on a retry (READY · GO)
  attempts: {},               // runs flown this session, per course (the results' "Run 4")
};
// The page knows the mode, so the quick Retry / Home buttons show only where they belong.
// Marquee (src/ads.js): declared before anything can change the mode (setMode syncs the rewarded button).
const ads = createAds({ mode: () => S.mode });
const insights = createInsights({ mode: () => S.mode });   // 0222: Box Office off the wire in a run (before the funnel: its pagehide lets the held events out first)
// The Phase 2 funnel (0245, src/metrics/): this device's counters and Box Office's events, queued and sent only on the
// title, the results or the page going (setMode, below; pagehide), never from a frame.
const funnel = createFunnel({ send: track });
funnel.session();
// 0171: "Add to Home Screen", once, after a second landed run. Made now: Chromium's beforeinstallprompt fires soon after load.
const installHint = createInstallHint({ el: document.querySelector('[data-install-hint]'), play: (n) => obs.play(n) });
addEventListener('pagehide', () => funnel.flush());
document.addEventListener('visibilitychange', () => { if (document.hidden) funnel.flush(); });
// first_input: the page's first touch, key or pad press that reaches the car (a live run of the player's own) or the
// title's primary action (Jump, Take the challenge, Play today's, an empty board's Jump). Capture: before anything else can swallow it.
const PRIMARY = '[data-start], [data-vs-take], [data-daily-play], [data-board-jump]';
const firstInput = (e) => {
  if (e.repeat) return;
  const live = S.mode === 'live' && !S.paused && !S.autopilot;
  if (!live && !e.target?.closest?.(PRIMARY)) return;
  funnel.input(performance.now());
  removeEventListener('pointerdown', firstInput, true); removeEventListener('keydown', firstInput, true);
};
addEventListener('pointerdown', firstInput, true);
addEventListener('keydown', firstInput, true);
const rerollBtn = document.querySelector('[data-reroll]');
let rerolled = null;
const titleLeave = createTitleLeave(obs.play);   // 0143: below, with its wiring
const RUN_MODES = new Set(['countdown', 'live', 'drive']);   // 0100: the modes that take no pinch-zoom
// 0503: a countdown begun pinch-zoomed in waits for a pinch-out (src/zoom-hold.js); leaving the countdown lets go.
const zoomHold = createZoomHold({ body: document.body, line: document.querySelector('[data-zoom-hold]'), viewport: window.visualViewport });
const setMode = (m) => { if (m !== S.mode) cancelPendingStart(); if (m !== 'countdown') zoomHold.release(); titleLeave.mode(m); if (m !== 'results') peek(false); if (m !== 'results' && m !== 'replay') shareClip.cancel(); if (m !== 'live') endBeat(); S.mode = m; document.body.dataset.mode = m; if (m !== 'results') syncReroll(); ads.sync(); insights.sync(); swapForged(); if (m === 'title' || m === 'results') funnel.flush(); };
// The forge's models (0211): fetched after the title is up (below), swapped into the parked rows at the next change to the
// title or to a countdown (a cut the player already sees), never under a still title, in a run, its results (a dent would be
// lost) or its replay. A course built after they land is built with them (src/render/scene.js lineup).
let forgedPending = false;
const forgeOn = forgeWanted();   // read at boot: the title cleans the address bar (toTitle)
const forgeAsked = /[?&]forge=1/.test(location.search);   // asked for by name (review, audits): swap as soon as they land
// The row's forged parts built ahead of the swap, one car a slice (src/render/scene.js prepareForged), so the cut that
// swaps them (the first Jump's tap, often) only moves children. An idle slice with a deadline: SwiftShader's frames
// leave no idle time (docs/LESSONS.md, 2026-10-29).
const prepareForged = () => new Promise((done) => {
  const next = (f) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(f, { timeout: 400 }) : setTimeout(f, 50));
  // Only between runs (the title, the results): a run or its countdown waits, never paying a clone in its frames.
  const step = () => {
    if (S.mode !== 'title' && S.mode !== 'results') { setTimeout(step, 500); return; }
    try { if (stage.prepareForged?.()) { next(step); return; } } catch { /* the swap builds it then */ }
    done();
  };
  next(step);
});
function swapForged() {
  if (!forgedPending || (S.mode !== 'title' && S.mode !== 'countdown')) return;   // (setMode calls this on every change)
  forgedPending = false;
  stage.useForged?.();
}
try {
  const saved = localStorage.getItem('coldgas_tier');
  S.tier = TIERS[saved] ? saved : localStorage.getItem('coldgas_assist') === '0' ? 'pro' : 'assist';
} catch { /* storage blocked */ }
S.assist = S.tier === 'assist';
S.flyTier = S.tier;
// A run's tier is the one in effect at its start: the picker, Rookie mode and Adapt to me change S.tier
// (the next run); everything a run flies, scores and posts reads S.flyTier.
const inRun = () => S.mode === 'live' || S.mode === 'countdown';
const runTier = () => (inRun() ? S.flyTier : S.tier);
function latchTier() { S.flyTier = S.tier; ui.screens.hud.dataset.tier = S.flyTier; }
// One ghost per course, loaded on first use.
S.ghosts = {}; S.ghostOn = ghostEnabled();
const ghostLoads = {};
const ghostLoaded = (course) => (ghostLoads[course] ??= loadBest(course).then((g) => { if (g && isBetter(S.ghosts[course], g)) S.ghosts[course] = g; }));
ghostLoaded(stage.course);
const gpose = newGhostPose();
// Shown only in your own live runs; it fades out where it overlaps the car (the start line).
// It rides on the same fractional tick the car is drawn at (src/render/interp.js: the previous tick's
// pose toward this one's), so the two glide together at 120/144 Hz instead of the ghost stepping.
function syncGhost() {
  const live = (S.mode === 'live' || S.mode === 'countdown') && !S.autopilot;
  const vsGhost = comeback.ghost(S.run?.course);   // [comeback] a challenger's run rides as the ghost, in place of your best
  const best = vsGhost || S.ghosts[S.run?.course];
  const tick = live && S.run ? (S.mode === 'live' && S.run.tick > 0 ? S.run.tick - 1 + Math.min(1, S.acc / DT) : S.run.tick) : 0;
  ghostRoot.visible = live && (S.ghostOn || !!vsGhost) && !!best && !best.ref && ghostAt(best, tick, gpose);
  if (ghostRoot.visible) placeGhost(ghostRoot, ghostMat);
  refGhostRoot.visible = live && S.ghostOn && !vsGhost && ghostAt(refGhost(S.run.course, true), tick, gpose);
  if (refGhostRoot.visible) placeGhost(refGhostRoot, refGhostMat);
}
function placeGhost(root, mat) {
  root.position.set(gpose.x, gpose.y, gpose.z);
  root.quaternion.set(gpose.qx, gpose.qy, gpose.qz, gpose.qw);
  const d = root.position.distanceTo(carRoot.position);
  mat.opacity = 0.18 * Math.min(1, Math.max(0, (d - 1.5) / 2.5));
}
// The reference flight's frames, once per course: ≈3,450 engine ticks, 0.13 s on a desktop and
// ≈0.7 s on a phone. Flown in the background on the title (precomputeRefGhosts, ≤ 5 ms slices), so
// the first Jump starts at once; `peek` asks without flying (the ghost shows once it's ready). A
// drill asks without peeking and finishes the flight there and then if it isn't done.
const refGhosts = {}, refFlights = {};
function refFly(course, budgetMs) {
  const fl = (refFlights[course] ??= { run: createRun(course), ap: createAutopilot(course) });
  const { run, ap } = fl, t0 = performance.now();
  while (run.phase !== 'done') {
    for (let i = 0; i < 8 && run.phase !== 'done'; i++) stepRun(run, ap(run));
    if (performance.now() - t0 >= budgetMs) break;
  }
  if (run.phase !== 'done') return;
  refGhosts[course] = packFrames(run.frames, scoreRun(run.t).total, true, course);
  delete refFlights[course];
}
function refGhost(course, peek = false) {
  if (!course) return null;
  if (!refGhosts[course] && !peek) refFly(course, Infinity);
  return refGhosts[course] || null;
}
// The HUD's (and the touch controls') first style and layout, done once on the title while they're
// invisible: the first time they appear costs ≈40–60 ms on a 4×-throttled CPU (fonts, glyphs, a
// big subtree), which used to land in the Jump tap's frame. Caches persist once they're hidden again.
function warmHud() {
  if (S.mode !== 'title') return;
  for (const el of [ui.screens.hud, ui.touch]) {
    if (!el?.hidden) continue;
    el.style.visibility = 'hidden'; el.hidden = false;
    void el.offsetHeight;
    el.hidden = true; el.style.visibility = '';
  }
}
// Between frames on the title (and the countdown and results, which don't step the sim), the
// course on show first. Never during a live run or a drive: their frames need the time.
async function precomputeRefGhosts() {
  await Promise.all([stage.ready, physicsLoad]);
  warmHud();
  const idle = () => S.mode === 'title' || S.mode === 'countdown' || S.mode === 'results' || S.mode === 'replay';
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (;;) {
    const course = !refGhosts[stage.course] ? stage.course : ['show', 'wall', 'lineup'].find((c) => !refGhosts[c]);
    if (!course) { scheduleSpare(); return; }
    if (idle()) refFly(course, 5);
    await (idle() ? (globalThis.scheduler?.yield?.() ?? wait(0)) : wait(250));
  }
}
precomputeRefGhosts().catch((err) => console.warn('reference ghost', err));

// The next run's engine world, built while nothing flies: the Jump tap takes it instead of building
// one (≈35 ms on a 4×-throttled CPU, most of it the deck's trimesh, which CI's slower runner put past
// the tap's 150 ms bar on top of the HUD's first layout). A fresh createRun is the same whenever
// it's built, so a spare run starts bit-identically. One at a time, for the course on show.
let spareRun = null, sparePending = false;
function freeSpare() {
  if (spareRun) freeWorld(spareRun.car.world);
  spareRun = null;
}
function scheduleSpare() {
  if (sparePending) return;
  sparePending = true;
  const build = () => {
    sparePending = false;
    const idle = S.mode === 'title' || S.mode === 'results' || S.mode === 'replay';
    if (!idle || !physicsReady() || drive?.active || sandbox?.active || !refGhosts[stage.course]) return;
    if (spareRun?.course === stage.course) return;
    freeSpare();
    try { spareRun = createRun(stage.course); } catch (err) { spareRun = null; console.warn('spare run', err); }   // after a trap: the tap builds it
  };
  // Idle only, no deadline: a page that never idles (a replay on a slow phone) builds at the tap as before.
  if (typeof requestIdleCallback === 'function') requestIdleCallback(build); else setTimeout(build, 250);
}
function takeRun(course) {
  const run = spareRun?.course === course ? spareRun : null;
  if (run) spareRun = null; else freeSpare();
  return run || createRun(course);
}

const rates = { x: 0, y: 0, z: 0 };
const zeroVel = new THREE.Vector3();

function placeOnPad() {
  const tp = stage.titlePose();   // [stage] the course decides where the car sits on the title
  carRoot.position.set(tp.x, hero.comY, tp.z);
  carRoot.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), tp.yaw);
  for (const w of hero.wheels) { w.pivot.position.y = w.baseY; w.pivot.rotation.y = 0; }
}

function syncCar(pos, quat, comps, spins, steer) {
  carRoot.position.set(pos.x, pos.y, pos.z);
  carRoot.quaternion.set(quat.x, quat.y, quat.z, quat.w);
  for (let i = 0; i < 4; i++) {
    const w = hero.wheels[i];
    w.pivot.position.y = wheelCenterY(comps[i], CAR.restLen, i);
    w.spin.rotation.x = spins[i];
    if (i < 2) w.pivot.rotation.y = steer;
  }
}

// --- Flow --------------------------------------------------------------------------------
// Everything layered over the stage that belongs to the last run: the judges' theatre (and its
// call), the AI settings sheet, cues. A restart, a new run or the title clears it all at once.
let panelAbort = null, poster = null;
function closeOverlays() {
  panelAbort?.abort(); panelAbort = null;
  const th = document.querySelector('[data-theatre]');
  th.hidden = true; th.classList.remove('on', 'out');
  const ai = document.querySelector('[data-ai-modal]');
  if (ai && !ai.hidden) ai.hidden = true;
  poster?.hideLeave();
  poster?.cancelRank();   // the sheet is going: the rank it would get (0141) can't hold the network into a run
  S.paused = false;
  ui.clearCue();
  instruments.close();
}

// The run's engine world goes back as soon as the run is left (a finished run already freed it;
// freeWorld is idempotent): retry mid-run, Home, a drill, a double-tapped Start each used to leak one.
function disposeRun() {
  quitRun();
  if (S.run?.car?.world) freeWorld(S.run.car.world);
}
// The players' funnel (0130): a Jump run counts `run` as it starts and exactly one of run-landed, run-wrecked
// (its card) or run-quit (left before its card: every way out of a run passes disposeRun, or the page goes).
// Once the run's card is decided (its end, before the aftermath's ≈1.4 s and the sheet) it is landed or wrecked:
// a Retry, Home or a closed tab in the aftermath isn't a quit. 0138: the decided card also counts how the run was
// flown (ctl-*, fly-*) and a wreck what wrecked it (wreck-*, the coach's first finding): src/obs/run-end.js.
const runEnd = createRunEnd(obs.play, (run, card) => late?.coach(run.inputLog, run.course, card).items ?? [], undefined, (k) => obs.markEnd(k));
// How it was flown is taken as its card is decided (closeCard), before a Retry's key or a mouse on Home can change it.
function settleRun(left, now = false) {
  runEnd.settle(S.run, S.card, left, S.cardHow, now);
}
const quitRun = () => settleRun(true);
obs.beforeLeave(() => settleRun(true, true));   // the page going: the cause re-flown now, onto its last beacon
// A visit that ends on the title (0143, src/obs/title-leave.js): Jump tapped (jump-tap), and the page gone (pagehide or
// hidden) never past the title this load (title-left + why: the how-to card, a start still waiting, the title not drawn
// yet, or nothing); taken back (title-back) if that load then plays after all. setMode tells it every mode.
stage.ready.then(() => { titleDrawn = true; titleLeave.drawn(); }, () => {});
// 0445: the title's dwell runs on the page's visible clock.
titleLeave.visible(!document.hidden);
document.addEventListener('visibilitychange', () => titleLeave.visible(!document.hidden));
obs.beforeHide(() => titleLeave.leave({ mode: S.mode, howto: !ui.screens.howto.hidden, starting: !!pendingBtn || !!startSay?.textContent, drawn: titleDrawn }));

// Back to the title from anywhere, Free Drive and the Sandbox included (heal's escalation calls it
// too). Their exit() calls back into toTitle (onExit): the guard keeps that from recursing.
let leaving = false;
function toTitle() {
  if (!leaving) {
    leaving = true;
    try {
      if (sandbox?.active) sandbox.exit();
      if (drive?.active) drive.exit(); else drive?.closePicker();
    } catch (err) {
      console.error(err);
    } finally {
      leaving = false;
    }
    // Whatever a broken exit left behind, the title has no driving chrome.
    document.body.classList.remove('driving');
  }
  cancelPendingStart();
  closeOverlays();
  disposeRun();
  setMode('title'); S.run = null; S.drill = null;
  giveBackTier();   // 0468: the sheet's Pro lent to one thumb is for the Daily only
  ui.only('title');
  S.titleSync?.();   // the event's line and your best on it (set once the title is wired, below)
  S.taste = false;
  syncFirstTitle();
  drillBar.hidden = true;
  landing.show(false);
  getNozzlePad().show(false);
  ui.touch.hidden = true;
  ui.clearCue(); ui.countdown(0);
  plumes.clear();
  crash.reset();
  surfFx.reset();
  placeOnPad();
  scheduleSpare();
  history.replaceState(null, '', stage.course === 'show' ? location.pathname : `${location.pathname}?course=${stage.course}`);
}

const startRun = whenPhysics(startRunNow);
function startRunNow(kind = 'jump', quick = false) {
  closeOverlays();
  initAudio();
  warmJudges();   // at the latest as a run starts (a deep link never idles on the title)
  disposeRun();
  // Armed for its aftermath: when it ends, the car finishes its crash before the results (0062).
  S.run = armAftermath(takeRun(stage.course)); S.after = false; S.drillSnap = null;
  S.autopilot = kind === 'reveal' ? createAutopilot(stage.course) : null;
  S.runKind = kind;   // the reference jump never counts toward Rookie mode's streak (0074)
  S.tasteT = 0;
  if (kind !== 'reveal') S.taste = false;   // a Retry or a Jump from inside the taste is the player's own run
  S.jumpN = null;
  if (kind === 'jump') { obs.play('run'); titleLeave.ran(); runEnd.start(S.run); S.jumpN = funnel.jumpStart(stage.course, S.tier); }   // the players' funnel (src/obs: counts only; Box Office: src/insights.js)
  latchTier();
  // 0468: the controls this run is flown on, against the last Jump's: a change says so at the countdown, and a tip worded for
  // other controls is dropped (the sheet's "Try it on Pro" takes one thumb to the full pad).
  const how = pointerCtx(stage.course, S.flyTier);
  const switched = kind === 'jump' ? controlsLine(S.lastHow, how, { short: innerHeight < 480 }) : '';
  if (kind === 'jump') S.lastHow = how;
  S.adaptNow = null;
  // Live pointers on the cue line (0079): a new player's first runs, or while Adapt to me says they're struggling.
  S.coachLive = kind === 'jump' && coachLive(S.perf, S.flown, S.adapt);
  // 0248: a newcomer's Jump is taught as it's flown (src/guide.js), from the step the last attempt missed on this event.
  if (S.guideCourse !== stage.course) { S.guideFrom = 0; S.guideCourse = stage.course; }
  S.guide = kind === 'jump' && firstRun() && !guideSkipped() ? newGuide(stage.course, S.guideFrom) : null;
  S.guideWreck = '';
  S.guideSaid = ''; S.guideHtml = '';
  S.released = false; S.drill = null; S.freezeT = 0; S.coach = null;
  // 0491: today's hang Daily, not met yet, on this course: the ledge counts its wait before it calls for the tap.
  S.hangDay = kind === 'jump' ? hangDay(deviceObjective(Date.now()), stage.course, streakNow(loadDaily(), Date.now()).doneToday) : null;
  ghostLoaded(stage.course);   // the reference ghost is flown on the title (precomputeRefGhosts)
  // 0247: a newcomer's Jump (no landed Jump on this device yet) counts down one short beat, GO, not READY · 3 · 2 · 1.
  const fresh = kind === 'jump' && firstRun();
  // 0265: a newcomer's run-up shows one number, the speed, in the HUD's line; the rest comes up as the car leaves the flat
  // (0449: on the Show and the Wall at the curl's foot, so the climb and the hang show the height and the G).
  ui.screens.hud.toggleAttribute('data-runup', fresh);
  setMode('countdown'); S.countT = 0; S.countLen = fresh ? FIRST_COUNT : quick ? 1 : 3; S.countWord = fresh ? 'Go' : 'Ready'; S.acc = 0; S.card = null; S.words = null; S.prevPhase = '';
  if (kind === 'jump') track('game_start', { course: stage.course, tier: S.tier });   // after the countdown's setMode: Box Office holds it to the results (0222)
  S.impacts = 0; S.impact = null;
  wedge.reset(); S.wedgeGo = null; S.wedgeDemand = 0;
  newFlight();
  ui.only('hud');
  drillBar.hidden = true;
  landing.show(false);
  getNozzlePad().show(false);
  director.setView(S.pilotView ? 'pilot' : 'broadcast');
  ui.touch.hidden = !usingTouch() || !!S.autopilot;
  syncScheme();
  syncTouchPhase(S.run);
  if (thumbActive()) syncThumb(S.run, S.run.car);
  plumes.clear();
  crash.reset();
  surfFx.reset();
  const c = S.run.car;
  const sag = c.wheels[0].compression;
  syncCar(c.pos, c.quat, [sag, sag, sag, sag], [0, 0, 0, 0], 0);
  director.restart(); hero.placed();
  syncHud(S.run, c, -S.countLen);   // READY shows this run's start, not the last run's end
  if (S.autopilot && S.taste) ui.cue_('Watch the start · then your turn', 2400);
  else if (S.autopilot) ui.cue_({ show: 'The reference run: the Wall, then the lineup', wall: 'The reference run: up the Wall' }[stage.course] || 'The reference jump', 2400);
  // The last run's pointer, once more, as this one counts down (≈2.5 s: "Go" waits behind it on a retry).
  else if (switched) { ui.cue_(switched, 3400, { hold: 2900 }); S.tip = null; }
  else if (S.tip) { const tip = tipFor(S.tip, how); S.tip = null; if (tip) ui.cue_(`Tip: ${tip}`, 2800, { hold: 2300 }); }
}

// The card is decided the moment the run ends (closeBook in src/sim/run.js); a drill's own card reads
// the car there too. Taken before the aftermath moves it (beginAftermath), shown after.
function closeCard(run) {
  S.card = scoreRun(run.t, { assist: S.autopilot ? true : S.flyTier === 'assist' });
  S.cardHow = { device: lastDevice(), scheme: ui.touch.dataset.scheme, tier: S.flyTier };   // the funnel's ctl-*/fly-* (0138)
  S.drillSnap = S.drill ? { result: late.drillResult(S.drill, run, S.card), coach: late.drillCoach(S.drill, run) } : null;
  // 0245: the Jump's end, and the first landing on this device (queued: this is a live frame; sent with the sheet).
  S.firstLanding = false;
  if (S.jumpN && S.runKind === 'jump' && !S.drill) {
    S.firstLanding = funnel.jumpEnd(S.jumpN, { course: run.course, tier: S.card.tier, landed: !!S.card.facts?.jumped && !isCrash(S.card), score: S.card.total });
    S.jumpN = null;
  }
}
function finishRun() {
  const run = S.run;
  if (!S.card) closeCard(run);
  setMode('results');
  ui.only('results');
  scheduleSpare();   // a Retry from here takes it
  ui.touch.hidden = true;
  drillBar.hidden = true;
  landing.show(false);
  getNozzlePad().show(false);
  ui.clearCue();
  countRun(run);
  settleRun(false);   // a Jump run's card: run-landed or run-wrecked, once (0130)
  resultsEl.removeAttribute('data-first-wreck');   // 0248: set again below for a guided first jump's wreck only
  sheetShare.classList.remove('pb', 'wide');   // 0501: set again below for a new best on the player's own Jump only
  if (S.runKind === 'jump' && S.card) track('game_over', { score: S.card.total, duration_s: Math.round(run.tick / 24) / 10, course: stage.course, tier: S.card.tier, landed: !S.card.facts?.crashed });
  poster?.reset();   // Post · ABC beside Retry when this is a board jump (src/post.js)
  // 0459: flown before this device had landed a Jump (the first title, its Daily folded to the header): the Daily's line invites.
  S.firstDaily = calmable && (!!S.firstLanding || !funnel.landedEver);
  S.vs = comeback.results(run, S.card, { autopilot: !!S.autopilot, drill: !!S.drill, first: S.firstDaily });   // [comeback] "You beat ABC by 2.1", the daily's line
  // The coach re-flies the log (≈30–60 ms) a beat after the sheet slides in.
  const coachRun = () => setTimeout(() => {
    if (S.run !== run) return;
    try {
      const own = S.drill && S.drillSnap?.coach;
      S.coach = own ? { items: own } : late.coach(run.inputLog, run.course, S.card, run.drillStartTick || 0, coachWords(pointerCtx(run.course, S.card?.tier || S.flyTier)));
      ui.coaching(dailyItems(S.coach.items, own ? '' : dailyLine(run, true)));   // 0150: never "hold the pad" under a skim miss
      if (!own) runEnd.coached(run, S.coach.items);   // a wreck's cause in the funnel, from this coach (0138)
      if (!own && S.runKind === 'jump') showPointer(run);
    } catch (err) { console.warn('coach', err); }
  }, 450);
  if (S.drill || S.autopilot) syncNext(null, null);
  installHint.sync({ landed: cardLanded(), landings: funnel.landings });   // 0171: a landed Jump's own card only (never a drill or the reference)
  if (S.drill) {
    // Practice: the drill's own card and the coach. No panel, no board, no ghost.
    ui.results(S.card, { drill: S.drill, result: S.drillSnap.result });
    hideMedals();   // 0121: a drill earns no medal
    pointerBox.hidden = true;
    coachRun();
    replayFrom(Math.max(0, (run.drillStartTick || 0) / FRAME_EVERY - 30));
    return;
  }
  ui.results(S.card, null, { settled: beatShown, calm: calmSheet(), byok: loadAI().provider !== 'edge' });
  beatShown = false;
  // 0248: a guided first jump that didn't land: one line (what to do sooner) and Retry; the next attempt's guide picks up
  // at the step this one missed.
  if (S.guide && S.runKind === 'jump' && !S.autopilot && !landedCard(S.card)) {
    S.guideFrom = resumeFrom(S.guide); S.guideCourse = run.course; S.guideWreck = wreckLine(S.guide);
  }
  resultsEl.toggleAttribute('data-first-wreck', !!S.guideWreck && calmSheet());
  syncNext(run, S.card);
  // 0260: a personal best on this event and tier (the medal store's best before this run), for the share card.
  if (!S.autopilot) { const prior = getMedals(run.course, S.card.tier).best; S.pb = isNewBest(prior, S.card.total, landedCard(S.card)); } else S.pb = false;
  // 0501: a new best on the player's own Jump (not a challenge race) gives Share the weight of a button (once, this card; no prompt, no motion).
  sheetShare.classList.toggle('pb', !!S.pb && S.runKind === 'jump' && !S.drill && !S.vs);   // a race leads with Send it back
  sizeShare();
  // 0121: medals (src/medals.js) for your own runs, not the reference's.
  if (S.autopilot) hideMedals(); else showMedals(run.course, S.card.tier, S.card.total, document, { landed: landedCard(S.card) });   // 0341: only a landing is a best
  pointerBox.hidden = true;
  if (!S.autopilot) {
    // Run n, and how it stands against your best on this device (before this run counts).
    const n = (S.attempts[run.course] = (S.attempts[run.course] || 0) + 1);
    S.howtoDone?.();   // a run of your own, flown to its card: how to fly counts as seen (a Skip didn't)
    const best = S.ghosts[run.course];
    ui.runline(n, best && !best.ref ? best.total : null, S.card.total);
  } else ui.runline(0, null, S.card.total);
  if (!S.autopilot) coachRun();
  // Your best run becomes the ghost for the next attempt (the reference jump only until you
  // finish one of your own). Storage keeps whichever is better, even across tabs.
  // 0272: a run that never jumped is no mark, so it never becomes the best the next run is measured against.
  if (run.frames.length && (S.autopilot || S.card?.facts?.jumped)) {
    const g = packFrames(run.frames, S.card.total, !!S.autopilot, run.course);
    ghostLoaded(run.course).then(() => { if (isBetter(S.ghosts[run.course], g)) { S.ghosts[run.course] = g; saveBest(g); } });
  }
  // The judges' theatre: the server re-simulates the log, then a model writes the words, all of
  // it shown live (src/ai/theatre.js, a lazy chunk with the aurora-field particle engine).
  runPanel(run);
  // Replay plays behind the sheet.
  replayFrom(0);
  // 0504: where the phone can record one, the replay's last moments become the share's clip (src/share-clip.js) as they
  // play behind the sheet; recording starts on a later frame, never in a run.
  shareClip.arm(clipWindow(run.frames, run.after?.startTick ?? -1, run.course));
}

// --- The landing's beat (0199) -----------------------------------------------------------------
// From the first aftermath frame of a landed run (liveStep): the touch controls, the landing HUD and the cue line go,
// the HUD fades under it (body[data-beat-on]), the top bar stays. Ends as the mode leaves 'live' or a new flight starts.
function startBeat(run) {
  beatShown = true;
  ui.touch.hidden = true;
  landing.show(false);
  getNozzlePad().show(false);
  ui.clearCue();
  document.body.dataset.beatOn = '';
  beat.show(S.card, { reduced: reducedMotion, course: COURSES[run.course]?.name || '', first: !!S.firstLanding && calmable });
}
function endBeat() {
  if (!beat?.active) return;
  beat.hide();
  delete document.body.dataset.beatOn;
}
// A tap (after the guard: a thumb still on the pad as the car came down isn't a tap), Enter or Space: the sheet now.
// The car's last moments are stepped at once so the replay still ends at rest.
function skipBeat() {
  if (!beat?.canSkip() || S.mode !== 'live' || S.paused) return;
  const run = S.run;
  if (!run.after.done) aftermath(run);
  finishRun();
}
beatRoot.addEventListener('click', skipBeat);
addEventListener('keydown', (e) => {
  if (!beat?.active || e.repeat || (e.code !== 'Enter' && e.code !== 'Space') || !beat.canSkip() || S.paused || S.mode !== 'live') return;
  if (e.target?.closest?.('input, select, textarea, button, a, [role="button"], [role="dialog"], [data-ai-modal]')) return;
  e.preventDefault();
  e.stopImmediatePropagation();   // the sheet's own Enter (Retry) must not read this press once it is up
  skipBeat();
});
// The calm sheet (0199): a player's first runs on this device lead with the verdict, the score, the medal, the next
// run's one line and Retry; the rest is under More. An automated browser counts as a returning player (as the how-to
// card does) unless it asked for a first visit (coldgas_howto = 'new' at boot).
const CALM_RUNS = 3;
const calmable = (() => { try { return !navigator.webdriver || localStorage.getItem('coldgas_howto') === 'new'; } catch { return !navigator.webdriver; } })();
const calmSheet = () => calmable && !S.autopilot && !S.drill && S.runKind === 'jump' && S.flown <= CALM_RUNS;
// 0247: a first run is one before this device has landed a Jump (src/metrics/funnel.js; a medal on record from before
// counts). An automated browser is a returning player unless it asked for a first visit, as above.
function firstRun() { return calmable && !funnel.landedEver; }
const TASTE_HOLD = 0.9;    // s of the reference's flight after its release before the run is handed over
// The title on a first run leads with one thing, Jump: Watch the reference, Practice, Board and the settings strip wait
// under "More ways to play" (the same buttons, moved, so every wiring holds). From the first landing on, as before.
const titleEl = document.querySelector('[data-screen="title"]'), playMore = titleEl.querySelector('[data-play-more]');
const ctaRow = titleEl.querySelector('.cta-row'), ctaSet = titleEl.querySelector('.cta-set');
// 0264: and on the page around it Jump has the only loud voice: :root[data-first-title] quiets the beta and Judges chips and
// folds the Daily card to its header line (src/styles.css, src/comeback.css); the card re-fits when the flag flips.
// 0502: and Jump says how long a run is ("About 20 seconds a run", src/run-length.js, the picked event's: syncCourseBtns
// keeps it), a second line inside the button so its box never moves; added on a first visit only, so a returning
// player's title is the same DOM as before.
const jumpLabel = titleEl.querySelector('.jump-btn .jb-v');
let runLen = null;
function syncFirstTitle() {
  const first = firstRun();
  if (first && !runLen) {
    runLen = document.createElement('span');
    runLen.className = 'jb-len';
    runLen.setAttribute('data-run-len', '');
    runLen.textContent = runLengthLine(stage.course);
    jumpLabel.append(runLen);
  } else if (!first && runLen) { runLen.remove(); runLen = null; }
  if (document.documentElement.hasAttribute('data-first-title') !== first) {
    document.documentElement.toggleAttribute('data-first-title', first);
    S.titleCardFit?.();
  }
  if (titleEl.hasAttribute('data-first') === first && ctaRow.parentElement === (first ? playMore : playMore.parentElement)) return;
  titleEl.toggleAttribute('data-first', first);
  if (first) playMore.querySelector('summary').after(ctaRow, ctaSet);
  else playMore.before(ctaRow, ctaSet);
}
// The taste's hand-over: the player's own first Jump from the mark, the controls up.
function yourTurn() {
  S.taste = false;
  startRunNow('jump');
  ui.cue_('Your turn', 1800, { hold: 1200 });
}

// The coach's pointer (0079, src/pointer.js): the one fix that matters most, in this device's controls,
// as one large line on the sheet and again as the next run counts down ("Tip: …"). "Better: …" once
// last run's fix is fixed; never the same pointer three runs running.
const pointerBox = document.querySelector('[data-pointer]');
S.pointerHist = [];
S.pointerCard = null;   // 0487
S.tip = null;   // { text, device, scheme, tier }: the words and the controls they were worded for (0468)
function pointerCtx(course = S.run?.course || stage.course, tier = S.flyTier) {
  const device = deviceOf(lastDevice());
  const scheme = device === 'touch' && touchSet.scheme === 'thumb' && tier === 'assist' ? 'thumb' : 'classic';
  return { device, scheme, tier, course };
}
// The words for the run on the sheet as it was flown (S.cardHow, taken when its card was decided; 0139).
function flownCtx(how, course, tier) {
  const device = deviceOf(how.device);
  return { device, scheme: device === 'touch' && how.scheme === 'thumb' && tier === 'assist' ? 'thumb' : 'classic', tier, course };
}
// 0150: on a missed Daily (not yet met today) whose fix the coach would contradict (skim on one thumb), the Daily's line.
// `items`: for the "What happened" swap, only where the day's fix contradicts holding the pad (0198: not the Lineup's call).
function dailyLine(run, items = false) {
  // 0294: a wreck is not a missed Daily, so its sheet says nothing of the Daily (comeback.js draws no line either).
  // 0459: nor does a first visit's (the title showed the Daily as its header only): the sheet invites, NEXT RUN coaches the flight.
  if (S.drill || S.runKind !== 'jump' || S.firstDaily || isCrash(S.card) || streakNow(loadDaily(), Date.now()).doneToday) return '';
  const obj = deviceObjective(Date.now());   // 0477: the starter has no coach line
  if (items && !dailySwapsHold(obj)) return '';
  // 0218: judged in the form the run was flown in (comeback.js's results line does the same).
  const flown = S.cardHow ? flownCtx(S.cardHow, run.course, S.card?.tier ?? S.tier) : pointerCtx(run.course, S.tier);
  return dailyCoach(obj, dailyEval(obj, S.card, run.course, flown), pointerCtx(run.course, S.tier));
}
function showPointer(run) {
  if (S.guideWreck) {
    pointerBox.querySelector('[data-pointer-better]').hidden = true;
    pointerBox.querySelector('[data-pointer-text]').textContent = S.guideWreck;
    pointerBox.dataset.fix = 'guide'; pointerBox.removeAttribute('data-clean'); pointerBox.hidden = false;
    S.tip = null;
    return;
  }
  // Worded for the tier the next run flies (an Adapt step down changes the controls that matter). 0478: and whether this
  // run's thumb held the dot (it is never told to slide onto it again).
  const ctx = pointerCtx(run.course, S.tier);
  if (thumb.onDot >= ON_DOT_TICKS) ctx.heldDot = true;
  const p = pickPointer(S.coach.items, ctx, { history: S.pointerHist, card: S.card, lastCard: S.pointerCard, flight: S.coach.flight, crashed: !!S.card?.facts?.crashed, daily: dailyLine(run) });
  // 0487: the card behind the history's last pointer, so the next run's "Better" compares numbers.
  if (p.id) { S.pointerHist.push(p.id); S.pointerCard = S.card; if (S.pointerHist.length > 4) S.pointerHist.shift(); }
  comeback.nextRun(pointerAims(p));   // 0457: a missed aim Daily under a NEXT RUN that names the aim is its number alone
  const text = p.text || '';
  pointerBox.querySelector('[data-pointer-better]').textContent = '';
  if (p.better) unitText(pointerBox.querySelector('[data-pointer-better]'), p.better);
  pointerBox.querySelector('[data-pointer-better]').hidden = !p.better;
  unitText(pointerBox.querySelector('[data-pointer-text]'), text);
  pointerBox.dataset.fix = p.id;
  pointerBox.toggleAttribute('data-clean', p.id === 'clean');
  pointerBox.hidden = !text && !p.better;
  S.tip = p.id === 'clean' || !text ? null : { text, device: ctx.device, scheme: ctx.scheme, tier: ctx.tier };
}

// Rookie mode (0074, src/rookie.js): crashed runs in a row, this session. From the third (the second on a device
// that has never landed a Jump, 0184) the results offer
// one button: Easy driving + Assist flight (auto-land), saved, and straight into the retry. Any clean run
// ends the streak, and so does a change of driving level or flight tier (the player chose; the offer
// waits for three new crashes, two before a first landing).
// The theatre (full screen on a phone, over the sheet) carries the same button in its action bar (0076):
// one offer, drawn twice, both from syncRookie, both clicks through goRookie (delegated, below).
// Adapt to me (0079, src/adapt.js) is the same model, grown: per session it also counts crashes on this
// tier and good runs in a row. Between runs only, it steps the tier down after crashes (Adapt to me on,
// with Undo on the sheet) and offers a harder step after clean landings (never forced).
const rookieBox = document.querySelector('[data-rookie]'), rookieWhyEl = rookieBox.querySelector('[data-rookie-why]'), rookieTheatre = document.querySelector('[data-theatre]');
S.perf = loadPerf();
S.crashStreak = loadStreak();
S.perf.crashes = S.crashStreak;   // one streak: Rookie's (0074) is the model's crash count
S.flown = loadFlown();            // runs ever finished on this device (a new player gets live pointers)
S.adapt = loadAdapt();
S.adaptNow = null;                // what this sheet shows: { stepDown: { from, to } | null, offer } (adapt.js decide)
let streakRun = null;
function setStreak(n) { S.crashStreak = n; S.perf.crashes = n; saveStreak(n); savePerf(S.perf); }
// A finished run of the player's own (not the reference, not a drill): the model hears it once.
function countRun(run) {
  if (run === streakRun || S.runKind === 'reveal' || !S.card) return syncRookie();
  streakRun = run;
  // A drill's crash counts toward Rookie's streak as it always did (0074); the rest is for real runs.
  if (S.runKind !== 'jump') { S.adaptNow = null; setStreak(nextStreak(S.crashStreak, isCrash(S.card))); return syncRookie(); }
  const best = S.ghosts[run.course];
  S.perf = record(S.perf, outcomeOf(S.card, { best: best && !best.ref ? best.total : null }));
  S.crashStreak = S.perf.crashes; saveStreak(S.crashStreak); savePerf(S.perf);
  saveFlown(++S.flown);
  ads.noteRun();
  const d = decide(S.perf, { tier: S.tier, level: drivingSettings.level, adapt: S.adapt });
  S.adaptNow = { stepDown: null, offer: d.offerLevel || d.offerTier ? d : null };
  // The step down happens here, between runs: the next run flies it; this run's card keeps its tier.
  if (d.stepDown) { const from = S.tier, lent = S.lentTier; setTier(d.stepDown, { auto: true }); S.adaptNow.stepDown = { from, to: S.tier, lent }; }   // 0468: `lent`, so Undo lends again
  syncRookie();
}
let streakLevel = drivingSettings.level;
onDriving((d) => { if (d.level !== streakLevel) { streakLevel = d.level; S.perf = afterChange(S.perf); if (S.crashStreak) setStreak(0); else savePerf(S.perf); syncRookie(); } });
const adaptBox = document.querySelector('[data-adapt-box]'), adaptDown = document.querySelector('[data-adapt-down]'), adaptUp = document.querySelector('[data-adapt-up]');
function syncRookie() {
  const results = S.mode === 'results';
  // 0184: a device that has never landed a Jump (firstRun: an automated browser only when it asked for a first visit)
  // is offered it from the second crash in a row.
  const offer = results && !S.adaptNow?.stepDown && offerRookie(S.crashStreak, drivingSettings.level, S.tier, firstRun());
  rookieBox.hidden = !offer;
  if (offer) rookieWhyEl.textContent = rookieWhy(S.crashStreak);
  rookieTheatre.classList.toggle('th-rookie', offer);
  // Adapt to me: the step it took (and Undo), or the harder step it offers. Rookie's offer wins the sheet.
  const a = results ? S.adaptNow : null;
  const down = a?.stepDown || null, up = !offer && !down && a?.offer ? offerWords(a.offer) : null;
  adaptDown.hidden = !down;
  if (down) document.querySelector('[data-adapt-why]').textContent = stepDownBanner(down.from, down.to);
  adaptUp.hidden = !up;
  if (up) {
    document.querySelector('[data-adapt-label]').textContent = up.label;
    document.querySelector('[data-adapt-sub]').textContent = up.sub;
    document.querySelector('[data-adapt-up-why]').textContent = up.why;
  }
  adaptBox.hidden = !down && !up;
}
function goRookie() {
  setDriving({ level: 'easy' });
  setTier('assist');
  setStreak(0);
  syncRookie();
  ui.cue_('Rookie mode: Easy driving, Assist flying, auto-land', 2400);
  retry();
}
// Undo the step down: back to the tier the player had (their choice again: the counts start over).
document.querySelector('[data-adapt-undo]').addEventListener('click', () => {
  const down = S.adaptNow?.stepDown;
  if (!down) return;
  S.adaptNow.stepDown = null;
  // 0468: a step-down off a lent tier is undone as a lend again, never saved as the player's own.
  if (down.lent) { setTier(down.from, { persist: false }); S.lentTier = down.lent; } else setTier(down.from);
  syncRookie();
  ui.cue_(`${TIER_WORDS[down.from].name} again for the next run`, 2000);
  document.querySelector('.results [data-again]')?.focus({ preventScroll: true });
});
// The harder step, offered: one tap takes it and goes again.
document.querySelector('[data-adapt-go]').addEventListener('click', () => {
  const o = S.adaptNow?.offer;
  if (!o) return;
  S.adaptNow.offer = null;
  if (o.offerLevel) setDriving({ level: o.offerLevel }); else if (o.offerTier) setTier(o.offerTier);
  ui.cue_(o.offerLevel ? 'Standard driving' : `${TIER_WORDS[S.tier].name} · ${factorText(S.tier)}`, 2000);
  retry();
});

const theatreRoot = document.querySelector('[data-theatre]');
// A lazy chunk, asked again after a failure past the browser's memory of it (reimport, 0057). A retry that
// fails too is recorded, and on the title the page reloads (heal: only online, with the origin answering,
// once per 2 min): a shared chunk the retry can't re-ask poisons every later import until a reload.
// (`report: false` where the caller reports the failure itself: the judges.)
function lazyChunk(failed, load, { report = true } = {}) {
  return reimport(failed, load).catch((err) => {
    if (failed) {
      // (After the first failure's build check, if it's still asking: a decision in flight is single.)
      try { if (S.mode === 'title') Promise.resolve(heal.deciding).then(() => { if (S.mode === 'title') heal.reloadOnce('a lazy chunk failed again on a retry'); }); } catch { /* heal not installed yet */ }
      if (report) obs.lazyFailed(err);
    }
    throw err;
  });
}
// The judges' chunk, fetched once while the title idles or as the first run starts (0083): a deploy
// 404s every chunk of the old build, so a page that asked for it only at the results lost its judges.
// One promise for the session; a failed or stalled fetch is dropped, so the next run asks again.
let judgesChunk = null, judgesOk = false, judgesWarmed = false, judgesFailed = null;
function judgesMod() {
  if (!judgesChunk) {
    const p = lazyChunk(judgesFailed, () => import('./ai/theatre.js'), { report: false });
    judgesChunk = p;
    p.then(() => { judgesOk = true; judgesFailed = null; }, (err) => { judgesFailed = err; if (judgesChunk === p) judgesChunk = null; });
  }
  return judgesChunk;
}
// Once: a warm fetch that failed is left to the results (one failed import, one report, 0040).
// idle: the title's warm-up, skipped on a data-saver connection (0084): the chunk is then asked for as a run starts.
function warmJudges(idle = false) {
  if (idle === true && device.saveData) return;
  if (judgesWarmed) return;
  judgesWarmed = true;
  judgesMod().catch((err) => obs.lazyFailed(err));   // on the title the heal checks for a new build
}
// After the title is wired, at idle priority: never on the first load's critical path.
Promise.all([stage.ready, physicsLoad]).then(() => {
  const idleWarm = () => warmJudges(true);
  if (typeof requestIdleCallback === 'function') requestIdleCallback(idleWarm, { timeout: 4000 }); else setTimeout(idleWarm, 500);
  // Marquee (src/ads.js): the loader after the title is up, at idle priority, and only on the title or the results
  // (0117: a quick Jump or ?play=jump waits for the next one); the title's banner only while the title shows.
  // Armed only once the game's own late loads (the backdrop's chunk, the judges' chunk) have settled, so the loader and
  // the title's ad frame never compete with them. (0122: the frame is removed the moment the title goes, src/ads.js.)
  const startAds = () => {
    warmJudges(true);
    insights.load();   // 0222: Box Office's loader, now or at the next title or results (src/insights.js)
    // (A load that hangs on a bad link must not keep the ads off for the session: 20 s at most.)
    Promise.race([Promise.allSettled([stage.backdrop, judgesChunk]), new Promise((r) => setTimeout(r, 20_000))]).then(() => { ads.onConfig(() => syncReroll()); ads.arm(document.querySelector('[data-screen="title"]')); });
  };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(startAds, { timeout: 6000 }); else setTimeout(startAds, 1500);
  // The forge's assets (0212, src/render/forged.js): a lazy chunk and ≈ 1.2 MB of meshes from our own origin,
  // after the title is up and idle, never on a data-saver connection. Until they land (or if they fail) the procedural
  // models stay; nothing waits on them.
  const startForge = () => {
    if (!forgeOn || device.saveData) return;
    // The chunk's import alone, on its own statement: Vite folds a `.then` written straight onto `import()` into its
    // preload wrapper, so the meshes' own fetch failing fired `vite:preloadError` and read as a lazy chunk gone (0471).
    const chunk = import('./render/forged.js');
    chunk.then((m) => m.loadForged()).then((reg) => stage.warmForged?.(reg.ids)).then(prepareForged).then(() => { forgedPending = true; if (forgeAsked) swapForged(); }, () => {
      // Cosmetic: a failed fetch keeps the procedural models and is not a lazy-chunk failure (no heal, no reload, 0057).
    });
  };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(startForge, { timeout: 5000 }); else setTimeout(startForge, 1200);
}).catch(() => { /* the boot's own failure path reports it */ });

// Ads between runs only (AGENTS.md §3.3, the owner's 2026-10-30 decision): never in a run, the countdown or Free Drive.
// While a break shows, the replay and the audio hold (S.adBreak), and pick up where they were after it.
const adHooks = {
  beforeAd() { S.adBreak = true; suspendAudio(); },
  afterAd() { S.adBreak = false; lastT = performance.now(); syncLife(true); },
};
// Leaving a results sheet of your own run (Retry, Home): the between-runs interstitial, if one is due.
// With no ad (the usual case) `go` runs at once, synchronously.
function afterResults(go) {
  if ((S.mode === 'results' || S.mode === 'replay') && S.runKind === 'jump' && !S.drill && !S.autopilot) ads.postrun(go, adHooks);
  else go();
}
// The opt-in rewarded break: watch an ad, and the panel is asked again for fresh words. The score is
// scoreRun's and never changes; once per run; hidden unless the slot can fill.
function syncReroll() {
  if (!rerollBtn) return;
  rerollBtn.hidden = !(S.mode === 'results' && S.runKind === 'jump' && !S.drill && !S.autopilot && S.run && S.words && rerolled !== S.run && ads.rewardReady());
}
rerollBtn?.addEventListener('click', async () => {
  const run = S.run;
  rerollBtn.hidden = true;
  const earned = await ads.reward(adHooks);
  if (earned && S.run === run && S.mode === 'results') { rerolled = run; ui.cue_('The panel takes another look', 1600); runPanel(run); }
  else syncReroll();
});
// Local lines are never passed off as the judges' (0083): the receipt says why the AI didn't speak.
const localReceipt = (reason) => { S.callMeta = late.localMeta(reason); ui.receipt(S.callMeta, { onChange: () => openAI() }); };
const liftLabel = document.querySelector('[data-lift-label]'), stickHint = document.querySelector('[data-stick-hint]'), goLabel = document.querySelector('[data-go-label]');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Where the theatre takes the whole screen over the sheet (styles.css: a phone, a short landscape screen, a
// folding tablet opened): there the call runs docked on the sheet until "Watch the call".
const theatreCovers = matchMedia('(max-width: 720px), (orientation: landscape) and (max-height: 480px), (pointer: coarse) and (min-width: 600px) and (min-height: 500px) and (max-width: 1000px) and (max-height: 960px)');
let theatreMod = null;
const JUDGE_MS = 35_000;   // invariant 5½: no AI call may block the results longer than this
let replayingCall = false;
async function runPanel(run, replay = null) {
  const assist = !!(S.flyTier === 'assist' || S.autopilot);
  const card = S.card;
  if (!replay) { panelAbort?.abort(); panelAbort = new AbortController(); }
  const signal = panelAbort?.signal;
  let mod;
  // A portal build has no server (src/portal/offline.js): the panel speaks local lines at once, and the receipt says so.
  if (ON_PORTAL) { if (!replay) { S.words = late.localWords(card); ui.words(S.words); localReceipt('portal'); } return; }
  // [obs] The judges are a breaker-guarded subsystem: after repeated failures the panel speaks local
  // lines for a while (a cooldown that doubles), then tries the call again.
  if (!replay && !obs.breaker('judge').allow()) { S.words = late.localWords(card); ui.words(S.words); localReceipt('breaker'); ui.cue_('The judges are resting: local lines for now', 1800); return; }
  // [obs] The theatre is a lazy chunk, and loading it spends the same 35 s (invariant 5½). A chunk
  // that fails or stalls isn't the judges' fault (no breaker): local lines now, and the page is
  // marked stale so the next title checks for a new build (src/obs/heal.js).
  const t0 = performance.now();
  const chunk = judgesMod();
  try { mod = await withDeadline(chunk, JUDGE_MS, 'the judges’ chunk'); } catch (err) {
    if (judgesChunk === chunk) judgesChunk = null;   // stalled: the next run asks again
    obs.lazyFailed(err);
    try { heal.markStale('the judges’ chunk failed to load'); } catch { /* heal not installed yet */ }
    if (S.run === run && !signal?.aborted) {
      S.words = late.localWords(card); ui.words(S.words);
      localReceipt('chunk');
      // A deploy took the chunk: say so (the title loads the new build).
      try {
        heal.newBuild().then((yes) => { if (yes && S.run === run && S.callMeta?.local === 'chunk') localReceipt('stale'); }, () => {});
      } catch { /* heal not installed yet */ }
    }
    return;
  }
  if (S.run !== run || signal?.aborted) return;
  // Where the theatre would cover the score (a phone, a short landscape screen, a folding tablet) the call runs
  // docked: a live strip on the sheet, "Watch the call" for the full show (audit 2026-10-30). Asked for (Replay
  // the call), it always plays.
  theatreMod = mod;
  const docked = !replay && theatreCovers.matches;
  let liveQueued = null, liveOver = false;
  const onLive = (st) => {
    if (S.run !== run || replay) return;
    // Drawn once a frame, however fast the tokens come; never after the call's receipt is up.
    if (!liveQueued) requestAnimationFrame(() => {
      const q = liveQueued; liveQueued = null;
      if (S.run !== run || !q || liveOver) return;
      ui.liveCall(q, { onWatch: () => mod.watchCall() });
      // A remark that has stated a number the run didn't make is held, not typed onto the sheet (0282).
      ui.liveWords(late.liveFaithful(q.words, card, q.brief, q.phase === 'done'));
    });
    liveQueued = st;
  };
  const deadlineMs = replay ? JUDGE_MS : JUDGE_MS - (performance.now() - t0);   // the provider's own time
  const { words, meta, aborted } = await mod.runTheatre(theatreRoot, {
    log: run.inputLog, t: run.t, assist, ai: loadAI(), card, course: run.course, fallbackWords: late.localWords, reduced: reducedMotion, replay, abort: signal,
    deadlineMs, docked, onLive,
  });
  liveOver = true;
  if (aborted || S.run !== run) return;
  if (!replay && judgesOverran(meta.error, deadlineMs)) obs.fail('judge', new Error('judge deadline'), 'fetch');
  if (!replay) {
    if (meta.verify?.card && Math.abs(meta.verify.card.total - card.total) > 0.05) console.warn('server card differs', meta.verify.card.total, card.total);
    // 0282: a model's remark that states a number the run didn't make (or, 0372, praises a touchdown it never made; or, 0376, names another event) is swapped for the same judge's own line before
    // the sheet shows it; the receipt says so, and the model's text stays under Inspect the call (meta.raw, invariant 5½).
    const checked = meta.ok && words?.source !== 'local' ? late.faithfulWords(words, card, late.localWords, meta.user || '') : { words, replaced: [], reasons: [] };
    meta.replaced = checked.replaced; meta.replacedNote = checked.replaced.length ? late.replacedLine(checked.replaced.length, checked.reasons) : '';
    if (checked.replaced.length) obs.play('words-replaced');
    S.words = checked.words; S.callMeta = meta;
  }
  ui.words(S.words);
  // Replay the call: one at a time (a second press while it plays does nothing).
  ui.receipt(S.callMeta, { onReplay: () => { if (replayingCall) return; replayingCall = true; runPanel(run, S.callMeta.events).finally(() => { replayingCall = false; }); }, onChange: () => openAI() });
  if (!replay) syncReroll();
}

const aiChip = document.querySelector('[data-ai-open]');
// Who writes the judges' words (the free edge model, or your own key): "Judges · Free". Not "AI": the flight
// computer is Assist, and one word for two things was one too many (audit 2026-10-30).
const syncAiChip = () => { aiChip.textContent = aiLabel().replace(/^AI · /, 'Judges · '); };
// Before the run's chunk is in (a tap in a cold load's first seconds), it opens when the chunk lands, unless the
// screen has moved on (a Jump in between): never over a run.
function openAI() {
  const open = (m) => m.openSettings(document.querySelector('[data-ai-modal]'), { onChange: syncAiChip });
  if (late) { open(late); return; }
  const mode = S.mode;
  loadLate().then((m) => { if (S.mode === mode) open(m); }, () => ui.cue_('Couldn’t open the judges’ settings: try again', 2000));
}
aiChip.addEventListener('click', openAI);
syncAiChip();

// The Wall's fan is a car system, not a button: it spools up before the foot of the ramp and holds
// the car to the deck. On the deck, LIFT is the release: suction off, lift jets push you clear.
function wallAssist(run, input) {
  if (run.course === 'lineup') { input.fan = 0; return input; }
  const c = run.car;
  if (noteRelease(run, input)) buzz('release');
  input.fan = !S.released && (run.phase === 'ramp' || (run.phase === 'drive' && c.pos.z > -16)) ? 1 : 0;
  return input;
}

// The release, read off the run for any pilot (a player, the reference, a drill): LIFT on the deck, or
// the first tick in the air. The timeline's RELEASE → CARRY → BRAKE keys off it (ticket 0022).
function noteRelease(run, input) {
  if (S.released || run.course === 'lineup' || !((run.phase === 'ramp' && input.lift > 0) || run.phase === 'air')) return false;
  S.released = true; S.releaseTick = run.tick;
  return true;
}

const sn = { x: 0, y: 0, z: 0 }, padP = { x: 0, y: 0, z: 0 };
// Height above the ground, unless something nearer is under the floor (the Lineup's kicker, a roof).
function heightAboveSurface(c) {
  const d = surface(COURSES[stage.course], c.pos.x, c.pos.y, c.pos.z, sn);
  // The launch complex is not in surface(): over the pad (or the mount's deck), measure from it.
  const h = Math.min(sn.y > 0.9 ? d : c.pos.y, c.pos.y - siteFloor(stage.course, c.pos.x, c.pos.y, c.pos.z, padP));
  return Math.max(0, h - SPEC.comHeight);
}
// G as the livestream read it: specific force over the last 0.5 s, fed every sim tick (src/hud-telemetry.js).
const gWindow = createGWindow();

// The touchdown felt in the body: camera, mist from each tyre and the thud, all scaled by sink rate.
const contactPts = new Float32Array(12), wp = { x: 0, y: 0, z: 0 };
function touchdown(run) {
  const c = run.car;
  const k = landingImpact(run.t.sink, reducedMotion);
  S.impacts++; S.impact = k;
  thud(k);
  // Felt in the hand too: a soft landing is a tap, a hard one a thump.
  if (run.t.sink > 4) buzz('crash'); else buzz(null, Math.round(Math.min(90, 14 + run.t.sink * 14)));
  director.shake(k.shake);
  director.impact(k.dip, k.fovPunch);
  for (let i = 0; i < 4; i++) {
    worldPoint(c, WHEELS[i], wp);
    contactPts[i * 3] = wp.x; contactPts[i * 3 + 1] = Math.max(0, wp.y - 0.24 - SPEC.wheelRadius); contactPts[i * 3 + 2] = wp.z;
  }
  plumes.burst(contactPts, k.mist, k.mistSpeed);
}

// --- Live step -----------------------------------------------------------------------------
const liveInput = newInput();
const wedge = createWedge({ idle: WEDGE_IDLE });   // a run-up stopped dead against a fixture (0229, src/wedge.js)
const poseLerp = createPoseLerp();   // the car drawn between 240 Hz ticks (src/render/interp.js)
const bodyLerp = createBodiesLerp(); // and the parked bodies with it
function liveStep(dt) {
  const run = S.run;
  // A drill opens on a beat with the car frozen at its start, so you see where you are first.
  if (S.freezeT > 0) { S.freezeT -= dt; if (S.freezeT <= 0) ui.cue_('Go', 600, { hold: 700 }); dt = 0; }
  S.acc += Math.min(dt, 0.1) * (S.drill ? S.slowmo : 1);
  let input = null;
  const oneThumb = thumbActive();
  const simT0 = performance.now(), tick0 = run.tick;
  while (S.acc >= DT && run.phase !== 'done' && !S.after) {
    if (S.autopilot) noteRelease(run, input = S.autopilot(run));
    else input = wallAssist(run, oneThumb ? sampleThumb(run, S.released, liveInput) : sample(run.phase, S.flyTier, liveInput, S.released, run.car));
    poseLerp.before(run.car);
    bodyLerp.before(run.car.world.bodies);
    stepRun(run, input);
    gWindow.push(run.car.vel);
    braking(run);
    S.acc -= DT;
  }
  // The aftermath (0062): the run is over and scored, the car isn't stopped. The same world steps on
  // the post-crash input (brakes through ABS, no drive, no fan, valves shut; a stalled car keeps its fan, 0145:
  // src/sim/run.js) until it is at rest, then frees it. Slow motion slows it with everything else.
  if (S.after && !run.after.done) {
    while (S.acc >= DT) {
      poseLerp.before(run.car);
      bodyLerp.before(run.car.world.bodies);
      gWindow.push(run.car.vel);
      S.acc -= DT;
      if (aftermathStep(run)) { S.acc = 0; break; }
    }
  }
  // Wedged (0229): nose into a lamp post or a set light's drum on the run-up, stopped dead. The sim has no end for
  // that (it would sit until the 90 s cap, the HUD frozen), and a scored run can't back up: say so, then go again
  // from the mark. App-side only: the run, its log and its score are untouched. Backing off (or a parked car's
  // contact, which ends the run itself) cancels it.
  if (!S.after && run.phase === 'drive' && !S.autopilot && !run.t.contact && S.freezeT <= 0) {
    if (input) S.wedgeDemand = input.throttle;
    if (wedge.update(dt, run.car, S.wedgeDemand)) {
      if (S.wedgeGo == null) { S.wedgeGo = 1.5; ui.cue_('Stuck · again from the mark', 1500); }
      else if ((S.wedgeGo -= dt) <= 0) { S.wedgeGo = null; wedge.reset(); retry(); return; }
    } else S.wedgeGo = null;
  } else if (S.wedgeGo != null) { S.wedgeGo = null; wedge.reset(); }
  // 0247: a newcomer's ?play=reveal is a taste: the reference flies up to its release (the Lineup: its lift-off), a
  // beat more, then the run is theirs from the mark.
  if (S.taste && S.autopilot && (S.released || run.phase === 'air')) {
    S.tasteT += dt;
    if (S.tasteT >= TASTE_HOLD) { yourTurn(); return; }
  }
  // The card is decided on the frame the run ends, before the HUD reads it: a crash ends the
  // timeline as a crash on that frame, not one frame of TOUCHDOWN first (0072).
  if (run.phase === 'done' && !S.card) closeCard(run);
  S.simMs = performance.now() - simT0; S.simTicks = run.tick - tick0;   // the nerds panel's clock
  if (run.t.contact && !S.contactBuzzed) { S.contactBuzzed = true; buzz('crash'); }
  const c = run.car;
  const drawn = poseLerp.pose(c, S.acc / DT);   // body and wheels at the clock's fraction of a tick
  syncCar(drawn.pos, drawn.quat, drawn.comp, drawn.spin, drawn.steer);
  stage.setBodies(bodyLerp.poses(c.world.bodies, S.acc / DT));
  stage.rocket?.simClock(run.tick * DT);   // the range's static fire, on the sim's schedule
  crash.feed(run.impacts, run.tick, c.vel);

  // Phase cues and moments.
  // Touch layout follows the phase: pedals on the ground and up the wall, LIFT/LAND in the air.
  // (Let go of the Wall, the air controls come up at once, not when the sim calls it airborne;
  // a hop off the ground swaps nothing until it has lasted AIR_HOLD, 0047.)
  const tp = syncTouchPhase(run);
  if (oneThumb) syncThumb(run, c);
  // Advanced on a touch screen: off the Wall the nozzle pad replaces the stick and the buttons.
  const pad = getNozzlePad();
  const padOn = S.flyTier === 'advanced' && !S.autopilot && !ui.touch.hidden && !c.valvesShut && (tp === 'air' || (tp === 'ramp' && S.released));
  if (pad.active() !== padOn) { pad.show(padOn); ui.touch.classList.toggle('np-on', padOn); }
  if (padOn) pad.sync(c.throttles);
  if (run.phase !== S.prevPhase) {
    if (run.phase === 'air' && !reducedMotion) director.shake(0.15);
    if (run.phase !== 'drive') ui.screens.hud.removeAttribute('data-runup');   // 0265, 0449: off the flat (the curl's foot, or the Lineup's lift-off)
    S.prevPhase = run.phase;
  }
  // Touchdown, once per run (keyed on the sim's touch tick, so a fast-forward that steps past the
  // 'landed' phase in one frame still lands).
  if (run.t.touchTick >= 0 && S.impacts === 0) touchdown(run);
  if (!S.autopilot && !S.after) cues(run, c);

  const speed = syncHud(run, c);
  ui.damage(run.damage, c);
  hero.setFan?.(c.fan);
  hero.setWing?.(Math.min(1, Math.max(0, (speed - 20) / 20)));
  plumes.update(dt, S.time, c.throttles, c.vel, 0);
  updateAudio({ speed, grounded: c.grounded > 0, throttles: c.throttles });
  surfaces(dt, drawn.pos, drawn.quat, c.vel, c.course, true);

  // The end: a finished run (or a drill's moment) goes straight into its aftermath, and the results
  // come up once the car is at rest, and no sooner than the beat they always had (1.4 s, a drill 0.5 s).
  // 0199: a landed run of the player's own gets its beat first (src/beat.js), on this clock: the sheet comes once the
  // beat has run and the car is at rest (no extra 1.4 s: the beat is that wait). A wreck, a drill and the reference as before.
  if (S.after) {
    S.doneT += dt;
    if (S.beatFor !== run) {
      S.beatFor = run;
      if (late.beatEligible({ card: S.card, autopilot: S.autopilot, drill: S.drill, runKind: S.runKind })) startBeat(run);
    }
    if (beatShown) { if (beat.step(dt) && run.after.done) finishRun(); }
    else if (run.after.done && S.doneT > (S.drill ? 0.5 : 1.4)) finishRun();
  } else if (run.phase === 'done' || (S.drill?.done && S.drill.done(run))) {
    S.doneT += dt;
    if (run.phase === 'done' || S.doneT > 0.5) beginAftermath(run);
  } else S.doneT = 0;
}
// The touch layout for where the run is (every live frame, and once as a run starts: a retry's READY
// shows the run-up's GO and BRAKE, not the last run's LAND or its landed BRAKE, 0099). Returns the phase.
function syncTouchPhase(run) {
  const tp = run.phase === 'landed' || run.phase === 'done' ? 'landed'
    : flying(run) || (run.phase === 'ramp' && S.released) ? 'air' : run.phase === 'ramp' ? 'ramp' : 'ground';
  if (ui.touch.dataset.phase !== tp) {
    ui.touch.dataset.phase = tp;
    liftLabel.textContent = tp === 'ramp' ? 'Release' : 'Lift';
    stickHint.textContent = tp === 'air' ? 'Roll · Pitch' : 'Steer';
    goLabel.textContent = tp === 'air' ? 'Boost' : 'Go';
  }
  // Only what this moment uses: RELEASE once you're near the top of the curl, BOOST until the row
  // is behind you (the Show).
  const ledge = run.phase === 'ramp' && !S.released && run.t.progress >= 0.8;
  if (ui.touch.hasAttribute('data-ledge') !== ledge) ui.touch.toggleAttribute('data-ledge', ledge);
  const rowDone = run.course === 'show' && (run.t.crossedRow || run.t.contact);
  if (ui.touch.hasAttribute('data-row-done') !== rowDone) ui.touch.toggleAttribute('data-row-done', rowDone);
  // 0378: the crash sensor shut the valves: in the air no button can do anything, so the flight buttons and the stick go.
  const wrecked = !!run.car.valvesShut;
  if (ui.touch.hasAttribute('data-wrecked') !== wrecked) ui.touch.toggleAttribute('data-wrecked', wrecked);
  return tp;
}
function beginAftermath(run) {
  if (!S.card) closeCard(run);   // (a run's end has it already; a drill's moment decides it here)
  S.after = true;
}

// Flying, as the HUD and the touch layout show it (0047): a hop off the ground (the sim goes back to
// 'drive' if the wheels touch within 0.15 s of lift-off) swaps nothing; off the Wall it's at once.
const AIR_HOLD = 60;   // ticks from lift-off: 0.25 s
const flying = (run) => run.phase === 'air' && (S.released || run.tick - run.t.airStartTick >= AIR_HOLD);

// The HUD from the run as it stands (every live frame, and once before a countdown so READY shows
// this run's start). Returns the speed.
function syncHud(run, c, clock = ((run.after?.startTick >= 0 ? run.after.startTick : run.tick) - S.startTick) / 240) {
  const speed = Math.hypot(c.vel.x, c.vel.y, c.vel.z);
  bodyRates(c, rates);
  const alt = heightAboveSurface(c);
  S.hudAlt = alt;   // the live pointer's BRAKE window reads it (cues, next frame)
  const air = flying(run);
  const phaseKey = flightPhase(run);
  // A crashed end reads as the crash (0072); before the run is called, a car on the ground that the
  // damage panel already calls wrecked isn't a TOUCHDOWN either (0065).
  const crash = run.phase === 'done' ? crashStep(S.card)
    : phaseKey === 'touchdown' && Math.round(run.damage.total) >= WRECK_PCT ? 'Wrecked' : '';
  // LAND flies it (Assist, held or auto-land) the way the sim's governor reads it (0133).
  const land = liveInput.assist > 0 && (liveInput.level > 0 || c.autoLand > 0);
  const thumbOn = !ui.touch.hidden && ui.touch.dataset.scheme === 'thumb' && !S.autopilot;   // (thumbActive(), declared below)
  // 0188: on one thumb LAND is also on once the thumb held it (latched through the Lineup's roll, before `level` is sent).
  // 0378: once the valves shut, the descent panel goes (nothing left to roll out, brake or land with).
  landing.update(c, alt, !S.autopilot && air ? 'air' : run.phase === 'air' ? '' : run.phase, run.tick / 240, land || (thumbOn && thumb.landing), thumbOn, c.valvesShut);
  ui.hud({
    speed, air: (c.air / CAR.airMass) * 100, gasKg: c.air, tankBar: tankBar(c.air), gasState: gasState(c.air), rollDeg: Math.abs(run.t.rollAccum) * 180 / Math.PI, bankDeg: Math.abs(landing.prediction.rollOut) * 180 / Math.PI,
    alt, airborne: air,
    sink: -c.vel.y, phaseKey, clock, crash,
    pitch: hudPitch(c.quat, run.phase === 'ramp'),
    throttles: c.throttles, fan: c.fanForce / G, g: gWindow.read(),
  });
  return speed;
}

// --- The flight, as the HUD and the controls see it ---------------------------------------------
// A new attempt (or drill): the one-thumb control, the HUD's glide and the timeline start over.
function newFlight(startTick = 0) {
  endBeat(); beatShown = false;
  // A restart lets go of everything, like pause (0099): every key, finger and pad held as the last run
  // ended (or as Retry was hit) counts again only on a fresh press; the one-thumb starts unheld.
  freshRun();
  thumb.reset();
  ui.resetHud(); ui.damageReset(); gWindow.reset();
  ui.timelineFor(stage.course);
  S.phaseMax = -1; S.brakeTicks = 0; S.braked = false; S.startTick = startTick; S.contactBuzzed = false;
  cueHys.slow = false; cueHys.tilted = false;
  S.ptr.release = 0; S.ptr.land = 0; S.ptr.brake = 0;
  if (S.nudge) { S.nudge.cued = false; S.nudge.cueUntil = 0; clearTimeout(S.nudge.timer); thumbPad?.removeAttribute('data-nudge'); }
  S.idle = newIdle();   // 0494
  thumbPad?.removeAttribute('data-guide');
  S.ptrCtx = pointerCtx(S.run?.course || stage.course, S.flyTier);
  S.releaseTick = S.released ? startTick - 240 : -1;
}
// Where in the flight you are, for the timeline: run-up → climb → hang → release → carry → brake →
// touchdown (the Lineup: run-up → lift-off → roll → brake → touchdown). It only moves forward.
// BRAKE means the car is braking (0065): a sustained deceleration, read every sim tick by braking(),
// not a nozzle sum (the roll-out's attitude pulses pushed the lift jets' sum past 1.2 in free fall)
// and not a height (a car falling with its valves shut passes the BRAKE line too).
const PHASE_ORDER = { show: ['runup', 'climb', 'hang', 'release', 'carry', 'brake', 'touchdown'], lineup: ['runup', 'liftoff', 'roll', 'brake', 'touchdown'] };
function flightPhase(run) {
  const order = run.course === 'lineup' ? PHASE_ORDER.lineup : PHASE_ORDER.show;
  let key;
  // A wreck in the air is the end of the flight (0094): a car lying on the parked row's roofs is still
  // 'air' to the sim. Damage is written only by impacts, so a wrecked car has hit something; the step
  // reads as the crash from the hit (syncHud), not CARRY or BRAKE.
  if (run.phase === 'landed' || run.phase === 'done' || (run.phase === 'air' && Math.round(run.damage.total) >= WRECK_PCT)) key = 'touchdown';
  else if (run.course === 'lineup') key = run.phase === 'drive' ? 'runup' : S.braked ? 'brake' : Math.abs(run.t.rollAccum) > 0.3 ? 'roll' : 'liftoff';
  else if (run.phase === 'drive') key = 'runup';
  else if (!S.released) key = run.t.progress >= 0.92 ? 'hang' : 'climb';
  else if (run.tick - S.releaseTick < 0.6 * 240) key = 'release';
  else key = S.braked ? 'brake' : 'carry';
  const i = order.indexOf(key);
  if (i > S.phaseMax) S.phaseMax = i;
  return order[S.phaseMax];
}
// Braking, as the timeline names it (0065): in the air with no bodywork on anything (an impact is not
// a brake), sinking (> 0.5 m/s), the lift jets open, and the HUD's 0.5 s G window (Δv, LESSONS 0018)
// at ≥ 1.2 g for 0.15 s on end. Once seen it holds for the rest of the flight (the timeline is
// monotonic, 0047). Called after every sim tick; no allocation.
const BRAKE_G = 1.2, BRAKE_HOLD = 36;   // 0.15 s
function braking(run) {
  if (S.braked) return;
  const c = run.car, th = c.throttles;
  const on = run.phase === 'air' && !c.hullContact && c.vel.y < -0.5 && th[0] + th[1] + th[2] + th[3] > 0.1 && gWindow.read() >= BRAKE_G;
  S.brakeTicks = on ? S.brakeTicks + 1 : 0;
  if (S.brakeTicks >= BRAKE_HOLD) S.braked = true;
}

// One-thumb Assist: touch, the Show or the Wall, Assist, the scheme chosen (src/touch-settings.js).
const thumbPad = document.querySelector('[data-onethumb]');
const thumbVerb = document.querySelector('[data-thumb-verb]'), thumbAct = document.querySelector('[data-thumb-act]'), thumbArc = document.querySelector('[data-thumb-arc]');
const thumbActive = () => !ui.touch.hidden && ui.touch.dataset.scheme === 'thumb' && !S.autopilot;
const thumbAim = mountThumbAim(thumbPad, thumb);   // 0121: the slide to aim and its sight (src/thumb-aim.js)
// 0129: the pad answers a press in the same task, not on the next tick's sample (input.js's own listener on
// the pad has already run by the time it bubbles here, so the press is `pending`).
ui.touch.addEventListener('pointerdown', (e) => {
  if (S.mode === 'live' && S.run && thumbActive() && thumbPad.contains(e.target)) syncThumb(S.run, S.run.car);
});
// 0123: a finger that lands off the pad in the run-up or the climb (a newcomer's thumb on the road, or
// the car) was seen, not taken: the pad pulses (at most once per 3 s; a still outline under reduced
// motion) and, once a run, the cue line says "Hold the pad". Nothing reaches the sim: no input, no press.
// A touch on any control (the pad, the top bar, an instrument, a sheet's buttons) is left alone.
const NUDGE_MS = 400, NUDGE_GAP = 3000, NUDGE_CUE = 2000;   // the cue window outlasts the countdown's "Go" hold
const OFF_PAD_SKIP = 'button, a, input, select, textarea, summary, label, [role="button"], [role="dialog"], [data-inst], [data-onethumb], .ipop, .dmv';
S.nudge = { at: -Infinity, n: 0, cued: false, cueUntil: 0, timer: 0 };
document.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'touch' || S.mode !== 'live' || S.paused || !S.run || !thumbActive()) return;
  // A second finger while the thumb holds the pad isn't a miss.
  if (thumb.held || thumbStage(S.run, S.released) !== 'climb' || e.target?.closest?.(OFF_PAD_SKIP)) return;
  const now = performance.now();
  if (now - S.nudge.at < NUDGE_GAP) return;
  pulsePad(now);
  if (!S.nudge.cued) { S.nudge.cued = true; S.nudge.cueUntil = now + NUDGE_CUE; }
}, true);
// The pad's one 400 ms pulse (0123's; 0494's idle run-up fires the same one).
function pulsePad(now) {
  S.nudge.at = now; S.nudge.n++;
  thumbPad.removeAttribute('data-nudge'); void thumbPad.offsetWidth;   // restart the pulse
  thumbPad.setAttribute('data-nudge', '');
  clearTimeout(S.nudge.timer);
  S.nudge.timer = setTimeout(() => thumbPad.removeAttribute('data-nudge'), NUDGE_MS);
}
function syncScheme() {
  const can = !!S.run && runTier() === 'assist';   // 0181: the Lineup flies one thumb too
  ui.touch.dataset.scheme = touchSet.scheme === 'thumb' && can ? 'thumb' : 'classic';
  ui.touch.dataset.hand = touchSet.hand;
  ui.touch.dataset.tier = runTier();
  ui.touch.dataset.course = S.run?.course || stage.course;
  document.querySelectorAll('[data-controls-label]').forEach((el) => { el.textContent = touchSet.scheme === 'thumb' ? 'One-thumb' : 'Classic'; });
}
const LINEUP_LINE = COURSES.lineup.lineupZ0 - 6.5;   // where it lifts (src/onethumb.js LIFT_EARLY)
const thumbLast = { word: '', warn: null, arc: -1, hang: false };
const padIn = { stage: '', held: false, going: false, landing: false, autoLand: 0, lineup: false, lifting: false, rolled: false, airborne: false, rolling: false, green: true, twice: false, offer: false, wrecked: false, first: false, wait: false };
const padOut = { word: '', stage: '', warn: false };
function syncThumb(run, c) {
  const stage_ = thumbStage(run, S.released);
  const held = thumb.held;
  const lineup = run.course === 'lineup';
  // 0129: the tap on the ledge was taken: the car drives itself out to the lip (≈ 0.9 s) and lets go there.
  // 0188: the words and the amber ask (src/thumb-words.js): once LAND flies (auto-land, or held once), the hold aims.
  const pi = padIn;   // reused every frame (§3.6)
  pi.stage = stage_; pi.held = held; pi.going = stage_ === 'ledge' && (thumb.driving || thumb.pending); pi.landing = thumb.landing;
  pi.autoLand = c.autoLand; pi.lineup = lineup; pi.lifting = thumb.lifting; pi.rolled = thumb.rolled; pi.twice = thumb.twice; pi.offer = thumb.offer;
  pi.airborne = run.phase === 'air' || run.phase === 'drive'; pi.rolling = Math.abs(run.t.rollAccum) > 0.3; pi.green = landing.status() === 'green';
  pi.wrecked = c.valvesShut;   // 0378: the pad names the wreck and stops asking
  pi.first = S.guide?.shown === 'go';   // 0366: a newcomer's idle run-up: "Hold to · Accelerate"
  pi.wait = !!S.hangDay && stage_ === 'ledge' && !S.released && dailyWaiting(run, true);   // 0491: Wait · Daily, the tap still live
  const pad = padState(pi, padOut);
  const word = pad.word, warn = pad.warn;
  if (word !== thumbLast.word) {
    const [v, a] = padWords(word, lineup);
    thumbVerb.textContent = v; thumbAct.textContent = a;
    thumbPad.dataset.stage = pad.stage;
    thumbPad.toggleAttribute('data-first', word === 'start');   // 0366: the longer word's size (styles.css)
    thumbLast.word = word;
  }
  if (warn !== thumbLast.warn) { thumbPad.toggleAttribute('data-warn', warn); thumbLast.warn = warn; }
  // The ring: how far up the curl; in the air, how far down to the ground.
  // 0472: hanging on the ledge, the ring drains with the hang's time left over its last HANG_COUNT_S (amber, data-hang).
  const left = stage_ === 'ledge' ? hangLeft(run) : null;
  const counting = left !== null && left <= HANG_COUNT_S;
  if (counting !== thumbLast.hang) { thumbPad.toggleAttribute('data-hang', counting); thumbLast.hang = counting; }
  const k = lineup && stage_ === 'climb' ? Math.min(1, Math.max(0, (c.pos.z - COURSES.lineup.start.z) / (LINEUP_LINE - COURSES.lineup.start.z)))
    : stage_ === 'climb' || stage_ === 'ledge' ? (run.phase === 'ramp' ? (counting ? Math.min(wallProgress(c.pos), left / HANG_COUNT_S) : wallProgress(c.pos)) : 0)
    : stage_ === 'fly' ? 1 - Math.min(1, Math.max(0, c.pos.y - SPEC.comHeight) / 27) : 1;
  const q = Math.round(k * 100);
  if (q !== thumbLast.arc) { thumbArc.style.strokeDasharray = `${q} 100`; thumbLast.arc = q; }
  thumbAim.sync(run, c, landing.prediction, c.valvesShut ? 'wrecked' : stage_);   // 0121 (0378: no sight on a wreck)
}

// --- Touch controls sheet ----------------------------------------------------------------------
const ctlScreen = ui.screens.controls;
function syncControlsSheet() {
  ctlScreen.querySelectorAll('[data-scheme-opt]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.schemeOpt === touchSet.scheme)));
  ctlScreen.querySelectorAll('[data-hand]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.hand === touchSet.hand)));
  ctlScreen.querySelector('[data-tilt]').setAttribute('aria-checked', String(!!touchSet.tilt));
  ctlScreen.querySelector('[data-tilt-calibrate]').hidden = !touchSet.tilt;
  ctlScreen.querySelector('[data-haptics]').setAttribute('aria-checked', String(!!touchSet.haptics));
  ctlScreen.querySelector('[data-haptics-row]').hidden = !hasHaptics();
  syncScheme();
}
const tiltNote = ctlScreen.querySelector('[data-tilt-note]');
ctlScreen.querySelectorAll('[data-scheme-opt]').forEach((b) => b.addEventListener('click', () => {
  setSetting('scheme', b.dataset.schemeOpt);
  if (touchSet.scheme === 'thumb' && S.tier !== 'assist') { setTier('assist'); ui.cue_('One-thumb flies Assist', 1600); }
}));
ctlScreen.querySelectorAll('[data-hand]').forEach((b) => b.addEventListener('click', () => setSetting('hand', b.dataset.hand)));
ctlScreen.querySelector('[data-haptics]').addEventListener('click', () => { setSetting('haptics', !touchSet.haptics); buzz('tap'); });
ctlScreen.querySelector('[data-tilt]').addEventListener('click', async () => {
  if (touchSet.tilt) { disableTilt(); tiltNote.textContent = 'Off. Steer with the stick (or hold the line in One-thumb).'; return; }
  const ok = await enableTilt();
  tiltNote.textContent = ok ? 'On. Hold the phone how you play and press Calibrate. Tilt steers on the ground.' : 'Motion access was not given, or this device has no tilt sensor.';
  if (ok) setTimeout(() => { if (touchSet.tilt && !tiltSeen()) tiltNote.textContent = 'On, but no tilt readings yet: this device may not have the sensor.'; }, 600);
});
ctlScreen.querySelector('[data-tilt-calibrate]').addEventListener('click', () => { calibrateTilt(); buzz('tap'); tiltNote.textContent = 'Calibrated: this is straight ahead.'; });
onSettings(syncControlsSheet);
onSettings(() => S.titleCard?.());   // 0139: one-thumb or classic changes the Daily card's hint
syncControlsSheet();
// The pause sheet's All controls (a keyboard) opens the same sheet, where every key is listed.
document.querySelectorAll('[data-controls-open], [data-all-controls]').forEach((b) => b.addEventListener('click', () => { syncControlsSheet(); ui.show('controls', true); }));

// Driving (0066, src/driving.js): Easy / Standard / Advanced on the ground in every mode, on this device.
// Radiogroups take the arrow keys (and Tab lands on the checked one).
const driveNote = ctlScreen.querySelector('[data-drive-note]');
function syncDriving() {
  const d = drivingSettings, adv = d.level === 'advanced';
  for (const [sel, key, val] of [['[data-drive-level]', 'driveLevel', d.level], ['[data-drive-tc]', 'driveTc', d.tc]]) {
    ctlScreen.querySelectorAll(sel).forEach((b) => { const on = b.dataset[key] === val; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; });
  }
  ctlScreen.querySelector('[data-drive-abs]').setAttribute('aria-checked', String(d.abs));
  ctlScreen.querySelectorAll('[data-drive-adv]').forEach((el) => { el.hidden = !adv; });
  driveNote.textContent = LEVEL_INFO[d.level].blurb;
  document.querySelectorAll('[data-driving-label]').forEach((el) => { el.textContent = LEVEL_INFO[d.level].name; });
}
function radioKeys(group, sel, pick) {
  group.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault(); e.stopPropagation();
    const opts = [...group.querySelectorAll(sel)], i = opts.indexOf(document.activeElement);
    const next = opts[(Math.max(0, i) + step + opts.length) % opts.length];
    pick(next); next.focus();
  });
}
const pickLevel = (b) => setDriving({ level: b.dataset.driveLevel });
const pickTc = (b) => setDriving({ tc: b.dataset.driveTc });
ctlScreen.querySelectorAll('[data-drive-level]').forEach((b) => b.addEventListener('click', () => pickLevel(b)));
ctlScreen.querySelectorAll('[data-drive-tc]').forEach((b) => b.addEventListener('click', () => pickTc(b)));
radioKeys(ctlScreen.querySelector('[data-drive-levels]'), '[data-drive-level]', pickLevel);
radioKeys(ctlScreen.querySelector('[data-drive-tcs]'), '[data-drive-tc]', pickTc);
ctlScreen.querySelector('[data-drive-abs]').addEventListener('click', () => setDriving({ abs: !drivingSettings.abs }));
onDriving(syncDriving);
syncDriving();
document.querySelectorAll('[data-driving-open]').forEach((b) => b.addEventListener('click', () => {
  syncControlsSheet(); ui.show('controls', true);
  ctlScreen.querySelector('[data-drive-level][aria-checked="true"]')?.focus({ preventScroll: true });
}));
ctlScreen.querySelector('[data-controls-close]').addEventListener('click', () => ui.show('controls', false));
// No page zoom from a stray pinch in a run or on the stage and the sticks; the title, menus and sheets pinch-zoom (0100,
// WCAG 1.4.4; CSS touch-action does the same for Chrome). iOS Safari's own pinch event, so the same split here.
const pauseOpen = () => !document.querySelector('[data-screen="pause"]')?.hidden;   // the pause sheet zooms like any sheet
// 0503: a countdown held pinched-in (body[data-zoomed]) must take the pinch-out that lets it go, stage included.
const noZoom = (e) => !document.body.hasAttribute('data-zoomed') && ((RUN_MODES.has(document.body.dataset.mode) && !pauseOpen()) || !!e.target?.closest?.('#stage, [data-touch], [data-nozzle-pad]'));
for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, (e) => { if (noZoom(e)) e.preventDefault(); }, { passive: false });
document.addEventListener('dblclick', (e) => { if (!e.target.closest?.('input, textarea')) e.preventDefault(); }, { passive: false });

// The cue's glyph follows the device last used: the touch button, the key, or the pad's button.
const PAD_GLYPH = { '↑': 'RT', Space: 'A', Shift: 'B', F: 'RB', '← →': 'stick', 'A or D': 'LB or RB' };
const kbd = (touchLabel, keyLabel) => {
  const dev = lastDevice();
  const pad = dev === 'pad' ? (keyLabel === 'F' && S.flyTier === 'advanced' ? 'A' : PAD_GLYPH[keyLabel]) : null;
  return `<kbd>${dev === 'touch' ? touchLabel : pad || keyLabel}</kbd>`;
};
// The cues teach the sequence for the tier you fly. With Assist: release, then hold BOOST and LAND
// together (the computer caps the carry and rolls you out). Pro and Advanced fly by the HUD: roll
// out by the dial, brake at the BRAKE line.
const cueHys = { slow: false, tilted: false };   // which side of each cue threshold the flight is on
// Live pointers (0079): for a new player (or a struggling one, S.coachLive), the one timely pointer
// just before the mistake, from the predictor (read-only): "Let go now" on the ledge, "Land now" as the
// descent leaves the green with LAND not held (Assist), "Brake now" at the BRAKE line (Pro, Advanced).
// One per phase per run: a window opens once, shows while it holds, and never reopens (0 → 1 → 2).
S.ptr = { release: 0, land: 0, brake: 0 };
function livePtr(kind, want) {
  const st = S.ptr[kind];
  if (st === 0 && want) S.ptr[kind] = 1;
  else if (st === 1 && !want) S.ptr[kind] = 2;
  return S.ptr[kind] === 1;
}
const kbdWrap = (k) => `<kbd>${k}</kbd>`;
function cues(run, c) {
  const v = Math.hypot(c.vel.x, c.vel.y, c.vel.z);
  const tier = S.flyTier, adv = tier === 'advanced';
  // 0378: the crash sensor shut every valve: no order the car can't carry out (roll out, brake, LAND, the guide's, the pad's).
  if (c.valvesShut) return ui.clearCue();
  if (S.guide && guideCue(run, c)) return;
  if (thumbActive()) return thumbCues(run, c, v);
  if (run.phase === 'drive' && v < 2) return ui.cue_(`Hold ${kbd('GO', '↑')} to drive`, 600);
  if (run.course !== 'lineup') {
    const show = run.course === 'show';
    if (run.phase === 'drive' && c.pos.z > -40) return ui.cue_(`Fan spooling · crawl in, about 20 km/h`, 600);
    if (run.phase === 'ramp' && run.t.progress < 0.88) return ui.cue_(tier === 'assist' ? `Hold ${kbd('GO', '↑')}: Assist holds a crawl on suction` : `Feather ${kbd('GO', '↑')}: crawl up on suction`, 500);
    if (run.phase === 'ramp' && !S.released && run.t.progress < 0.92) return ui.cue_('Onto the ledge, then stop', 500);
    if (run.phase === 'ramp' && !S.released) {
      const n = hangCount(run);   // 0472: the hang's last seconds, counted on the line
      const wait = S.hangDay && dailyWaitCue(run, false);   // 0491: a hang Daily's wait first
      if (wait) return ui.cue_(wait, 500);
      if (S.coachLive && livePtr('release', true)) return ui.cue_(withCount(livePointer('release', S.ptrCtx, kbdWrap), n), 500);
      return ui.cue_(withCount(`Upside down on the ledge · ${kbd('RELEASE', 'Space')} to let go`, n), 500);
    }
    // The Show: the row is under you. The rear jets carry you out over it (≈10 m/s is enough).
    // Thresholds have an enter and an exit (hysteresis), so a speed or an attitude hovering on the
    // line can't flip the cue between two messages.
    const vh = Math.hypot(c.vel.x, c.vel.z);
    cueHys.slow = cueHys.slow ? vh < 10.5 : vh < 9.5;
    const boostCue = show && run.phase === 'air' && !run.t.crossedRow && cueHys.slow && c.pos.z > COURSES.show.rowNear;
    if (tier === 'assist') {
      if (boostCue) return ui.cue_(`Hold ${kbd('BOOST', 'F')} + ${kbd('LAND', 'Shift')} · over the row`, 400);
      // Assist's auto-land (src/sim/vehicle.js): LAND came too late to stop, so the computer started it.
      if (run.phase === 'air' && c.autoLand) return ui.cue_(`Auto-LAND · braking for you · ${kbd('LAND', 'Shift')} next time`, 500);
      if (S.coachLive && livePtr('land', run.phase === 'air' && !liveInput.level && landing.status() !== 'green')) return ui.cue_(livePointer('land', S.ptrCtx, kbdWrap), 500);
      if (run.phase === 'air') return ui.cue_(`Hold ${kbd('LAND', 'Shift')}: it rolls you out and brakes`, 500);
      return;
    }
    if (boostCue) return ui.cue_(adv ? `${kbd('BOOST', 'F')} the rear row · carry over the roofs` : `${kbd('BOOST', 'F')} · carry about 10 m/s over the row`, 400);
    const upY = landing.prediction.upY;
    cueHys.tilted = cueHys.tilted ? upY < 0.9 : upY < 0.85;
    if (run.phase === 'air' && cueHys.tilted) return ui.cue_(adv ? `Roll out: ${kbd('Q+Z or E+C', 'A or D')} · watch the dial` : `Roll out: ${kbd('stick', '← →')} · let go early`, 400);
    if (S.coachLive) {
      const lift = c.throttles[0] + c.throttles[1] + c.throttles[2] + c.throttles[3];
      if (livePtr('brake', run.phase === 'air' && c.vel.y < -1 && lift < 1 && S.hudAlt <= landing.prediction.brakeBy + 1.5)) return ui.cue_(livePointer('brake', S.ptrCtx, kbdWrap), 400);
    }
    if (run.phase === 'air') return ui.cue_(`Brake: hold ${kbd('LIFT', 'Space')} at the BRAKE line`, 400);
    return;
  }
  const lz = c.pos.z;
  if (run.phase === 'drive' && lz > -14 && lz < COURSES.lineup.lineupZ0) return ui.cue_(`Hold ${kbd('LIFT', 'Space')} at the line`, 600);
  if (run.phase === 'air' && Math.abs(run.t.rollAccum) < 0.3 && c.vel.y < 4) return ui.cue_(`${kbd('stick sideways', '← →')} to roll`, 500);
  if (run.phase === 'air' && Math.abs(run.t.rollAccum) > 5.6 && c.vel.y < 0) return ui.cue_(`Hold ${kbd('LAND', 'Shift')}`, 500);
}

// --- The first jump's guide (0248, src/guide.js) ------------------------------------------------------------------
// On a newcomer's Jump (one thumb, keys or a pad), the cue line says the one thing due now, in five words or fewer, and
// nothing else: the hint goes the moment it's done. On one thumb the pad breathes while "Hold to go" is up. A Skip chip
// rides the first hint of a first attempt and ends the guide for good (coldgas_guide). Read every live frame into one
// reused object; the words are written to the cue only when they change (ui.cue_).
const GUIDE_KEY = 'coldgas_guide';
const goSkip = {};   // "Hold to go" with its Skip chip, made once per device's words (no string per frame)
function guideSkipped() { try { return localStorage.getItem(GUIDE_KEY) === 'skip'; } catch { return false; } }
const gs = { phase: '', held: false, released: false, ledge: false, nearLine: false, rising: false, tilted: false, rolled: false, rolledOut: false, landOn: false, landHeld: false, computerRolls: false, aimable: false, sight: false, aimRoom: false, slid: false, leanable: false, leanRoom: false, offRing: false, leanLong: null, leaned: false };
function guideCue(run, c) {
  const mode = guideMode(S.ptrCtx || pointerCtx());
  if (!mode) return false;
  const thumbOn = mode === 'thumb' && thumbActive(), lineup = run.course === 'lineup';
  gs.phase = run.phase;
  gs.held = thumbOn ? thumb.held : liveInput.throttle > 0;
  gs.released = lineup ? run.phase === 'air' || (thumbOn && thumb.lifting) : S.released || (thumbOn && (thumb.driving || thumb.pending));
  gs.ledge = !lineup && (thumbOn ? thumbStage(run, S.released) === 'ledge' : run.phase === 'ramp' && run.t.progress >= 0.92);
  gs.nearLine = lineup && c.pos.z > -14;
  gs.rising = c.vel.y > 0;
  const upY = 1 - 2 * (c.quat.x * c.quat.x + c.quat.z * c.quat.z);   // the car's up vector's y
  gs.tilted = !lineup && upY < 0.85;
  gs.rolled = Math.abs(run.t.rollAccum) > 0.3; gs.rolledOut = Math.abs(run.t.rollAccum) > 5.6;
  gs.landHeld = liveInput.level > 0 || (thumbOn && thumb.landing);
  gs.landOn = gs.landHeld || c.autoLand > 0;
  gs.computerRolls = lineup && thumbOn;
  // 0263: the touchdown slide, as the pad's sight shows it (src/thumb-aim.js) and the control reads it (src/onethumb.js).
  gs.aimable = thumbOn;
  gs.sight = thumbOn && run.phase === 'air' && thumbStage(run, S.released) === 'fly' && upY > thumb.aimUy;
  gs.aimRoom = c.pos.y - SPEC.comHeight > THUMB.aimFloor + THUMB.aimFade;
  // Only a slide the sight is up for counts: a held thumb's drift on the run-up or in the roll is not the lesson (review).
  gs.slid = gs.sight && thumb.held && (thumb.aim.x !== 0 || thumb.aim.y !== 0);
  // 0493: keys and a pad lean (the nose) toward the pad while the HUD's touchdown marker (landing.prediction) is off the 7 m ring.
  // Not on Advanced: its keys and stick fly the valves, never `pitch`/`roll`, so no lean could ever be taken (review).
  gs.leanable = !thumbOn && (mode === 'key' || mode === 'pad') && S.flyTier !== 'advanced';
  gs.leanRoom = c.pos.y - SPEC.comHeight > LEAN_FLOOR;
  if (gs.leanable && run.course === 'show' && run.phase === 'air') {
    const pr = landing.prediction, pad = COURSES.show.pad, dx = pr.landX - pad.x, dz = pr.landZ - pad.z;
    gs.offRing = dx * dx + dz * dz > LEAN_RING * LEAN_RING;
    // 0496: past the pad or short of it along the run (the Show heads −z, as the coach's markMiss reads it): the key to name.
    // A miss mostly to the side has no pitch key (review: drift mixed into a velocity projection could name the wrong one).
    gs.leanLong = Math.abs(dx) < Math.abs(dz) ? dz < 0 : null;
    gs.leaned = leanPress(S.guide, !gs.tilted, liveInput.pitch !== 0);   // the nose only (src/guide.js 0493)
  } else { gs.offRing = false; gs.leanLong = null; gs.leaned = false; }
  const step = guideStep(S.guide, gs);
  const breathe = thumbOn && step === 'go';
  if (thumbPad.hasAttribute('data-guide') !== breathe) thumbPad.toggleAttribute('data-guide', breathe);
  // 0470: the hint on the line was just done (the press, the tap, the slide): it goes this frame, not after its 600 ms,
  // and the next one (if any) takes the line at once. A done step never comes back, so this can't flap.
  // (0472: the tap's line changes within its step, the count and a held thumb's "Lift, then tap": the one before may still be
  // on the line while the new one waits out the cue's hold, so both go.)
  // 0493: the lean's line also goes the frame its window shuts (below 5 m, inside the ring): a lean in the last metres
  // switches off LAND's line hold, which is what the floor keeps the hint out of (review).
  if (S.guideSaid && step !== S.guideSaid && (cueStale(S.guide, S.guideSaid) || S.guideSaid === 'aim')) { ui.dropCue(S.guideHtml); if (S.guideHtmlWas) ui.dropCue(S.guideHtmlWas); S.guideSaid = ''; S.guideHtmlWas = ''; }
  // 0472: a resumed attempt has the tap done already; on the ledge the hang's count still has to reach the line.
  if (!step) return hangCount(run) === null && !(S.hangDay && dailyWaitCue(run, thumbOn));   // 0491: the Daily's wait reaches the line too
  let words = guideWords(step, thumbOn ? 'thumb' : mode === 'thumb' ? '' : mode, run.course, S.guide.lean);
  if (!words) return true;
  // 0494: a first run-up nobody has touched: at 4 s of live ticks the pad pulses once and the line says "Hold the pad" for 2 s.
  const idle = S.idle ? idleStep(S.idle, run.tick - S.startTick, gs.held, thumbOn && step === 'go' && S.guideFrom === 0) : '';
  if (idle === 'fire' && performance.now() - S.nudge.at >= NUDGE_GAP) pulsePad(performance.now());   // not on top of 0123's pulse
  if (idle) words = 'Hold the pad';
  // 0472: the hang's last seconds are counted on the tap's line; a held thumb is told to lift first.
  if (step === 'tap') { const n = hangCount(run); if (n !== null) words = withCount(thumbOn && thumb.held ? 'Lift, then tap' : words, n); else words = (S.hangDay && dailyWaitCue(run, thumbOn)) || words; }
  const html = step === 'go' && S.guideFrom === 0 ? (goSkip[words] ??= `${words}<button type="button" class="guide-skip" data-guide-skip>Skip</button>`) : words;
  ui.cue_(html, 600);
  if (S.guideSaid === step && S.guideHtml !== html) S.guideHtmlWas = S.guideHtml;
  S.guideSaid = step; S.guideHtml = html;
  return true;
}
document.addEventListener('click', (e) => {
  if (!e.target.closest?.('[data-guide-skip]')) return;
  try { localStorage.setItem(GUIDE_KEY, 'skip'); } catch { /* this run only */ }
  S.guide = null; S.guideWreck = '';
  thumbPad.removeAttribute('data-guide');
  ui.clearCue();
});

// One-thumb: the pad itself says hold / tap; the cue line names the moment.
function thumbCues(run, c, v) {
  const held = thumb.held;
  if (!held && performance.now() < S.nudge.cueUntil && thumbStage(run, S.released) === 'climb') return ui.cue_('Hold the pad', 600);   // 0123
  if (run.course === 'lineup') {   // 0181
    if (run.phase === 'drive' && !thumb.lifting) return ui.cue_(held || v > 2 ? 'Driving · it lifts at the line' : 'Hold the pad to drive', 600);
    if (!thumb.rolled && (run.phase === 'air' || run.phase === 'drive')) return ui.cue_(Math.abs(run.t.rollAccum) > 0.3 ? 'Rolling 360° · hold to land' : 'Lifting you over the row', 500);
  }
  if (run.phase === 'drive') return ui.cue_(held || v > 2 ? 'Climbing · let go to stop' : 'Hold the pad to climb', 600);
  if (run.phase === 'ramp' && !S.released && run.t.progress >= THUMB.tapAt && (thumb.driving || thumb.pending)) return ui.cue_('Letting go · out to the lip', 600);
  if (run.phase === 'ramp' && !S.released) {
    if (run.t.progress < 0.92) return ui.cue_('Up the curl on suction', 600);
    const n = hangCount(run);   // 0472: a held thumb must lift, then tap (a lift alone doesn't let go)
    const wait = S.hangDay && dailyWaitCue(run, true);   // 0491: a hang Daily's wait first; the pad's tap stays live
    if (wait) return ui.cue_(wait, 600);
    return ui.cue_(n === null ? 'On the ledge · tap to let go' : withCount(held ? 'Lift, then tap' : 'Tap to let go', n), 600);
  }
  if (run.phase === 'air' || S.released) {
    if (run.course === 'show' && !run.t.crossedRow && c.pos.z > COURSES.show.rowNear) return ui.cue_('Carrying you over the row', 500);
    if (!held && (c.autoLand || thumb.landing)) return ui.cue_('Auto-land · braking for you', 500);
    if (!held) return ui.cue_('Hold to land: it rolls you out and brakes', 500);
  }
}

// --- Replay (behind the results sheet, and on demand) ----------------------------------------
// The clock advances first, then the pose is sampled between frames (src/render/replay.js).
const fcomp = [0, 0, 0, 0], fspin = [0, 0, 0, 0];
const fvel = new THREE.Vector3();
const replayBodies = [];
const rpose = newReplayPose();
// Start the replay at frame t, already at that moment's speed (no ease from wherever it was).
function replayFrom(t) {
  S.replayT = t;
  const fr = S.run?.frames;
  S.replaySlow = fr?.length ? slowTarget(fr[Math.min(fr.length - 1, Math.floor(t))], S.run.course) : 1;
  frameReplay();
}
// Replay on a phone (0068). Where the results sheet covers the screen (a phone upright), Replay folds it
// down to a peek (verdict, total, Retry · Home · Scores) and the replay plays full-frame above it; a tap on
// the peek, Scores, Esc or the replay's end brings the sheet back. The sheet is only moved and hidden, never
// re-rendered, so its scroll and the judges' typing carry on underneath. Wherever the sheet sits beside the
// replay, Replay leaves it there. Either way the director frames the replay in what the results leave.
const resultsEl = document.querySelector('[data-screen="results"]');
const sheetEl = resultsEl.querySelector('.sheet'), peekEl = resultsEl.querySelector('[data-peek]');
S.peek = false;
function peek(on) {
  if (on === !!S.peek) return;   // (setMode calls this from boot, before S.peek is set)
  // Only where the sheet leaves under a quarter of the width to the replay.
  if (on && innerWidth - sheetEl.offsetWidth >= innerWidth * 0.25) return;
  const hadFocus = resultsEl.contains(document.activeElement);
  S.peek = on;
  if (on) {
    peekEl.querySelector('[data-p-verdict]').textContent = resultsEl.querySelector('[data-r-verdict]').textContent;
    peekEl.querySelector('[data-p-total]').textContent = resultsEl.querySelector('[data-r-total]').textContent;
    resultsEl.dataset.peek = '';
  } else delete resultsEl.dataset.peek;
  peekEl.hidden = !on;
  document.body.toggleAttribute('data-peek', on);
  sheetEl.inert = on;
  if (hadFocus) (on ? peekEl.querySelector('[data-peek-back]') : sheetEl.querySelector('[data-replay]'))?.focus({ preventScroll: true });
  frameReplay();
}
// The region the replay is framed in: above the peek, left of a sheet beside it, above the calm sheet's first line, or the
// whole screen.
function frameReplay() {
  const w = innerWidth, h = innerHeight, band = calmBand();
  if (S.peek) director.setRegion(0, 0, w, h - peekEl.offsetHeight);
  else if (!resultsEl.hidden && sheetEl.offsetLeft >= w * 0.25) director.setRegion(0, 0, sheetEl.offsetLeft, h);
  else if (band) director.setRegion(0, 0, w, band, true);
  else director.setRegion();
}
// 0202: on a phone the calm sheet (a player's first runs) sits at the foot of the screen over a fade, and the replay
// plays above it. The car is framed in the band over the sheet's first line, not under the verdict. The line's place in
// the layout (offsetTop: a line's own rise or the sheet's slide-in don't move it); 0 where there's no such band (the
// full sheet, More, a sheet beside the replay).
function calmBand() {
  if (resultsEl.hidden || !resultsEl.hasAttribute('data-calm') || resultsEl.hasAttribute('data-more') || sheetEl.offsetLeft >= innerWidth * 0.25) return 0;
  let first = null;
  for (const el of sheetEl.children) if (el.getClientRects().length) { first = el; break; }
  if (!first) return 0;
  let top = -sheetEl.scrollTop;
  for (let e = first; e && e !== document.body; e = e.offsetParent) top += e.offsetTop;
  return top >= innerHeight * 0.2 ? top : 0;
}
// The band moves when the sheet's lines do (NEXT RUN arrives a beat after the sheet, the calm sheet opens to More), not
// with the frame: observed, never measured per frame.
const bandWatch = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (!resultsEl.hidden) frameReplay(); }) : null;
for (const el of sheetEl.children) bandWatch?.observe(el);
new MutationObserver(() => frameReplay()).observe(resultsEl, { attributes: true, attributeFilter: ['hidden', 'data-calm', 'data-more'] });
sheetEl.addEventListener('scroll', () => { if (resultsEl.hasAttribute('data-calm')) frameReplay(); }, { passive: true });
peekEl.addEventListener('click', (e) => { if (!e.target.closest('button') || e.target.closest('[data-peek-back]')) peek(false); });
function replayStep(dt) {
  const frames = S.run?.frames;
  if (!frames?.length) return;
  if (stepReplayClock(S, frames, dt, S.run.course)) { director.restart(); hero.placed(); peek(false); }   // hold a beat, loop (the sheet comes back)
  const slow = S.replaySlow;
  const p = placeReplay(S.replayT);
  const f = frames[p.i0], g = frames[p.i1];
  fvel.set(g[0] - f[0], g[1] - f[1], g[2] - f[2]).multiplyScalar(60);
  stage.rocket?.simClock((S.replayT * FRAME_EVERY) / 240);
  // The crash, re-shown from the run's impact events at the tick on screen.
  crash.feed(S.run.impacts, Math.floor((S.replayT + 1) * FRAME_EVERY), fvel);
  plumes.update(dt * slow, S.time, p.thr, fvel, 0);
  updateAudio({ speed: fvel.length() * slow, grounded: p.pos.y < 0.7, throttles: p.thr });
  surfaces(dt * slow, p.pos, p.quat, fvel, S.run.car.course, false);
}
// The replay's pose at frame clock t: the car (wheels, steer, fan) and every parked body, as the run had them. Returns
// the sample (src/render/replay.js). The replay draws it each frame; the share card (0383) borrows it for its moment.
function placeReplay(t) {
  const frames = S.run.frames;
  const nb = (frames[0].length - BODY_FRAME) / BODY_STRIDE;
  while (replayBodies.length < nb) replayBodies.push({ cx: 0, cy: 0, cz: 0, qx: 0, qy: 0, qz: 0, qw: 1 });
  replayBodies.length = nb;
  const p = sampleReplay(frames, t, rpose);
  const f = frames[p.i0], g = frames[p.i1], k = p.k;
  syncCar(p.pos, p.quat, p.comp, p.spin, p.steer);
  // The bodies between this frame and the next, as the car is (positions lerped, attitude nlerped).
  for (let b = 0; b < replayBodies.length; b++) {
    const o = BODY_FRAME + BODY_STRIDE * b, r = replayBodies[b], j = 1 - k;
    r.cx = f[o] * j + g[o] * k; r.cy = f[o + 1] * j + g[o + 1] * k; r.cz = f[o + 2] * j + g[o + 2] * k;
    const sg = f[o + 3] * g[o + 3] + f[o + 4] * g[o + 4] + f[o + 5] * g[o + 5] + f[o + 6] * g[o + 6] < 0 ? -1 : 1;
    const qx = f[o + 3] * j * sg + g[o + 3] * k, qy = f[o + 4] * j * sg + g[o + 4] * k, qz = f[o + 5] * j * sg + g[o + 5] * k, qw = f[o + 6] * j * sg + g[o + 6] * k;
    const l = Math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw) || 1;
    r.qx = qx / l; r.qy = qy / l; r.qz = qz / l; r.qw = qw / l;
  }
  stage.setBodies(replayBodies);
  hero.setFan?.(p.fan);
  return p;
}

// --- Title idle: an occasional breath from the lift jets --------------------------------------
function titleStep(dt) {
  stage.setBodies(null);
  const t = S.time % 9;
  const puff = t > 6.2 && t < 6.9 ? Math.sin(((t - 6.2) / 0.7) * Math.PI) * 0.35 : 0;
  for (let i = 0; i < 4; i++) S.idleThrottles[i] = puff;
  plumes.update(dt, S.time, S.idleThrottles, zeroVel, 0);
  updateAudio({ title: true, throttles: S.idleThrottles });
}

// --- Main loop ------------------------------------------------------------------------------
let lastT = performance.now();
// The title draws at ~30 fps (src/pace.js, 0049): a skipped frame does nothing but keep the cue line's
// clock, and heal hears of it, so obs times the frame the title does draw against the display's interval.
const titlePace = createPacer();
// [obs] The loop is scheduled first, so nothing below can stop it; heal.frame times the frame and
// catches, records and recovers from anything it throws (src/obs/heal.js).
function frame(now) {
  requestAnimationFrame(frame);
  if (S.mode !== 'title') titlePace.reset();
  else if (!titlePace.due(now)) { heal.skip(now); syncLife(); ui.tickCue(); return; }
  heal.frame(now, frameBody);
  syncLife();
  // The cue line's deadlines (src/ui.js), after the frame has asked for its cues: a message asked
  // for every frame stays up however long a frame takes; paused, or if the frame threw, they still run.
  ui.tickCue();
}
function frameBody(now) {
  const dt = Math.min(0.1, (now - lastT) / 1000);
  lastT = now;
  if (pollPads()) { lastGesture = now; if (S.mode === 'live' && !S.autopilot) funnel.input(now); }   // a pad in use becomes the device; Start pauses (and resumes); 0245 first_input
  if (!S.paused && !S.adBreak) {
    // A crash's slow-motion beat scales the game clock (live and replay); the effects run on it too.
    const slow = S.mode === 'live' || S.mode === 'results' || S.mode === 'replay' ? crash.timeScale() : 1;
    crash.update(dt);
    S.time += dt;
    if (S.mode === 'title') titleStep(dt);
    else if (S.mode === 'countdown') {
      const L = S.countLen, held = zoomHold.hold();   // 0503: pinched in, the countdown and the sim wait ("Pinch out to start")
      if (held) { /* no tick */ }
      else if (L < 3) {
        // A retry: one beat of READY, then go. The car is already on its mark.
        if (S.countT === 0) ui.countdown(S.countWord || 'Ready');
        S.countT += dt;
      } else {
        const before = Math.ceil(L - S.countT);
        S.countT += dt;
        const after = Math.ceil(L - S.countT);
        if (S.countT < 0.02 || after !== before) ui.countdown(after > 0 ? after : 0);
      }
      // "Go" holds for its moment (0.7 s) before the first live cue may replace it.
      if (S.countT >= L && !held) { setMode('live'); ui.countdown(0); if (S.countWord !== 'Go') ui.cue_(S.autopilot ? 'The reference jump' : 'Go', 900, { hold: 700 }); }
      plumes.update(dt, S.time, S.idleThrottles.fill(0), zeroVel, 0);
      ui.setClock(S.countT - L);
    } else if (S.mode === 'live') { if (!S.holdLive) liveStep(dt * slow); }   // S.holdLive: e2e steps the live clock itself (0199)
    else if (S.mode === 'results' || S.mode === 'replay') replayStep(dt * slow);
    else if (S.mode === 'drive') fd().frame(dt * crash.timeScale(), S.time);   // Free Drive / the Sandbox run their own cameras

    if (S.mode !== 'drive') syncGhost();
    const live = S.mode === 'live' || S.mode === 'countdown';
    if (S.mode !== 'drive') director.update(dt, S.time, {
      carPos: carRoot.position, carVel: live && S.run ? S.run.car.vel : zeroVel,
      phase: S.run?.phase || 'drive',
      mode: S.mode === 'title' ? 'title' : S.mode === 'results' || S.mode === 'replay' ? 'replay' : 'live',
      course: stage.course,   // [stage]
      subject: hero.group,    // the title's upright framing measures the car's own box (0131)
    });
    // The car on the Wall's deck or its run-up: the stage's deck look (0187, 0193), from where the car is drawn, live and
    // in the replay: the red dims on both, the bloom's threshold rises on the deck only.
    const deckless = S.mode === 'title' || stage.course === 'lineup', cp = carRoot.position, kOn = deckless ? 0 : deckOn(cp.x, cp.y, cp.z);
    stage.setDeck(deckless ? 0 : Math.max(kOn, runUp(cp.x, cp.y, cp.z)), kOn);
    stage.render(S.time, S.mode);
    if (S.mode === 'results' || S.mode === 'replay') shareClip.frame(canvas, S.replayT);   // 0504: the frame just drawn, copied while recording
  }
}

// --- Pause, background and return (0060) --------------------------------------------------------
// Quiet: paused (a run or Free Drive), a hidden tab, or the title left alone for a minute; the context
// stops rather than holding the last gains. Awake: a run, the judging and the replay keep the screen on.
const TITLE_IDLE_MS = 60_000;
let quiet = false, awake = false;
function syncLife(force = false) {
  const hidden = document.hidden;
  const q = hidden || S.paused || !!S.adBreak || (S.mode === 'drive' && !!fd()?.paused) || (S.mode === 'title' && performance.now() - lastGesture > TITLE_IDLE_MS);
  if (q !== quiet || force) { quiet = q; if (q) suspendAudio(); else resumeAudio(); }
  const a = !hidden && !S.paused && (S.mode === 'countdown' || S.mode === 'live' || S.mode === 'results' || S.mode === 'replay');
  if (a !== awake || force) { awake = a; syncWake(a); }
}
// Paused, the loop draws nothing: a rotation or a resize would leave the canvas blank (a resized
// buffer is cleared). Draw the frozen frame again, now in the new shape and once the buffer settles.
function redrawPaused() { if (S.paused && stage) stage.render(S.time, S.mode); }

// The pause sheet's controls (0092, audit 2026-10-30): the four that matter for the tier and the device in
// use (src/pointer.js pauseRows), never another device's map. A keyboard gets All controls under them: the
// Controls sheet lists every key (the four paragraphs that used to fill this sheet).
function drawPauseKeys() {
  const el = ui.screens.pause, ctx = pointerCtx(S.run?.course || stage.course, S.flyTier);
  el.dataset.device = ctx.device;
  el.querySelector('[data-pause-keys="device"]').replaceChildren(...pauseRows(ctx).map((r) => { const p = document.createElement('p'), b = document.createElement('b'); b.textContent = r.label; p.append(b, r.text); return p; }));
  el.querySelector('[data-all-controls]').hidden = ctx.device !== 'key';
}

// --- Wiring ---------------------------------------------------------------------------------
function pause(on) {
  if (S.mode === 'drive') { if (fd().layer?.editing) return; on ??= !fd().paused; if (on) { resetInput(); setMore(false); } fd().pause(on); return; }
  on ??= !S.paused;
  if (S.mode !== 'live' && S.mode !== 'countdown') return;
  if (on) { resetInput(); setMore(false); }   // nothing held comes back held from the pause sheet; the Menu goes with the run (0095)
  else ui.show('controls', false);   // P or a pad's Start resumes from under Controls too: it goes with the pause
  S.paused = on;
  if (on) { drawPauseKeys(); ui.screens.pause.querySelector('.sheet').scrollTop = 0; }   // Resume first, at the top
  ui.show('pause', on);
  lastT = performance.now();
}

bindInput(document.body, { onPause: () => pause(), running: () => S.mode === 'live' || S.mode === 'countdown' });
// The device changed mid-run (a key or a pad on an iPad, a finger on a touchscreen laptop): the touch
// controls follow it, and one-thumb with them (thumbActive reads the overlay).
onDevice(() => {
  S.titleCard?.();   // 0139: the Daily card's hint is in the device's words
  if (S.mode !== 'live' && S.mode !== 'countdown') return;
  ui.touch.hidden = !usingTouch() || !!S.autopilot || beat.active;
  syncScheme();
  S.ptrCtx = pointerCtx(S.run?.course || stage.course, S.flyTier);
  if (S.paused) drawPauseKeys();
});
const on = (sel, fn) => document.querySelectorAll(sel).forEach((el) => el.addEventListener('click', fn));
// The first Jump on this device shows how to fly first (skippable, remembered); a deep link never waits.
// 0247: a newcomer's Jump flies at once: the first jump is taught inside the run (0248), and How to fly stays on the title.
const jump = (from = null) => (howtoSeen() || firstRun() ? startRun('jump') : openHowto({ then: () => startRun('jump'), from }));
// 0465: on a challenge link, Jump on the challenge's course is Take the challenge (src/comeback.js race).
on('[data-start]', (e) => { titleLeave.jumpTap(); if (S.mode === 'title' && comeback.race(stage.course)) return; jump(e.currentTarget); });
on('[data-reveal]', () => startRun('reveal'));
// Retry: straight back onto the mark with a one-beat READY (a drill restarts itself; the reference
// jump hands over to you). Home: the title. Both from anywhere in a run: the HUD's quick buttons,
// the results, the pause sheet, R / Enter and H.
// 0199: a Retry or Home during the landing's beat settles the run first (its sheet's bookkeeping: the run count,
// the best and its ghost, the medal), as the sheet would have; then goes on as from the sheet.
function settleBeat() {
  if (!beat.active || S.mode !== 'live') return;
  if (!S.run.after.done) aftermath(S.run);
  finishRun();
}
function retry() {
  settleBeat();
  S.paused = false; ui.show('pause', false);
  obs.play('retry');
  if (S.drill) return retryDrill();
  afterResults(() => startRun('jump', true));
}
// 0303: `fromCard` is a Home pressed on the results (the sheet, the replay's peek, the theatre's own row, H): it counts
// `card-home` once the page really leaves, only after a landed Jump. The HUD's quick Home and the pause sheet never count.
function goHome(fromCard = false) {
  settleBeat();
  // An unposted board jump on the sheet (or under the theatre): asked once, inline, before it's thrown away.
  if ((S.mode === 'results' || S.mode === 'replay') && poster?.confirmLeave(() => goHome(fromCard))) return;
  if (fromCard && cardLanded()) obs.play('card-home');
  S.paused = false; ui.show('pause', false); afterResults(toTitle);
}
// Delegated: the judges' theatre builds its own Retry / Home / Rookie mode buttons after load.
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-again], [data-home], [data-rookie-go]');
  if (!b) return;
  if (b.hasAttribute('data-rookie-go')) goRookie(); else if (b.hasAttribute('data-again')) retry(); else goHome(!!b.closest('.results, .th-quick'));
});
// 0257: after a landing the sheet leads with the next jump (the next event in the Show → Wall → Lineup order), then
// "Beat <score>" (Retry, with the score to beat: this run or the best before it, whichever is higher), then Share; a
// wreck leads with Retry and has no Next. The calm sheet keeps the same order. Next flies at once on its event.
const nextBtn = document.querySelector('[data-next]'), againLabel = document.querySelector('[data-again-label]');
const retryBtn = document.querySelector('.top-actions-row [data-again]');
const sheetShare = document.querySelector('.top-actions-row [data-share]');
// 0501: a best card's Share is 96 px wide only on a line of its own (under Next and Beat); on their line it keeps the
// chip's width so they never move. One layout read when the card is drawn and on a resize, never per frame.
function sizeShare() {
  sheetShare.classList.remove('wide');
  if (!sheetShare.classList.contains('pb') || !sheetShare.offsetParent) return;
  const lead = nextBtn.hidden ? retryBtn : nextBtn;
  if (sheetShare.offsetTop >= lead.offsetTop + lead.offsetHeight) sheetShare.classList.add('wide');
}
addEventListener('resize', sizeShare);
const NEXT_COURSE = { show: 'wall', wall: 'lineup', lineup: 'show' };
const landedCard = (card) => !!card?.facts?.jumped && !isCrash(card);
// 0303: the results of the player's own landed Jump are on screen (not a drill's, the reference's or a wreck's).
const cardLanded = () => (S.mode === 'results' || S.mode === 'replay') && S.runKind === 'jump' && !S.drill && !S.autopilot && landedCard(S.card);
function syncNext(run, card) {
  const own = !!run && !!card && S.runKind === 'jump' && !S.drill && !S.autopilot;
  const landed = own && landedCard(card);
  // 0251: a challenge's race leads with its own move: Send it back when won (Retry steps down), else Retry; no Next.
  const race = own ? S.vs : null;
  S.next = landed && !race ? NEXT_COURSE[run.course] || 'show' : null;
  nextBtn.hidden = !S.next;
  lendBack.hidden = !(own && S.lentTier && S.tier !== S.lentTier && isCrash(card));   // 0468
  retryBtn.classList.toggle('second', !!S.next || !!race?.won);
  if (race?.won && lastDevice() !== 'touch') document.querySelector('.results [data-vs-send]')?.focus({ preventScroll: true });
  if (S.next) {
    nextBtn.querySelector('[data-next-event]').textContent = COURSES[S.next]?.name || '';
    const best = getMedals(run.course, card.tier).best;   // this event on this tier (the medals' store), not another tier's
    const toBeat = Math.max(card.total, best ?? 0);
    againLabel.textContent = `Beat ${toBeat.toFixed(1)}`;
    retryBtn.setAttribute('aria-label', `Retry: beat ${toBeat.toFixed(1)}`);
    // Focused for a keyboard or a pad (Enter, A); a finger gets no focus ring.
    if (lastDevice() !== 'touch') nextBtn.focus({ preventScroll: true });
  } else {
    againLabel.textContent = 'Retry';
    retryBtn.removeAttribute('aria-label');
  }
}
function goNext() {
  const next = S.next;
  if (!next || (S.mode !== 'results' && S.mode !== 'replay')) return;
  if (cardLanded()) obs.play('card-next');   // 0303 (S.next is only ever set on a landed card; the check keeps it honest)
  afterResults(() => { toTitle(); selectCourse(next); startRun('jump'); });
}
nextBtn.addEventListener('click', goNext);
// 0467: from the sheet, today's Daily on its course at once, on the day's tier, as Next jump leaves the sheet.
// 0468: on a phone flying one thumb, that tier is lent for the Daily (Retry keeps it), never saved as the player's own: Home,
// Next jump or Back to Assist gives the one thumb back (as 0251 gives back a challenge's tier). The keys keep 0467's rule.
function goDaily(course, tier = S.tier) {
  if (S.mode !== 'results' && S.mode !== 'replay') return;
  settleBeat();
  afterResults(() => {
    toTitle(); selectCourse(course);
    lendOrSet(tier);
    startRun('jump');
  });
}
// 0468/0469: a Daily's tier, from the sheet ("Try it on Pro") or the title ("Play today's"): lent to one thumb on a phone flying
// Assist, saved on the keys and the classic pad. One rule for both doors.
function lendOrSet(tier) {
  if (tier === S.tier) return;
  const lend = deviceOf(lastDevice()) === 'touch' && touchSet.scheme === 'thumb' && S.tier === 'assist';
  // The own tier is what is saved (a challenge's borrowed tier never is, 0251); auto: a lend resets no Rookie streak.
  if (lend) { const own = savedTier(); setTier(tier, { auto: true, persist: false }); S.lentTier = own; } else setTier(tier);
}
S.lentTier = null;   // 0468: the player's own tier while the sheet's Pro is lent (null: nothing lent)
// The tier the player saved (a challenge's borrowed one never is): what a lend gives back.
function savedTier() {
  try { const t = localStorage.getItem('coldgas_tier'); if (TIERS[t]) return t; } catch { /* storage blocked */ }
  return S.tier;
}
// 0469: the title's Play today's lends before its run is up; a Jump waiting on the engine that the player retires (More, Free
// Drive, the Sandbox) never flies, so the lend goes back with it rather than sit on the title.
function retirePendingStart() {
  cancelPendingStart();
  if (S.mode === 'title') giveBackTier();
}
function giveBackTier() {
  const own = S.lentTier;
  S.lentTier = null;
  if (own && own !== S.tier) setTier(own, { auto: true });
}
// A wrecked run on the lent tier: one quiet link back to the player's own controls, on the same course, at once.
const lendBack = document.querySelector('[data-lend-back]');
lendBack.addEventListener('click', () => {
  if (S.mode !== 'results' && S.mode !== 'replay') return;
  settleBeat();
  afterResults(() => { giveBackTier(); startRun('jump', true); });
});
// (Never under a sheet or a question on top of the results: the tier picker, how to fly, the board, the controls, the AI
// settings, "Leave without posting?". A won race's Send it back opens the share sheet, which wants a tap: A retries there.)
const sheetOnTop = () => !!document.querySelector('[data-screen="assist"]:not([hidden]), [data-screen="howto"]:not([hidden]), [data-screen="board"]:not([hidden]), [data-screen="controls"]:not([hidden]), [data-ai-modal]:not([hidden])') || !!poster?.leaveOpen();
onPadA(() => { if ((S.mode === 'results' || S.mode === 'replay') && !S.peek && !S.paused && !sheetOnTop()) { if (S.next) goNext(); else if (!S.drill) retry(); } });
on('[data-replay]', () => { peek(true); replayFrom(0); director.restart(); hero.placed(); });
// The top bar's Pause (0098): a run, or Free Drive. A mouse click gives up focus before the sheet takes it, so
// closing the sheet hands focus back to nothing (a focused Pause would take Space or Enter on the road).
on('[data-pause]', (e) => { if (e.detail) e.currentTarget.blur(); pause(true); });
on('[data-resume]', () => pause(false));
on('[data-restart]', () => { if (S.autopilot) { S.paused = false; ui.show('pause', false); startRun('reveal', true); } else retry(); });
// Share (0081): the run as a card image (src/share-card.js) on the phone's share sheet; text + link
// where files can't go; else the link is copied. The card starts drawing on pointerdown, so it's
// ready by the click (the sheet must open inside the tap's activation), and it's drawn only then.
let shareCard = null;
// 0383: the card's photo is the run's own moment (src/card-moment.js), shot by its own camera (src/render/card-shot.js)
// framed for the card's window, never whatever the results camera shows when Share is tapped. The replay's pose, the
// camera and the jets' mist are put back as soon as the frame is copied, and the live frame redrawn, so the screen never
// shows the card's shot. `S.cardShot` keeps the frame and the camera it used (the e2e projects the car through it).
let cardSaved = null;
const CARD_ROW = 1.4;   // m: the parked row kept in the card's picture under the car: the Lineup's roll, the Show's carry (0443; roofs 1.4–4.1 m)
const cardVel = new THREE.Vector3();
function cardShot() {
  const run = S.run, fr = run?.frames;
  if (!fr?.length || !S.card || !late.cardWindow || (S.mode !== 'results' && S.mode !== 'replay')) return stage.render(S.time, S.mode);
  const course = COURSES[run.course], i = cardFrame(fr, run.t, { crashed: !!S.card.facts?.crashed, impacts: run.impacts, course });
  const carry = !S.card.facts?.crashed && overRow(fr[i], course);   // 0443: the Show's carry over the row (never a wreck)
  cardSaved = { cam: saveCamera(camera), mist: plumes.points.visible };
  const p = placeReplay(i);
  const a = fr[Math.max(0, i - 1)], b = fr[Math.min(fr.length - 1, i + 1)];
  cardVel.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).multiplyScalar(30);
  plumes.update(0, S.time, p.thr, cardVel, 0);   // the jets as they were at that frame (dt 0: no new mist)
  aimCard(camera, { pos: carRoot.position, quat: carRoot.quaternion, vel: cardVel }, late.cardWindow(canvas.width, canvas.height), { below: carry || (run.course === 'lineup' && carRoot.position.y > 3) ? CARD_ROW : null });
  S.cardShot = { frame: i, camera: camera.clone(), pos: carRoot.position.clone(), quat: carRoot.quaternion.clone(), w: canvas.width, h: canvas.height };
  plumes.points.visible = false;
  stage.render(S.time, S.mode);
}
function cardDone() {
  if (!cardSaved) return;
  restoreCamera(camera, cardSaved.cam);
  plumes.points.visible = cardSaved.mist;
  cardSaved = null;
  if (S.run?.frames?.length) plumes.update(0, S.time, placeReplay(S.replayT).thr, cardVel.set(0, 0, 0), 0);
  stage.render(S.time, S.mode);
}
const startCard = () => {
  if (!S.card || !late) return null;
  if (shareCard?.card !== S.card) {
    // 0260: the card prints the run's challenge link (packed as the sheet opened) and says when it's a personal best.
    shareCard = { card: S.card, promise: late.drawShareCard({ frame: canvas, render: cardShot, after: cardDone, card: S.card, url: comeback.linkFor(S.card), pb: !!S.pb, mark: `${import.meta.env.BASE_URL}favicon.svg` }) };
    shareCard.promise.catch(() => {});
    const t0 = performance.now(), mine = shareCard;
    mine.promise.then(() => { mine.ms = performance.now() - t0; }, () => {});   // 0260: the card's own time (e2e: under 300 ms at 4× CPU)
  }
  return shareCard.promise;
};
const shareUrl = () => `${location.origin}${import.meta.env.BASE_URL}`;
document.querySelectorAll('[data-share]').forEach((b) => b.addEventListener('pointerdown', startCard));
// [comeback] the link carries the run (#vs=, src/challenge.js): a shared run is a rematch
// 0245: share_tap as it's pressed, share_done once it has left the device (the sheet with the picture or the link, or the
// clipboard), flushed at once: the results are up, and the player may close the tab from the share sheet.
const shareVia = (course) => (via) => { if (via === 'file' || via === 'link' || via === 'copy') { funnel.emit('share_done', { course, via }); funnel.flush(); } };
on('[data-share]', () => {
  if (!S.card || !late) return;
  const course = S.run?.course || stage.course;
  obs.play('share'); track('share', { course: stage.course, score: S.card.total });
  funnel.emit('share_tap', { course }); funnel.flush();
  late.shareRun({ card: S.card, url: comeback.linkFor(S.card), cardPromise: startCard(), clip: shareClip.clip(), refused: shareClip.refused }).then(shareVia(course), () => {});
});

// Event picker on the title (also ?course=wall|lineup; the Show is the default).
const courseBtns = document.querySelectorAll('.courses [data-course]');
// The picked event in one line under the picker (every viewport: a newcomer picks by what it is, not its
// name), Jump names it, and your best on it (0341: the best landed on this device, from the medal store: the selected
// tier's, else the best tier's, named; src/medals.js titleBest; hidden on a fresh device).
const courseDesc = document.querySelector('[data-course-desc]'), startEvent = document.querySelector('[data-start-event]');
const titlePb = document.querySelector('[data-title-pb]'), titlePbV = document.querySelector('[data-title-pb-v]'), titlePbT = document.querySelector('[data-title-pb-t]');
function syncTitlePb() {
  const best = titleBest(stage.course, S.tier);
  titlePb.hidden = !best;
  if (best) { titlePbV.textContent = best.total.toFixed(1); titlePbT.textContent = ` · ${TIERS[best.tier].label}`; titlePbT.dataset.same = String(best.tier === S.tier); }
}
S.titlePbSync = syncTitlePb;   // setTier: the line follows the tier the next run flies
function syncCourseBtns() {
  let picked = null;
  courseBtns.forEach((b) => { const on = b.dataset.course === stage.course; b.setAttribute('aria-checked', String(on)); if (on) picked = b; });
  if (picked) { unitText(courseDesc, picked.dataset.desc); startEvent.textContent = picked.querySelector('b').textContent; }
  if (runLen) runLen.textContent = runLengthLine(stage.course);   // 0502: the picked event's run
  syncTitlePb();
  ghostLoaded(stage.course).catch(() => {});
}
courseBtns.forEach((b) => b.addEventListener('click', () => selectCourse(b.dataset.course)));
function selectCourse(id) {
  if (id === stage.course || !['show', 'wall', 'lineup'].includes(id)) return;
  stage.setCourse(id);
  freeSpare(); scheduleSpare();
  syncCourseBtns();
  placeOnPad();
  director.snap();
  const u = new URL(location.href); u.searchParams.set('course', stage.course); history.replaceState(null, '', u);
}
syncCourseBtns();
S.titleSync = syncCourseBtns;
// [comeback] the title's challenge / daily card and the results' lines (src/comeback.js; mounts in index.html)
const comebackMount = document.querySelector('[data-title-extra]');
let titleSlot = '';   // 0475: rememberTitleSlot's last record (declared before createComeback: its first render fits at once)
const comeback = createComeback({
  mount: comebackMount, resultMount: document.querySelector('[data-daily-result]'),
  starter: true,   // 0477: a device's first Daily is the gentle one (land the day's course)
  base: shareUrl(), selectCourse, getTier: () => S.tier, setTier: (t, opts) => setTier(t, opts), jump: () => jump(), play: () => startRun('jump'),
  ready: () => Promise.all([stage.ready, physicsLoad, loadLate()]), toast,   // a run waits on its chunk too (0053)
  // A Take tapped before the engine is up waits for it here, outside whenPhysics: the same "Starting…" (0154).
  pending: (on) => { cancelPendingStart(); if (on) setPendingStart(true); },
  share: ({ card, url, text }) => { const course = S.run?.course || stage.course; funnel.emit('share_tap', { course }); funnel.flush(); return (late ? late.shareRun({ card, url, text, cardPromise: startCard(), clip: shareClip.clip(), refused: shareClip.refused }) : Promise.resolve('cancelled')).then(shareVia(course), () => {}); },   // inside the tap (the results: always loaded)
  metric: (name, props) => { funnel.emit(name, props); if (S.mode === 'title' || S.mode === 'results') funnel.flush(); }, course: () => stage.course,
  how: (course, tier, flown) => (flown && S.cardHow ? flownCtx(S.cardHow, course, tier) : pointerCtx(course, tier)), tip: (text) => { const c = pointerCtx(stage.course, S.tier); S.tip = { text, device: c.device, scheme: c.scheme, tier: c.tier }; },
  daily: (course, tier) => goDaily(course, tier),   // 0467: the sheet's "Try it on Pro"
  lendTier: (tier) => lendOrSet(tier),   // 0469: the title's "Play today's" lends the day's tier the same way
  fitted: () => rememberTitleSlot(),   // 0475
});
// 0475: the card's slot as it is drawn on this screen (its height and margin, 0 when it stepped out), for index.html's head
// script to hold open from the next visit's first paint, so the card mounting never lifts Jump. Once drawn, the slot is the card.
function rememberTitleSlot() {
  const m = comebackMount;
  if (!m?.firstElementChild) return;
  document.documentElement.removeAttribute('data-title-xr');
  if (titleEl.hidden || !titleEl.getClientRects().length) return;   // measured only where it is drawn
  const px = m.offsetHeight ? Math.round(m.offsetHeight + parseFloat(getComputedStyle(m).marginTop)) : 0;
  // The fine print's own height once Geist is in (held until then: see below), for the same first paint.
  const fp = document.documentElement.hasAttribute('data-fp-hold') ? undefined : titleEl.querySelector('.fineprint')?.offsetHeight;
  const v = JSON.stringify({ w: innerWidth, h: innerHeight, first: document.documentElement.hasAttribute('data-first-title'), vs: !!m.querySelector('.xc-vs'), px, fp });
  if (v === titleSlot) return;
  titleSlot = v;
  try { localStorage.setItem('coldgas_title_xr', v); } catch { /* private mode: the default slot */ }
}
// 0475: Geist in (or failed), the fine print takes its own height: the held one was Geist's, so nothing moves.
const releaseFinePrint = () => { document.documentElement.removeAttribute('data-fp-hold'); rememberTitleSlot(); };
if (document.fonts?.load) document.fonts.load('400 11px "Geist Variable"').catch(() => {}).then(releaseFinePrint);
else releaseFinePrint();
S.titleCard = () => comeback.refresh();
S.titleCardFit = () => comeback.fit();   // 0264: the first-visit Daily is one line, today's is whole

// The flight tier: Assist → Pro → Advanced, for the next run (a run keeps the tier it started with:
// latchTier). The top bar's chip says what the panel pays for it (off the title: on the title the Assist
// control is the one place it shows, audit 2026-10-30); the Assist control on the title and the results says
// in words what the computer does (0079), and both open the tier picker, where every tier is explained, with
// its factor, and Adapt to me is a switch. Nothing about a tier lives only in a hover title.
const tierBtn = document.querySelector('[data-tier]');
const assistCtls = document.querySelectorAll('[data-assist-open]');
// `auto`: Adapt to me stepped it (the model's counts, not Rookie's streak: the player didn't choose).
function setTier(tier, { auto = false, persist = true } = {}) {
  const was = S.tier;
  if (persist) S.lentTier = null;   // 0468: a tier the player saves (the picker, Adapt's step) ends a lend
  S.tier = TIERS[tier] ? tier : 'assist';
  if (S.tier !== was) {
    S.perf = afterChange(S.perf);
    if (!auto && S.crashStreak) setStreak(0); else savePerf(S.perf);
    syncRookie();
  }
  S.assist = S.tier === 'assist';
  S.titlePbSync?.();   // 0341
  const t = TIERS[S.tier];
  tierBtn.dataset.tier = S.tier;
  if (!inRun()) ui.screens.hud.dataset.tier = S.tier;
  const short = { assist: 'Assist', pro: 'Pro', advanced: 'Adv' }[S.tier];
  tierBtn.innerHTML = `<span class="tl">${t.label}</span><span class="ts">${short}</span>${t.factor > 1 ? ` <i>×${t.factor.toFixed(2)}</i>` : ''}`;
  tierBtn.setAttribute('aria-label', `Assist: ${S.assist ? 'on' : `off, ${t.label} ×${t.factor.toFixed(2)}`}. Choose the flight tier`);
  // 0251: a challenge's tier is for its race only: never saved as the player's own (Not now / Done, or the next load, gives it back).
  if (persist) { try { localStorage.setItem('coldgas_tier', S.tier); localStorage.setItem('coldgas_assist', S.assist ? '1' : '0'); } catch { /* storage blocked */ } }
  syncAssist();
  syncScheme();
  S.titleCard?.();   // 0139: the Daily card's hint depends on the tier (one-thumb flies Assist only)
}
// The labelled control: "ASSIST · ON — rolls you out, levels and brakes" (or OFF · PRO — you fly it …).
// What the panel pays for a tier is the tier picker's to say (and the results'), never the title's: a first
// visit reads what the computer does, not a multiplier (audit 2026-10-30).
function syncAssist() {
  const w = TIER_WORDS[S.tier], f = TIERS[S.tier].factor;
  const state = S.assist ? 'On' : `Off · ${w.name}`;
  assistCtls.forEach((b) => {
    b.dataset.assistTier = S.tier;
    b.querySelector('[data-assist-state]').textContent = state;
    b.querySelector('[data-assist-sub]').textContent = f > 1 && !b.closest('.title') ? `${w.sub} · ${factorText(S.tier)}` : w.sub;
  });
  assistScreen.querySelectorAll('[data-tier-opt]').forEach((b) => { const on = b.dataset.tierOpt === S.tier; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; });
}
const assistScreen = ui.screens.assist;
assistScreen.querySelectorAll('[data-tier-long]').forEach((el) => { el.textContent = TIER_WORDS[el.dataset.tierLong].long; });
let assistOpener = null;
function openAssist(from) {
  assistOpener = from || document.activeElement;
  syncAssist(); syncAdapt();
  ui.show('assist', true);
  assistScreen.querySelector('[data-tier-opt][aria-checked="true"]')?.focus({ preventScroll: true });
}
function closeAssist() {
  if (assistScreen.hidden) return;
  ui.show('assist', false);
  if (assistOpener?.isConnected && !assistOpener.closest('[hidden]')) assistOpener.focus({ preventScroll: true });
  assistOpener = null;
}
const pickTier = (b) => {
  if (b.dataset.tierOpt === S.tier) return;
  setTier(b.dataset.tierOpt);
  ui.cue_(`${TIER_WORDS[S.tier].name}${TIERS[S.tier].factor > 1 ? ` · ${factorText(S.tier)}` : ' · on'}${inRun() ? ' · from the next run' : ''}`, 2200);
};
assistScreen.querySelectorAll('[data-tier-opt]').forEach((b) => b.addEventListener('click', () => pickTier(b)));
radioKeys(assistScreen.querySelector('[data-tier-opts]'), '[data-tier-opt]', pickTier);
assistScreen.querySelector('[data-assist-close]').addEventListener('click', closeAssist);
assistScreen.addEventListener('click', (e) => { if (e.target === assistScreen) closeAssist(); });
tierBtn.addEventListener('click', () => openAssist(tierBtn));
assistCtls.forEach((b) => b.addEventListener('click', () => openAssist(b)));
// Adapt to me: one setting, two switches (the tier picker and the Controls sheet).
function syncAdapt() {
  document.querySelectorAll('[data-adapt]').forEach((b) => b.setAttribute('aria-checked', String(S.adapt)));
  document.querySelectorAll('[data-adapt-note]').forEach((el) => {
    el.textContent = S.adapt ? 'On: three crashes in a row on Pro or Advanced step you down a tier (more assist) for the next run (Undo on the results); clean landings offer a harder step. Never mid-run.'
      : 'Off: the tier stays where you put it. Clean landings still offer a harder step.';
  });
}
document.querySelectorAll('[data-adapt]').forEach((b) => b.addEventListener('click', () => { S.adapt = !S.adapt; saveAdapt(S.adapt); syncAdapt(); }));
syncAdapt();
setTier(S.tier);

// --- How to fly (0079, src/pointer.js howtoRows): this device's controls, per phase --------------------
// Shown on the first Jump (before the run) and any time from the title or the pause sheet. Got it marks it
// seen (localStorage); Skip skips it this time only (audit 2026-10-30), and a finished run of your own marks it
// seen too (markHowtoSeen in the results), so a player who skipped and never flew gets it on the next Jump.
// The device is the one in use (src/input.js lastDevice): touch
// (the one-thumb or the two-thumb scheme actually active), a keyboard, or a gamepad.
// A browser under automation (navigator.webdriver) counts as a returning player, so the audits and the
// specs fly straight in; a spec that wants the first visit sets coldgas_howto = 'new'.
const howtoScreen = ui.screens.howto, HOWTO_KEY = 'coldgas_howto';
function howtoSeen() {
  try { const v = localStorage.getItem(HOWTO_KEY); if (v === 'seen') return true; if (v === 'new') return false; } catch { return true; }
  return !!navigator.webdriver;
}
let howtoThen = null, howtoOpener = null;
// 0127: a newcomer's Jump on one thumb asks for one sentence (step 01: hold the pad), not four rows: the cue line
// says each later step at the moment it applies. "All four steps" opens the full card in place. The title's and the
// pause sheet's How to fly, and every other device and scheme, keep the full card.
function drawHowto(ctx, short) {
  const ol = howtoScreen.querySelector('[data-howto-rows]');
  ol.innerHTML = '';
  const rows = howtoRows(ctx);
  for (const r of short ? rows.slice(0, 1) : rows) {
    const li = document.createElement('li');
    li.innerHTML = '<span class="hw-phase"></span><span class="hw-ctl"><i></i><kbd></kbd></span><span class="hw-what"></span>';
    li.querySelector('.hw-phase').textContent = r.phase;
    li.querySelector('.hw-ctl i').textContent = r.verb;
    li.querySelector('.hw-ctl kbd').textContent = r.ctl;
    unitText(li.querySelector('.hw-what'), r.what);
    ol.appendChild(li);
  }
  howtoScreen.querySelector('#howto-title').textContent = short ? 'One thing to know' : 'Four things to know';
  const all = howtoScreen.querySelector('[data-howto-all]');
  all.hidden = !short;
  all.setAttribute('aria-expanded', String(!short));
  howtoScreen.querySelector('[data-howto-assist]').hidden = short;
  howtoScreen.classList.toggle('short', short);
}
let howtoCtx = null;
function openHowto({ then = null, from = null } = {}) {
  obs.play('howto');
  howtoThen = then; howtoOpener = from || document.activeElement;
  const ctx = howtoCtx = pointerCtx(stage.course, S.tier);
  howtoScreen.querySelector('[data-howto-device]').textContent = deviceTitle(ctx);
  drawHowto(ctx, !!then && ctx.device === 'touch' && ctx.scheme === 'thumb');
  howtoScreen.querySelector('[data-howto-assist]').textContent = S.assist
    ? `Assist is on: it ${TIER_WORDS.assist.sub}. Change it any time with the Assist button.`
    : `Assist is off (${TIER_WORDS[S.tier].name}). Turn it on with the Assist button.`;
  howtoScreen.querySelector('[data-howto-go]').textContent = then ? 'Got it · Jump' : 'Got it';
  howtoScreen.querySelector('[data-howto-skip]').hidden = !then;
  ui.show('howto', true);
  howtoScreen.querySelector('[data-howto-go]').focus({ preventScroll: true });
}
function markHowtoSeen() { try { localStorage.setItem(HOWTO_KEY, 'seen'); } catch { /* storage blocked: it may show again */ } }
S.howtoDone = markHowtoSeen;   // the results call it once a run of your own is scored
function closeHowto({ seen = true } = {}) {
  if (howtoScreen.hidden) return;
  if (seen) markHowtoSeen();
  ui.show('howto', false);
  const then = howtoThen;
  howtoThen = null;
  if (then) return then();
  if (howtoOpener?.isConnected && !howtoOpener.closest('[hidden]')) howtoOpener.focus({ preventScroll: true });
}
on('[data-howto-open]', (e) => openHowto({ from: e.currentTarget }));
on('[data-howto-go]', () => closeHowto());
on('[data-howto-skip]', () => { obs.play('howto-skip'); closeHowto({ seen: false }); });
// The rows it opened take the focus at step 02, so a screen reader reads on from there (Tab goes on to Got it).
on('[data-howto-all]', () => {
  if (howtoCtx) drawHowto(howtoCtx, false);
  const next = howtoScreen.querySelector('[data-howto-rows] li:nth-child(2)') || howtoScreen.querySelector('[data-howto-go]');
  if (next.tagName === 'LI') next.tabIndex = -1;
  next.focus({ preventScroll: true });
});
howtoScreen.addEventListener('click', (e) => { if (e.target === howtoScreen) closeHowto({ seen: !howtoThen }); });
// Escape closes the card, the tier picker, the controls or the board before the game reads it (Escape on
// the results goes Home, on a run the pause sheet toggles): the sheet on top goes, not what's under it.
addEventListener('keydown', (e) => {
  if (e.code !== 'Escape') return;
  if (!howtoScreen.hidden) closeHowto({ seen: !howtoThen }); else if (!assistScreen.hidden) closeAssist();
  else if (!ctlScreen.hidden) ui.show('controls', false); else if (!ui.screens.board.hidden) ui.show('board', false); else return;
  e.preventDefault(); e.stopImmediatePropagation();
}, true);

// --- Practice (src/practice.js) -----------------------------------------------------------------
const drillBar = document.querySelector('[data-drill-bar]');
const slowBtn = document.querySelector('[data-drill-slow]');
const viewBtns = document.querySelectorAll('[data-view]');
try { S.pilotView = localStorage.getItem('coldgas_view') === 'pilot'; S.viewChosen = !!localStorage.getItem('coldgas_view'); } catch { S.pilotView = false; }
const syncView = () => viewBtns.forEach((b) => { b.innerHTML = S.pilotView ? '<span class="tl">Pilot view</span><span class="ts">Pilot</span>' : '<span class="tl">Broadcast</span><span class="ts">TV</span>'; b.setAttribute('aria-pressed', String(S.pilotView)); });
function toggleView() {
  S.pilotView = !S.pilotView; S.viewChosen = true; syncView();
  director.setView(S.pilotView ? 'pilot' : 'broadcast');
  try { localStorage.setItem('coldgas_view', S.pilotView ? 'pilot' : 'broadcast'); } catch { /* storage blocked */ }
  if (S.mode === 'live') ui.cue_(S.pilotView ? 'Pilot view: behind the car' : 'Broadcast view', 1200);
}
syncView();
viewBtns.forEach((b) => b.addEventListener('click', toggleView));

const SLOWS = [1, 0.5, 0.25];
const slowLabel = (k) => (k === 1 ? '1×' : k === 0.5 ? '½×' : '¼×');
function setSlow(k) {
  S.slowmo = k;
  slowBtn.textContent = slowLabel(k);
  document.querySelectorAll('[data-slow]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.slow) === k)));
}
document.querySelectorAll('[data-slow]').forEach((b) => b.addEventListener('click', () => setSlow(Number(b.dataset.slow))));
slowBtn.addEventListener('click', () => setSlow(SLOWS[(SLOWS.indexOf(S.slowmo) + 1) % SLOWS.length]));

function openPractice() {
  if (!late) { loadLate().then(() => { if (S.mode === 'title') openPractice(); }, () => ui.cue_('Couldn’t load the drills: try again', 2000)); return; }
  const list = document.querySelector('[data-drills]');
  list.innerHTML = '';
  const drills = late.drillsFor(stage.course);
  if (!drills.length) list.innerHTML = '<li class="empty">The Lineup has no drills yet: pick the Show or the Wall.</li>';
  for (const d of drills) {
    const li = document.createElement('li');
    li.innerHTML = '<button type="button" class="drill-btn"><span class="n"></span><b></b><span class="d"></span></button>';
    li.querySelector('.n').textContent = d.n;
    li.querySelector('b').textContent = d.label;
    unitText(li.querySelector('.d'), d.blurb);
    const btn = li.querySelector('button');
    btn.dataset.drill = d.id;
    btn.addEventListener('click', () => startDrill(d.id));
    list.appendChild(li);
  }
  ui.show('practice', true);
}

const startDrill = whenPhysics(startDrillNow);
function startDrillNow(id) {
  const drill = late.drillById(id);
  if (!drill || !drill.courses.includes(stage.course)) return;
  closeOverlays();
  initAudio();
  disposeRun();
  const { run, released } = late.buildDrill(drill, stage.course);
  S.run = armAftermath(run); S.after = false; S.drillSnap = null;
  S.autopilot = null; S.released = released; S.drill = drill; S.coach = null; S.runKind = 'drill'; S.hangDay = null;
  latchTier();
  S.adaptNow = null; S.coachLive = false;
  S.guide = null; S.guideWreck = '';   // 0248: a drill is never the first jump's lesson
  ui.screens.hud.removeAttribute('data-runup');   // 0265: nor its run-up
  setMode('live'); S.paused = false; S.freezeT = 0.8; S.acc = 0; S.card = null; S.words = null; S.prevPhase = run.phase; S.doneT = 0;
  S.impacts = 0; S.impact = null;
  newFlight(run.tick);
  ui.only('hud');
  ui.countdown(0);
  drillBar.hidden = false;
  document.querySelector('[data-drill-name]').textContent = `${drill.n} ${drill.label}`;
  document.querySelector('[data-drill-n]').textContent = drill.n;
  unitText(document.querySelector('[data-drill-goal]'), drill.goal);
  ui.touch.hidden = !usingTouch();
  syncScheme();
  plumes.clear();
  crash.reset();
  surfFx.reset();
  const c = run.car;
  for (let i = 0; i < 4; i++) { fcomp[i] = c.wheels[i].compression; fspin[i] = c.wheels[i].spin; }
  syncCar(c.pos, c.quat, fcomp, fspin, c.steer);
  // Practice defaults to the pilot view until you pick one (L).
  if (!S.viewChosen) { S.pilotView = true; syncView(); }
  director.setView(S.pilotView ? 'pilot' : 'broadcast');
  director.restart(); hero.placed();
  refGhost(stage.course);
  ui.cue_(`${drill.label} · ${drill.goal}`, 1500);
}
const retryDrill = () => { if (S.drill) startDrill(S.drill.id); };
on('[data-practice-open]', openPractice);
on('[data-practice-close]', () => ui.show('practice', false));
on('[data-drill-retry]', retryDrill);
on('[data-drill-again]', retryDrill);
on('[data-drill-exit]', () => { S.paused = false; toTitle(); openPractice(); });
on('[data-drill-menu]', () => { toTitle(); openPractice(); });
on('[data-drill-next]', () => {
  const list = late.drillsFor(stage.course), i = list.findIndex((d) => d.id === S.drill?.id);
  startDrill(list[(i + 1) % list.length].id);
});
addEventListener('keydown', (e) => {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target?.closest?.('input, select, textarea, [data-ai-modal]')) return;
  if (e.code === 'KeyL' && (S.mode === 'live' || S.mode === 'countdown' || S.mode === 'title')) toggleView();
  const inRun = S.mode === 'live' || S.mode === 'countdown' || S.mode === 'results' || S.mode === 'replay';
  // Enter on a focused button is that button's click (Retry included): don't start a second run.
  const enterOnButton = e.code === 'Enter' && !!e.target?.closest?.('button, a, [role="button"]');
  // 0257: Enter on the results is the sheet's primary (Next jump after a landing, else Retry); N is Next.
  if (S.mode === 'results' && !S.drill && !S.peek && e.code === 'Enter' && !enterOnButton && S.vs?.won) { e.preventDefault(); document.querySelector('.results [data-vs-send]')?.click(); return; }
  if (S.mode === 'results' && !S.drill && !S.peek && (e.code === 'KeyN' || (e.code === 'Enter' && !enterOnButton)) && S.next) { e.preventDefault(); goNext(); return; }
  if (inRun && !S.drill && (e.code === 'KeyR' || (e.code === 'Enter' && S.mode === 'results' && !enterOnButton))) { e.preventDefault(); retry(); return; }
  if (e.code === 'Escape' && S.peek) { e.preventDefault(); peek(false); return; }   // Esc on the peek: back to the scores (0068)
  // Escape on the results never leaves them (audit 2026-10-30): it closes what's open on top (the leave question,
  // the theatre back to its strip) or does nothing. H is Home.
  if (e.code === 'Escape' && (S.mode === 'results' || S.mode === 'replay')) {
    e.preventDefault();
    if (poster?.leaveOpen()) poster.hideLeave(); else theatreMod?.dockCall();
    return;
  }
  if (inRun && e.code === 'KeyH') { e.preventDefault(); goHome(S.mode === 'results' || S.mode === 'replay'); return; }
  if (!S.drill) return;
  if (e.code === 'KeyR' && (S.mode === 'live' || S.mode === 'results')) retryDrill();
  if (e.code === 'KeyT' && S.mode === 'live') slowBtn.click();
});

// --- For nerds: the live engineering readout (src/nerds.js, loaded on first open) -------------------
const nerdsBtn = document.querySelector('[data-nerds]'), nerdsRoot = document.querySelector('[data-nerds-root]');
let nerdsMod = null;
const nerdCtx = () => {
  const drv = S.mode === 'drive' ? fd() : null;
  return {
    mode: S.mode, car: drv ? drv.car : S.run?.car || null, run: drv ? null : S.run, renderer: stage.renderer,
    simMs: drv ? null : S.mode === 'live' ? S.simMs : 0, simTicks: drv ? null : S.mode === 'live' ? S.simTicks : 0,
    meta: S.callMeta || null, driveStats: drv?.stats ? () => drv.stats() : null, health: () => obs.snapshot(),
  };
};
async function toggleNerds(on) {
  nerdsMod ??= await import('./nerds.js');
  on ??= !nerdsMod.nerdsOpen();
  if (on) nerdsMod.openNerds(nerdsRoot, nerdCtx); else nerdsMod.closeNerds();
  nerdsBtn.setAttribute('aria-pressed', String(on));
}
nerdsBtn.addEventListener('click', () => toggleNerds());
nerdsRoot.addEventListener('click', (e) => { if (e.target.closest('[data-nerds-close]')) nerdsBtn.setAttribute('aria-pressed', 'false'); });
addEventListener('keydown', (e) => {
  if (e.code !== 'Backquote' || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target?.closest?.('input, select, textarea')) return;
  e.preventDefault(); toggleNerds();
});
if (params.get('nerds') === '1') toggleNerds(true);

const ghostBtn = document.querySelector('[data-ghost]');
const syncGhostBtn = () => ghostBtn.setAttribute('aria-pressed', String(S.ghostOn));
syncGhostBtn();
function toggleGhost() {
  S.ghostOn = !S.ghostOn; syncGhostBtn(); setGhostEnabled(S.ghostOn);
  const ghost = S.ghosts[stage.course];
  const who = ghost?.ref ? 'the reference run' : 'your best run';
  ui.cue_(S.ghostOn ? (ghost ? `Ghost on: ${who} rides alongside` : 'Ghost on: finish a run to set one') : 'Ghost off', 1600);
}
ghostBtn.addEventListener('click', toggleGhost);
addEventListener('keydown', (e) => {
  if (e.code !== 'KeyG' || e.repeat || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.target?.closest?.('input, select, textarea, [contenteditable], dialog, [data-ai-modal]')) return;
  toggleGhost();
});
// Pressed = sound on, so the Menu row's name ("Sound") and its On / Off word agree.
const muteBtn = document.querySelector('[data-mute]');
const syncMuteBtn = () => muteBtn.setAttribute('aria-pressed', String(!isMuted()));
syncMuteBtn();
muteBtn.addEventListener('click', () => { initAudio(); setMuted(!isMuted()); syncMuteBtn(); });

// --- Menu (0073): on a touch screen Ghost, Sound and For nerds sit behind one labelled disclosure.
// Escape or a tap outside closes it and gives focus back to the toggle; on a fine pointer the toggle
// is display: none and none of this ever fires.
const more = document.querySelector('[data-more]'), moreBtn = more.querySelector('[data-more-toggle]');
const moreOpen = () => more.hasAttribute('data-open');
function setMore(open, { refocus = false } = {}) {
  more.toggleAttribute('data-open', open);
  moreBtn.setAttribute('aria-expanded', String(open));
  if (!open && refocus) moreBtn.focus();
}
moreBtn.addEventListener('click', () => { retirePendingStart(); setMore(!moreOpen()); });   // a Jump waiting on the engine is retired (0154)
nerdsBtn.addEventListener('click', () => { if (moreOpen()) setMore(false, { refocus: true }); });   // the panel takes the screen
// Capture, so Escape closes the menu before the game reads it (Escape on results goes Home).
addEventListener('keydown', (e) => {
  if (e.code !== 'Escape' || !moreOpen()) return;
  e.preventDefault(); e.stopImmediatePropagation();
  setMore(false, { refocus: true });
}, true);
document.addEventListener('pointerdown', (e) => { if (moreOpen() && !more.contains(e.target)) setMore(false); }, true);
more.addEventListener('focusout', (e) => { if (moreOpen() && e.relatedTarget && !more.contains(e.relatedTarget)) setMore(false); });

// (The sheet's Post, src/post.js, is created with the run's chunk: lateIn.)

// The board: the latest request wins (a slow 'today' never overwrites the 'all' asked for after it).
// One course at a time: the one on the stage when it opens, the tabs for the others.
let boardKind = 'today', boardCourse = null, boardSeq = 0, boardAbort = null;
const BOARD_COURSE = { show: 'the Show', wall: 'the Wall', lineup: 'the Lineup' };
const BOARD_JUMP = { show: 'The Show', wall: 'The Wall', lineup: 'The Lineup' };
const boardOffer = document.querySelectorAll('[data-board-how], [data-board-jump]');
async function openBoard(kind = boardKind, course = boardCourse || stage.course) {
  boardKind = kind; boardCourse = BOARD_COURSE[course] ? course : 'show';
  ui.show('board', true);
  document.querySelectorAll('[data-board]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.board === kind)));
  document.querySelectorAll('[data-board-course]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.boardCourse === boardCourse)));
  const seq = ++boardSeq;
  boardOffer.forEach((el) => { el.hidden = true; });   // a tab's Jump never names the course of the tab before it while this one loads (0168)
  boardAbort?.abort();
  boardAbort = new AbortController();
  const signal = boardAbort.signal, asked = boardCourse;   // this request's, before any wait for the board's chunk
  const rows = await loadLate().then((m) => m.fetchBoard(kind, { signal, course: asked }), () => null);   // null: offline
  if (seq !== boardSeq) return;
  boardAbort = null;
  const empty = `No jumps on ${BOARD_COURSE[boardCourse]} ${kind === 'all' ? 'yet' : 'yet today'}. Be the first.`;
  // 0168: from the title only, an empty board offers the Jump that would fill it (never from a run or its results).
  try { ui.board(rows, empty, S.mode === 'title' ? BOARD_JUMP[boardCourse] : ''); } catch (err) { obs.error('app', err); ui.board(null); }
}
on('[data-board-open]', () => { obs.play('board-open'); boardCourse = null; openBoard(); });
document.querySelectorAll('[data-board-course]').forEach((b) => b.addEventListener('click', () => openBoard(boardKind, b.dataset.boardCourse)));
on('[data-board-close]', () => ui.show('board', false));
// The empty board's Jump (0168): close the board, pick its course, and press the title's own Jump, so the how-to card for
// a new player, "Starting…", the ads and the funnel's counts are exactly the title's (it counts as a jump-tap).
on('[data-board-jump]', () => {
  if (S.mode !== 'title') return;
  boardJumpAt = performance.now();
  const course = boardCourse, start = document.querySelector('[data-start]');
  start.focus({ preventScroll: true });   // focus leaves the board first: the trap hands it to Jump ("Starting…"), not to Board
  ui.show('board', false);
  selectCourse(course);
  start.click();
});
document.querySelectorAll('[data-board]').forEach((b) => b.addEventListener('click', () => openBoard(b.dataset.board)));

// The window changed shape (a rotation, a folding phone opened or closed mid-anything, 0075): the
// camera re-fits now and the drawing buffer once the size settles (stage.reshape); nothing reloads,
// and the run, the replay or the title carries on.
// A screen in two segments (0105; Chromium's Viewport Segments, where a foldable reports its hinge: a flip phone
// half-folded on a table, a book fold half-open). :root[data-fold] and the fold's edges in px (--fold-a, --fold-b:
// where the first segment ends and the second starts, down the screen for rows, across for columns) let the CSS
// draw the scene in the top segment and keep the HUD, the controls and the sheets off the hinge. Read on every
// resize and when the segments or the posture change (a posture change need not resize the window).
function syncFold() {
  const f = readFold(window), root = document.documentElement;
  if (f.split === 'none') { if (root.hasAttribute('data-fold')) { root.removeAttribute('data-fold'); root.style.removeProperty('--fold-a'); root.style.removeProperty('--fold-b'); } }
  else {
    const [a, b] = f.split === 'rows' ? [f.fold.y, f.fold.y + f.fold.h] : [f.fold.x, f.fold.x + f.fold.w];
    root.dataset.fold = f.split; root.style.setProperty('--fold-a', `${a}px`); root.style.setProperty('--fold-b', `${b}px`);
  }
  root.toggleAttribute('data-folded', f.folded);
}
// A fold or an unfold mid-run (0106): the player's hands leave the glass, the controls move and the browser may
// never send a finger's pointerup. On a touch screen a drastic change of size (src/fold.js drastic: the area by
// more than a third, or the screen turned; never a toolbar) pauses a run, a countdown or a Free Drive at the first
// resize, against the size the screen last settled at, so the transient mid-fold sizes count; pausing lets go of
// everything (0099: a finger still down counts again only on a fresh press). Resume carries on the same run.
// The orientation type is not read: it is stale for a few ms after a fold (measured, docs/backlog/0102).
let settledShape = { w: innerWidth, h: innerHeight }, shapeSettle = 0;
const touchScreen = () => matchMedia('(pointer: coarse)').matches || usingTouch();
function foldPause() {
  const now = { w: innerWidth, h: innerHeight };
  clearTimeout(shapeSettle);
  shapeSettle = setTimeout(() => { settledShape = { w: innerWidth, h: innerHeight }; }, 500);
  if (!touchScreen() || !drastic(settledShape, now)) return;
  if (S.mode === 'live' || S.mode === 'countdown') { if (!S.paused) pause(true); }
  else if (S.mode === 'drive' && fd() && !fd().paused) pause(true);
}
const onShape = () => { const was = document.documentElement.dataset.fold; syncFold(); if (document.documentElement.dataset.fold !== was) refitHudMode(); foldPause(); stage.reshape(); director.reframe(); frameReplay(); redrawPaused(); };
syncFold(); director.reframe();   // (the canvas may already be the top segment: the director reads its height)
addEventListener('resize', onShape);
for (const q of ['(horizontal-viewport-segments: 2)', '(vertical-viewport-segments: 2)', '(device-posture: folded)']) matchMedia(q).addEventListener?.('change', onShape);
// Mist and crash smoke size in drawing-buffer pixels, kept current through resizes and the
// resolution governor's steps (src/render/scene.js onResize).
stage.onResize((h) => { plumes.setScale(h); crash.setScale(h); redrawPaused(); });
// Hidden: pause, go quiet, let the screen go. Back: the browser dropped the wake lock, so ask again.
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); syncLife(true); });

// --- Free Drive (a lazy chunk: real roads from open data, src/drive/) ------------------------------
// A failed fetch of the chunk is forgotten: the next press asks again (0057).
let drive = null;
const loadDrive = lazyOnce((failed) => lazyChunk(failed, () => import('./drive/index.js')).then((mod) => {
  drive = mod.createDrive({
    stage, hero, carRoot, plumes, crash, syncCar, ui, tier, coarse,
    audio: { initAudio, updateAudio, chime }, input: { sample, usingTouch, freshRun, driving: drivingSettings, setDriving, onDriving, onPadY },
    assist: () => S.tier,   // the flight tier (assist | pro | advanced): Advanced drives the valves on the road too
    setMode: (m) => { disposeRun(); freeSpare(); setMode(m); S.run = null; S.paused = false; ui.show('pause', false); },
    onExit: () => { toTitle(); director.snap(); director.reframe(); },
  });
  return drive;
}));
on('[data-drive-open]', () => { retirePendingStart(); obs.play('drive'); loadDrive().then((d) => d.openPicker()).catch((err) => { console.error(err); ui.cue_('Free Drive couldn’t load', 2000); }); });

// --- The Sandbox: build, power-ups, side quests (a lazy chunk, src/build/) ----------------------------
let sandbox = null;
// Whichever driving world is live: the Sandbox or Free Drive.
function fd() { return sandbox?.active ? sandbox : drive; }
const loadSandbox = lazyOnce((failed) => lazyChunk(failed, () => import('./build/sandbox.js')).then((mod) => {
  sandbox = mod.createSandbox({
    stage, hero, carRoot, plumes, crash, syncCar, ui, tier, coarse, CAR,
    audio: { initAudio, updateAudio, chime }, input: { sample, usingTouch, freshRun },
    assist: () => S.tier,
    setMode: (m) => { disposeRun(); freeSpare(); setMode(m); S.run = null; S.paused = false; ui.show('pause', false); },
    onExit: () => { toTitle(); director.snap(); director.reframe(); },
  });
  return sandbox;
}));
on('[data-sandbox-open]', () => { retirePendingStart(); obs.play('sandbox'); loadSandbox().then((s) => s.start()).catch((err) => { console.error(err); ui.cue_('The Sandbox couldn’t load', 2000); }); });

// Deep links: ?play=jump|reveal, ?board=today|all, ?drive=<road>[&tod=dusk], ?drive=endless[&seed=…].
// One of them wins (AGENTS.md, URL parameters): ?drive= over ?play= over ?board=.
const bootHash = location.hash;   // a shared build (#b=…) rides on a ?drive= link
let vsHeld = false;   // a challenge link holds the title for its card (0476: an early Jump waits for it)
toTitle();
const play = params.get('play');
if (params.get('drive') !== null) {
  // Keep a ?drive= link (and its build) in the address bar, so a reload or a copy brings it back.
  history.replaceState(null, '', `${location.pathname}?drive=${encodeURIComponent(params.get('drive') || 'stelvio')}${params.get('seed') ? `&seed=${encodeURIComponent(params.get('seed'))}` : ''}${bootHash}`);
  if (params.get('drive') === 'sandbox') loadSandbox().then((s) => s.start());
  else loadDrive().then((d) => d.start(params.get('drive') || 'stelvio', { tod: params.get('tod') || undefined, seed: params.get('seed') || undefined, idb: params.get('idb') !== '0' }));
} else if ((play === 'jump' || (!play && !params.get('board'))) && comeback.boot(bootHash, () => { if (play === 'jump') startRun('jump'); })) {
  // [comeback] a challenge link (#vs=): the title holds for its card; a bad or stale one falls back to the jump
  vsHeld = true;
} else if (play === 'jump' || play === 'reveal') { S.taste = play === 'reveal' && firstRun(); startRun(play); }
else if (params.get('board')) openBoard(params.get('board') === 'all' ? 'all' : 'today');
// 0476: a Jump pressed before this bundle bound its handler (index.html kept it and drew "Starting…" at the press) is that
// tap now, through Jump's own handler (the funnel's jump-tap, a challenge's race, the newcomer's first jump, "Starting…" while
// the engine loads). Once however many presses; only where the boot left the title up: on the plain title, or on a challenge
// link (its card holds the title, ?play=jump or not) once the link is read, so the tap races the challenger as a later tap
// would. Any other deep link has already chosen what happens. A tap of the player's own meanwhile supersedes the kept one.
const early = window.__cgEarlyJump;
if (early) {
  early.off();
  const clear = () => {
    document.querySelectorAll('[data-start][data-pending]').forEach((b) => { if (b !== pendingBtn) { b.removeAttribute('data-pending'); b.removeAttribute('aria-busy'); } });
    if (startSay && !pendingBtn) startSay.textContent = '';
  };
  const plain = !play && params.get('drive') === null && !params.get('board');
  if (!early.pressed || !(plain || vsHeld)) clear();
  else if (!vsHeld) { clear(); if (S.mode === 'title') document.querySelector('[data-start]')?.click(); }
  else {
    let mine = false;
    const own = (e) => { if (e.isTrusted) mine = true; };
    addEventListener('click', own, true);
    comeback.decoded().then(() => {
      removeEventListener('click', own, true);
      clear();
      if (!mine && S.mode === 'title') document.querySelector('[data-start]')?.click();
    });
  }
}

// e2e hooks. fastForward() runs the sim to the end without waiting on the wall clock, so slow
// software-GL runners exercise the same flow (countdown → live → results) in seconds.
function fastForward() {
  if (S.mode === 'countdown') { setMode('live'); ui.countdown(0); }
  if (S.mode !== 'live') return;
  for (let i = 0; i < 4000 && S.mode === 'live'; i++) liveStep(0.1);
}
function skipCountdown() { if (S.mode === 'countdown') { setMode('live'); ui.countdown(0); } }
const heal = installHeal({
  stage, canvas, ui, S, pause,
  toTitle: () => { runEnd.drop(); toTitle(); },   // a trap or an escalation is the game's fault, never the player's quit (0130)
  closeNerds: () => toggleNerds(false), activeWorld: () => fd()?.state?.world || null });
window.__coldgas = { shareClip, shareCardMs: () => shareCard?.ms ?? null, cardShot: () => S.cardShot || null, redrawCard: () => { shareCard = null; return startCard()?.then(() => shareCard?.ms ?? null); }, S, stage, physicsReady: gameReady, physicsMemoryBytes, refGhostReady: (c) => !!refGhost(c, true), spareRun: () => spareRun?.course || null, forgedReady: () => forgedPending, judgesReady: () => judgesOk, startRun, toTitle, funnel, thumb, inputKeys: INPUT_KEYS, input: { held: heldState, device: lastDevice }, driving: { get: drivingState, set: setDriving, settings: drivingSettings }, touch: { set: setSetting, get: () => touchSet, sync: syncScheme, tilt: tiltSteer }, camera, carRoot, ghostRoot, refGhostRoot, hero, director, plumes, crash, createAutopilot, fastForward, skipCountdown, liveStep, startDrill, retryDrill, setTier, landing, loadDrive, get drive() { return drive; }, loadSandbox, get sandbox() { return sandbox; }, comeback };
Object.assign(window.__coldgas, { obs, heal, life: { audio: audioState, wake: wakeHeld } });   // [obs] e2e: tests/e2e/obs.spec.js
requestAnimationFrame(frame);
