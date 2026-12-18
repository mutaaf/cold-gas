// 0458: a judges' headline that names nothing on the run ("THE PANEL", the fallback model's Wall headline over a first
// visit's 87.0 "Stuck it", critic 2026-12-09 08:00) is swapped for the game's own line, which names the event and what
// was flown. The echo (0382, 0448), praise-only (0451) and wrong-event (0376) swaps all let it through.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { faithfulWords, liveFaithful, replacedLine, namesNothing, echoesVerdict, checkWords } from '../../src/check-words.js';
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
const stuck = (card) => ({ ...card, verdict: 'Stuck it' });
const words = (headline) => ({ headline, engineer: 'Clean.', coordinator: 'Brave.', designer: 'Bold.', source: 'ai' });
const shown = (line, card) => faithfulWords(words(line), card, localWords, userPrompt(card));

// The critic's own reading of "names something" (docs/critique/2026-12-09-0800/headline-all.mjs.txt).
const CRITIC_FLOWN = /\b(show|wall|lineup|line-up|row|roofs?|evs?|ledge|curl|climb\w*|hang\w*|hung|inverted|upside|release\w*|carr\w*|ascent|descent|vertical|roll\w*|turns?|360|flip\w*|kickflip|barrel|semi|truck|tank|splash\w*|mark|rings?|pad|dot|touchdown|landing|landed|air|thrust\w*|jets?|nitrogen|gas|boost\w*|brak\w*|g)\b/i;

const EMPTY = ['THE PANEL', 'THE JUDGES', 'OUR VERDICT', 'THE RESULTS ARE IN', 'TONIGHT’S STUNT', "TONIGHT'S STUNT", 'The Panel'];
const KEEP = ['PERFECTION ON THE CONCRETE CURL', 'A FLAWLESS VERTICAL ASCENT', 'OVER THE ROW, WITH ROOM TO SPARE'];

describe('0458: a landed card\'s headline that names nothing is swapped for the game\'s line', () => {
  for (const id of ['wall', 'show']) {
    for (const card of [CARDS[id], stuck(CARDS[id])]) {
      for (const line of EMPTY) {
        it(`${id} "${card.verdict}": "${line}"`, () => {
          expect(card.facts.landed ?? true).toBeTruthy();
          expect(namesNothing(line, card)).toBe(true);
          const out = shown(line, card);
          expect(out.replaced).toEqual(['headline']);
          expect(out.reasons).toEqual(['empty']);
          expect(out.words.headline).toBe(localWords(card).headline);
          expect(out.words.headline).toMatch(CRITIC_FLOWN);
          // The judges' remarks are the model's still.
          expect(out.words.engineer).toBe('Clean.');
        });
      }
    }
  }
  it('the Wall\'s "THE PANEL" reads as the hang', () => {
    expect(shown('THE PANEL', CARDS.wall).words.headline).toMatch(/^The Wall · hang \d/);
  });
  it('it is not a lie: the untruth check (checkWords) still passes it, only the sheet swaps it', () => {
    expect(checkWords(words('THE PANEL'), CARDS.wall, userPrompt(CARDS.wall))).toEqual([]);
    expect(echoesVerdict('THE PANEL', CARDS.wall)).toBe(false);
  });
});

