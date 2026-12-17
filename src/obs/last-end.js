// What a returning visit followed (0365), as counts only. Each decided Jump run (landed or wrecked) and each Post writes one
// local flag, `coldgas_last_end` = `<landed|wreck|post>|<UTC day>` (the last one wins); the next visit on a later UTC day
// that counts `visit-return` (src/obs/index.js) reads it once, counts `return-<kind>` beside it and clears it.
// No ids and nothing else kept. Storage blocked or missing: nothing written, nothing counted, nothing thrown.
import { RETURN_EVENTS } from './signature.js';

export { RETURN_EVENTS };
export const LAST_END_KEY = 'coldgas_last_end';
const KINDS = ['landed', 'wreck', 'post'];
const dayOf = (now) => new Date(now).toISOString().slice(0, 10);

export function markEnd(storage, kind, now = Date.now()) {
  if (!KINDS.includes(kind)) return;
  try { storage?.setItem(LAST_END_KEY, `${kind}|${dayOf(now)}`); } catch { /* storage blocked: no flag */ }
}

// The name to count beside a `visit-return`, or null; the flag is gone after this whatever it held.
export function takeReturn(storage) {
  try {
    const v = storage?.getItem(LAST_END_KEY);
    if (v == null) return null;
    storage.removeItem(LAST_END_KEY);
    const [kind, day] = String(v).split('|');
    // No comparison with today: the caller reads it only on a visit on a later UTC day than the last, and a run decided after
    // midnight in a tab opened the day before carries today's date (it still ended the last visit).
    if (!KINDS.includes(kind) || !/^\d{4}-\d{2}-\d{2}$/.test(day || '')) return null;
    return `return-${kind}`;
  } catch { return null; }
}
