# AGENTS.md — Operating manual for COLD GAS

Everything an agent (or human) needs to work on this game. Read it fully before changing
anything. `CLAUDE.md` points here.

## 1 · Product vision

COLD GAS is one perfect moment, made playable: a roadster runs up a kicker, fires ten cold-gas
thrusters to clear a row of parked EVs, rolls 360° in the air, retro-burns and sticks the
landing on a pad, or comes apart trying, and our own invented stunt crew scores it twice:
**Style** and **Wreck**. This is **Wreck Club** (operator's call 2026-11-13,
docs/proposals/creative-direction.md, Direction 2): the stunt is the setup and the crash is the
punchline. Its aesthetic is **restraint on a working backlot**: blue-hour light, matte concrete,
clear-coat paint, hairline type, near-silence and the hiss of the jets, with dust, tyre marks and
a crowd line. Every object is our own design. No brand names, logos, badges or real model names,
ever (invariant 3.7).

The game is the stunt and the crash. There's no campaign and no garage sprawl: ranks and cosmetic
unlocks are earned only by play, never with a dark pattern. The Daily alternates stunt days and
wreck days, the Sandbox is the stunt editor, Roam is the backlot and Free Drive is the open road.
The physics and the scored sim don't change for any of it. Depth comes from mastery: amplitude,
rotation (360 → 720), clearance, touchdown sink rate, wheel sync, precision on the mark, and air
left in the tanks; on a wreck, combos that come from the physics.

### The 10x pillars (north star — the Scout steers here, in this order)

1. **Perfection of the one moment.** Physics that feels exact (the sim is the IP), a landing
   you can feel in the camera and the sound, plumes that look like cold gas rather than fire,
   and a replay you want to watch twice. Polish beats features.
2. **Mastery and fairness.** A deterministic sim, server-decided scores (the Worker scores the
   run's telemetry with the same `scoreRun`, after plausibility checks against the input log), legible judging (every category explained), three flight tiers (Assist,
   Pro, Advanced: ten valves by hand), a skill ladder (drills, the landing HUD, the coach), and an
   honest leaderboard.
