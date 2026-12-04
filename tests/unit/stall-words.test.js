// 0442: a run that hangs at the ledge and never lets go is told what it did, once. The sheet printed
// "STALLED ON THE WALL" over "Stalled on the wall", and the judges told a thumb that climbed 95% of the curl to "commit
// to the climb". Every local headline now names the event and says something the verdict under it doesn't; a stall at
// the ledge (HANG_AT, where the one-thumb pad says "on the ledge") names the hang, and a stall lower down keeps the climb
// words, which are true there.
import { describe, it, expect } from 'vitest';
import { localWords } from '../../src/panel.js';
import { checkWords, echoesVerdict } from '../../src/check-words.js';
import { EVENT_NAME, courseOf } from '../../src/stunt-name.js';
import { userPrompt, SYSTEM } from '../../src/worker/ai/prompt.js';
import { createRun, stepRun } from '../../src/sim/run.js';
import { createAutopilot } from '../../src/sim/autopilot.js';
import { newInput } from '../../src/sim/vehicle.js';
import { scoreRun } from '../../src/sim/judge.js';
import { createOneThumb } from '../../src/onethumb.js';

const fly = (id) => {
  const run = createRun(id), ap = createAutopilot(id);
  while (run.phase !== 'done') stepRun(run, ap(run));
  return scoreRun(run.t, { assist: true });
};
// A first-time thumb on the pad from GO, never lifted (docs/critique/2026-12-03-0345/stall.mjs.txt in Node).
const hold = (id) => {
  const run = createRun(id), th = createOneThumb();
  th.down();
  while (run.phase !== 'done') {
    const inp = newInput();
    th.sample(run, false, inp);
    inp.fan = run.phase === 'ramp' || (run.phase === 'drive' && run.car.pos.z > -16) ? 1 : 0;
    stepRun(run, inp);
  }
  return scoreRun(run.t, { assist: true });
};
const CARDS = { lineup: fly('lineup'), show: fly('show'), wall: fly('wall') };
const bend = (card, facts, verdict = card.verdict) => ({ ...card, verdict, facts: { ...card.facts, ...facts } });
// 0382's reading of a line (case, punctuation, filler, 10 as ten), with the event name kept.
const norm = (s) => String(s).toLowerCase().replace(/\b10(?:\.0+)?(?:\s*\/\s*10)?\b/g, 'ten').replace(/[^a-z0-9]+/g, ' ')
  .split(' ').filter((w) => w && !['the', 'a', 'an', 'on', 'in', 'for', 'at', 'of', 'from'].includes(w)).join(' ');
const brief = (card) => `${SYSTEM}\n${userPrompt(card)}`;
const all = (w) => `${w.headline} ${w.engineer} ${w.coordinator} ${w.designer}`;

