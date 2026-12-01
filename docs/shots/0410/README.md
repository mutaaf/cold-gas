# 0410–0419 shots (Track B: temporal pipeline, AO, contact shadows, SSR)

"ColdGas iPhone" simulator (iOS 27, 1206 × 2622), Release, `-mute -uitest`, 2026-12-01. Scenes:
`show` the title's Show replay held at 3 s (`-holds 3.0`); `lake`/`lakechase` `-freedrive -fd-tod golden -fd-at 3397,-1165,-135`
(`lake` with `-fd-cam cinema`); `road` `-fd-at 2960,2872,46` (the car stands in the sea); `moving` the same with
`-fd-hold 0.7,0.25`.

- `before-main-<look>-<scene>`: main as it was (#552), before this branch.
- `after-<look>-<scene>`: this branch, everything on.
- `after-passes-off-<look>-<scene>`: the same build with `-gpu-skip taa,ao,ssr` (the same-build A/B; the sea and the lake move
  between launches, so on/off pairs aren't pixel-aligned there).
- `crop-*-off-on-diff`: full-resolution crops, off | on | |off − on| × 8. The tree line differs only along its edges (the
  resolve); the car sits on the ground (AO under the sills and diffuser) and its tail-light shows in the wet sand (SSR); Anime's
  ink is as crisp as before; 8-bit differs only in animated pixels. `crop-real-sea-contact-blob-before-tune` is the defect the
  first build had (a hard-ended contact-shadow slab on the water beside the car), fixed in bba0bb67.
- `debug-*`: `-ss-debug ao|ssr|motion`: the AO × contact buffer, the reflections found, and |motion| (the car black: it moves
  with the chase camera; the ground's motion grows toward the lens).

The simulator has no MetalFX: these show the own TAA (and the bilinear present). MetalFX's temporal scaler is the phone's.
