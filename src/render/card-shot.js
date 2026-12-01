// 0383: the share card's camera. The card's photo is the run's own moment (src/card-moment.js picks the frame); this
// places the camera for it: off the car's broadcast side (+x, the replay's side), a little ahead of it and below it
// when it's high (the car against the sky, the ledge or the row under it), at the distance that makes the car about a
// third of the card's photo window tall and never wider than most of it, then shifts the lens so the car sits in the
// middle of that window (the part of the frame the card keeps, src/share-card.js cardWindow). Only on a Share press,
// never per frame: allocations here are fine, but the module still keeps its scratch.
import * as THREE from 'three';

export const CARD_FOV = 34;                    // deg, vertical: the replay's money shot's lens (director.js)
export const CARD_FILL = 0.34;                 // the car's box height over the window's
export const CARD_SPAN = 0.72;                 // the most of the window's width the box may take
// The car's body around its centre of mass (src/sim/spec.js: 4.33 × 2.0 × 1.15 m, the CoM 0.40 m up), with its wheels.
export const CAR_BOX = { x: 1.0, y0: -0.42, y1: 0.78, z0: -2.0, z1: 2.33 };

const v = new THREE.Vector3(), dir = new THREE.Vector3(), off = new THREE.Vector3(), q = new THREE.Quaternion();

/** The car's box projected through `camera`, in NDC of the full frame: [x0, y0, x1, y1] (y up). */
export function carBoxNdc(camera, pos, quat, out = [0, 0, 0, 0]) {
  camera.updateMatrixWorld(); camera.updateProjectionMatrix();
  q.set(quat.x, quat.y, quat.z, quat.w);
  out[0] = out[1] = Infinity; out[2] = out[3] = -Infinity;
  for (let i = 0; i < 8; i++) {
    v.set(i & 1 ? CAR_BOX.x : -CAR_BOX.x, i & 2 ? CAR_BOX.y1 : CAR_BOX.y0, i & 4 ? CAR_BOX.z1 : CAR_BOX.z0).applyQuaternion(q).add(pos).project(camera);
    out[0] = Math.min(out[0], v.x); out[1] = Math.min(out[1], v.y); out[2] = Math.max(out[2], v.x); out[3] = Math.max(out[3], v.y);
  }
  return out;
}

/** What aimCard changes on the camera, to put it back after the card's frame. */
export const saveCamera = (camera) => ({ pos: camera.position.clone(), quat: camera.quaternion.clone(), fov: camera.fov, view: camera.view ? { ...camera.view } : null });
export function restoreCamera(camera, s) {
  camera.position.copy(s.pos); camera.quaternion.copy(s.quat); camera.fov = s.fov;
  if (s.view?.enabled) camera.setViewOffset(s.view.fullWidth, s.view.fullHeight, s.view.offsetX, s.view.offsetY, s.view.width, s.view.height);
  else camera.clearViewOffset();
  camera.updateProjectionMatrix(); camera.updateMatrixWorld();
}

/**
 * Aim `camera` at the car (pose `pos`, `quat`, travelling at `vel`) for the card: `win` is the photo's window on the
 * frame as fractions (src/share-card.js cardWindow). `below`: a height (m) to keep in the picture under the car, the
 * stunt's set (the Lineup's row under its roll); the car then sits high in the window over it. Returns the car's box in
 * NDC through the aimed camera.
 */
export function aimCard(camera, { pos, quat, vel }, win, { below = null } = {}) {
  const h = Math.hypot(vel.x, vel.z);
  if (h > 1) dir.set(vel.x / h, 0, vel.z / h); else dir.set(0, 0, 1);
  let sx = -dir.z, sz = dir.x;
  if (sx < 0 || (sx === 0 && sz < 0)) { sx = -sx; sz = -sz; }   // the broadcast side: +x
  // Under a high car looking up at it (the ledge and the sky over it); a little over one with its set under it, or near
  // the ground.
  // Ahead of the car looking back at it (the ledge it just left behind it); with a set under it, from a little behind,
  // so the set runs away past the car rather than standing in front of the lens.
  const up = below != null ? 0.36 : pos.y > 4 ? -0.22 : 0.12, ahead = below != null ? -0.38 : 0.42;
  off.set(sx * 0.86 + dir.x * ahead, up, sz * 0.86 + dir.z * ahead).normalize();
  camera.clearViewOffset();
  camera.fov = CARD_FOV;
  const winH = (win.b - win.t) * 2, winW = (win.r - win.l) * 2;   // the window's size in NDC
  const box = [0, 0, 0, 0];
  let d = 14, low = 0;
  const place = () => {
    camera.position.copy(pos).addScaledVector(off, d);
    if (camera.position.y < 0.8) camera.position.y = 0.8;
    camera.lookAt(pos);
    carBoxNdc(camera, pos, quat, box);
    low = box[1];
    if (below != null) { v.set(pos.x, below, pos.z).project(camera); low = Math.min(low, v.y); }
  };
  for (let pass = 0; pass < 4; pass++) {
    place();
    const bh = box[3] - box[1], bw = box[2] - box[0], span = box[3] - low;
    const k = Math.min((CARD_FILL * winH) / bh, (CARD_SPAN * winW) / bw, (0.7 * winH) / span);
    if (!(k > 0) || !Number.isFinite(k)) break;
    d = Math.max(3, d / k);
  }
  place();
  // Shift the lens so the subject (the car, and the set under it) is centred in the window (a view offset across the
  // whole frame, as the director's).
  const W = 1000 * camera.aspect, H = 1000;
  const bx = ((box[0] + box[2]) / 2 + 1) / 2 * W, by = (1 - (low + box[3]) / 2) / 2 * H;
  // (the window's foot fades into the card's type: a set under the car sits a little high, clear of the fade)
  const wx = (win.l + win.r) / 2 * W, wy = (win.t + (win.b - win.t) * (below != null ? 0.47 : 0.5)) * H;
  camera.setViewOffset(W, H, bx - wx, by - wy, W, H);
  return carBoxNdc(camera, pos, quat, box);
}
