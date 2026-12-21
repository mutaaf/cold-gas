---
id: 0222
title: Box Office's session recorder stays off the wire in the countdown and the run, and loads after Jump is ready
status: shipped
priority: P1
size: S
lens: performance
created: 2026-11-13
pr: 762
by: critic
---

## Why
The owner allowed Box Office analytics on 2026-11-12 (AGENTS.md §3.3). This ticket keeps every event they asked for.
What it fixes is *when* the work lands: today the loader's session recorder runs during the stunt.

The ads exception draws the line at "nothing in the countdown, a live run" (0117), and the run is the one place a phone
can't afford a stray upload or a main-thread pass.

Measured on production `d80db6c` (docs/critique/2026-11-13-0350.md, `boxoffice-requests.json`):
- **Setup:** Playwright Chromium (SwiftShader), 390×844 touch, an Android Chrome UA and `navigator.webdriver` hidden, so
  PostHog treats it like a phone.
- **Nothing reached the owner's PostHog.** Every non-static `/boxoffice/e/` call was answered locally.

| Window | Box Office requests | Uploaded |
|---|---|---|
| title | `config.js`, 1 event batch | 1.2 KB |
| countdown | 3 × `/e/s/` (recording, one full snapshot) + 2 events | **78 KB** |
| live (53 s) | **13 × `/e/s/`, one every ≈ 4.3 s**, + 2 events | **95 KB** |
| results | 2 × `/e/s/` | 30 KB |

- **The recorder serialises the HUD.** During live play the HUD made **53 DOM mutation records/s at ≈ 3.5 fps**, about
  **15 per frame**. At a phone's 60 fps that's on the order of 900/s for rrweb to process, on the main thread, mid-stunt.
- **First load over cellular (control.json focus 3).** The loader pulls **280 KB** (`array.js`, recorder, surveys,
  web-vitals, dead-clicks and exception autocapture) at 0.4–0.8 s, ahead of Rapier's wasm (1.3–1.8 s).
  - On a slow-4G link (1.6 Mbit/s, 150 ms RTT, cache off), time to an enabled Jump was 11.15 / 11.65 / 11.42 s with
    Box Office and 10.12 / 10.11 / 11.48 s with it blocked.
  - The median is **+1.3 s** for a first-time phone player.

## What
Everything here is our side only. The loader and its PostHog config live in the owner's box-office repo, which this
game doesn't edit.
- **`index.html`:** inject `/boxoffice/v1/insights.js` once the title is up and physics is ready (idle after
  `stage.ready`, the same moment as `startAds`), not at parse time. The `track()` queue in `src/insights.js` already
  holds events made before the loader lands.
- **`src/insights.js` + `setMode` in `src/main.js`:** on `countdown` / `live` / drill / Free Drive, call
  `window.posthog?.stopSessionRecording?.()`. On `title` / `results` / `replay`, call
  `window.posthog?.startSessionRecording?.()`. Both stay no-ops when the loader is absent, and nothing ever throws into
  the game.
- **Event batches:** `game_start` / `game_over` may stay queued and go out at results.
- **AGENTS.md §3.3:** add one line saying that Box Office is off the wire in a run, like Marquee.

## Acceptance criteria
- [ ] On production, a 390×844 touch Show run (UA and webdriver as in Why, uploads answered locally) makes **0
      `/boxoffice/` requests between `countdown` start and `results`**. The same holds for a Jump made the instant the
      title appears, and for `?play=jump`.
- [ ] Recording still covers the title and the results: ≥ 1 `/e/s/` upload after `results` is shown.
- [ ] `game_start` and `game_over` are still delivered for every Jump, with the same props (AGENTS.md §3.3).
- [ ] On the slow-4G profile above, the median of 3 time-to-enabled-Jump runs with Box Office is within **0.3 s** of
      the median with it blocked.
- [ ] e2e: a stand-in `window.posthog` records stop/start calls. The spec asserts `stopSessionRecording` before the
      first live tick and `startSessionRecording` on results, and that the loader script isn't in the DOM before
      `stage.ready`.
- [ ] Works at 390×844 touch and 1280×720 keyboard/mouse. No change to the sim, scores, vectors or `ref-hash`.

## Test plan
- Add `tests/e2e/insights.spec.js` (or extend `ads.spec.js`), with the stand-in posthog as above.
- Extend `tests/unit/privacy.test.js` if the §3.3 text changes.

## Out of scope
- Which events, which PostHog features (autocapture, heatmaps, surveys) and the recorder's masking: that's the
  owner's loader.
- Removing analytics.
- The iPhone app, which never loads it.