describe('0458: a headline that names the event, something flown or a number is kept', () => {
  for (const id of ['wall', 'show']) {
    for (const card of [CARDS[id], stuck(CARDS[id])]) {
      for (const line of KEEP) {
        it(`${id} "${card.verdict}": "${line}"`, () => {
          expect(namesNothing(line, card)).toBe(false);
          expect(shown(line, card).replaced).toEqual([]);
        });
      }
    }
  }
  it('the 0382/0448/0451 keeps', () => {
    const s = stuck(CARDS.show);
    for (const [line, card] of [['A Flawless Display of Control', CARDS.show], ['A FLAWLESS VERTICAL ASCENT', CARDS.wall], ['A Kickflip Over Five', CARDS.lineup],
      ['A MASTERFUL HIGH STAKES FLIGHT', CARDS.lineup], ['A PERFECT DESCENT', s], ['A SUCCESSFUL CARRY OVER THE ROW', s], ['A STICKER-CLEAN CARRY OVER THE ROW', s],
      ['A COMET OVER THE ROW', s], ['A COMMANDING CLIMB', s], ['A STUNNING CARRY OVER THE ROW', s], ['AN IMPRESSIVE HANG AT THE LEDGE', s], ['A SPECTACULAR 360', s],
      ['A SOLID HANG AT THE LEDGE', s], ['SUCCESSFUL COMPLETION OF A 360', s], ['A PERFECT RUN-UP AND A CLEAN CARRY', s], ['OVER AND UNDER', s]]) {
      expect(namesNothing(line, card), line).toBe(false);
      expect(shown(line, card).replaced, line).toEqual([]);
    }
  });
  it('a wreck\'s headline that names the crash is kept', () => {
    const wreck = { ...CARDS.wall, verdict: 'Wrecked', facts: { ...CARDS.wall.facts, damagePct: 70 } };
    for (const line of ['TOTAL CARNAGE', 'METAL MEETS CONCRETE', 'A CRUMPLED FINISH', 'WRITTEN OFF']) expect(namesNothing(line, wreck), line).toBe(false);
  });
  it('the Lineup by any spelling names the event; marks alone name nothing', () => {
    for (const line of ['THE LINE UP', 'THE LINE-UP', 'THE LINEUP']) expect(namesNothing(line, CARDS.lineup), line).toBe(false);
    for (const line of ['🔥🔥🔥', '—', '!!!']) {
      expect(namesNothing(line, CARDS.lineup), line).toBe(true);
      expect(shown(line, CARDS.lineup).reasons, line).toEqual(['empty']);
    }
    for (const line of ['THE G.O.A.T.', 'HIGHLY RECOMMENDED']) expect(namesNothing(line, CARDS.wall), line).toBe(true);
    for (const line of ['DEFYING PHYSICS', 'A WILD RIDE', 'CLIFFHANGER', 'SHOWSTOPPER', 'OFF THE LEDGES', 'A NOSE DIVE', 'TOTALED']) expect(namesNothing(line, CARDS.wall), line).toBe(false);
  });
  it('an empty headline, or a card with no facts, is never read', () => {
    expect(namesNothing('', CARDS.wall)).toBe(false);
    expect(namesNothing(undefined, CARDS.wall)).toBe(false);
    expect(namesNothing('THE PANEL', { verdict: 'Perfect 10' })).toBe(false);
  });
  it('the game\'s own headline always names something, on every verdict', () => {
    const VERDICTS = ['Perfect 10', 'Stuck it', 'Clean', 'Rough landing', 'Off the mark', 'Soft landing', 'Survived', 'Rolled over', 'Crash', 'Contact', 'Wrecked', 'Splash', 'No jump', 'Short of the row', 'Fell off the wall', 'Stalled on the wall', 'No climb', 'Came down on the deck', 'No trick'];
    for (const [id, card] of Object.entries(CARDS)) for (const verdict of VERDICTS) {
      const own = localWords({ ...card, verdict }).headline;
      expect(namesNothing(own, { ...card, verdict }), `${id} ${verdict}: ${own}`).toBe(false);
    }
  });
});

describe('0458: the docked strip and the receipt', () => {
  const card = CARDS.wall;
  const live = (w, done = false) => liveFaithful({ headline: '', engineer: '', coordinator: '', designer: '', ...w }, card, userPrompt(card), done).headline;
  it('once closed, "THE PANEL" is held off the eyebrow (the game\'s line goes there)', () => {
    expect(live({ headline: 'THE PANEL', engineer: 'Sink' })).toBe('');
    expect(live({ headline: 'THE PANEL' }, true)).toBe('');
  });
  it('while it streams, a headline that names nothing is never typed and then taken back (self-review)', () => {
    for (const line of [...EMPTY, 'WHAT A NIGHT FOR EVERYONE', 'PERFECTION ON THE CONCRETE CURL', 'A FLAWLESS VERTICAL ASCENT', 'A HANG AT THE LEDGE']) {
      const seen = [];
      for (let i = 1; i <= line.length; i++) seen.push(live({ headline: line.slice(0, i) }));
      seen.push(live({ headline: line, engineer: 'x' }), live({ headline: line, engineer: 'x' }, true));
      for (let i = 1; i < seen.length; i++) if (seen[i - 1]) expect(seen[i].startsWith(seen[i - 1]), `${line}: ${seen[i - 1]} → ${seen[i]}`).toBe(true);
    }
  });
  it('a headline that names something types as before', () => {
    expect(live({ headline: 'PERFECTION ON THE CONCRETE CURL', engineer: 'x' }, true)).toBe('PERFECTION ON THE CONCRETE CURL');
  });
  it('the receipt says why', () => {
    expect(replacedLine(1, ['empty'])).toBe('1 remark replaced with the game’s own line: it said nothing about the run');
    expect(replacedLine(2, ['empty', 'number'])).toBe('2 remarks replaced with the game’s own lines: they said nothing about the run or what it didn’t do');
    expect(replacedLine(2, ['empty', 'event'])).toBe('2 remarks replaced with the game’s own lines: they got the run wrong');
  });
});

// Production's judges on 2026-12-09 (docs/critique/2026-12-09-0800/headline-all.out.txt): 30 headlines on the three
// reference runs, plus the live Wall's "THE PANEL". Every headline the sheet shows names the event or something flown.
const ALL = readFileSync(new URL('../../docs/critique/2026-12-09-0800/headline-all.out.txt', import.meta.url), 'utf8')
  .trim().split('\n').map((l) => JSON.parse(l)).filter((r) => 'i' in r);
