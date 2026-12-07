// A first Post is one tap (0364): three letters the crew could call you, already on the Post button, so a player who has
// never posted sends "Post · KRW" without a keyboard or a decision at the landing. Typing your own (Change) replaces it,
// and the letters a player has posted with on this device (coldgas_initials) always win over a suggestion.
//
// Pure: the pick is a hash of the UTC day and the run's own length in ticks, never random per frame, so a sheet redrawn
// shows the same letters and tests are stable, while two players' runs on the same day rarely share them. Nothing is
// stored until the player taps Post. Our own words only (AGENTS.md §3.7): stunt-crew shorthand, no brand, team or company,
// nothing rude (tests/unit/callsigns.test.js checks every entry).
export const CALLSIGNS = Object.freeze([
  'KRW', 'NOZ', 'VLV', 'LFT', 'RLL', 'SKD', 'DST', 'HSS', 'BRN', 'TIP',
  'APX', 'PAD', 'CRL', 'LDG', 'ROL', 'SPN', 'ARC', 'FLR', 'RIM', 'DRP',
  'SET', 'KCK', 'LIP', 'HUB', 'PSI', 'VNT', 'TOW', 'CLR', 'TRQ', 'YAW',
  'LOB', 'FIN', 'DFT', 'RVT', 'SKM', 'TUK', 'BAR', 'LDR', 'HOP', 'JET',
]);

const DAY_MS = 86_400_000;

// The suggestion for a run on a day: `day` is the UTC day number (Date.now() / 86 400 000, floored), `n` any whole
// count that varies run to run (the run's ticks). Always one of CALLSIGNS.
export function suggestCallsign(day, n = 0) {
  let h = 0x811c9dc5;   // FNV-1a over the two whole numbers' 32-bit words
  for (const v of [Math.floor(day) | 0, Math.floor(n) | 0]) {
    for (let s = 0; s < 32; s += 8) { h ^= (v >>> s) & 0xff; h = Math.imul(h, 0x01000193) >>> 0; }
  }
  return CALLSIGNS[h % CALLSIGNS.length];
}

// The suggestion for this run today (src/post.js).
export const callsignFor = (run, now = Date.now()) => suggestCallsign(Math.floor(now / DAY_MS), run?.tick ?? run?.inputLog?.length ?? 0);
