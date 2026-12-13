import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT) || 4175;

// CI splits the suite in 3 (`--shard=N/3`), and Playwright cuts shards by test count in file order. The heavy
// files come first alphabetically (build, course-switch, drive, endless, hud-collapse), so equal counts ran
// 35+ / 25 / 15 min on #155 and shard 1 hit its 35-minute job limit twice. Weighted by those runs' per-file
// times, 23:28:49 gave ≈ 24 / 25.5 / 25.5 min. #158 (0064's theatre-gl, ≈ 6 min in shard 3) then ran 26 / 31.8 / 36+
// and shard 3 hit the limit with 104 of 108 green: 67:81:90 moves hud-collapse into shard 1 and obs..phone-flip
// into shard 2, ≈ 32 / 31 / 31 min from that run's per-file times. 0083 added judges-deploy (≈ 3–5 min) to shard 2.
// Runners differ up to 2× (network.spec: 9.5 min on one, ≈ 4 on another), so every shard must fit a slow one:
// 67:66:105 ran shard 3 past 35 min (103 of 106 green). 80:75:83 (82 / 77 / 84 tests) moves hud-fit, hud and
// input into shard 1 and keeps shard 3 near main's: ≈ 31 / 30 / 28 min on the slow runners. #161's new tests then moved
// the cut: install joined shard 1 (82 → 87 tests) and main's e2e 1/3 hit 35 min on a runner 1.33× the median. From the
// per-test medians of four runs (#159, #160, #161 twice), 83:78:77 cuts 87 / 79 / 79 tests ≈ 28.2 / 29.4 / 29.5 min, where
// 80:75:83 was 28.2 / 27.4 / 31.4; no cut of the ≈ 87 min suite survives a 1.33× runner. Main's e2e 1/3 then hit 35 min
// again on 83:78:77 (76 of 87 green, a 1.18× runner): with group boundaries that cut is 31.0 / 28.0 / 25.4 by the per-test
// medians of four runs (#161 and #162 as PRs, main on each). 71:80:87 cuts 74 / 82 / 89 tests ≈ 28.1 / 28.3 / 27.9 min, as
// even as file boundaries allow. #165's new pause tests then moved the cut to 82 / 76 / 91 (31.1 / 27.3 / 31.0 by the
// per-test medians of six runs, #163 to #165) and main's e2e 1/3 hit 35 min on a 1.11× runner (76 of 82 green). 71:90:88
// cuts 74 / 87 / 88 ≈ 28.5 / 30.5 / 30.5, the best any weights give the ≈ 89.5-minute suite (a 1.15× runner still fails;
// a third worker buys nothing on these 4-CPU runners). Main on #169 then ran 30.3 / 17.0 / 31.6 min: shard 2's 88 tests
// are short ones (≈ 34 worker-minutes), shard 3's long. 0108 adds touchdown-frame (3 tests, 26 stepped flights, ≈ 3.4
// worker-minutes) to shard 3, and 71:109:70 cuts 74 / 112 / 67: phone-frame's replay tests, replay-phone and
// restart-lets-go (≈ 9.5 worker-minutes on #169) join shard 2, ≈ 30.3 / 21.7 / 28.6 min by that run's per-test times. Main on
// #171 then cancelled e2e 2/3 at 35 min (95 of 112 green, a 1.22× runner): by per-test times from three runs (#170, #171 as
// PRs, main on #171), each job's runner factored out, 71:109:70 is 32.6 / 33.3 / 25.0 min. 65:100:85 (66 / 101 / 86) then
// ran e2e 2/3 past 35 min twice on #172 at 1.22× those times: hud-fit..phone-flip run slow in four runs of five, so it was the
// files, not the runners. By each test's median over six runs (#170, #171, main, #172 thrice), 69:92:89 cuts 70 / 93 / 90 ≈
// 31.7 / 31.6 / 31.9 min (p75: 33.8 / 34.1 / 34.1); the suite is ≈ 95 median minutes. On d56c58e (0117) that cut ran
// 16.8 / 35+ / 33.5 min on main #573 and 17.5 / 35+ / 18.7 on #187: e2e 2/3 was cancelled at 35 min three times running
// (84 of 99 done, ≈ 37 min whole). 86:75:89 hands its first files (hud-collapse's last flight, hud-fit, hud, input,
// install: 21 tests, ≈ 15 worker-minutes in #573's log) to shard 1, ≈ 24.5 / 29.5 min, and shard 3's list stays main's.
// #181 (the players audit: board, comeback, daily, medals, thumb-aim specs; 277 tests) ran 69:92:89 at 35+ / 24.0 / 34.6
// min, then 71:117:89 ran shard 2 past 35 min (78 of 117 green): on those runners the suite is ≈ 101 minutes, more than
// three 35-minute jobs hold whatever the cut. CI now runs four (ci.yml). By each test's time in #181's two runs, at file
// boundaries, 46:71:86:74 is ≈ 25.0 / 25.8 / 26.1 / 24.3 min: shard 2 starts at fan, 3 at lazy-retry, 4 at restart-lets-go.
// 0266 (#452) added daily-goal-fit (5 tests, shard 1's files): 46 moved one file into each later shard (e2e 3/4 then hit
// 35 min). 50:71:86:74 keeps shards 2-4 exactly main's files (90 / 108 / 93) and shard 1 at 64.
// Main then ran e2e 3/4 past 35 min twice running (2ca517c, f47e74d: 102 and 103 of 108 done, every file ≈ 1.75× the
// PR's run of the same tree), and f47e74d's e2e 4/4 too. By each file's median over three runs (#452's PR run and
// both main runs, first attempts only; two slow runs of three, so these are near slow-runner times) 50:71:86:74 was 22.7 / 31.0 / 37.2 / 24.2 min; 72:68:72:90 cuts 88 / 79 / 83 /
// 105 tests ≈ 29.1 / 29.3 / 29.5 / 27.3 (shard 2 starts at fold, 3 at learn, 4 at release-frame's last thumb flight). The
// suite is ≈ 115 median minutes in four 35-minute jobs: a 2× runner still fails, the fix for that is ci.yml's.
// Main then cancelled e2e 1/4 at 35 min on 4cbabe8 (75 of 88 done) on a runner 1.53× the same shard's 24.5 min on #458's
// PR run of the same tree; that PR run's shards 2 and 4 took 33.7 and 33.5 min on 1.83× and 1.46× runners. Medians mix
// slow and fast runners, so this cut uses each test's fastest time over those eight jobs (a runner-free floor): 72:68:72:90
// was 48.6 / 34.6 / 41.5 / 44.5 worker-minutes (≈ 24.3 / 17.3 / 20.8 / 22.3 min on two workers); 68:103:87:97 cuts
// 68 / 103 / 87 / 97 tests ≈ 42.3 / 43.8 / 43.2 / 39.9 (≈ 21.9 min worst), the best any file-boundary cut gives
// (shard 2 starts at first-landing, 3 at lifecycle-fold, 4 at restart-lets-go). A 35-minute job now holds a ≈ 1.55× runner
// where it held ≈ 1.40×; a 1.8× runner still fails, the fix for that is still ci.yml's (proposal #456).
// Main then cancelled e2e 1/4 at 35 min on 4ecefe3 and ef2aa66 (62 and 65 of 68 done; both docs/pixels-only after #465's
// world train), and ef2aa66's e2e 4/4 too (86 of 97). Shard 1 summed 67.4 worker-minutes on both runners, so its files are
// slow, not its runners (LESSONS 2026-10-30): the fastest-time floor above under-read it by ≈ 60%. By each test's slowest
// time over those two runs' eight jobs (≈ 263 worker-minutes in all), 68:103:87:97 was 72.7 / 58.2 / 59.8 / 72.0;
// 61:112:98:84 cuts 61 / 112 / 98 / 84 tests ≈ 66.5 / 65.8 / 66.4 / 63.9 (≈ 33 min on two workers), the best any
// file-boundary cut gives (shard 2 starts at endless, 3 at lifecycle, 4 at scenery). That is ≈ 2 min of margin, not a
// cure: a slow runner still fails, and the fix is ci.yml's (proposal #456).
// Main on ef47c44 then cancelled e2e 2/4 at 35 min (92 of 112 done) while 1/4 ran 22.3 min, 3/4 24.4 and 4/4 33.1. The
// same files ran ≈ 1.25× slower in that 2/4 than in ef2aa66's 2/4 (first-landing..keys-carry ≈ 60 worker-minutes against
// ≈ 48), and 1/4's files ≈ 1.35× faster than in ef2aa66's 1/4: file costs hold from run to run, runner speed doesn't. A
// slowest-time cut prices every file at its worst runner at once, which no runner set is. This cut prices each region at its
// faster run of those two (≈ 224 worker-minutes in all): 80:93:105:77 cuts 80 / 93 / 105 / 77 tests ≈ 55.1 / 53.5 / 55.3 /
// 59.7 (≈ 28-30 min; shard 2 starts at first-title, 3 at lifecycle, 4 at smoke), where 61:112:98:84 was 50.7 / 59.9 / 48.8 /
// 66.2. A 1.25× runner still lands on 35 min: the cure is ci.yml's headroom (proposal #456), not another cut.
// Main on bd41a1c then cancelled e2e 3/4 at 35 min (104 of 105 done, ≈ 69 worker-minutes) while 1/4 ran 19.4 min (≈ 39),
// 2/4 20.9 (≈ 42) and 4/4 29.9 (≈ 60): the lifecycle..share-moment region (network ≈ 12, frame-probe ≈ 10, lifecycle ≈ 9,
// pause ≈ 6) cost ≈ 14 more than its price. Priced on that one run, all four shards on the same commit, 122:79:86:68 cuts
// 122 / 79 / 86 / 68 tests ≈ 55.7 / 50.0 / 52.5 / 51.7 (≈ 26-28 min; shard 2 starts at hud-fit, 3 at next-jump, 4 at
// start-pending). Still no margin for a slow runner: proposal #456 is the cure.
// Its own PR run (#470) then drew slower runners: e2e 1/4 cancelled at 35 min (116 of 122), 2/4 (76 of 79), while 3/4 ran
// 29.7 and 4/4 26.1 (≈ 258 worker-minutes in all, ≈ 210 on bd41a1c). Moving hud-collapse into 2 and network into 3, and smoke
// into 4, 113:78:87:77 is ≈ 63 / 66 / 67 / 61 on that run and ≈ 49 / 45 / 60 / 60 on bd41a1c's. At ≈ 64 worker-minutes a
// shard on a slow day, no cut fits 35 min with margin: proposal #456 (ci.yml) is the cure.
// Main on 64fb99a then cancelled e2e 2/4 at 35 min (76 of 78 done, ≈ 71 worker-minutes) while 1/4 ran 34.0 min (≈ 68),
// 3/4 23.3 (≈ 46) and 4/4 24.3 (≈ 48): ≈ 233 worker-minutes in all. Priced on that one run's four jobs (lifecycle's 5
// unrun tests at 60 s each), 88:79:91:97 cuts 88 / 79 / 91 / 97 tests ≈ 58.7 / 59.8 / 55.2 / 58.8 (≈ 28-30 min; shard 2
// starts at fold, 3 at learn, 4 at restart-lets-go), the best file-boundary cut of that run. Margin ≈ 15 %, under the
// runner swing: proposal #456 (ci.yml) is still the cure.
// Main on 0910f74 then cancelled e2e 1/4 at 35 min (62 of 88 done) while 2/4 ran 18.0, 3/4 31.7 and 4/4 21.4; 1/4 also
// spent ≈ 6 worker-minutes on build.spec's ring quest failing twice (its second page booted beside a live Sandbox; fixed in
// the spec). Priced on each test's mean over 64fb99a's and 0910f74's main runs (≈ 224 worker-minutes), 88:79:91:97 was
// 68.1 / 47.6 / 58.0 / 50.6; 61:101:89:104 cuts 61 / 101 / 89 / 104 tests ≈ 54.9 / 56.8 / 57.1 / 55.5 (≈ 28 min; shard 2
// starts at endless, 3 at lazy-retry, 4 at replay-phone). By each test's slower run it is ≈ 67 / 66 / 64 / 64: still
// no margin for a slow runner. Proposal #456 (ci.yml) is the cure; six re-cuts in a day have not been.
// That cut's own PR run (#472) then cancelled e2e 2/4 at 35 min (90 of 101 done, none failed) while 1/4 ran 28.9 min,
// 3/4 29.7 and 4/4 23.0; the ring quest passed in 1.6 min. On the mean of all three runs (64fb99a, 0910f74, #472; ≈ 230
// worker-minutes) 61:101:89:104 is 55.5 / 64.1 / 57.8 / 52.2; 63:90:84:118 cuts 63 / 90 / 84 / 118 tests ≈ 59.0 / 55.9 /
// 56.2 / 58.5 (shard 2 starts at fan, 3 at keys-carry, 4 at privacy). By each test's slowest run it is ≈ 69 / 69 / 64 / 72.
// Main on aa60bdd (#475) then cancelled e2e 1/4 (62 of 63 done) and 4/4 (93 of 118) at 35 min with nothing failing, while
// 2/4 ran 34.0 and 3/4 17.2; the same tree's PR run was all green at 19.9 / 24.4 / 30.6 / 24.1 (≈ 189 worker-minutes there,
// ≈ 235+ on main). On each test's mean over those two runs (≈ 217 worker-minutes) 63:90:84:118 is 52.9 / 55.7 / 46.3 / 62.2;
// 63:91:104:97 cuts 63 / 91 / 104 / 97 tests ≈ 52.9 / 56.1 / 56.3 / 51.7 (≈ 28 min; shard 2 starts at fan, 3 at layout, 4 at
// restart-lets-go), the best file-boundary cut. Main's shard 1 alone ran ≈ 68 worker-minutes on that runner with the same
// files: no cut cures a slow runner. Proposal #456 (ci.yml, the operator's) is the cure; seven re-cuts have not been.
// Main on e1f0a76 (#477) then cancelled e2e 3/4 at 35 min (99 of 104 done; one ✘, pause.spec's 1440×900 step-back, passed
// on retry) while 1/4 ran 23.5 min, 2/4 24.0 and 4/4 19.1 (97 tests, ≈ 38 worker-minutes). Shard 3's files summed ≈ 68
// worker-minutes with 6 tests unrun (≈ 74 whole). Moving replay-phone (7 tests, ≈ 6) into shard 4, 63:91:97:104 is ≈ 47 /
// 48 / 67 / 44 on that run and ≈ 53 / 56 / 50 / 58 on the mean of aa60bdd's two. The ninth re-cut: luck, not headroom.
// Proposal #456 (ci.yml, the operator's) is the cure.
// That cut's own PR run (#478) then ran 3/4 in 23.5 min and, on its one re-run, 4/4 in 23.8, but 1/4 hit 35 min twice: 61 of
// 63 done the first time, all 63 green in 34.5 min (≈ 69 worker-minutes) the second, while 2/4 ran 18.9 (≈ 38). Moving
// driving-levels and endless (6 tests, ≈ 9 worker-minutes on that run) into shard 2, 57:97:97:104 is ≈ 60 / 47 / 47 / 48 on
// #478's runs. Still luck, not headroom: proposal #456 (ci.yml) is the cure.
// Main on 664b085 (#478) then cancelled e2e 2/4 at 35 min (89 of 97 done, none failed; judges-deploy's last three and
// keys-carry unrun) while 1/4 ran 29.0 min, 3/4 19.3 (97 tests, ≈ 38 worker-minutes) and 4/4 23.0. Moving instruments,
// judges-deploy and keys-carry (12 tests, ≈ 10 worker-minutes on that run) into shard 3, 57:85:109:104 is ≈ 60 / 61 / 48 /
// 46 on that run. The tenth re-cut: still luck, not headroom. Proposal #456 (ci.yml, the operator's) is the cure.
// Main on 72008ae (#483) then cancelled e2e 3/4 at 35 min (81 of 109 done, none failed; frame-probe's tail, privacy and the
// layout files after it unrun) while 1/4 ran 29.4 min, 2/4 25.8 (85 tests, ≈ 52 worker-minutes) and 4/4 29.6. Priced on that
// run (unrun tests at ≈ 0.5 worker-minutes each, shard 3 ≈ 84 whole), handing instruments, judges-deploy and keys-carry back to
// shard 2 and privacy onward to shard 4, 57:97:83:118 is ≈ 59 / 62 / 65 / 67 (≈ 30-34 min). The eleventh re-cut, with ≈ 3 %
// margin on the slowest shard: luck, not headroom. Proposal #456 (ci.yml, the operator's) is the cure.
// Main on bb777b7 (#485) then cancelled e2e 4/4 at 35 min twice (93 and, on the operator's re-run, 114 of 118 done, none
// failed) while 1/4 ran 16.3 min, 2/4 27.7 and 3/4 22.0; #486's 61:101:96:97 then cancelled 2/4 (twice) and 4/4 on its own
// runs. On each test's mean over four whole runs (bb777b7 with both 4/4 attempts, 72008ae, and #486's f592f76 and 1a40bdf;
// ≈ 224 worker-minutes) 57:97:83:118 is 46.5 / 60.7 / 47.0 / 69.9 and 61:101:96:97 is 50.5 / 60.4 / 54.0 / 59.2;
// 63:99:101:92 cuts 63 / 99 / 101 / 92 tests ≈ 54.1 / 56.8 / 56.2 / 56.9 (shard 2 starts at fan, 3 at lazy-retry, 4 at
// retry), the best file-boundary cut of that mean. The thirteenth re-cut: ≈ 20 % margin against 1.2-1.4× runner swings, so
// luck, not headroom. Proposal #456 (ci.yml, the operator's) is the cure.
// That cut's own PR run (#487) then cancelled e2e 3/4 at 35 min twice: all 101 green at the wall the first time, 96 of 101
// on the re-run, ≈ 68 worker-minutes on both runners, while 4/4 ran 18.3 min (≈ 36). On the mean of five runs (those four and
// #487's; ≈ 222 worker-minutes) 63:99:101:92 is 52.7 / 55.9 / 60.6 / 53.3; 68:99:91:97 cuts 68 / 99 / 91 / 97 tests ≈ 55.4 /
// 57.7 / 53.9 / 55.5 (shard 2 starts at first-landing, 3 at learn, 4 at restart-lets-go), the best file-boundary cut of that
// mean, and ≈ 60.8 at worst on #487's runners. The fourteenth re-cut: luck, not headroom. Proposal #456 (ci.yml) is the cure.
// Main on a50fe85 (#487) then cancelled e2e 1/4 (65 of 68 done) and 2/4 (90 of 99) at 35 min, none failed, while 3/4 ran
// 23.4 min and 4/4 22.0. On each test's mean over three whole main runs (a50fe85, bb777b7 with both 4/4 attempts, 72008ae;
// ≈ 232 worker-minutes) 68:99:91:97 is 58.7 / 64.9 / 51.7 / 56.3; 68:94:96:97 cuts 68 / 94 / 96 / 97 tests ≈ 58.7 / 60.2 /
// 56.4 / 56.3 (shard 2 starts at first-landing, 3 at lazy-retry, 4 at restart-lets-go), the best file-boundary cut of that
// mean. Shard 1 overflowed at a 58.7 mean: every cut leaves ≈ 58-60 a shard against ≈ 68 that a 35-minute job holds. The
// fifteenth re-cut: luck, not headroom. Proposal #456 (ci.yml) is the cure.
// Main on 4e2d2e0 (#488) then cancelled e2e 2/4 (89 of 94 done) and 4/4 (88 of 97) at 35 min, none failed, while 1/4 ran
// 17.1 min and 3/4 19.6. The same files swung ≈ 2× between runs: 1/4's cost 33.8 worker-minutes here and 67.7 on a50fe85,
// 4/4's 67.9 here and 43.6 there. On each test's mean over those two whole runs (≈ 227 worker-minutes; 6 tests unparsed at
// 60 s) 68:94:96:97 is 51.4 / 72.9 / 45.5 / 57.3; 77:71:110:97 cuts 77 / 71 / 110 / 97 tests ≈ 55.5 / 55.9 / 58.6 / 57.3
// (shard 2 starts at first-run, 3 at judges-deploy, 4 at restart-lets-go), the best file-boundary cut of that mean. With a
// 2× runner swing no cut holds: the sixteenth re-cut, luck, not headroom. Proposal #456 (ci.yml) is the cure.
// Main on 7b75946 (#484) then cancelled e2e 4/4 at 35 min (≈ 87 of 97 done, none failed) while 1/4 ran 20.0 min, 2/4 28.0
// and 3/4 23.0; 2cd66d3's own run of 77:71:110:97 had cancelled 3/4 once before its re-run went green. On each test's mean
// over those two whole runs (2cd66d3 with 3/4's green re-run, 7b75946; ≈ 197 worker-minutes, unrun tests filled from the
// other run) 77:71:110:97 is 47.2 / 40.9 / 48.9 / 63.8; 80:91:107:77 cuts 80 / 91 / 107 / 77 tests ≈ 48.6 / 50.8 / 50.0 /
// 51.4 (shard 2 starts at first-title, 3 at lifecycle-fold, 4 at smoke), the best file-boundary cut of that mean (exhaustive
// search). On 7b75946's runners alone it is ≈ 41 / 60 / 51 / 59. The seventeenth re-cut: luck, not headroom. Proposal #456
// (ci.yml) is the cure.
// That cut's own PR run (#493) then cancelled e2e 2/4 and 3/4 at 35 min (none failed; lazy-retry, learn and a few others
// unrun) while 1/4 ran 20.8 min and 4/4 17.6 (≈ 211 worker-minutes in all, the slowest of the three). Priced on each test's
// cost in each of the three whole runs (2cd66d3, 7b75946, #493), 88:85:98:84 minimises the worst shard of any run: ≈ 59 / 39 /
// 44 / 49 on 2cd66d3, 47 / 55 / 44 / 65 on 7b75946, 46 / 66 / 66 / 41 on #493 (mean ≈ 51 / 54 / 51 / 51; shard 2 starts at
// fold, 3 at lifecycle, 4 at scenery). No file-boundary cut keeps every shard of those three runs under ≈ 66 worker-minutes,
// about what a 35-minute job holds: a coin flip. Proposal #456 (ci.yml) is the cure.
// Main then cancelled e2e 2/4 at 35 min twice running, on bd830b0 and 8cd3192 (84 of 85 done both times, none failed),
// while 3/4 ran 26.4 and 23.4 min and 4/4 33.2 and 18.9. 88:79:104:84 moves shard 2's last six tests (learn and
// lifecycle-fold, ≈ 5.3 worker-minutes on both runs) into shard 3: ≈ 32.5 / 26-29 min on those runners; shards 1 and 4 keep
// their lists. bd830b0's whole run was ≈ 275 worker-minutes against the 280 four jobs hold, so this is the eighteenth re-cut,
// luck, not headroom. Proposal #456 (ci.yml) is the cure.
// 0282 adds two tests to theatre.spec (shard 4's): 88:79:104:86 keeps every shard's files exactly main's.
// Main on 0fce800 (#494) then cancelled e2e 3/4 at 35 min (101 of 104 done, none failed; rookie's last three unrun)
// while 1/4 ran 29.0 min, 2/4 32.7 and 4/4 25.0. 88:79:91:99 moves shard 3's tail (restart-lets-go, results-header, retry,
// rookie: 13 tests, ≈ 8 worker-minutes on that run) into shard 4, ≈ 32.5 / 29 min on those runners; shards 1 and 2 keep
// their lists (--list diffed). The nineteenth re-cut, luck, not headroom. Proposal #456 (ci.yml) is the cure.
// Main on ac3dca4 (#497) then cancelled e2e 1/4 at 35 min (63 of 88 done, none failed), and #499's PR run cancelled it again
// on another runner (64 of 88): shard 1's first 63 tests cost ≈ 68.7 worker-minutes on both, against 47.7 on 0fce800. Priced
// per test on those three whole runs, 63:90:98:106 minimises the worst shard on any one run (≈ 68.7, against 88:79:91:99's
// 79): fan..focus-trap join shard 2, keys-carry..lazy-retry shard 3, replay-phone shard 4, all at file boundaries. The
// twentieth re-cut, with no margin at all: a 35-minute job holds ≈ 68-70. Proposal #456 (ci.yml) is the cure.
// #499's next run cancelled 1/4 a third time with only 63 tests (all passed, the 63rd at 34.7 min) while 2/4 ran 90 tests in
// 16.1 min. Normalising four whole runs by each job's runner speed (runner factors 0.48-1.28), shard 1's 63 tests cost ≈ 68 at
// speed 1: those files are heavy, not unlucky. 57:85:92:123 is ≈ 57 / 61 / 61.5 / 61.4 at speed 1, the most even cut (shard 2
// starts at driving-levels, 3 at instruments, 4 at phone-frame). It would have passed two of those four runs; 63:90:98:106 none.
// New tests since then drifted that cut to 58:91:87:123 tests, and 4/4 became the heavy one: ≈ 68 worker-minutes on four of
// six main runs on 11-30 (34 min each), then cancelled at 35 min on f3a3f25 (92 of 123 done, none failed, a 1.36× runner),
// while 3/4 cost 32-52. 58:91:115:95 moves 4/4's first 28 tests (phone-frame..results-header) into 3/4: ≈ 52 / 52 on the
// six-run mean, and the worst shard of each run ≈ 59 / 40 / 42 / 65 / 54 / 66 against 68 / 51 / 53 / 68 / 67 / 68+.
// Shards 1 and 2 keep their lists (--list diffed). Weights are test counts now: update them when a file moves the total.
// Check a cut with `PWTEST_SHARD_WEIGHTS=a:b:c:d npx playwright test --list --shard=N/4`.
// 0383 added two share-moment tests (shard 4's file): 58:91:115:97 keeps all four shards' files exactly main's (--list diffed).
// Main on 8e55181 then cancelled e2e 3/4 (95 of 115 done) and 4/4 (78 of 97) at 35 min, none failed, while 1/4 ran 22.9 min
// and 2/4 17.4; #567's run of the same tree cancelled the same two (1/4 32.0, 2/4 33.8). Priced per test on main's run
// (unrun tests at their file's mean), 58:91:115:97 was 45.0 / 32.3 / 78.7 / 76.1 worker-minutes: shards 3 and 4 hold ≈ 39 min
// of work on a normal runner, an overflow and not a slow runner. On each test's mean over both runs (≈ 259 worker-minutes)
// 85:102:95:80 cuts 85 / 102 / 95 / 80 tests ≈ 66.6 / 66.4 / 65.0 / 60.9 (shard 2 starts at focus-trap, 3 at lift-ceiling,
// 4 at smoke), ≈ 53.2 / 55.8 / 63.5 / 59.5 on main's runners and 80.0 / 77.0 / 66.4 / 62.0 on #567's slower ones, where no cut
// fits (≈ 285 in all). Luck, not headroom: proposal #456 (ci.yml) is the cure.
// That cut's own PR run (#568) then cancelled e2e 1/4 at 35 min twice (61, then 76 of 85 done, none failed) while 2/4 ran
// 22.5 min, 3/4 19.8 and 4/4 18.3. On each test's mean over four whole runs (8e55181, #567, #568 and its 1/4 re-run)
// 85:102:95:80 is 71.3 / 58.4 / 55.7 / 53.1; 62:108:104:88 cuts 62 / 111 / 102 / 87 tests ≈ 58.2 / 62.3 / 57.3 / 60.7
// (shard 2 starts at endless, 3 at lifecycle-fold, 4 at segments). Still luck, not headroom: proposal #456 is the cure.
// Its run then cancelled e2e 2/4 at 35 min (96 of 111 done, none failed; a 1.31× runner) while 1/4 ran 15.9 min, 3/4 25.4
// and 4/4 26.1. On each test's mean over five whole runs, 62:108:104:88 is 52.8 / 66.3 / 55.2 / 58.6; 70:100:104:88 cuts
// 70 / 103 / 102 / 87 tests ≈ 59.6 / 59.6 / 55.2 / 58.6 (shard 2 starts at first-landing, 3 at lifecycle-fold, 4 at
// segments). Every shard drew a 1.3-1.5× runner on one of those runs: no cut holds that. Proposal #456 is the cure.
// 0448 added two theatre tests (≈ 30 s, shard 4's files): 88 → 90 keeps every shard's file list main's (--list diffed).
// 0171 added install-hint (two tests, ≈ 35 s, shard 2's files): 100 → 102 keeps every other shard's file list main's (--list diffed).
// Main red on 63c030e split challenge.spec's rematch (three phones, 5.0 min try and retry on 2.2× runners) into two tests in shard 1's file: every shard's file list stays main's (--list diffed).
// That split's own PR run (#675) passed both halves (1.9 and 1.6 min) on a ≈ 2.2× runner, and e2e 1/4 still hit 35 min at
// 73 of 74 with nothing failing, while 2/4 ran 27.7 min. 64:108:104:90 moves endless, fan and first-jump (7 tests, ≈ 4.5
// worker-minutes on that runner) into shard 2: 67 / 113 / 108 / 93 tests; shards 3 and 4 keep their lists (--list diffed).
// 0084 added one data-saver test (gfx-tier, ≈ 15 s, shard 2's files): 108 → 109 keeps every other shard's file list main's (--list diffed).
// Playwright reads the weights after loading this file. Only for the whole suite: the flake guard
// (scripts/e2e-repeat-changed.mjs) names its spec files and shards those evenly.
// Four weights fit only a total of 4 (Playwright throws on any other), so a hand-run `--shard=1/2` stays even.
const args = process.argv.slice(2);
const wholeSuite = !args.some((a) => /\.spec\.js|^tests\//.test(a));
const quarters = args.some((a, i) => /^--shard=\d+\/4$/.test(a) || (a === '--shard' && /^\d+\/4$/.test(args[i + 1] ?? '')));
if (wholeSuite && quarters) process.env.PWTEST_SHARD_WEIGHTS ??= '64:109:104:90';

export default defineConfig({
  testDir: 'tests/e2e',
  // CI's runners vary (unit tests alone have run 1.8× slower on some): 90 s there, 60 s locally.
  timeout: process.env.CI ? 90_000 : 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    launchOptions: { args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  projects: [{ name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 } } }],
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/coldgas/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