describe('0458: the 2026-12-09 production sample', () => {
  it('every headline shown names the event or something flown', () => {
    expect(ALL).toHaveLength(30);
    for (const r of [...ALL, { course: 'wall', headline: 'THE PANEL' }]) {
      const card = CARDS[r.course], out = shown(r.headline, card);
      expect(out.words.headline, `${r.course}: ${r.headline}`).toMatch(CRITIC_FLOWN);
    }
  });
  it('"PERFECTION ON THE CONCRETE CURL" is the one kept, as before', () => {
    const kept = ALL.filter((r) => shown(r.headline, CARDS[r.course]).replaced.length === 0).map((r) => r.headline);
    expect(kept).toEqual(['PERFECTION ON THE CONCRETE CURL']);
  });
});

// 0458 bounce 1 (critic 2026-12-10 04:00): the live "THE PANEL" was the sheet's placeholder, left up because the judge's
// reply had no HEADLINE line at all (parseWords makes it ''). An empty, blank or missing model headline is filled from the
// card's own line, with reason 'empty'. And a headline whose only content is the card's own event name plus praise
// ("Simply Perfect: THE SHOW") names nothing flown: it is swapped too.
describe('0458 bounce: a reply with no headline never leaves the placeholder up', () => {
  for (const id of ['wall', 'show']) {
    for (const card of [CARDS[id], stuck(CARDS[id])]) {
      for (const [label, line] of [['empty', ''], ['blank', '   '], ['undefined', undefined]]) {
        it(`${id} "${card.verdict}": ${label}`, () => {
          const out = shown(line, card);
          expect(out.replaced).toEqual(['headline']);
          expect(out.reasons).toEqual(['empty']);
          expect(out.words.headline).toBe(localWords(card).headline);
          expect(out.words.headline).toMatch(CRITIC_FLOWN);
          expect(out.words.engineer).toBe('Clean.');
        });
      }
    }
  }
  it('the Wall\'s missing headline reads as the hang, and the receipt says why', () => {
    const out = shown('', CARDS.wall);
    expect(out.words.headline).toMatch(/^The Wall · hang \d/);
    expect(replacedLine(out.replaced.length, out.reasons)).toBe('1 remark replaced with the game’s own line: it said nothing about the run');
  });
  it('a missing headline beside a remark that lies is filled too, the lie still swapped', () => {
    const out = faithfulWords({ ...words(''), coordinator: 'That thirty-six second hang under the ledge was pure nerve.' }, CARDS.wall, localWords, userPrompt(CARDS.wall));
    expect(out.replaced).toEqual(['headline', 'coordinator']);
    expect(out.reasons).toEqual(['empty', 'number']);
    expect(out.words.headline).toBe(localWords(CARDS.wall).headline);
  });
});

describe('0458 bounce: the card\'s own event name plus praise names nothing flown', () => {
  const s = stuck(CARDS.show);
  const PRAISE = ['Brilliance Amid THE SHOW', 'Excellence Beneath THE SHOW', 'Sheer Perfection, THE SHOW', 'Simply Perfect: THE SHOW'];
  for (const card of [CARDS.show, s]) {
    for (const line of PRAISE) {
      it(`show "${card.verdict}": "${line}"`, () => {
        expect(echoesVerdict(line, card)).toBe(false);
        expect(namesNothing(line, card)).toBe(true);
        const out = shown(line, card);
        expect(out.reasons).toEqual(['empty']);
        expect(out.words.headline).toBe(localWords(card).headline);
      });
    }
  }
  it('on the Wall and the Lineup, their own name plus praise is swapped too', () => {
    expect(shown('Simply Perfect: THE WALL', CARDS.wall).reasons).toEqual(['empty']);
    expect(shown('Sheer Brilliance on THE LINEUP', CARDS.lineup).reasons).toEqual(['empty']);
  });
  it('the event\'s name beside something flown is kept, and an idiom is not the name', () => {
    for (const [line, card] of [['THE SHOW: A 360 OVER THE ROW', s], ['THE WALL: A HANG AT THE LEDGE', CARDS.wall], ['A Kickflip on THE LINEUP', CARDS.lineup],
      ['PERFECTION ON THE CONCRETE CURL', CARDS.wall], ['A FLAWLESS VERTICAL ASCENT', CARDS.wall], ['OVER THE ROW, WITH ROOM TO SPARE', s], ['SHOWSTOPPER', s], ['UP THE WALL', CARDS.wall]]) {
      expect(namesNothing(line, card), line).toBe(false);
      expect(shown(line, card).replaced, line).toEqual([]);
    }
  });
  it('a bare "down" or "let go" is praise, not something flown (self-review)', () => {
    for (const line of ['Hands Down Brilliant', 'Simply Perfect, Hands Down', 'Shut It Down', 'Down to the Wire', 'Let Go of Doubt', 'THE SHOW, HANDS DOWN']) {
      expect(shown(line, s).reasons, line).toEqual(['empty']);
      expect(shown(line, CARDS.wall).replaced, line).toEqual(['headline']);
    }
  });
  it('a wreck with no headline gets its own line too', () => {
    const wreck = { ...CARDS.wall, verdict: 'No climb', facts: { ...CARDS.wall.facts, jumped: false, progressPct: 0 } };
    const out = shown('', wreck);
    expect(out.reasons).toEqual(['empty']);
    expect(out.words.headline).toBe(localWords(wreck).headline);
  });
});
