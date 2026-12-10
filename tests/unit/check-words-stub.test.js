// 0460: a judges' headline cut mid-stream never leaves its stub on the eyebrow. Production (73451f7) typed "Perfect Landing
// On" onto a Lineup sheet for 2.1 s before the game's line replaced "… On THE SHOW" (docs/critique/2026-12-10-1540). A live
// headline that has been cut as untrue is held whole, and one that ends on a preposition, article or "and" waits for its
// next word, so what the eyebrow shows is only ever nothing ("The panel") or a prefix of the line it finally shows.
import { describe, it, expect } from 'vitest';
import { faithfulWords, liveFaithful } from '../../src/check-words.js';
import { localWords } from '../../src/panel.js';
import { userPrompt } from '../../src/worker/ai/prompt.js';
import { createRun, stepRun } from '../../src/sim/run.js';
import { createAutopilot } from '../../src/sim/autopilot.js';
import { scoreRun } from '../../src/sim/judge.js';

const fly = (id) => {
  const run = createRun(id), ap = createAutopilot(id);
  while (run.phase !== 'done') stepRun(run, ap(run));
  return scoreRun(run.t, { assist: true });
};
const CARDS = { lineup: fly('lineup'), show: fly('show'), wall: fly('wall') };

// Every step of a headline streaming token by token (a token is a word with its leading space, as the stream sends it),
// with the call open, then the same headline once the engineer's remark has begun.
function steps(headline, card) {
  const toks = headline.match(/\s*\S+/g), brief = userPrompt(card), out = [];
  for (let n = 1; n <= toks.length; n++) {
    const head = toks.slice(0, n).join('');
    out.push(liveFaithful({ headline: head, engineer: '', coordinator: '', designer: '' }, card, brief, false).headline);
    out.push(liveFaithful({ headline: head + ' ', engineer: '', coordinator: '', designer: '' }, card, brief, false).headline);
  }
  out.push(liveFaithful({ headline, engineer: 'Sink', coordinator: '', designer: '' }, card, brief, false).headline);
  out.push(liveFaithful({ headline, engineer: 'Sink 0.8 m/s.', coordinator: 'Bold', designer: '' }, card, brief, false).headline);
  return out;
}
const final = (headline, card) =>
  faithfulWords({ headline, engineer: 'Clean.', coordinator: 'Good.', designer: 'Soft.' }, card, localWords, userPrompt(card)).words.headline;

describe('0460: a headline cut as untrue is held whole', () => {
  const CUT = [['lineup', 'Perfect Landing On THE SHOW'], ['lineup', 'Perfection on The Show'], ['wall', 'Soft landing on the Show']];
  for (const [c, h] of CUT) {
    it(`${c}: "${h}" never reaches the eyebrow, with the call open or once a remark has begun`, () => {
      expect(steps(h, CARDS[c])).toEqual(steps(h, CARDS[c]).map(() => ''));
      expect(final(h, CARDS[c])).toBe(localWords(CARDS[c]).headline);
    });
  }
  it('the same once the call is done (the final words then come from faithfulWords)', () => {
    const w = (h) => ({ headline: h, engineer: 'Clean.', coordinator: 'Good.', designer: 'Soft.' });
    expect(liveFaithful(w('Perfect Landing On THE SHOW'), CARDS.lineup, '', true).headline).toBe('');
    expect(liveFaithful(w('Soft landing on the Show'), CARDS.wall, '', true).headline).toBe('');
  });
});

describe('0460: every live headline is a prefix of the line finally shown', () => {
  const ROWS = {
    lineup: ['Perfect Landing On THE SHOW', 'Perfection on The Show', 'THE SHOW STUCK THE LANDING', 'A clean roll over the five', 'Stuck it over the five'],
    show: ['Perfect Landing On THE WALL', 'Over the row and down', 'PERFECT TEN FOR THE SHOW'],
    wall: ['A flawless vertical ascent', 'Soft landing on the Show', 'Hanging under the ledge'],
  };
  for (const [c, hs] of Object.entries(ROWS)) for (const h of hs) {
    it(`${c}: "${h}"`, () => {
      const fin = final(h, CARDS[c]).toLowerCase();
      for (const s of steps(h, CARDS[c])) if (s) expect(fin.startsWith(s.toLowerCase()), `"${s}" vs "${fin}"`).toBe(true);
    });
  }
  it('a kept line still types as it streams, and is never taken back once a remark begins', () => {
    const s = steps('A clean roll over the five', CARDS.lineup);
    expect(s).toContain('A clean roll');
    expect(s.at(-1)).toBe('A clean roll over the five');
    expect(s.at(-2)).toBe('A clean roll over the five');
    expect(s).not.toContain('A clean roll over');
  });
  it('a trailing preposition, article or "and" waits for its next word; a remark keeps its own hold', () => {
    const L = (h) => liveFaithful({ headline: h, engineer: '', coordinator: '', designer: '' }, CARDS.show, '', false).headline;
    expect(L('Over the row and do')).toBe('Over the row');
    expect(L('Over the row and down ')).toBe('Over the row and down');
    const E = (e) => liveFaithful({ headline: 'Over the row and down', engineer: e, coordinator: '', designer: '' }, CARDS.show, '', false).engineer;
    expect(E('Sink was soft on th')).toBe('Sink was soft on');
  });
});
