// The set's floods on the flight (0441): where the camera sees the car in the air, a white flood lights the side it sees.
// The real car is "Ano White" and read white under the stage's white floodlight pools the whole stunt (REVEAL_RESEARCH
// §1.1 Set, §4). In the game the Show's carry camera stands out at +x (src/render/director.js, abeam of the row) and the
// course's only light on a car in the air, the key, comes from −x, so over the row the car the player watches was a
// charcoal shape (2026-12-01 critique: median luma 10–16, white share 0.00 at 390×844). The Lineup's broadcast
// three-quarter (+x, behind) saw the same unlit flank as the car came down past the Semi.
// Each flood stands where the set has a light: the Show's on the stage's +x side over the row, the Lineup's in the +x
// floodlight pole's lamp head beside the Semi (src/sim/courses.js FIXTURES.poles). Aimed at the flight, clear of the
// Wall's deck and ledge, so the climb's look (0187) is the course's own. Pure data and a pure cone test: the unit test
// flies each reference and holds the flight to the cone (tests/unit/stage-floods.test.js); scene.js builds the lights.
// Physically based like the set's other spots: candela, decay 2, no shadow. Renderer only: nothing here touches the sim.
import { FIXTURES } from '../sim/courses.js';

const P = FIXTURES.poles;

export const FLOODS = {
  show: { pos: [28, 16, -12], target: [2.4, 15.7, -15.9], candela: 2200, angle: 0.55, penumbra: 0.18, color: 0xeef2ff },
  lineup: { pos: [P.x - 0.4, P.h, 12], target: [0.7, 7.3, 14.8], candela: 450, angle: 0.45, penumbra: 0.2, color: 0xf4f6ff },
};

// How a flood falls on a point: the cone's weight there (three's spotAttenuation: 1 inside angle·(1 − penumbra),
// 0 outside angle, smooth between) and the unit vector from the point to the light.
export function floodAt(f, x, y, z) {
  const ax = f.target[0] - f.pos[0], ay = f.target[1] - f.pos[1], az = f.target[2] - f.pos[2];
  const dx = x - f.pos[0], dy = y - f.pos[1], dz = z - f.pos[2];
  const la = Math.hypot(ax, ay, az), ld = Math.hypot(dx, dy, dz);
  const cos = (ax * dx + ay * dy + az * dz) / (la * ld);
  const outer = Math.cos(f.angle), inner = Math.cos(f.angle * (1 - f.penumbra));
  const t = Math.min(1, Math.max(0, (cos - outer) / (inner - outer)));
  return { cone: t * t * (3 - 2 * t), dist: ld, toLight: [-dx / ld, -dy / ld, -dz / ld] };
}
