// 0382: the sheet's eyebrow never restates the verdict, whoever wrote it. The edge model's Show and Wall headlines were
// mostly the verdict again ("A PERFECT TEN PERFORMANCE" over "Perfect 10"; 5 of 6 on 2026-12-01). A headline that adds
// nothing to the verdict is swapped for the game's own line (0379's stunt name), as 0282/0372/0376 swap an untrue one.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { checkWords, faithfulWords, replacedLine, echoesVerdict } from '../../src/check-words.js';
import { localWords } from '../../src/panel.js';
import { EVENT_NAME } from '../../src/stunt-name.js';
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
const words = (headline) => ({ headline, engineer: 'Clean.', coordinator: 'Brave.', designer: 'Bold.', source: 'ai' });

const ECHOES = {
  show: ['THE SHOW PERFECT TEN', 'THE SHOW PERFECT TEN VERDICT', 'A PERFECT TEN PERFORMANCE', 'PERFECT TEN FOR THE SHOW', 'Perfect 10!'],
  wall: ['THE WALL PERFECT TEN', 'PERFECT TEN ON THE WALL', 'A PERFECT TEN ON THE WALL'],
  lineup: ['Stuck it on The Lineup', 'THE LINEUP STUCK IT'],
};
const KEPT = {
  wall: ['A FLAWLESS VERTICAL ASCENT'],
  show: ['A Flawless Display of Control'],
  lineup: ['Perfect Landing On The Lineup'],
};

describe('0382: the reference verdicts', () => {
  it('the Show and the Wall are a Perfect 10, the Lineup is Stuck it', () => {
    expect(CARDS.show.verdict).toBe('Perfect 10');
    expect(CARDS.wall.verdict).toBe('Perfect 10');
    expect(CARDS.lineup.verdict).toBe('Stuck it');
  });
});

describe('0382: a headline that only repeats the verdict is swapped', () => {
  for (const [id, lines] of Object.entries(ECHOES)) {
    const card = CARDS[id];
    for (const line of lines) {
      it(`${id}: "${line}"`, () => {
        expect(echoesVerdict(line, card)).toBe(true);
        const out = faithfulWords(words(line), card, localWords, userPrompt(card));
        expect(out.replaced).toEqual(['headline']);
        expect(out.reasons).toEqual(['echo']);
        expect(out.words.headline).toBe(localWords(card).headline);
        expect(out.words.headline).toContain(EVENT_NAME[id]);
        expect(out.words.headline.toLowerCase()).not.toBe(card.verdict.toLowerCase());
        // The judges' remarks are the model's still.
        expect(out.words.engineer).toBe('Clean.');
      });
    }
  }
});

describe('0382: a headline that says something is kept', () => {
  for (const [id, lines] of Object.entries(KEPT)) {
    const card = CARDS[id];
    for (const line of lines) {
      it(`${id}: "${line}"`, () => {
        expect(echoesVerdict(line, card)).toBe(false);
        const out = faithfulWords(words(line), card, localWords, userPrompt(card));
        expect(out.replaced).toEqual([]);
        expect(out.words.headline).toBe(line);
      });
    }
  }
  it('only the headline is read this way: a judge who says "Perfect 10." keeps it', () => {
    const card = CARDS.show;
    expect(checkWords({ ...words('A Flawless Display of Control'), engineer: 'Perfect 10.' }, card, userPrompt(card))).toEqual([]);
  });
  it('the game\'s own headline never echoes, on any reference', () => {
    for (const [id, card] of Object.entries(CARDS)) expect(echoesVerdict(localWords(card).headline, card), id).toBe(false);
  });
  it('an empty headline is not an echo (nothing is shown to repeat)', () => {
    expect(echoesVerdict('', CARDS.show)).toBe(false);
    expect(echoesVerdict(undefined, CARDS.show)).toBe(false);
  });
});

describe('0382: the receipt says why', () => {
  it('one echoed headline', () => {
    expect(replacedLine(1, ['echo'])).toBe('1 remark replaced with the game’s own line: it only repeated the verdict');
  });
  it('an echo with an untrue remark', () => {
    expect(replacedLine(2, ['echo', 'number'])).toBe('2 remarks replaced with the game’s own lines: they repeated the verdict or said what the run didn’t do');
    expect(replacedLine(2, ['echo', 'event'])).toBe('2 remarks replaced with the game’s own lines: they got the run wrong');
  });
});

describe('0382: an echo is swapped only for a line that says more', () => {
  const bend = (card, facts, verdict) => ({ ...card, verdict, facts: { ...card.facts, ...facts } });
  it('a wreck\'s own headline is "Wrecked" too, so "WRECKED!" is kept and nothing is receipted', () => {
    const card = bend(CARDS.lineup, { damagePct: 66 }, 'Wrecked');
    expect(localWords(card).headline).toBe('Wrecked');
    const out = faithfulWords(words('WRECKED!'), card, localWords, userPrompt(card));
    expect(out.replaced).toEqual([]);
    expect(out.words.headline).toBe('WRECKED!');
  });
  it('a rough Show landing that echoes is swapped for the stunt', () => {
    const card = bend(CARDS.show, { padMiss: 9 }, 'Rough landing');
    const out = faithfulWords(words('A ROUGH LANDING ON THE SHOW'), card, localWords, userPrompt(card));
    expect(out.reasons).toEqual(['echo']);
    expect(out.words.headline).toBe('The Show · over the row');
  });
});

// The edge model's sets for the Show and the Wall on 2026-11-18 (12 of 12 headlines were the verdict again).
const SAMPLE = readFileSync(new URL('../../docs/critique/2026-11-18-0936/judge-sample.txt', import.meta.url), 'utf8')
  .trim().split('\n').map((l) => { const m = /^(\w+) (\d+) 200 (.*)$/.exec(l); return { course: m[1], i: +m[2], words: JSON.parse(m[3]) }; });
describe('0382: the 2026-11-18 production sample', () => {
  it('every headline is swapped for the stunt, and only the headline', () => {
    expect(SAMPLE).toHaveLength(12);
    for (const s of SAMPLE) {
      const card = CARDS[s.course], out = faithfulWords(s.words, card, localWords, userPrompt(card));
      expect(out.replaced, `${s.course} ${s.i} ${s.words.headline}`).toEqual(['headline']);
      expect(out.words.headline).toBe(localWords(card).headline);
    }
  });
});
