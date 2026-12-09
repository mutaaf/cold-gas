// The Lineup's lift-off on keys, a pad and the page's touch buttons, Assist only (0362). Pure: plain sim inputs, no DOM.
//
// The reveal's kickflip was one short burn off flat ground to ≈ 7–8 m (docs/REVEAL_RESEARCH.md §2.2, row 46), and the
// cue says "Space at the line". A held LIFT used to be a throttle: the four down-jets pushed for as long as the key was
// down, so one second of "hold" flew the car to 45 m and spent the nitrogen the landing needed. On the Lineup in
// Assist, a LIFT pressed on the run-up is a lift-off command instead: from that press the down-jets burn until the
// projected apex (pos.y + vy²/2g, the rule src/sim/autopilot.js lineupPilot flies) reaches LIFT_OFF_APEX, whether the
// key is let go early or still held, then stop by themselves. A key still down after
// the burn counts as let go until it is pressed again; a LIFT pressed afresh in the air is LIFT as it always was.
//
// The Show and the Wall (0455): their stunt starts on the Wall, and the real car never left the pad on the way there (it
// released from the inverted ledge; "no sustained hover", docs/REVEAL_RESEARCH.md :179, :210). A LIFT held from Go used
// to be the four down-jets at 3.3 T/W for as long as the key was down: 176 m straight up off the pad in phase `drive`,
// the tank spent and a 57 m/s fall, Wrecked. On their run-up (phase `drive`) LIFT is now, in Assist, nothing (on the
// Wall it is RELEASE), and in Pro the same one lift-off burn to LIFT_OFF_APEX as the Lineup's, the most the real car ever
// lifted off flat ground. Either way a LIFT still down when the car meets the Wall waits for a fresh press, so a key
// held from Go never lets go at the foot of the curl.
//
// src/input.js sample() runs it on every tick it samples (keys, a pad, the touch buttons); freshRun() resets it.
// The gate writes only `lift`, before stepRun quantises and logs it, so the log records the burn the car flew: the
// Worker's replay, a challenge and the ghost need nothing new, and the sim is unchanged (no version bump). One thumb
// has its own lift-off (src/onethumb.js, 0181; its 720 burns past this apex) and never comes through here; Pro and
// Advanced fly LIFT by hand.
import { G } from './sim/vehicle.js';

// m, the projected apex (the CoM's height) the burn stops at. The reference stops at REVEAL.lineup.apex (5.0) and peaks at
// 8.1 m because it rolls the moment the burn ends: in Assist the roll's jets add lift on the way up. A player who keeps the
// key down rolls later, or never: from 5.0 they peaked at 5.7 m and came down on the row, and a roll begun after a 1 s
// hold (the keys' ramp eases it in) came down on the last roof. From 7.25 the car peaks 7.7–9.1 m over the ground (the
// reveal's 7–9 m, §2.2) however the roll is timed, and the naive keys grid lands the most of any target
// (tests/unit/naive-lineup.test.js through src/input.js: 6.25 → 178 of 225, 6.75 → 193, 7.0 → 189, 7.25 → 196,
// 7.375 → 192, 7.5 → 190; every hold up to 1 s lands from 7.25 on).
export const LIFT_OFF_APEX = 7.25;

/** A run's gate (the Lineup in Assist; the Show and the Wall in Assist and Pro, never Advanced): `gate(phase, car, input)` rewrites input.lift in place and returns the input (`phase` the run's,
 *  `car` its vehicle: the course is car.course.id). One per run (`reset` between). */
export function createLiftOff(apex = LIFT_OFF_APEX) {
  // burning: a lift-off burn is on; spent: it ended, and the LIFT still down then waits for a fresh press.
  const st = { burning: false, spent: false, was: false };
  function gate(phase, car, inp) {
    const down = inp.lift > 0, fresh = down && !st.was;
    st.was = down;
    const id = car?.course?.id, walled = id === 'show' || id === 'wall';
    if (inp.manual || !(walled || (id === 'lineup' && inp.assist))) { st.burning = false; st.spent = false; return inp; }
    if (st.spent) {
      if (fresh) st.spent = false;   // pressed again: LIFT as it always was
      else if (down) { inp.lift = 0; return inp; }
    }
    if (walled) {
      // 0455: off the run-up a burn never carries on (on the Wall LIFT is RELEASE); a key still down waits for a fresh press.
      if (phase !== 'drive') {
        if (st.burning) { st.burning = false; st.spent = down; if (down) inp.lift = 0; }
        return inp;
      }
      if (inp.assist) { st.spent = down; inp.lift = 0; return inp; }   // Assist: no lift off the pad at all
    }
    if (!st.burning && fresh && phase === 'drive') st.burning = true;
    if (st.burning) {
      const vy = car.vel.y;
      if (car.pos.y + (vy > 0 ? (vy * vy) / (2 * G) : 0) < apex) inp.lift = 1;
      else { st.burning = false; st.spent = down; inp.lift = 0; }
    }
    return inp;
  }
  gate.reset = () => { st.burning = false; st.spent = false; st.was = false; };
  gate.state = st;
  return gate;
}