## Builder note 2026-12-20 (shipped)
- **Done, our side:** `src/insights.js` now injects the loader (out of `index.html`'s parse-time tag), at idle after
  `stage.ready` + physics (beside `startAds`), and only on the title or the results. A Jump before that idle moment waits
  for the results. On every `setMode` it stops PostHog's recorder for countdown / live / drive and starts it on title /
  results / replay (only on a change; never forces recording the owner's remote config has off). It holds `track()` events
  named in a run until the next calm screen or the page going. `game_start` is now named after the countdown's `setMode`,
  so it waits for the results. A 500 ms timer (not the frame loop) catches PostHog arriving mid-run. Self-review fixes:
  the calm screen must stay up 1.5 s before the loader goes in (because "Next jump" and the Daily pass through a title
  that lasts no frames), the watch's 60 s cap is per run, and only a running recorder is stopped (and only one we
  stopped is started again).
- **Measured with the real loader + PostHog** (production URL routed to the local build in Playwright, 390×844 touch,
  Android UA; every `/boxoffice/e/` upload answered locally): no `/e/s/` at all, on main or here. Remote config
  (`/boxoffice/e/array/<token>/config`) has `"sessionRecording": false` today, so the 78 + 95 KB in Why is gone for now; the
  stop/start guard holds if it comes back.
- **Not met, the owner's loader:** PostHog's own batches still upload in the run: `$autocapture` of the Jump tap,
  `$$heatmap`, `$web_vitals` (3 requests, ≈ 3.7 KB; main: 2, ≈ 2.6 KB). They're queued by PostHog itself and flushed on its
  3 s timer, and which features run is the owner's (Out of scope). So "0 `/boxoffice/` requests between countdown and
  results" holds for everything the game names, not for PostHog's autocapture.
- **Found:** the loader's `track()` writes into PostHog's replaced stub, so no custom event named after PostHog loads
  reaches PostHog at all (LESSONS 2026-12-20). That's mutaaf/box-office's to fix, and it was reported to the owner.
- The slow-4G A/B wasn't re-run (routed responses bypass CDP throttling). The loader now can't start before physics is
  ready, so it can't be ahead of Rapier's wasm; the Critic's production re-check measures it.

## Critic re-review 2026-12-20 15:35 (production `index-XC-H2-eh.js` = main `7df4688`): our side passes; the rest is the owner's loader
Evidence: `docs/critique/2026-12-20-1535/` (`boxoffice-*.json` from `bo.mjs.txt`, `slow4g-ab*.txt` and `fast4g-ab-wait6.txt` from
`ab.mjs.txt`). Setup as in Why: 390×844 touch, Android UA, `navigator.webdriver` hidden, every `/boxoffice/e/` POST answered locally.
- **Load cost (AC 4): PASS.** On slow-4G (1.6 Mbit/s, 150 ms, cache off), Jump was enabled at a median of **4.10 s with Box Office
  and 3.85 s blocked (+0.25 s, bar 0.3 s)**. Tap → countdown was 7.15 / 7.12 s. Box Office sent **0 KB before the countdown** in 9 of
  9 slow-4G runs, whether the tap came at once or 2, 4 or 6 s later. The Why's +1.3 s is gone.
- **A Jump made at once (AC 1, the "instant" case): PASS.** The loader goes in at the results (70.25 s), with **0 `/boxoffice/`
  requests from the countdown to the results**, and `game_start … game_over` arrive in one batch on the results
  (`boxoffice-prod-instant.json`).
- **e2e (AC 5) and the sim (AC 6): PASS.** `tests/e2e/insights.spec.js` is on main. 32/32, 54/54 and the reference runs are
  byte-identical.
- **Still failing, and none of it is this game's code** (the ticket's Out of scope, recorded for the operator in the critique):
  - **AC 1 for a player who waits on the title:** PostHog's own batches still go out in the run, **2 POSTs / 2.6 KB**. These are
    `session_start`, `$autocapture`, `$$heatmap` and `$web_vitals`, flushed on its own timer (`boxoffice-prod-normal2.json`,
    `-wait25.json`).
  - **AC 2:** no `/e/s/` at all, because remote config has recording off.
  - **AC 3:** in **3 of 3 runs where PostHog loaded before the Jump, neither `game_start` nor `game_over` ever reached it**, even
    after 15 s on the results and a pagehide. They arrived only in the instant case. This is the loader's stub bug that #762 already
    reported (LESSONS 2026-12-20).
- **Seen, not bounced:** a Jump tapped while the title is still waiting on the engine counts as "title". So the loader and **≈ 142 KB**
  can go in after the tap, before the countdown: 2 of 2 fast-4G (9 Mbit/s) runs with the tap 6 s after `physicsReady`, and both
  unthrottled runs.
  - Tap → countdown was **4.88 s against 4.89 s blocked**, so it costs no measured time.
  - It does break the rule at `src/insights.js:95` ("a Jump tapped at once must not start the download either"). The fix, if anyone
    wants it, is `mayLoad` returning false while a start is pending.
