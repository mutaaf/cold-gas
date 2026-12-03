// The Show's carry flood (0441). The Wall's lights stand low at −z (two washes) and at the curl's foot (two uplights),
// all raking up the curl, and the key comes from −x above. Over the row the carry camera stands out at +x
// (src/render/director.js), so the car's flank it sees had nothing on it but the night environment: the white car read
// as a charcoal shape (median luma 10–16, 0 % lit white) for the 1.6 s the stunt is remembered by, while it read
// white on the climb and the hang. The reveal lit its whole set with white floods (docs/REVEAL_RESEARCH.md §1), so the
// fix is a flood, not a glow: one white spot on a mast out at +x, high, aimed through the carry, its cone wide enough
// for the release under the ledge (≈ 27 m up, z −5) and the brake over the pad (≈ 2 m up, z −24), and a range that
// falls to nothing before it reaches the far floor. Renderer only: no sim, no scores.
import * as THREE from 'three';

export const FLOOD = {
  name: 'carry-flood',
  pos: [44, 26, -13],         // a lamp on the carry camera's side of the row (+x), high above the carry; no mast is drawn (it stands off-shot)
  aim: [2, 15, -15],          // the middle of the carry, over the row
  color: 0xf2f5ff,            // the set's white (a touch cool, like the washes)
  intensity: 5200,            // candela (decay 2): ≈ 3 lux on the car at 42 m, the washes' level on the hang
  angle: 0.42,                // half-angle (rad): from the release to the brake at the mast's distance
  penumbra: 0.6,
  distance: 95,               // the range: falls to 0 here (the floor beyond the row on the far side is ≈ 100 m off)
};

// The Lineup's (0441): its floodlight poles (FIXTURES.poles) were drawn with glowing heads but lit nothing, and the
// kickflip's camera stands out at +x of the row too, so the car over the Semi read grey on its rim light alone. The
// +x pole beside the Semi (x 13, z 12; its head at 12.6, 9 m up) becomes a real lamp, aimed across the flight just
// above the row's roofs, with a range that ends before the run-up and the far floor.
export const POLE_FLOOD = {
  name: 'pole-flood',
  pos: [12.6, 8.9, 12],       // the pole's head (src/render/scene.js buildLineup)
  aim: [0, 6.5, 14],          // over the Semi, the kickflip's peak
  color: 0xf4f1ea,            // a work lamp's warm white under the blue hour
  intensity: 600,             // candela (decay 2): ≈ 4 lux on the car at 12 m, a white flank without blooming it
  angle: 0.5,
  penumbra: 0.7,
  distance: 34,               // the run-up (z < −20) and the far floor stay as they were
};

/** A flood's light and its target, to add to a look group. */
export function carryFlood(F = FLOOD) {
  const spot = new THREE.SpotLight(F.color, F.intensity, F.distance, F.angle, F.penumbra, 2);
  spot.name = F.name;
  spot.position.set(...F.pos);
  spot.target.position.set(...F.aim);
  return [spot, spot.target];
}

/**
 * The flood's direct light on a surface at p with normal n (both [x, y, z]), as three.js computes it for a SpotLight
 * (decay 2, range falloff, the cone's smoothstep), times the Lambert cosine: candela·cos/d², 0 outside the cone.
 */
export function floodAt(p, n, F = FLOOD) {
  const L = F.pos, A = F.aim;
  const lx = L[0] - p[0], ly = L[1] - p[1], lz = L[2] - p[2], d = Math.hypot(lx, ly, lz);
  const ux = lx / d, uy = ly / d, uz = lz / d;
  const cosN = Math.max(0, ux * n[0] + uy * n[1] + uz * n[2]);
  const ax = A[0] - L[0], ay = A[1] - L[1], az = A[2] - L[2], al = Math.hypot(ax, ay, az);
  const cosAxis = -(ux * ax + uy * ay + uz * az) / al;
  const cosOuter = Math.cos(F.angle), cosInner = Math.cos(F.angle * (1 - F.penumbra));
  const t = Math.min(1, Math.max(0, (cosAxis - cosOuter) / (cosInner - cosOuter)));
  const cone = t * t * (3 - 2 * t);
  const range = F.distance > 0 ? Math.max(0, Math.min(1, 1 - (d / F.distance) ** 4)) ** 2 : 1;
  return F.intensity * cosN * cone * range / (d * d);
}
