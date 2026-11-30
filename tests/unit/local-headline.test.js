// 0379: when the game's own headline stands (the panel is local, or a remark was swapped under 0282/0372/0376), a landed
// card's sheet names the stunt (stunt-name.js, what the share card headlines) instead of repeating the verdict: the sheet
// read "STUCK IT" over "Stuck it". Every other local headline (splash, wreck, contact, no jump, a flip…) is its own line
// already and stays exactly as it was.
import { describe, it, expect } from 'vitest';
import { localWords } from '../../src/panel.js';
import { faithfulWords, checkWords } from '../../src/check-words.js';
import { stuntName, EVENT_NAME } from '../../src/stunt-name.js';
import { userPrompt, SYSTEM } from '../../src/worker/ai/prompt.js';
import { createRun, stepRun } from '../../src/sim/run.js';
import { createAutopilot } from '../../src/sim/autopilot.js';
import { scoreRun } from '../../src/sim/judge.js';

const fly = (id) => {
  const run = createRun(id), ap = createAutopilot(id);
  while (run.phase !== 'done') stepRun(run, ap(run));
  return scoreRun(run.t, { assist: true });
};
const CARDS = { lineup: fly('lineup'), show: fly('show'), wall: fly('wall') };
const bend = (card, facts, verdict = card.verdict) => ({ ...card, verdict, facts: { ...card.facts, ...facts } });
const words = (headline) => ({ headline, engineer: 'Clean.', coordinator: 'Brave.', designer: 'Bold.', source: 'ai' });

describe('0379: a landed card\'s local headline is the stunt, not the verdict', () => {
  for (const [id, card] of Object.entries(CARDS)) {
    it(`${id}: never the verdict, and names ${EVENT_NAME[id]}`, () => {
      const { headline } = localWords(card);
      expect(headline.toLowerCase()).not.toBe(card.verdict.toLowerCase());
      expect(headline).toContain(EVENT_NAME[id]);
      expect(headline.startsWith(stuntName(card, { short: true }))).toBe(true);
    });
    it(`${id}: the stunt name says nothing the card (or the brief: "five parked EVs") didn't make`, () => {
      expect(checkWords(localWords(card), card, `${SYSTEM}\n${userPrompt(card)}`)).toEqual([]);
    });
    it(`${id}: the headline never contains the verdict, on the mark or off it`, () => {
      for (const padMiss of [0.5, 1.9, 2.1, 6]) {
        const c = bend(card, { padMiss });
        expect(localWords(c).headline.toLowerCase(), `${padMiss}`).not.toContain(c.verdict.toLowerCase());
        expect(localWords(c).headline.endsWith(' · on the mark'), `${padMiss}`).toBe(padMiss <= 2);
      }
    });
  }

  it('the reference lines, as the sheet now opens', () => {
    expect(localWords(CARDS.lineup).headline).toBe('The Lineup · 360 · over five · on the mark');
    expect(localWords(CARDS.show).headline).toMatch(/^The Show · /);
    expect(localWords(CARDS.wall).headline).toBe('The Wall · hang 5.2 s');
  });

  it('0376\'s swap on the Lineup reference no longer reads "Stuck it" under "STUCK IT"', () => {
    const card = CARDS.lineup;
    const out = faithfulWords(words('Perfect Landing on The Show'), card, localWords, userPrompt(card));
    expect(out.reasons).toContain('event');
    expect(out.words.headline.toLowerCase()).not.toBe('stuck it');
    expect(out.words.headline.toLowerCase()).not.toBe(card.verdict.toLowerCase());
    expect(out.words.headline).toContain('The Lineup');
  });

  it('a landed card with a verdict short of a clean stick still names the stunt', () => {
    const rough = bend(CARDS.show, { padMiss: 9 }, 'Rough landing');
    expect(localWords(rough).headline).toBe(stuntName(rough, { short: true }));
    expect(localWords(rough).headline).toBe('The Show · over the row');
  });

  it('a Lineup landing with no roll names the event and the carry ("No trick" stays the verdict under it)', () => {
    const flat = bend(CARDS.lineup, { rollDeg: 40, rotations: 0, padMiss: 5 }, 'No trick');
    expect(localWords(flat).headline).toBe('The Lineup · over five');
  });
});

describe('0379: every other local headline is unchanged', () => {
  const L = CARDS.lineup, S = CARDS.show, W = CARDS.wall;
  const cases = [
    ['splash', bend(S, { splash: true, splashKmh: 40 }), 'Splash'],
    ['wrecked', bend(L, { damagePct: 66 }), 'Wrecked'],
    ['lineup into the row', bend(L, { jumped: false, contact: true }, 'Contact'), 'Into the row'],
    ['lineup no jump', bend(L, { jumped: false, contact: false }, 'No jump'), 'No jump recorded'],
    ['lineup contact', bend(L, { contact: true }, 'Contact'), 'Contact with the lineup'],
    ['lineup flipped', bend(L, { flipped: true, crashed: true }, 'Crash'), 'Over the bar, off its wheels'],
    ['wall off the side', bend(W, { fellOff: true }, 'Fell off the wall'), 'Off the side of the deck'],
    ['wall stalled', bend(W, { jumped: false, progressPct: 80 }, 'Stalled on the wall'), 'Stalled on the wall'],
    ['wall no climb', bend(W, { jumped: false, progressPct: 20 }, 'No climb'), 'No climb'],
    ['wall on the deck', bend(W, { landedOnRamp: true }, 'Came down on the deck'), 'Came down on the deck'],
    ['wall down', bend(W, { crashed: true }, 'Crash'), 'Down, not done'],
    ['show contact', bend(S, { contact: true }, 'Contact'), 'Contact with the row'],
    ['show short', bend(S, { crossedRow: false }, 'Short of the row'), 'Short of the row'],
  ];
  for (const [name, card, want] of cases) it(name, () => expect(localWords(card).headline).toBe(want));

  it('a verdict that names what went wrong stays the headline (never a stunt name over a miss)', () => {
    const rolled = bend(L, {}, 'Rolled over');
    expect(localWords(rolled).headline).toBe('Rolled over');
  });
});

describe('0379: the Lineup\'s row is five, and nothing else is', () => {
  const said = (coordinator) => ({ headline: 'Clean.', engineer: 'Clean.', coordinator, designer: 'Bold.' });
  it('a bare five passes on the Lineup (the brief says "five parked EVs"); six or "5 m" does not', () => {
    const card = CARDS.lineup, brief = userPrompt(card);
    expect(checkWords(said('Over all five.'), card, brief)).toEqual([]);
    expect(checkWords(said('Over all six.'), card, brief)).toEqual(['coordinator']);
    expect(checkWords(said('A 5 m apex.'), card, brief)).toEqual(['coordinator']);
  });
  it('the allowance is the Lineup\'s alone: a bare five on a Wall or Show card with no five on it still fails', () => {
    for (const course of ['wall', 'show']) expect(checkWords(said('Five flips.'), { verdict: 'Clean', total: 80, facts: { course, height: 20 } }, ''), course).toEqual(['coordinator']);
    expect(checkWords(said('Five flips.'), { verdict: 'Clean', total: 80, facts: { apexOverRoof: 3, height: 20 } }, '')).toEqual([]);
  });
});