3. **The panel.** The crew's voices are authored and driven by the run's stats: specific, short
   and in character, never generic; free, instant, offline, and shown at the landing moment. A
   model writes them only on the device (the iPhone's on-device model, $0) or when a web player
   asks ("Ask the AI panel"): zero marginal inference cost, no paid AI (operator's call
   2026-11-13, docs/proposals/ai-judge-audit.md, Option B). The numbers come from
   `src/sim/judge.js` (and the Wreck score beside it) and nowhere else.
4. **Craft.** Every pixel intentional: Michroma/Geist type, hairlines, a single signal red,
   motion with an ease and a reason, `prefers-reduced-motion` honored. The procedural vehicles
   (src/render/cars.js) should keep getting more beautiful.
5. **Everywhere.** Keyboard, gamepad and touch are first-class; it runs well on phones.
6. **Code health** that enables the above: pure sim modules with tests, zero per-frame
   allocations in hot paths.

## 2 · Live

- Production: https://mutaafaziz.com/coldgas/. It's served by the `cold-gas` Cloudflare Worker on the
  route `mutaafaziz.com/coldgas*`. The rest of mutaafaziz.com is another repo. Never touch it
  from here.
- API (src/worker/, frozen):
  - `POST /coldgas/api/judge/stream` scores the run's telemetry `t` with `scoreRun` (an old client that sends
    no `t` is replayed, ≈150 ms of CPU), and streams the AI panel as server-sent events:
    `verify → prompt → reasoning/token… → done | error`.
  - `POST /coldgas/api/quest` (side-quest designer) calls the same providers (edge default, or the
    player's key as `x-cg-key` for that one call), streams through the theatre, and sends a quest only
    if it passes `src/build/quest-schema.js` (the browser checks again). Rate-limited (edge: 12/h per
    player, 250/day; BYOK shares the judges' 90/h).
  - `POST /coldgas/api/models` (BYOK connect) asks a provider for its live models and suggests one.
  - `GET /coldgas/api/providers`.
  - `POST /coldgas/api/scores` `{ log, t, course, initials, dry? }`: a board entry scored from the client's telemetry
    by `scoreRun` on the server, **no replay** (a replay is ≈150 ms of CPU against the free plan's 10 ms: Cloudflare
    answered 1102/503, and the board never had a row). `boardCheck` (src/worker/index.js) refuses what it can't
    believe: the course, a log that starts at tick 0, an end inside `MAX_TICKS` and after the last input, a real
    jump, then every number the scorer reads finite and inside the car's envelope (air time, apex, speeds, rotation
    per second of air, gas only ever falling, …; each bound is commented with its source). The tier (Assist / Pro
    ×1.08 / Advanced ×1.15) comes from the log's own inputs, never the telemetry's claim. 60 posts an hour per
    player. A client that sends no `t` gets `400 { error: 'update' }`. `dry: true` runs every check and answers
    the card and the rank it would get without storing anything (`scripts/board-probe.mjs`). Rows keep `course`
    and `tier` (columns added in place to the old table on first use).
  - `GET /coldgas/api/scores?board=today|all[&course=show|wall|lineup]` (no course: every course, for old clients;
    the game asks for the course on the stage, with tabs for the others).
  - `POST /coldgas/api/obs` (src/worker/obs.js): the client's observability beacon. ≤ 8 kB, strictly
    validated (`cleanObs`), 30/h per player and 3,000/day overall; aggregated in D1 (`obs_err` per
    signature/build/day, `obs_frames` histograms per device class/tier, `obs_evt` counters, `obs_ex`
    exemplar stacks; month-long retention). No IPs, user agents or headers stored. It also carries
    the players' funnel as counts (`obs.play`, PLAY_EVENTS in src/obs/signature.js: visits new and
    returning, runs, landed/wrecked or quit (left before the card, once per run, 0130; with where it was left: `quit-runup`, `quit-climb` on the
    curl (the Wall's and the Show's) or `quit-air` after the release, from the run's phase, 0295; a run-up quit also `quit-idle` (GO never pressed) or `quit-moving` (past 10 mph), from its input log and telemetry, 0499), and on a decided card how it was
    flown (`ctl-thumb|classic|keys|pad`, `fly-assist|pro|advanced`) and a wreck's cause (`wreck-*`, the coach's first finding;
    src/obs/run-end.js, 0138; a brake wreck counts the coach's own id, `wreck-no-brake|late-brake|late-land`, 0276; the old fold
    `wreck-brake` is retired, 0499), its course (`on-show|wall|lineup` and `landed-<course>` or
    `wrecked-<course>`, 0276), the Daily (`daily-start` on a tap of Play today's or Play again, or of the sheet's Try it on Pro, 0467; `daily-done` or `daily-miss` on every finished run on its
    course, however it was started, as the streak counts it, each beside `daily-done-<id>` / `daily-miss-<id>` naming the goal (0384); `daily-run`, the old name for a miss, was retired by 0499), how-to skips, retries, posts,
    shares, the results' one install line (`install-hint-shown`, `install-tap`, 0171), beside a `visit-return` what it came back after (`return-landed|wreck|post`: the last decided run or Post, a local flag `coldgas_last_end` read once and cleared, src/obs/last-end.js, 0365)…, and a visit that ends on the title (0143, src/obs/title-leave.js: `jump-tap` once per page load before any run;
    `title-left` once when the page goes (pagehide or hidden) on the title never past it this load, beside one reason:
    `left-howto` the how-to card open, `left-starting` a start still waiting, `left-booting` the title not drawn yet,
    `left-title` nothing; `title-back` if that load then comes back and plays, so leaves = title-left − title-back; beside
    each title-left one dwell bucket, how long the title had been up on the visible clock, `dwell-fast` < 3 s (a leave before it
    was drawn is 0 s), `dwell-mid` 3–10 s, `dwell-long` > 10 s, taken back as `dwell-<bucket>-back` with title-back, 0445), and `words-replaced` when a model's remark was swapped for the game's own line (0282)), stored as `play:<event>` per day for
    people only; an automated browser (`navigator.webdriver`, i.e. our own agents and tests) is
    counted as `sessions:auto`, never as a player.
  - The iPhone app reports to the same `POST /obs` (0293, ios/ColdGas/App/Report.swift + ColdGasClient/Obs.swift: os.Logger, a
    persisted queue of web-shaped signatures, MetricKit crashes/hangs/exits; build `ios-<version>-<build>`, `first: false` so it
    never becomes the digest's current build; behind Settings → Privacy). `npm run obs:report` splits web and iPhone, exit 2/1/0
    as the alert (docs/AUDIT-2026-11-18.md). 0300 adds os_signpost intervals (ios/ColdGas/App/Instruments.swift) and, once a
    session, a performance summary and feature-use flags in the same batch (ColdGasClient/Perf.swift: a histogram in `fr`
    and rows framed `perf@<build>` / `use@<build>`, which obs:report reads into a table per build, never as faults).
  - `GET /coldgas/api/obs/digest[?build=]`: top signatures, `regressions` (new or ≥ 2× per session
    vs the previous build, and p95 frame-time regressions), frame percentiles, and `players` (per
    UTC day: `human`, `auto` and each funnel count; the Scout and the Critic read it). Cached 5 min.
  - D1 database `cold-gas` (binding `DB`, auto-provisioned, tables self-created).
- **The judges' brain** (src/worker/ai/):
  - Default: Workers AI (binding `AI`). `@cf/google/gemma-4-26b-a4b-it` runs with thinking off;
    if it's unavailable, `@cf/meta/llama-3.1-8b-instruct-fp8` takes over. A judging costs about
    13 neurons. The cap is 700 a day and 40 an hour per player, inside the 10k-neuron free allowance.
  - Bring your own key: Anthropic (official SDK, low effort), and OpenAI, xAI and Gemini (OpenAI SDK
    against each one's OpenAI-compatible endpoint). The key lives in the player's localStorage. It
    reaches the Worker as `x-cg-key` for one call and is never stored or logged. Base URLs are
    fixed, and the prompt is built server-side from the verified card, so the Worker can't be used
    as an open relay.
  - When no provider answers, the panel speaks from local lines (src/panel.js).
- **The judges' theatre** (src/ai/theatre.js, a lazy chunk with `aurora-field`) shows every call live:
  - Particle stages: circuit board → telemetry as text → compute die (one signal per token) → verdict.
  - Panels around it: a model card, counters (tokens, time to first token, tok/s, neurons, cost)
    and the raw stream.
  - Afterwards the results receipt offers *Replay the call* and *Inspect the call*: the system
    prompt, the user prompt and the raw response.
- Deploy = merge to `main`: Workers Builds (connected 2026-10-19) runs `npm run build` then
  `npx wrangler deploy`, and pull requests get preview builds. Rollback = revert the PR.

## 3 · Invariants (breaking any of these fails review)

1. **It must boot.** A playable title with zero console errors on current Chrome, Safari and
   Firefox, desktop and phone. `tests/e2e/smoke.spec.js` guards this.
2. **Base path.** Served under `/coldgas/` (Vite `base`, `build.outDir` = `dist/coldgas/`).
   Never use root-absolute URLs. Use `import.meta.env.BASE_URL`.
3. **Own origin only.** Everything is bundled (fonts via `@fontsource`), and the only API is
   `/coldgas/api/*`. No third-party hosts, analytics, trackers or CDNs. The smoke test fails on
   any non-localhost request. No accounts and no personal data. Initials are 3 letters.
   **One exception: ads (the owner's decision, 2026-10-30, "split by audience").** The page may load
   Marquee's same-origin loader `/ads/v1/ads.js` (the Marquee Worker beside ours on mutaafaziz.com, so
   this one URL is root-absolute, an exception to 3.2) through `src/ads.js` only, with `data-app="coldgas"`
   and the slots `title:banner:menu`, `postrun:interstitial:menu` and `reroll:rewarded:menu`. Rules:
   - **No ads during a run.** Nothing in the countdown, a live run, a drill or Free Drive/the Sandbox: the
     banner is on the title, the interstitial fires only when a results sheet is left (Retry/Home) after the
     judges have spoken, never after the first run of a session and at most once per 3 minutes.
   - **The title's slot is Marquee's same-origin frame** `/ads/v1/frame.html?app=coldgas&slot=title` (owner's
     decision on #194, 0122), placed after the title's dwell and removed the moment the title goes, so no ad work
     reaches the countdown or the run. The breaks (postrun, reroll) stay in the page.
   - **Google ads (via Marquee) appear only in menu contexts.** Every slot is declared `menu`; never declare
     a `gameplay` slot.
   - **Rewarded is opt-in only:** the player presses "Watch an ad · ask the panel again"; the reward is fresh
     words from the panel, never a score (5). The button is hidden when the slot can't fill.
   - **Never block the game on an ad:** every call resolves at once with no fill; `beforeAd` holds the
     replay and the audio, `afterAd` resumes them; a missing `window.marquee` is a no-op.
   - The loader is fetched only off localhost (or with `?marquee=`), so the smoke test's own-origin rule still
     holds locally; `tests/e2e/ads.spec.js` proves no ad call fires during a run.
   No other third party, analytics or tracker is allowed by this.
   **A second exception: usage analytics through Box Office (the owner's decision, 2026-11-12, "analytics across all
   apps").** `src/insights.js` injects Box Office's same-origin loader `/boxoffice/v1/insights.js` (the Box Office Worker on
   mutaafaziz.com, root-absolute like `/ads/`) off localhost only, so the smoke test's own-origin rule still holds. Like
   Marquee it is off the wire in a run (0222): injected once the title is up and physics is ready, on the title or the
   results only; PostHog's session recorder is stopped for the countdown, a run, a drill and Free Drive and started again on
   the title, the results and a replay; an event named in a run waits for the next calm screen, so PostHog stamps `game_start` at the results beside `game_over` (`tests/e2e/insights.spec.js`). The
   static pages (beta, guide, privacy) carry the plain `<script async>` tag last in `<body>`. It relays to the owner's
   PostHog (IPs truncated, cookies stripped, GPC/DNT honoured, inputs masked in replays; mutaaf/box-office AGENTS.md).
   Custom events go through `src/insights.js` `track()` only: `game_start` {course, tier}, `game_over` {score,
   duration_s, course, tier, landed} on a Jump's results, `share` {course, score}. Props are numbers and enums: never
   initials, free text or ids. The privacy page names it (tests/unit/privacy.test.js).
   **The iPhone app sends the same vocabulary too (the owner's call, 2026-11-13, "iPhone app metrics too"; 0246).** No SDK and no
   loader: `ColdGasClient/Insights.swift` (the vocabulary, numbers and enums only; the queue; the gates) and
   `ios/ColdGas/Net/Usage.swift` (the sender) POST PostHog's `/batch/` shape to Box Office's relay
   `https://mutaafaziz.com/boxoffice/e/batch/` with `Referer: https://mutaafaziz.com/coldgas/` (the relay admits a
   general-audience Cast List page), `platform: ios`, `$geoip_disable`. One id: a random install id in UserDefaults (a
   reinstall resets it). No IDFA, no ATT prompt, no fingerprinting, no replays or autocapture. Queued on disk, capped, sent in a
   batch on the title, the results and going to the background; nothing joins the queue or leaves during a countdown, a run or a
   replay. Settings → Privacy → Share usage stats (on by default) turns it off and deletes the queue and the id. The App Privacy
   label: Usage Data → Product Interaction and Identifiers → Device ID, Analytics, linked, not tracking (ios/store/app-privacy.md;
   the operator sets it in App Store Connect in the same submission). The privacy page and ios/store/privacy-policy.md say so.
   **A third exception, for the portal builds only (0228, owner's request 2026-11-13).** `npm run build:crazygames` and
   `build:gamedistribution` load that portal's SDK from the portal's own host (sdk.crazygames.com, html5.api.gamedistribution.com)
   and nothing else: no Marquee, no Box Office, no /coldgas/api. The production build never loads either SDK (src/portal/, `ON_PORTAL`).
4. **Determinism and realism.** `src/sim/*` is pure. Its rigid-body engine is Rapier's
   cross-platform-deterministic WASM build (docs/PHYSICS_ENGINE.md: bit-identical in Node,
   Chromium, WebKit and workerd; re-run `scripts/engine-determinism.mjs` and
   `scripts/engine-worker/check.mjs` after bumping it). Our own code uses `dmath.js` (dsin, dcos, datan,
   datan2, dacos, dhypot), never `Math.sin`/`atan2`/`hypot`/`pow`: engines differ in those by an
   ulp and the stunt physics is chaotic, so runs would score differently on Safari, Chrome and the
   Worker. `npm run determinism -- logs.json` replays logs in Node, Chromium and WebKit and
   must print IDENTICAL. It uses no `Math.random`, no wall clock, no DOM and no
   three.js, and it's fixed-step at 240 Hz. A run replays bit-exactly from its input log
   (`tests/unit/sim.test.js`). Any change to the sim or the scorer that changes outcomes bumps
   `SIM_VERSION` in `src/sim/run.js`. **The sets' water and mud (owner's call 2026-11-19, 0340)** are course data
   (`courses.js` `surfaces`: splash tanks, mud patches) on the Show and the Lineup only; a run on them is `SURFACE_VERSION`
   (33, `simVersionOf(course)`: the identity a challenge link and a ghost carry), the Wall's are still 32, and a v32 run on a
   wet set replays on the set as it was (`courseAt`, `replayable`), to its bits (the 52 older run vectors are unchanged). **The 2 m bullseye (0360)** is a scores-only bump: the Show and the Wall are `MARK_VERSION` (34), so a v32/v33
   Show or Wall run (a challenge, a ghost) is stale; the Lineup stays 33. **A wreck shuts the valves (0361)**: every course is
   `WRECK_VERSION` (35); a landed run is the same bits, and a run of the course's version before it still replays as it was flown.
   **The mark graded inside the ring (0482)** is a scores-only bump on the Show and the Wall: `GRADE_VERSION` (36, full Precision
   within 1 m, 0.9 at the 2 m ring), so a v34/v35 Show or Wall run is stale; the Lineup stays 35. Physical numbers live in `spec.js` with a source or an
   ESTIMATE note; never tune the car to "feel" without saying what real quantity changed.
   `node scripts/physics-bench.mjs` (0–60, braking, cornering) and `node scripts/naive-players.mjs`
   (32 simple strategies must all land upright with Assist) are the realism and accessibility
   gates: run them for any physics change, with `node scripts/human-show.mjs 300 assist --cues=new`
   (players who follow the cue or the HUD land ≥ 95 %).
5. **Scores are decided by `scoreRun`.** The AI writes words only. The client never sends a
   score: board entries (and the judges' card) are scored from the client's telemetry by `scoreRun` on the
   server, after plausibility checks against the input log (`boardCheck`); the tier comes from the log.
   The Wreck score (Wreck Club, operator's call 2026-11-13) is a pure scorer beside `scoreRun` in `src/sim/`, reading
   only what the sim already records; Style and Wreck are never blended. Its bests stay on the device until the
   operator opens `src/worker/` for a Wreck board.
5½. **AI usage is always visible and honest.** **The default voice is authored, not a model (operator's call
   2026-11-13, Option B; 0235, 0236):** lines written by the game from the run's numbers, shown at the landing beat,
   labelled as the game's own ("written by the game, not a model"), with no call made. On the web a model is called
   only when the player asks: "Ask the AI panel", the rewarded "ask the panel again", or a player's own key. Where a
   model is called, every call goes through the theatre and
   the receipt. Real model ids, token counts and costs are shown, with an estimate only where
   the provider doesn't report them. Keys are never logged, persisted server-side or echoed.
   No AI call may block the results: a 35 s deadline falls back to local lines. The score never waits for the
   call: where the theatre would cover the sheet (a phone, a short landscape screen, a folding tablet) the call runs
   docked as a live strip on the sheet (model, where, tokens so far; then its receipt in a line) with "Watch the
   call" for the full show. On a player's first three runs (the calm sheet, 0199, operator's call 2026-11-11) the strip
   and the receipt sit one tap down, under the sheet's More, with the judges; a player's own AI key keeps the strip in view.
   **On the iPhone app, Apple's on-device model judges first (operator's call 2026-11-12, 0219):** where the device has
   Apple Intelligence (iOS 26+) and Settings → Judges is on, the words are written on the device (FoundationModels,
   `SystemLanguageModel.default`, guided generation from the Worker's brief: the run's numbers only), within its own
   20 s share of the 35 s; otherwise or on any failure, the authored lines stand, with no automatic cloud call (0236). Its receipt
   says Apple's on-device model, on this iPhone/iPad, the tokens (as the framework reports them on iOS 27+, else
   ≈4 chars a token labelled "estimated"), the time, $0 and "no data left the device", with a "Judged on device" mark.
   Naming the platform feature ("uses Apple Intelligence", "Apple's on-device model") factually in the app and store copy
   is not a brand in the game's world (7 and §1 cover cars, courses and assets); no Apple logo, badge or glyph.
6. **Frame budget.** 60 fps on a mid-range laptop and playable on a recent phone. No per-frame
   allocations in hot paths (reuse vectors and arrays). Graphics tiers: `?gfx=low|mid|high`. One look
   everywhere (0097): phones and tablets boot `high` like a desktop (same effects, shadows, film look,
   reflection, mist, geometry, pixel-ratio cap 2); only a ≤ 2 GB Android phone starts `low`. What a device
   can't afford comes out of its pixels first (the governor in-session, the ledger at boot); a tier drops
   only for a device still slow at the resolution floor (src/gfx-tier.js, src/obs/ledger.js).
7. **IP caution.** No real brand, product or person names, logos or likenesses anywhere: code,
   copy, assets or AI prompts. Vehicles are invented ("Sedan", "Crossover", "Pickup", "Cab",
   "Semi"). The fine print says it is an independent fan game.
8. **Accessibility floor.** Every control has a keyboard path, text holds 4.5:1 contrast on the
   HUD (measured on screenshots: `node scripts/hud-audit.mjs <url> <dir>`), no HUD text under 11 px,
   no overlaps at 390×844 · 430×932 · 768×1024 · 1280×720 · 1920×1080 (both orientations), the iPads
   (820×1180, 1024×1366, both ways), a 320 px column, a notch-inset pass, and the book-style folding phone
   as measured, each pose with its own insets (in a tab 382×580 · 594×368 · 678×384 · 669×871 · 951×589 and
   the 466×498 mid-fold; installed 669×930 · 951×648 · 466×657 · 678×445; scripts/audit-plan.mjs FOLD, 0103), a flip
   phone's screens (estimates: 360×748 · 800×300 inner, 360×380 · 424×360 cover; FLIP, 0104), and a reported hinge kept
   clear (tests/e2e/segments.spec.js, 0105)
   (`node scripts/title-audit.mjs`
   too; both are a gate, `npm run audit`, and the judges' theatre's controls are 44 px targets), colour on the HUD means state only (ink nominal, amber caution, red warning), and `prefers-reduced-motion`
   disables shakes and big transitions.

## 4 · System map

```
index.html            Markup: canvas, top bar, title, HUD, touch, results, board, pause
src/portal/           THE PORTAL BUILDS only (0228; `ON_PORTAL` in flag.js is false in production, so none of it runs there):
                        entry.js + boot.js (the SDK before the game, saves from CrazyGames' data module), sdk.js (one adapter
                        over CrazyGames v3 and GameDistribution), ads.js (src/ads.js's object over the SDK, swapped in by
                        scripts/portal-html.mjs), offline.js (no server), board.js (this device's board), storage.js, config.js
                        (GameDistribution's game id)
src/main.js           Entry: state machine (title → countdown → live → results ⇄ replay),
                        fixed-step clock, sim → scene sync, deep links, wiring
src/sim/              PURE, shared with the Worker:
  engine.js             the rigid-body engine: Rapier (deterministic build, Apache-2.0,
                          docs/PHYSICS_ENGINE.md); `initPhysics()` once per process before any run
                          (engine-web.js in the browser, src/worker/physics.js in the Worker, plain
                          call in Node, tests/unit/setup.js in Vitest)
  world.js              a run's engine world: the course's colliders (floor, the Wall's deck as a
                          trimesh, its steel; Free Drive's world near the car streamed in 16 m cells:
                          ground, rails, arches, bridges, trees, boulders, placed pieces), each parked vehicle as a
                          3D rigid body on four suspended parked tyres, the roadster's rigid hull,
                          ray casts, per-material friction/restitution
  m3.js                 allocation-free vec3/quat math
  spec.js               THE CAR: dimensions, mass, inertia, power, tyres, fan, nitrogen, ten
                          nozzles. Public reveal numbers where they exist, marked estimates elsewhere
  surfaces.js           a set's water and mud as the physics reads them (0340): waterLevel, mudSink, tankWalls; world.js makes
                          the tanks' walls solid and the mud soft (a tyre's ray settles into it, MATERIALS.mud), vehicle.js
                          floats, drags and slams the car in the water (`water`); the renderer draws the same numbers
  courses.js            THE COURSES as exact geometry: the Wall (9.5 m arc turning 170° + 5.5 m
                          inverted ledge, 19.8 m lip), the Lineup (no ramp, five parked EVs) and
                          the Show (one flight: the row parked across the approach under the
                          ledge, pad beyond it); MATERIALS (tyre grip, bodywork friction and
                          restitution per surface); parkedPhysics (each parked vehicle's mass,
                          CoM, inertia, suspension: LINEUP_SPEC first, class estimates after);
                          `surface()` = the exact geometry for the renderer, HUD and tests
  vehicle.js            physics v3: 6-DOF body (its contacts in the engine), raycast suspension, Pacejka tyres
                          with implicit wheel spin, TC/ABS, stiction, 2 g suction fan, cold-gas
                          nozzles with blowdown, mixer, flight computer (Assist: rates, LAND roll-out,
                          brake governor, auto-land, carry over the row, line hold, envelope, crawl and carry limits / Pro: rates /
                          Advanced: `manual`, valves straight to the nozzles)
  run.js                one attempt: input log (23 channels: 12, `manual`, ten valves; 12-channel
                          logs still verify), tier telemetry, phases drive → ramp →
                          air → landed, telemetry (Show: clearance, crossedRow), simulate();
                          replay frames carry each parked body's pose; run.impacts = the crash
                          ; the aftermath (browser only, unscored): after 'done' the car brakes to
                          rest on a fixed post-crash input before the world is freed (0062)
  impacts.js            impact events (hit / scrape / tyre slam / crush: tick, point, normal,
                          speed, part, body) in fixed typed arrays, written by vehicle.step
  autopilot.js          reference runs for both courses, closed-loop through the same physics
  judge.js              scoreRun: per-course categories → three judges → total /100 + verdict;
                          TIERS (Assist ×1, Pro ×1.08, Advanced ×1.15) from the flown inputs
  wreck.js              the Wreck score (0237, Wreck Club; the iPhone's WreckTracker + Wreck.swift in JS): a tracker reads
                          each tick (impacts, rollovers, airborne, parked cars shoved/toppled; the aftermath's first 2.5 s too)
                          and never writes the sim; wreckCard → total /100, categories, the best combo (kinds within 1.25 s),
                          the calls; wreckOf(log) for tools and the vectors' wreck.json. Never blended with scoreRun's
  predict.js            the descent from here: sink band, BRAKE line, time to ground, touchdown
                          point, gas to stop, roll/pitch to level (HUD, coach, drills; not scored)
  damage.js             the damage sensor: per-zone % from impact events + crush; judges' Integrity
  coach.js              re-flies a log and names the fixes, with the numbers (results sheet)
  clean.js              what a card still pays for: NEXT RUN's clean line and What happened's clean
                          step on Pro/Advanced (0267), from the judges' own weights and thresholds
  roads.js              FREE DRIVE's real roads as a course: parse the baked asset, segment grid,
                          ribbon (width, grade, banking) + conformed terrain + rails/walls/tunnels
                          as one `surface()` (courses.js defers to `course.sdf`); unscored.
                          Beside the road: a graded 1:4 apron, then the structural slopes
  endless.js            FREE DRIVE's endless road: seeded terrain (four biomes) and a road generated
                          northward forever, the same shape as a baked road; `course.sdf` (docs/WORLD.md)
  noise.js              integer-hashed value noise with analytic gradients (pure, deterministic)
  scenery.js            FREE DRIVE's trees, shrubs and boulders: one placement (per 128 m tile, a fixed grid
                          on every gfx tier) the renderer draws and the physics streams near the car (trunks
                          and boulders solid, brush and crowns soft): what you see is what you hit
  objects.js            placed objects (ramps, loops, boost pads, power-ups): deterministic ids,
                          SDF colliders, triggers, collider primitives for another engine
  complex.js            THE LAUNCH COMPLEX as geometry: pad, mount, vehicle, strongback, masts, tank,
                          buildings; the renderer draws it, world.js makes it solid near the car
  rocket.js             THE ROCKET as a machine: engines, static fire (thrust, mass flow, mass,
                          hold-down), the trench's jet on a car, the ascent (Tsiolkovsky, drag, gravity turn)
  props.js              loose things: cones, barriers, the Sandbox's parked car as rigid bodies
                          (mass, CoM, inertia, colliders, materials), streamed and pooled by world.js
                          (docs/OBJECTS.md: what every visible object is to the physics)
src/build/            BUILD · POWER-UPS · SIDE QUESTS (the arcade layer; Free Drive and the Sandbox only,
                        never a scored event): catalogue.js (pieces, materials, power-ups, budgets) ·
                        colliders.js (each piece as an SDF + the mesh drawn from the same numbers: the
                        thin collision adapter a rigid-body engine would replace) · objects.js (the
                        world-object store: addObject / removeObject / objectsNear / sdf, composeCourse)
                        · layer.js (host interface, sensors, quest runtime, saves) · editor.js (build
                        mode) · ui.js + build.css · render.js (instanced) · encode.js (#b= builds) ·
                        quest-schema.js (the gate every quest passes, shared with the Worker) ·
                        quest-gen.js (deterministic local generator) · ai-quest.js · powerups.js ·
                        quests.js · sandbox.js / arena*.js (the Sandbox) · road-host.js (roads)
src/drive/            FREE DRIVE (lazy chunk): index.js (picker → load → drive loop, reset (lets go: freshRun),
                        timer, AI drive: O / a pad's Y / the HUD switch, offered after two resets in 2 min),
                        load.js (fetch + gunzip from our origin), camera.js (chase / bumper /
                        cinema), hud.js (picker cards, HUD + the AI drive switch, minimap, credits), pilot.js (a road-
                        following driver for tests and shots), manifest.js (GENERATED), drive.css
src/world/            THE ENDLESS WORLD, drawn (lazy, docs/WORLD.md): endless-world.js (LOD rings,
                        budgets, caches, the world API), terrain.worker.js (tilegen.js tiles and
                        roadchunk.js road chunks off the main thread), cache.js (LRU + IndexedDB),
                        pool.js (instanced props), lod.js (detail swaps with hysteresis), look.js, objects-view.js
src/render/           three.js (r186):
  scene.js              renderer, composer, course switching (`setCourse`), lineup world,
                          sliced first load (`stage.ready`: build, bake, compileAsync, fade in)
  wall.js               the night stage: the Wall's deck sampled from `wallProfile`, truss,
                          LED edges, searchlights, pad
  roadster.js           the hero car, matched to the reveal (research §10): faceted body, lamps,
                          wake / brake / aero / skirt / nozzle states from what the renderer sees
  cars.js               the ghost, `wheelCenterY` contract, makeParked → parked/
  forged.js             the forge's models in the game (0212, a lazy chunk): GLTFLoader + meshopt from three's own
                          node_modules, the manifest (forge-manifest.json, GENERATED), the game's materials by palette name;
                          forge-registry.js (the flag `?forge=1|0`, FORGE_DEFAULT_ON, and what's loaded) is all the main
                          bundle carries. The pixels only: every collider stays the sim's
  parked/               the lineup, one procedural model per LINEUP_SPEC entry at its researched
                          size (docs/VEHICLES.md): kit.js (curves, swept and faceted bodies, lamp
                          strips and panels raycast onto a body, instanced wheels, per-material
                          merging), smooth.js (sedan / crossover / cab builder), one file per vehicle
  plumes.js             per-nozzle shock-diamond cones + condensation mist pool
  surfaces.js           a set's water and mud, drawn (0340): the tanks, the water, the mud (static, so native-stage.mjs bakes
                          them for the iPhone) and createSurfaceFx (the splash-down, the wake, mud off the tyres, from the car as
                          drawn); the Free Drive WATER/MATTER renderers swap in here
  crash.js              everything a crash shows, keyed to run.impacts (live and replay): sparks,
                          chips, dust, dents, torn-off parts, lamps/hazards, shake, slow-mo, cut
  debris.js             torn-off parts as small rigid boxes on the concrete (cosmetic)
  deck-look.js          the deck look (0187, pure): how much the car is on the Wall's deck (deckOn) or its run-up (runUp,
                          0193) (0–1, from its position, live and in the replay); on the deck scene.js setDeck eases the
                          bloom's threshold up; on both wall.js dims the red strips to a red their core keeps and the foot's
                          red light, glow and air (film.js) to 30 %, so the run-up, climb and hang read as a white car on a
                          grey deck with one red edge
  sliver.js             minimum on-screen width for thin lights/paint/struts (anti-flicker),
                          DECAL polygon-offset layering for anything painted on the ground
  director.js           chase / broadcast air cam / replay rigs / title turntable; live on the Wall and the
                          Show it turns just enough to keep the car below the top HUD (on a very short touch screen also a set number of px down, 0107) and, upright, right of the rail;
                          the Show's release cuts to a locked-off hold, then to the locked-off carry before the row, which on a screen wider than
                          tall cuts closer (at most twice) as the car comes down, the row's front still in frame (0118)
src/input.js          keyboard + gamepad + touch → sim input (context: ground vs air; tier); stick dead zone;
                        every run starts with nothing held, a held control counts again on a fresh press (freshRun, 0099);
                        on Assist, ↑/↓ held across the take-off or the touchdown wait for a fresh press (0275)
src/fold.js           a screen that folds (pure, 0105): the segments and the posture Chromium reports → rows | cols and the
                        hinge's edges (main.js syncFold: :root[data-fold], --fold-a/b; the scene above a horizontal fold)
src/lift-off.js       the Lineup's lift-off on Assist keys, a pad and the touch buttons (pure, 0362): a LIFT pressed on the
                        run-up burns to a projected apex of 7.25 m and stops, held or not; run by input.js sample(), so the log
                        records the burn (no sim change); one thumb has its own (onethumb.js)
src/hands.js          the driver's hands (pure): keys and sticks → wheel and pedals per tick (slower at speed),
                        stick shaping, reverse at a standstill; shared with the drive bench and tests
src/driving.js        driving levels (pure, 0066): Easy / Standard / Advanced on the ground in every mode. Writes only
                        the ordinary input channels (unscored grounds also: assist, and the car's tcOff / tcSport /
                        absOff / handbrake flags, never set on a scored run). Easy: road-speed governor, lane keep,
                        slide catch; Standard: the hands, bit for bit; Advanced: direct, analog pedals. AI drive
                        (0109, `ai`, on unless turned off; only where ctx.road is given: Free Drive's roads and the
                        endless road, never a scored run or the Sandbox): over any level, pure pursuit along the lane
                        (dmath; the whole road through a hairpin), the safe speed for the bend ahead, slide catch, a
                        stock car with ESC; the player's GO is the pace, steer past what the bend asks moves the target
                        across the road (lane, pull-over), a hard one held ≥ 0.8 s takes the wheel inside the edges
src/rookie.js         Rookie mode (pure, 0074): crashed runs in a row; from the third the results offer Easy driving +
                        Assist flight in one tap (src/main.js draws it on the sheet and, 0076, the theatre's phone bar; reset by a clean run or a level/tier change)
src/adapt.js          Adapt to me (pure, 0079): the session's performance model over rookie.js; between runs only, 3 crashes in a
                        row on Pro/Advanced step the tier down (Undo), every 3 good runs offer a harder step; a run's tier is
                        latched at its start (S.flyTier)
src/pointer.js        the coach in the device's words (pure, 0079): controls per device/scheme, the "how to fly" card's rows
                        (and the pause sheet's, 0092: touch and pad never see the keyboard's key lists),
                        the post-run pointer (no third repeat, "Better: …"), the live cue-line pointers
src/render/interp.js  the car drawn between 240 Hz ticks (no sim change)
src/onethumb.js       one-thumb Assist: hold to climb (crawl governor, stops on the ledge), tap to let go,
                        hold to land (LAND + the carry over the row), slide to aim the touchdown (0121: pitch/roll,
                        roof up, never back over the row or in against a flank); plain sim inputs, pure, no DOM
src/thumb-aim.js      the one-thumb pad's sight in the air (the mark from the predicted touchdown) + the slide's pointers
src/main.js syncFirstTitle  a first visit's title (0247, 0264): until this device lands a Jump, the reference, Practice, the board and
                        the settings wait under "More ways to play", and :root[data-first-title] quiets the beta and Judges chips and
                        folds the Daily card to its header (no "Play today's"); a challenge's card stays whole
src/medals.js         bronze/silver/gold per event and tier, best per device (localStorage coldgas_medals), the
                        results row under the score; getMedals(course, tier) for other screens (0121)
src/beat.js           the landing's beat (0199): a landed run's verdict, score counting up and the judges' cards going
                        up, over the live scene before the sheet (≈2.4 s on the live clock, a tap skips; the card's numbers
                        only). The sheet after it: a player's first three runs get the calm sheet (src/ui.js `calm`, More)
src/touch-settings.js touch scheme (one-thumb | classic), hand, tilt steering (DeviceOrientation, iOS
                        permission, calibrate, 5 % steps), haptics (navigator.vibrate)
src/valves.js         Advanced: keyboard layout like the car, chords, key ramp, gamepad, the touch
                        nozzle pad
src/hud-landing.js    the landing predictor (sink band, descent tape, ADI, roll-out cue) + touchdown ring
src/practice.js       drills from moments of the reference flight, retry, drill scorecards
  road.js               Free Drive's world: 3-level streamed terrain, road chunks (ribbon,
                          verges, walls, rails, bridges, delineators), trees, sea, skyline ring
  roadlook.js           Free Drive's sky, time of day, haze and shader-patched materials
src/input.js          keyboard + gamepad + touch → sim input (context: ground vs air)
src/audio.js          procedural WebAudio: motor, tyres, wind, nozzle hiss, chimes, crash crunch/grind
src/ui.js             the HUD as one instrument system (mission clock, phase timeline, primary, telemetry
                        strip, attitude, vehicle: thrusters + damage; values glide, DOM on change), results, board
src/units.js          what the player reads: US customary first with metric beside it (or the other way,
                        one tap on any unit readout or U); factors for live readouts, `localize` for SI prose
src/instruments.js    every HUD instrument answers a tap: peak G, burn time, splits, attitude, thrusters
src/damage-view.js    the damage map opened up (lazy): zones, hits, what damage does in this sim
src/drive/minimap.js  Free Drive's canvas minimap (north/heading-up, trail, ghost, profile) and the full map
src/share-card.js     Share (0081): the run as a 1080×1350 card drawn on the device (replay frame, score, verdict,
                        three numbers) → navigator.share({ files }) → text + link → copy + toast; the link is the run's
                        challenge link (#vs=) when it has one
src/share-clip.js     the share's clip (0504): where MediaRecorder, captureStream and a share sheet that takes a video exist (not under
                        Save-Data, reduced motion or a shedding governor), the replay behind the results is recorded over the run's last
                        ≈ 5 s of screen time (clipWindow) into a ≤ 720 px, 2.5 Mbit/s MP4/WebM; Share sends it in the card's place, and the
                        still card on any doubt (< 1 s, < 20 kB, an error, no stop in 8 s, a file a <video> can't open in 6 s, a refused
                        file). Cancelled by any mode but the results
src/challenge.js      challenge links (pure): a run's input log + course + SIM_VERSION + score + tier + initials as bytes
                        (varint tick deltas, changed channels as zigzag deltas) → deflate-raw (CompressionStream, else
                        plain) → base64url; every decoded field bounded (VS_MAX_CHARS, 256 kB inflated, course/tier enums,
                        ticks < MAX_TICKS and increasing, values ±100, no trailing bytes); createReplay/replayAsync re-fly a
                        log a slice at a time (= simulate); coarsen() for a log too long for ~2,000 chars
src/daily.js          the daily jump (pure): ten objectives on the existing events, one per UTC day (a seeded walk that
                        never repeats a day running), judged from scoreRun's card; the streak of consecutive UTC days
                        (localStorage coldgas_daily); 0477: until a device has met one, its Daily is the starter (land the
                        day's course; deviceObjective, coldgas_daily_starter keeps the day it was met)
src/comeback.js       the title's card ([data-title-extra]: a challenge, else the daily and the streak; fits itself under
                        the top bar), the challenger's replay as the ghost (main.js syncGhost), the results' lines
                        ([data-daily-result]: "You beat ABC by 2.1" + Send it back, "Daily ✓ complete · streak 4"), and the
                        link a Share carries (lossless, else a coarser log re-flown and checked, else the plain address)
src/panel.js          board client (post with telemetry, tolerant rows, per-course board) + local judge lines (offline fallback)
src/check-words.js    the judges' words checked against the card (0282, pure): a model's remark that states a number the run didn't
                        make (not on the card, not its unit conversion, not in the brief) shows the judge's local line instead
src/post.js           Post · ABC beside Retry (the initials remembered, or three letters right there), the rank inline,
                        and "Leave without posting?" asked once on Home with an unposted board jump (no browser dialogs)
src/pace.js           the title draws at ~30 fps (pure pacer, 0049); the shadow map redraws on the title only when the hero moves
src/net.js            every network call: fetchWithDeadline (deadline + cancel), withDeadline, postRetry; lazyOnce + reimport
                        (a failed lazy chunk is asked for again, 0057), judgesOverran (the judge breaker counts their own overrun)
src/wake.js           the screen wake lock (0060): held through a run, the judging and the replay, asked again on return;
                        main.js syncLife() also suspends the audio when paused, hidden or idle on the title
src/insights.js       Box Office analytics events (§3.3's second exception): track(name, props), queue-safe, never throws
src/ads.js            Marquee ads between runs only (§3.3's exception): loader on production, title banner,
                        postrun interstitial, opt-in reroll rewarded; a no-op without window.marquee. The loader goes in
                        only on the title or the results; the title's slot is placed after 4 s on the title (0117) as Marquee's same-origin frame (/ads/v1/frame.html), removed the moment the title goes, filled or not, which stops everything AdSense started for it (0122)
src/obs/              OBSERVABILITY + SELF-HEAL (client): index.js (capture: errors, rejections, traps,
                        lost context, shaders, fetches, lazy imports, audio; frames; beacons) ·
                        signature.js (stable ids, shared with the Worker) · frames.js (ring +
                        histogram, zero per-frame allocation; slow = past the display's own cadence,
                        so a 30 fps cap isn't a hitch) · ledger.js (per-device health ledger,
                        boot tier and resolution from past runs: a slow session costs a resolution step,
                        a tier only at the floor (0097); resolution governor; scene.js applies a step at the
                        next render, never between a draw and its presentation) · breaker.js (judge, audio,
                        world, rocket) · heal.js (guarded frame loop, context restore + look rebake,
                        trap → title, reload-once) · reload.js (when a reload is allowed: online, origin
                        answers, a new build for a missing chunk) · panel.js (For nerds → Health).
                        index.html's boot watchdog offers a reload if the title isn't wired in 15 s
src/worker/obs.js     POST /obs + GET /obs/digest (regression detection); scripts/heal.mjs files tickets
src/ai/               config.js (provider/key on this device) · stream.js (SSE client) ·
                        settings.js (the judges' brain picker) · theatre.js (lazy: aurora-field show)
src/worker/index.js   Worker (frozen): telemetry scoring + boardCheck, streaming judge, BYOK models, D1 board
src/worker/ai/        prompt.js (brief + tolerant line parser) · providers.js (edge, anthropic,
                        openai, xai, gemini; model picking; prices)
tests/unit/           Vitest: sim, course, mixer, determinism, judging, engine (parked bodies, tyres, springs)
tests/e2e/            Playwright: boot + reference jump + judging, deep link, phone
scripts/fly.mjs       Headless reference flight with telemetry (tuning tool)
scripts/engine-*.mjs  the engine: determinism spike across browsers and the Worker (engine-worker/),
                        logs for the determinism checks, ticks/s benchmark; vendor-rapier.mjs
                        rebuilds src/vendor/rapier3d.js after a Rapier bump
tools/forge/          THE FORGE (0211, the operator's Mac: Blender): forgekit.py (the only modelling API), finish.py (UVs,
                        weighted normals, baked occlusion, LODs, validation, glTF), turntable.py, archetypes/ (one per slot,
                        seeded), lib/ (slots from the sim's boxes, the gate, meshopt packing, the brief's prompt), brief.mjs
                        (Claude writes a kit script from a trope or an era; screened, sandboxed, gated), shots.mjs
public/forge/         the forged .glb files (`npm run forge -- <slot> --promote`); docs/forge/ their turntables
scripts/shots.mjs     Screenshots of key moments against a running preview
scripts/human-show.mjs     human-like players on the Show (reaction time, keys, cues): the
                           learnability gate. --cues old|new, assist|pro
scripts/human-advanced.mjs Advanced by a person: taps on the valve keys
scripts/play-human.mjs     a cue-following player on the real page (keyboard, touch or thumb; --skill=careless|careful|sloppy)
scripts/human-phone.mjs    the human-show population on a phone (thumbs, reach, a resting thumb):
                           --scheme=classic|thumb --skill=none|careful|sloppy|mixed --build=before|after --geom=<thumb-reach geom.json>
scripts/thumb-reach.mjs    touch control geometry per phone viewport + reach heatmap screenshots
scripts/hud-audit.mjs      flies the Show at every viewport: overlaps, text < 11 px, WCAG contrast on screenshots;
                           the judges' theatre and the pause sheet too (44 px targets; Resume and Home on the glass,
                           0092); a touch frame's HUD cover under audit-plan.mjs coverCeiling (0112); a gate (exit 1), --shard=N/M
scripts/hud-cover.mjs      how much of the scene the HUD covers, per size and touch scheme (the Show's run-up and air, Free
                           Drive): cover / solid / shade %, the car's and the road ahead's box under chrome; `p` = installed (0112)
scripts/title-audit.mjs    the title at every viewport: no overlaps, CTA in view; a gate (exit 1)
scripts/serve-and-audit.mjs  `npm run audit`: vite preview on a private port + both audits, their exit code
scripts/audit-plan.mjs     the audit's viewports and its shard plan, balanced by estimated CI seconds (0087)
scripts/brand.mjs          the install assets from brand/icon.svg (the mark: icons, maskable, Apple, favicons;
                           --check the safe zone) and, with --shots <url>, og.png + the manifest's screenshots
scripts/shots-learn.mjs    screenshots of the HUD, drills, coach and nozzle pad
scripts/shots-lineup.mjs   studio shots of each parked vehicle + the row, and the row's draw budget
scripts/shots-look.mjs     the same moments (title, release, landing, results, a road) on desktop, phone and iPad,
                           before vs after side by side (0097: one look everywhere)
scripts/look-audit.mjs     the Wall's countdown, run-up, climb, hang and replay opening (--courses=show,wall) at phone and desktop
                           sizes (0187, 0193, report-only): the frame's saturated-red share and the car box's P10 luma per
                           moment (scripts/look-measure.mjs, unit-tested)
scripts/flicker.mjs   Temporal flicker probe: per-region frame-to-frame jitter (+ --heat maps)
scripts/flicker-budget.mjs  gates a flicker.mjs --json run against docs/flicker-budget.json (per label)
scripts/roads/        build-time only: OSM + terrain → public/roads/*.bin.gz (docs/ROADS.md)
public/               manifest.webmanifest, icons/, apple-touch-icon.png, favicon*, og.png, screenshots/ (0081;
                        rendered by scripts/brand.mjs, never hand-edited). No service worker, on purpose
public/roads/         the baked Free Drive roads (fetched only when a road is picked)
```

Frame flow: `frame()` → `liveStep(dt)` runs whole 1/240 s sim ticks, then syncs the car, HUD,
plumes and audio once → `director.update` → `stage.render`. The renderer only reads sim
state. It never writes it.

### URL parameters (deep links — the site launcher uses these)

| Param | Effect |
|---|---|
| `?play=jump` | Skip the title, straight into a countdown |
| `?play=reveal` | Watch the reference jump, then its scorecard |
| `?board=today` / `?board=all` | Open the leaderboard |
| `?gfx=low\|mid\|high` | Force a graphics tier |
| `?drive=stelvio\|transfagarasan\|bigsur\|atlantic[&tod=dusk]` | Free Drive on that road |
| `?drive=sandbox[#b=<build>]` | The Sandbox (build, power-ups, side quests); `#b=` carries a shared build (also on a road link) |
| `?drive=endless[&seed=<text>][&tod=dusk][&idb=0]` | Free Drive's endless road from that seed (same seed, same world) |
| `?play=jump&course=<course>#vs=<run>` | A challenge (src/challenge.js): the title holds on the challenge card instead of skipping to the countdown; Take the challenge races the sender's run as the ghost. A payload that can't be read or is from another `SIM_VERSION` shows "from an older version" and falls back to `?play=jump`. `#vs=` with no `?play=` (and no `?board=`) shows the card too; `?drive=` still wins over it |

One deep link wins when several are given: `?drive=` over `?play=` over `?board=` (the others are
ignored; `?gfx=` and `?course=` combine with any of them).
Renaming or removing a deep link breaks the mutaafaziz.com launcher and Digital Craft /labs.
Keep the old ones working.

## 5 · Commands

```
npm run up         install, browsers, dev server (one command, idempotent)
npm run dev        Vite dev server at http://localhost:5173/coldgas/
npm test           unit tests (fast, pure)
npm run e2e        Playwright against a production build
npm run check      backlog + lint + unit + e2e (what CI runs)
npm run check:fast backlog + lint + unit + build (cloud sandboxes)
npm run build:crazygames | build:gamedistribution   a portal build (0228): relative paths, the portal's SDK in place of
                   Marquee and Box Office, no server (local lines, a board on this device), no outbound links; gated and zipped
                   into dist-portals/ (gitignored). The production build is untouched. store/portals/SUBMIT.md is the owner's
                   checklist; node scripts/portal-playtest.mjs <portal> [--blocked|--phone] plays it in a sandboxed iframe on
                   another origin; node scripts/portal-art.mjs renders the covers and videos from the game
npm run audit [-- --shard=N/M] [--port=4655]   the HUD + title audits as a gate on dist/ (build first): serves it, runs
                   one HUD shard (+ the title audit with the shard the plan gives it), exits 1 on any overlap, offscreen box,
                   text < 11 px, label < 4.5:1, theatre target < 44 px or missed frame (0082); shards are balanced by
                   estimated cost (scripts/audit-plan.mjs, 0087); CI runs --shard=1/6 … 6/6 in parallel. Its frames are
                   deterministic: condition waits (CI=1 doubles them), the results stepped in the page, not the wall clock
node scripts/fly.mjs '{"apex":7,"rolls":1}'   headless reference flight telemetry
node scripts/naive-wrecks.mjs [--json]   the Wreck score's naive gate (0237): nothing / hold GO / hold everything / GO then roll / mash on
                   every course and tier vs the designed wrecks; exit 1 if a naive one reaches min(60, 0.85 × the best designed).
                   A report, not in CI: it fails today (bar 60, naive 84.8, best designed 87.9: the combo multiplier; 0237's Found while building)
npm run forge -- <slot>|--all [--seed N] [--promote]   the forge (0211, needs Blender): build a slot's asset headless, gate it
                   (budget, the sim's box, closed solids, no lettering/emblems), turntable in tools/forge/out/<slot>-<seed>/;
                   --promote puts it in public/forge/ + the manifest. Slots: sedan suv semi pickup cab cone barrier, and the
                   iPhone's Free Drive world (0226): spruce broadleaf shrub rock fence signpost guardrail, which --native writes
                   into ios/ColdGas/Resources/Props (tools/forge/lib/native.mjs; tests/unit/forge-native.test.js checks them)
npm run forge:brief -- "<trope or era>" [--slot cab] [--promote]   Claude writes the build script (ANTHROPIC_API_KEY;
                   tropes and eras only, never a brand, a model or a film vehicle); --script <file.py> runs one without a call
node scripts/native-stage.mjs show lineup [--forge=0|1]   the native stages, the forged row in them as the web's default
npm run vectors [-- --check]   the native port's golden traces (0146, docs/NATIVE.md §3): ios/Packages/ColdGasCore/Tests/
                   Vectors/, generated, never hand-edited. A sim or scorer change regenerates them in the same PR
                   (tests/unit/vectors.test.js fails on stale vectors)
node scripts/board-probe.mjs [url]             flies the reference Show in Node and POSTs it to <url>api/scores with dry:true
                   (default https://mutaafaziz.com/coldgas/): exit 1 unless 200 with a card matching the local one. Nothing
                   is stored (it sends no initials, so a Worker from before `dry` answers 400 instead of storing it).
                   Never post a non-dry entry to production from a script
node scripts/prod-hosts.mjs [url] [--phone|--desktop] [--title=60] [--json=log.jsonl] | --log=log.jsonl   every request a
                   production page makes (0262): a first visit at 1440×900 and 390×844 touch, 60 s on the title (past the ad
                   slot's dwell), then a reference Jump to its sheet; one line per request (t, host, frame, mode). Exit 1 on a
                   host outside §3.3 (own origin; Google's ad hosts only from Marquee's /ads/ frame or loader) or any third
                   party in countdown/live (the /ads/ frame's unload at the Jump excepted); exit 2 if it missed the run or the title never placed the slot frame. Google's ad
                   requests are recorded then aborted (no real ad served to a probe; --let-ads loads them, sparingly). Not a CI
                   gate (CI never loads the ad loader): the Critic and the Keeper run it against production
node scripts/perf.mjs <url> [label] [runs]      first-load probe: FCP/LCP, title wired, first 3D frame, long tasks, bytes
node scripts/roads/build.mjs [road]             rebuild Free Drive roads from OSM + terrain (network; cached)
node scripts/perf-drive.mjs <url> [phone|desktop] [roads] [secs]   Free Drive frame times (phone = 4× CPU throttle)
node scripts/shots-drive.mjs <outdir> <url> [phone|land] [roads] [tods]   Free Drive screenshots
node scripts/perf-endless.mjs <url> [phone|desktop] [cruise|drive] [secs] [seed]   endless: fps, main ms/frame, worker ms/tile, memory, fell-behind frames
node scripts/shots-endless.mjs <outdir> <url> [desktop|phone|land] [seed] [tods]   endless: each biome, chase + cinema
node scripts/endless-probe.mjs [seed] [km] [secs]     endless road in Node: generation speed, biomes, bridges, a drive
node scripts/grass-probe.mjs [roads] [off] [angle]    off the road and back on, every road (the verge regression)
node scripts/verge-steps.mjs [roads]                  steps in the ground beside the road
node scripts/ref-hash.mjs                             fingerprints of the stunt references (a physics change is bit-neutral or not)
node scripts/drive-feel.mjs [bench|road|levels|bench-levels] [assist|pro]   driving feel: step steer, lane change, on-centre, 60–0, slides; a keyboard driver on the four roads; `levels`: the driving levels (naive keys/touch, skilled pad)
node scripts/drive-feel.mjs diag [standard,easy,ai] [roads]   0109: the four roads + the endless one, road-reading drivers (keys, stick, tilt) and naive input (mash, hold, zigzag, swerve, GO only): exits and rails per km, spins, first loss, pace
node scripts/objects-bench.mjs [--reps=5]             what the world's objects cost a tick: the scored replays (verify path), a crash, the pad's static fire, a Sandbox slalom
npm run heal [-- --dry|--check|--max=N|--digest=<url|file>]   production's /obs/digest → backlog tickets for new/regressed signatures
npm run obs:report [-- --json|--digest=<url|file>]   production health on one screen, web vs iPhone; exit 2 page, 1 look, 0 quiet (0293)
npm run obs:bench                                     obs's per-frame cost and allocation (Node, a million frames)
cd ios && scripts/soak.sh [app]                       0301: ten minutes (MINUTES=) of runs, replays, roams, Free Drive and looks on
                   the "ColdGas iPhone" simulator (lock held, -mute); scripts/soak-check.mjs fails on growing memory or any fault.
                   The smoke and the hardening UI tests: ColdGasUITests/SmokeUITests, HardeningUITests (`-uitest`'s health probe)
npm run alloc:bench                                   what the per-tick input path allocates (sample, hands, the input log): 0 B/tick with keys and touch
node scripts/flicker.mjs <url> [--gl=swiftshader] [--phone] [--only=a,b] --json=run.json   flicker probe (title, approach, wide, replay, jets, live jets, retry countdown, lineup, Free Drive, endless, z-fight)
node scripts/flicker-budget.mjs run.json [--write]    fail if any region's pops rise > 25 % (or 0.5 ‰) over docs/flicker-budget.json
```

Local Worker: `npx wrangler dev` (serves dist + the API with a local D1, and uses
`.dev.vars` for `ANTHROPIC_API_KEY`).

## 6 · The agents

Four Claude Code cloud routines run this repo. Their prompts are thin pointers to
`agents/prompts/{common,scout,critic,builder,keeper}.md`:

- **Scout** plays the build (the reference jump plus a manual attempt), compares it with the
  pillars and grooms `docs/backlog/`.
- **Critic** plays production like the most demanding engineer alive, measures it against
  `docs/REVEAL_RESEARCH.md`, writes `docs/critique/`, files `by: critic` tickets, and re-checks
  shipped ones live (reopening any that miss the bar). Critique → fix → critique.
- **Builder** ships the top `ready` ticket test-first, one PR at a time (`by: critic` first).
- **Keeper** handles upkeep: dependencies, flaky tests, perf drift, LESSONS.

**Self-healing from past runs.** Every page captures its errors (signature = message + top
frame + build) and frame times (src/obs/) and heals what it can in place: the tier comes from
this device's past sessions, the resolution steps down on a hitching run and back up with
headroom, flaky subsystems sit behind circuit breakers, a lost GPU context is restored, a
physics trap ends the run cleanly. What it can't heal reaches `GET /coldgas/api/obs/digest`
as a new or regressed signature, and `npm run heal` turns that into a `ready` ticket
(`obs: <key>@<build>` in its frontmatter, `by: operator`). The **Keeper** runs `npm run heal`
every run (keeper.md step 2) and PRs the tickets; the **Builder** runs `npm run heal -- --check`
before picking (builder.md step 2) and heals first if the digest has something unticketed.
Production's own health: For nerds (`) → Health.

**Steering by players.** The agents read the players' funnel (`/obs/digest` → `players`) before
choosing work, and play one run as a first-time visitor on a phone (`coldgas_howto = 'new'`: an
automated browser otherwise counts as a returning player). Lens `engagement` covers reasons to retry,
return and share, never dark patterns.

The operator steers through `agents/control.json` (paused, focus, parallel_focus, caps, frozen_paths).

**The native track (parallel focus, 2026-11-04).** A native Swift + Metal iPhone app (iPhone Duo and Pro Max,
120 Hz, Core Haptics) is planned in `docs/NATIVE.md` and will live in `ios/`. It ports `src/sim` line for line and
is held to the same bits by vectors that `npm run vectors` writes from the JS sim (0146). It never changes the web
game, the Worker or a score. Cloud agents take only the native tickets that don't need Xcode; the rest say
"Runs on: the operator's Mac" and are listed in `parallel_focus.operator_only`.

**Every iPhone release adds notes, and the app's What's new modal reads them.** `ios/release-notes/<MARKETING_VERSION>.md`
is the one source for TestFlight's What to Test, the App Store's What's New and the in-app modal (bundled by project.yml,
parsed by ColdGasClient's `ReleaseNotes`, drawn by `ios/ColdGas/UI/WhatsNewView.swift`). It needs a hero headline and 2–4
`## Highlights` cards (a few words, one short line, an SF Symbol icon in an HTML comment, and `go:` a screen when the
feature has one: the card then opens it), then the full notes; the shape,
the tone (playful nods as tropes only: no real characters, franchises, brands, quotes or people; no politics or tragedy;
family-friendly; every claim true, from the git history since the last release) and the rules are in
`ios/release-notes/README.md`. The modal shows once per version after an update, never on a fresh install and never
under a test or tool flag (`WhatsNewGate`; DEBUG `-whatsNew` forces it). `npm test` (tests/unit/ios-release-notes.test.js)
and `make test` fail when the current version's file lacks the shape. Branch
prefixes `scout/`, `build/`, `fix/` and `keep/` get auto-merge when CI is green.

## 7 · Definition of done

- Acceptance criteria met, and tests added or updated (unit for sim/scoring, e2e for flows).
- `npm run check` is green locally or in CI.
- Works at 390×844 touch and 1280×720 keyboard.
- No new runtime hosts (Marquee's same-origin `/ads/` and Box Office's `/boxoffice/` are the ones allowed, §3.3), no brand names, no per-frame allocations.
- Rendering, camera or effects changed → `flicker-budget` passes for both screens of your label
  (`--gl=swiftshader` in a sandbox, about an hour a screen; `--only=` the scenarios you touched when short).
- Sim or scoring outcome changed → `SIM_VERSION` bumped and noted in the CHANGELOG.
- **Launcher registration** (standing policy): a new or changed deep link, or a rename, also
  updates the mutaafaziz.com ⌘K launcher (mutaaf/mutaafaziz-site) and the Digital Craft
  `/labs` page (mutaaf/digital-craft-architect). Open those PRs alongside, and merge them only
  once this change is live.
- CHANGELOG entry, ticket marked `shipped` with the PR number.