// Every branch of localWords, each with the verdict scoreRun gives it.
const L = CARDS.lineup, S = CARDS.show, W = CARDS.wall;
const BRANCHES = [
  ['show splash', bend(S, { splash: true, splashKmh: 40 }, 'Splash')],
  ['lineup splash', bend(L, { splash: true, splashKmh: 30, jumped: false }, 'Splash')],
  ['lineup wrecked', bend(L, { damagePct: 66 }, 'Wrecked')],
  ['wall wrecked on the wall', bend(W, { damagePct: 70, jumped: false }, 'Wrecked')],
  ['lineup into the row', bend(L, { jumped: false, contact: true }, 'Contact')],
  ['lineup no jump', bend(L, { jumped: false, contact: false }, 'No jump')],
  ['lineup contact', bend(L, { contact: true }, 'Contact')],
  ['lineup flipped', bend(L, { flipped: true, crashed: true }, 'Rolled over')],
  ['lineup crash', bend(L, { crashed: true }, 'Crash')],
  ['lineup rolled over, not flagged flipped', bend(L, {}, 'Rolled over')],
  ['wall off the side', bend(W, { fellOff: true }, 'Fell off the wall')],
  ['show off the side', bend(S, { fellOff: true }, 'Fell off the wall')],
  ['wall stalled at the ledge', bend(W, { jumped: false, progressPct: 95 }, 'Stalled on the wall')],
  ['show stalled at the ledge', bend(S, { jumped: false, progressPct: 95 }, 'Stalled on the wall')],
  ['wall stalled on the curl', bend(W, { jumped: false, progressPct: 64 }, 'Stalled on the wall')],
  ['wall no climb', bend(W, { jumped: false, progressPct: 20 }, 'No climb')],
  ['show no climb at all', bend(S, { jumped: false, progressPct: 0 }, 'No climb')],
  ['wall on the deck', bend(W, { landedOnRamp: true }, 'Came down on the deck')],
  ['show on the deck', bend(S, { landedOnRamp: true }, 'Came down on the deck')],
  ['wall down', bend(W, { crashed: true }, 'Crash')],
  ['wall rolled', bend(W, { flipped: true }, 'Rolled over')],
  ['show contact', bend(S, { contact: true }, 'Contact')],
  ['show short', bend(S, { crossedRow: false }, 'Short of the row')],
  ['lineup landed', L], ['show landed', S], ['wall landed', W],
  ['show rough', bend(S, { padMiss: 9 }, 'Rough landing')],
  ['lineup no trick', bend(L, { rollDeg: 40, rotations: 0, padMiss: 5 }, 'No trick')],
  ['show held from GO (Node)', hold('show')],
  ['wall held from GO (Node)', hold('wall')],
];

describe('0442: the eyebrow never prints the verdict again, on any local line', () => {
  for (const [name, card] of BRANCHES) {
    it(name, () => {
      const { headline } = localWords(card), event = EVENT_NAME[courseOf(card)];
      expect(headline, card.verdict).toContain(event);
      expect(norm(headline), card.verdict).not.toBe(norm(card.verdict));
      // Stronger than the ticket: with the event's own name dropped too, the line still says more than the verdict.
      expect(echoesVerdict(headline, card), `${headline} / ${card.verdict}`).toBe(false);
      // Every number it prints is on the card.
      expect(checkWords(localWords(card), card, brief(card)), headline).toEqual([]);
    });
  }
});

describe('0442: a hang at the ledge that never lets go is called a hang, not a hesitation', () => {
  const CLIMB = /commit to the climb|hold go all the way|hesitation/i;
  for (const id of ['show', 'wall']) {
    it(`${id}: the held thumb's real card names the ledge and the hang, and none of the climb words`, () => {
      const card = hold(id);
      expect(card.verdict).toBe('Stalled on the wall');
      expect(card.facts.progressPct).toBeGreaterThanOrEqual(92);
      const w = localWords(card);
      expect(w.headline).toBe(`${EVENT_NAME[id]} · hung at the ledge`);
      expect(all(w)).toMatch(/ledge/i);
      expect(all(w)).toMatch(/let go/i);
      expect(all(w)).not.toMatch(CLIMB);
      expect(w.engineer).toContain(`${card.facts.progressPct}%`);
      expect(w.engineer).toContain(`${card.facts.height} m`);
    });
    it(`${id}: a stall at 40% keeps today's climb words`, () => {
      const card = bend(CARDS[id], { jumped: false, progressPct: 40 }, 'No climb');
      const w = localWords(card);
      expect(w.coordinator).toBe('Commit to the climb. Hold GO all the way to the ledge.');
      expect(w.designer).toBe('Hesitation reads from the grandstand.');
      expect(w.headline).toBe(`${EVENT_NAME[id]} · stopped at 40% of the curl`);
    });
  }
  it('the ledge is HANG_AT: 91% is still the climb, 92% is the hang', () => {
    expect(localWords(bend(W, { jumped: false, progressPct: 91 }, 'Stalled on the wall')).designer).toMatch(/hesitation/i);
    expect(localWords(bend(W, { jumped: false, progressPct: 92 }, 'Stalled on the wall')).designer).not.toMatch(/hesitation/i);
  });
});
