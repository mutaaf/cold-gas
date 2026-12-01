Raw `PERF` lines behind docs/NATIVE-FREEDRIVE.md §9.9's "Measured" (0400–0405), "ColdGas iPhone" simulator, Release,
one launch a cell unless noted. Tables: `python3 -I ios/scripts/perf-table.py sim-after.txt --base sim-before.txt` and
`--passes sim-after-gpu.txt --base sim-before-gpu.txt`.

- `sim-before.txt` / `sim-after.txt`: the matrix (Real: title show wall lineup roam freedrive cycle; Anime and 8-bit: show
  freedrive). Before = main + 0400's measurement only (ca3b26a1); after = 0401–0405.
- `sim-*-gpu.txt`: the same with `-gpu-timing` (split command buffers; the simulator has no stage-boundary counters).
- `sim-ab-*.txt`: before and after interleaved, three rounds of title, show, freedrive (the CPU columns' medians).
- `sim-freedrive-{b,a,nb,hd}.txt`: Free Drive three times each, interleaved: before, after, after with `-no-bindcache`,
  after with `-hdr16 -no-astc`.
