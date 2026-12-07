---
id: 0400
title: Every GPU pass of the iPhone's frame is timed, signposted and its attachment traffic counted
status: in-progress
priority: P1
size: M
lens: performance
created: 2026-12-01
pr: 557
by: operator
---

## Why
The owner asked for the iPhone app to be "100x better … using every iPhone Duo and iOS SDK efficiency pattern"
(2026-11-30). Four tracks change the frame at once; none can prove a win without per-pass numbers. Before this the
only per-pass time was `-bench`'s split command buffers, and a split frame handed the governor the present buffer's
time alone.

## What
- `GPUTiming` (ios/ColdGas/Render/GPUTiming.swift): MTLCounterSampleBuffer timestamps at stage boundaries for every
  render and compute pass in the frame's one command buffer where the GPU has them (A14 on); split command buffers where
  it doesn't (the simulator), under `-bench` or `-gpu-timing`. Nothing sampled or split outside a measurement.
- An os_signpost interval per pass group's encode (category `encode`); `-gpu-labels` names the encoders.
- `cmd.pass(d, name)` adds each pass's attachment loads, stores and resolves (`traffic=`, MB a frame).
- `binds=` (drawMesh's state and binding calls a frame), `compiles=`/`compilems=` (pipelines made on the main thread after
  the first frame), `stall=` (the drive's attach), `hitch=`, `gpusrc=`, `gpupass=` on `-perf`'s line;
  `perf-table.py --passes` prints the per-pass table; `perf.sh` takes `PERF_ARGS`.

## Acceptance criteria
- [x] `-perf` prints the new fields; `perf-table.py` and `--passes` read them.
- [x] A split frame's GPU time is the sum of its buffers.
- [x] No sampling, splitting or labels outside a measurement.

## Test plan
`make perf` (and `PERF_ARGS=-gpu-timing`) on the simulator; `make device-bench-all` on a phone for the counters.
