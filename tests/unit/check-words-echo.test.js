// 0382: the sheet's eyebrow never restates the verdict, whoever wrote it. The edge model's Show and Wall headlines were
// mostly the verdict again ("A PERFECT TEN PERFORMANCE" over "Perfect 10"; 5 of 6 on 2026-12-01). A headline that adds
// nothing to the verdict is swapped for the game's own line (0379's stunt name), as 0282/0372/0376 swap an untrue one.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { checkWords, faithfulWords, liveFaithful, replacedLine, echoesVerdict } from '../../src/check-words.js';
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
  lineup: ['A Kickflip Over Five'],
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
  // 0442: a wreck's own headline was "Wrecked" too, so "WRECKED!" was kept. The game's line now says where it happened.
  it('a wreck\'s own headline says more than "Wrecked", so "WRECKED!" is swapped for it', () => {
    const card = bend(CARDS.lineup, { damagePct: 66 }, 'Wrecked');
    expect(localWords(card).headline).toBe('The Lineup · written off on landing');
    const out = faithfulWords(words('WRECKED!'), card, localWords, userPrompt(card));
    expect(out.replaced).toEqual(['headline']);
    expect(out.reasons).toEqual(['echo']);
    expect(out.words.headline).toBe('The Lineup · written off on landing');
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
    // The sample was written for the cards of the reference flights before 0483 steered them onto their marks, and the
    // engineer quotes their touchdowns (1.5 m off, wheels within 4 ms): read it against those cards' own facts.
    const was = {
      show: { brakeG: 3, brakeH: 2.3, pitchDeg: 14, tiltDeg: 1.1, headingDeg: 6.5, wheelSpreadMs: 58, padMiss: 1.5, airPct: 48 },
      wall: { maxG: 3.3, brakeH: 3.4, tiltDeg: 0.1, headingDeg: 6.8, wheelSpreadMs: 4, padMiss: 3.5, airPct: 44 },
    };
    const asSampled = { ...CARDS, show: { ...CARDS.show, facts: { ...CARDS.show.facts, ...was.show } }, wall: { ...CARDS.wall, facts: { ...CARDS.wall.facts, ...was.wall } } };
    for (const s of SAMPLE) {
      const card = asSampled[s.course], out = faithfulWords(s.words, card, localWords, userPrompt(card));
      expect(out.replaced, `${s.course} ${s.i} ${s.words.headline}`).toEqual(['headline']);
      expect(out.words.headline).toBe(localWords(card).headline);
    }
  });
});

describe('0382: the docked phone sheet never types the echo while the call streams', () => {
  const card = CARDS.show;
  const live = (w, done = false) => liveFaithful({ headline: '', engineer: '', coordinator: '', designer: '', ...w }, card, userPrompt(card), done).headline;
  it('every prefix of an echo is held, while it streams and once it is closed', () => {
    const line = 'THE SHOW PERFECT TEN';
    for (let i = 1; i <= line.length; i++) expect(live({ headline: line.slice(0, i) }), line.slice(0, i)).toBe('');
    expect(live({ headline: line, engineer: 'Sink' })).toBe('');
    expect(live({ headline: line }, true)).toBe('');
    expect(live({ headline: 'A PERFECT TEN PERFORMANCE', engineer: 'Sink rate' })).toBe('');
  });
  it('a headline that says something types as before', () => {
    expect(live({ headline: 'A FLAWLESS DISPLAY OF' })).toBe('A FLAWLESS DISPLAY');
    // 0460: a remark has begun, so the headline's line has ended (parseWords reads ENGINEER only after its newline): its
    // last word has landed and shows; it used to wait for done, leaving "A Flawless Display of" up while the remarks streamed.
    expect(live({ headline: 'A Flawless Display of Control', engineer: 'x' })).toBe('A Flawless Display of Control');
    expect(live({ headline: 'A Flawless Display of Contr' })).toBe('A Flawless Display');   // still open: "of" waits for its word
    expect(live({ headline: 'A Flawless Display of Control', engineer: 'x' }, true)).toBe('A Flawless Display of Control');
    expect(live({ headline: 'A PERFECT DESCENT' }, true)).toBe('A PERFECT DESCENT');
  });
});

describe('0382: more ways to write the verdict again', () => {
  it('"10/10", "10.0" and "from" read as the verdict', () => {
    for (const l of ['Perfect 10/10', 'Perfect 10.0', 'A Perfect Ten From The Show', 'PERFECT 10 / 10']) expect(echoesVerdict(l, CARDS.show), l).toBe(true);
  });
  it('a card with no facts is never read (nothing to swap in)', () => {
    expect(echoesVerdict('Perfect 10', { verdict: 'Perfect 10' })).toBe(false);
  });
  it('an echo beside an untrue remark: both swapped, the receipt names both', () => {
    const card = CARDS.show;
    const out = faithfulWords({ ...words('PERFECT TEN'), coordinator: 'A thirty-six second hang.' }, card, localWords, userPrompt(card));
    expect(out.replaced).toEqual(['headline', 'coordinator']);
    expect(replacedLine(2, out.reasons)).toMatch(/repeated the verdict or said what the run didn’t do$/);
  });
});

// 0448: an eyebrow that only adds a verb or another form of the verdict's word is the verdict twice too. Production's
// first-visit Show landings read "THE SHOW STUCK THE LANDING" over "Stuck it" (docs/critique/2026-12-05-2130/
// echo-check.out.txt, 5 of 5 kept). Tested as "holds the verdict", not "equals it" (LESSONS 2026-11-30).
describe('0448: a headline that holds the verdict is swapped, not only one that equals it', () => {
  const bend = (card, facts, verdict) => ({ ...card, verdict, facts: { ...card.facts, ...facts } });
  const B = {
    stuck: bend(CARDS.show, {}, 'Stuck it'),
    perfect: CARDS.show,
    stall: bend(CARDS.show, { jumped: false, progressPct: 95 }, 'Stalled on the wall'),
    rough: bend(CARDS.show, { padMiss: 9 }, 'Rough landing'),
  };
  const SWAP = [
    ['THE SHOW STUCK THE LANDING', B.stuck],
    ['THE SHOW DELIVERS PERFECT TEN', B.perfect],
    ['THE SHOW PERFECTION', B.perfect],
    ['THE SHOW STALLS ON WALL', B.stall],
    ['THE SHOW STALL FAILURE', B.stall],
    ['ROUGH LANDING AFTER', B.rough],
    // Self-review: "it" on either side, a possessive event name, "-es" and irregular verbs.
    ['THE SHOW STUCK IT CLEAN', B.stuck],
    ["THE SHOW'S PERFECTION", B.perfect],
    ['THE SHOW’S PERFECT 10 RUN', B.perfect],
    ['THE SHOW STICKS THE LANDING', B.stuck],
    ['THE LINEUP CRASHES', bend(CARDS.lineup, { crashed: true }, 'Crash')],
    ['THE LINEUPS STUCK THE LANDING', CARDS.lineup],
  ];
  for (const [line, card] of SWAP) {
    it(`swapped: "${line}" over "${card.verdict}"`, () => {
      expect(echoesVerdict(line, card)).toBe(true);
      const out = faithfulWords(words(line), card, localWords, userPrompt(card));
      expect(out.replaced).toEqual(['headline']);
      expect(out.reasons).toEqual(['echo']);
      expect(out.words.headline).toBe(localWords(card).headline);
      expect(echoesVerdict(out.words.headline, card)).toBe(false);
    });
  }
  const KEEP = [
    ['A FLAWLESS DISPLAY OF CONTROL', B.perfect],
    ['A FLAWLESS VERTICAL ASCENT', CARDS.wall],
    ['A FLAWLESS VERTICAL ASCENT', B.perfect],
    // ['PERFECT LANDING ON THE LINEUP', CARDS.lineup] was kept here; 0451 swaps praise-only headlines (see below).
    ['A MASTERFUL HIGH STAKES FLIGHT', B.stuck],
    ['A MASTERFUL HIGH STAKES FLIGHT', CARDS.lineup],
    ['A PERFECT DESCENT', B.perfect],
  ];
  for (const [line, card] of KEEP) {
    it(`kept: "${line}" over "${card.verdict}"`, () => {
      expect(echoesVerdict(line, card)).toBe(false);
      expect(faithfulWords(words(line), card, localWords, userPrompt(card)).replaced).toEqual([]);
    });
  }
  it('on the Lineup a streaming "LINE" waits for its next word (it may be "LINE UP"), so a shown line is never taken back', () => {
    const card = CARDS.lineup, line = 'A BOLD LINE UP STUCK IT';
    const live = (h) => liveFaithful({ headline: h, engineer: '', coordinator: '', designer: '' }, card, userPrompt(card)).headline;
    const seen = [];
    for (let i = 1; i <= line.length; i++) seen.push(live(line.slice(0, i)));
    for (let i = 1; i < seen.length; i++) if (seen[i - 1]) expect(seen[i].startsWith(seen[i - 1]), `${seen[i - 1]} → ${seen[i]}`).toBe(true);
  });
  it('no local headline is an echo of its own verdict, on any branch', () => {
    const VERDICTS = ['Perfect 10', 'Stuck it', 'Clean', 'Rough landing', 'Off the mark', 'Soft landing', 'Survived', 'Rolled over', 'Crash', 'Contact', 'Wrecked', 'Splash', 'No jump', 'Short of the row', 'Fell off the wall', 'Stalled on the wall', 'No climb', 'Came down on the deck', 'No trick'];
    for (const [id, card] of Object.entries(CARDS)) for (const verdict of VERDICTS) {
      const c = bend(card, {}, verdict), own = localWords(c).headline;
      expect(echoesVerdict(own, c), `${id} ${verdict}: ${own}`).toBe(false);
    }
  });
  it('the docked strip never types "THE SHOW STUCK THE LANDING", while it streams or once closed', () => {
    const card = B.stuck, line = 'THE SHOW STUCK THE LANDING';
    const live = (w, done = false) => liveFaithful({ headline: '', engineer: '', coordinator: '', designer: '', ...w }, card, userPrompt(card), done).headline;
    for (let i = 1; i <= line.length; i++) expect(live({ headline: line.slice(0, i) }), line.slice(0, i)).toBe('');
    expect(live({ headline: line, engineer: 'Sink' })).toBe('');
    expect(live({ headline: line }, true)).toBe('');
    // A line that says more still types, once it has said it.
    expect(live({ headline: 'A MASTERFUL HIGH STAKES FLIGHT', engineer: 'x' }, true)).toBe('A MASTERFUL HIGH STAKES FLIGHT');
    // One added word may still become "DELIVERS PERFECT TEN", so it waits for a second.
    expect(live({ headline: 'A MASTERFUL HIGH' })).toBe('');
    expect(live({ headline: 'A MASTERFUL HIGH STAKES' })).toBe('A MASTERFUL HIGH');
  });
});

// 0451: a headline that only says the stunt worked is the verdict in other words. Production's judges on a "Stuck it"
// Show over the row let through "THE SHOW SUCCESSFUL COMPLETION", "THE SHOW SUCCESSFUL LANDING" and "Perfect Execution
// of THE SHOW" (docs/critique/2026-12-07-0800/headline-probe.out.txt), and a newcomer's sheet read "THE SHOW SUCCESSFUL
// STUNT" (follow/99-sheet.jpg). Every word left is praise or a result: swapped for what was flown.
describe('0451: a headline that only praises is swapped for what was flown', () => {
  const stuck = { ...CARDS.show, verdict: 'Stuck it' };
  // The four from the ticket, and four more the same probe drew on 2026-12-08 (docs/critique/2026-12-08-builder-0451.txt).
  const SWAP = ['THE SHOW SUCCESSFUL STUNT', 'THE SHOW SUCCESSFUL COMPLETION', 'THE SHOW SUCCESSFUL LANDING', 'Perfect Execution of THE SHOW',
    'THE SHOW SUCCESSFUL FLIGHT', 'Perfection in The Show', 'Perfect Landing in THE SHOW', 'A Masterful Execution of THE SHOW'];
  for (const line of SWAP) {
    it(`swapped: "${line}" over "Stuck it"`, () => {
      expect(echoesVerdict(line, stuck)).toBe(true);
      const out = faithfulWords(words(line), stuck, localWords, userPrompt(stuck));
      expect(out.replaced).toEqual(['headline']);
      expect(out.reasons).toEqual(['echo']);
      expect(out.words.headline).toBe(localWords(stuck).headline);
      expect(out.words.headline).toMatch(/over the row/);
      expect(out.words.engineer).toBe('Clean.');
    });
  }
  it('the same on a Perfect 10 and on the other events', () => {
    for (const [line, card] of [['A SUCCESSFUL STUNT', CARDS.show], ['THE WALL: FLAWLESS EXECUTION', CARDS.wall], ['THE LINEUP NAILED IT', CARDS.lineup], ['GREAT JOB, CLEAN RUN', CARDS.lineup],
      // Was a 0448 keep: praise and "landing" (filler) name nothing the Lineup's run did; the game's line names the trick.
      ['PERFECT LANDING ON THE LINEUP', CARDS.lineup]]) {
      expect(echoesVerdict(line, card), line).toBe(true);
    }
  });
  const KEEP = [
    ['A FLAWLESS VERTICAL ASCENT', stuck],
    ['A PERFECT DESCENT', stuck],
    ['OVER THE ROW, WITH ROOM TO SPARE', stuck],
    ['A FLAWLESS VERTICAL ASCENT', CARDS.wall],
    ['A SUCCESSFUL CARRY OVER THE ROW', stuck],
  ];
  for (const [line, card] of KEEP) {
    it(`kept: "${line}" over "${card.verdict}"`, () => {
      expect(echoesVerdict(line, card)).toBe(false);
      expect(faithfulWords(words(line), card, localWords, userPrompt(card)).replaced).toEqual([]);
    });
  }
  it('the docked strip never types a praise-only headline, while it streams or once closed', () => {
    const live = (w, done = false) => liveFaithful({ headline: '', engineer: '', coordinator: '', designer: '', ...w }, stuck, userPrompt(stuck), done).headline;
    for (const line of SWAP) {
      for (let i = 1; i <= line.length; i++) expect(live({ headline: line.slice(0, i) }), line.slice(0, i)).toBe('');
      expect(live({ headline: line, engineer: 'Sink' })).toBe('');
      expect(live({ headline: line }, true)).toBe('');
    }
    // A praise word followed by what was flown types once it says it.
    expect(live({ headline: 'A PERFECT DESCENT ON', engineer: '' })).toBe('A PERFECT DESCENT');
    expect(live({ headline: 'A PERFECT DESCENT' }, true)).toBe('A PERFECT DESCENT');
  });
});

describe('0451: the generic words and their inflections (self-review: a stem() change must not empty the list)', () => {
  const stuck = { ...CARDS.show, verdict: 'Stuck it' };
  for (const line of ['COMPLETED', 'EXECUTES', 'PERFECT RUNS', 'STUNT DONE', 'NAILED', 'SUCCESSFULLY', 'PERFECTLY EXECUTED', 'FLAWLESSLY', 'SOLID JOB']) {
    it(`"${line}" is praise only`, () => expect(echoesVerdict(line, stuck)).toBe(true));
  }
  for (const line of ['A PERFECT RUN-UP AND A CLEAN CARRY', 'A SOLID HANG AT THE LEDGE', 'SUCCESSFUL COMPLETION OF A 360']) {
    it(`kept: "${line}"`, () => expect(echoesVerdict(line, stuck)).toBe(false));
  }
  it('praise over a rough or wrecked result is swapped too (it names nothing flown)', () => {
    const rough = { ...CARDS.show, verdict: 'Rough landing', facts: { ...CARDS.show.facts, padMiss: 9 } };
    expect(faithfulWords(words('PERFECT EXECUTION'), rough, localWords, userPrompt(rough)).replaced).toEqual(['headline']);
  });
});

// 0451 bounce (critic 2026-12-08 03:40): the judges wrote "THE SHOW STICKED IT" over "Stuck it" (1 of 12 production
// calls). The irregular-verb alias was read on the whole word before -ed was cut, so "sticked" stemmed to "stick" and
// was kept. A small model writes non-words: the alias is read on the stem too (LESSONS 2026-12-08).
describe('0451: a misinflected verdict verb ("STICKED", "FALLED", "COMED") is the verdict', () => {
  const bend = (card, facts, verdict) => ({ ...card, verdict, facts: { ...card.facts, ...facts } });
  const stuck = bend(CARDS.show, {}, 'Stuck it');
  const fell = bend(CARDS.wall, { fellOff: true }, 'Fell off the wall');
  const deck = bend(CARDS.show, {}, 'Came down on the deck');
  const SWAP = [['THE SHOW STICKED IT', stuck], ['THE SHOW STICKED THE LANDING', stuck], ['STICKED IT', stuck],
    ['THE WALL FALLED OFF', fell], ['FALLED OFF THE WALL', fell], ['COMED DOWN ON THE DECK', deck]];
  for (const [line, card] of SWAP) {
    it(`swapped: "${line}" over "${card.verdict}"`, () => {
      expect(echoesVerdict(line, card)).toBe(true);
      const out = faithfulWords(words(line), card, localWords, userPrompt(card));
      expect(out.replaced).toEqual(['headline']);
      expect(out.reasons).toEqual(['echo']);
      expect(out.words.headline).toBe(localWords(card).headline);
    });
  }
  it('the regular forms still read as before', () => {
    for (const line of ['THE SHOW STICKS IT', 'THE SHOW STUCK IT', 'THE SHOW STICKING IT']) expect(echoesVerdict(line, stuck), line).toBe(true);
    for (const line of ['A FLAWLESS VERTICAL ASCENT', 'A PERFECT DESCENT', 'OVER THE ROW, WITH ROOM TO SPARE']) expect(echoesVerdict(line, stuck), line).toBe(false);
  });
  it('a word that only starts like a verdict verb is not read as one', () => {
    for (const line of ['A STICKER-CLEAN CARRY OVER THE ROW', 'A COMET OVER THE ROW', 'A COMMANDING CLIMB']) expect(echoesVerdict(line, stuck), line).toBe(false);
  });
});

// 0451 bounce probe (builder 2026-12-08 05:xx, docs/critique/2026-12-08-builder-0451-bounce.txt): production's judges kept
// "THE SHOW STUNNING SUCCESS" over "Stuck it": praise, nothing flown. ("A Masterful Display of THE SHOW" stays: "display"
// is the 0382 "DISPLAY OF CONTROL" keep shape, whose streaming must not change.)
describe('0451: more praise words the judges reach for', () => {
  const stuck = { ...CARDS.show, verdict: 'Stuck it' };
  for (const line of ['THE SHOW STUNNING SUCCESS', 'AN IMPRESSIVE SUCCESS', 'THE SHOW: AMAZING', 'AN INCREDIBLE STUNT',
    'A SPECTACULAR SUCCESS', 'BRILLIANT EXECUTION', 'EXCELLENT RUN', 'A SUPERB PERFORMANCE', 'THE SHOW TRIUMPH', 'A TRIUMPHANT SHOW']) {
    it(`swapped: "${line}"`, () => {
      expect(echoesVerdict(line, stuck)).toBe(true);
      expect(faithfulWords(words(line), stuck, localWords, userPrompt(stuck)).words.headline).toMatch(/over the row/);
    });
  }
  for (const line of ['A FLAWLESS DISPLAY OF CONTROL', 'A STUNNING CARRY OVER THE ROW', 'AN IMPRESSIVE HANG AT THE LEDGE', 'A SPECTACULAR 360']) {
    it(`kept: "${line}"`, () => expect(echoesVerdict(line, stuck)).toBe(false));
  }
});

// 0451 self-review: the alias map is a plain lookup, so a word named like an Object property ("constructor",
// "constructors", "toString") must read as itself, never throw (a throw drops the call's words off the sheet).
describe('0451: a headline word named like an object property is just a word', () => {
  const stuck = { ...CARDS.show, verdict: 'Stuck it' };
  for (const line of ['THE CONSTRUCTORS TITLE', 'A CONSTRUCTOR DREAM', 'TOSTRING OVER THE ROW', 'VALUEOF THE CARRY', '__PROTO__ HANG']) {
    it(`"${line}" is read without throwing`, () => {
      expect(() => echoesVerdict(line, stuck)).not.toThrow();
      expect(echoesVerdict(line, stuck)).toBe(false);
      expect(() => liveFaithful({ headline: line, engineer: '', coordinator: '', designer: '' }, stuck, userPrompt(stuck), true)).not.toThrow();
    });
  }
  for (const line of ['INCREDIBLY CLEAN', 'SPECTACULARLY DONE', 'BRILLIANTLY EXECUTED', 'AN OUTSTANDING SUCCESS', 'PHENOMENAL', 'FANTASTIC JOB', 'MAGNIFICENT', 'AN EPIC STUNT', 'A STELLAR RUN']) {
    it(`praise only: "${line}"`, () => expect(echoesVerdict(line, stuck)).toBe(true));
  }
});

// 0451 bounce 2 (critic 2026-12-09 03:50): the judges wrote "Perfection During THE SHOW" over a 90.7 "Stuck it" and it
// was kept, while "Perfection in The Show" was swapped: "in" was filler, "during" counted as something flown. A linking
// word (a preposition or a conjunction) names nothing, so the praise-only test reads past it.
describe('0451: a linking word between praise words names nothing flown', () => {
  const stuck = { ...CARDS.show, verdict: 'Stuck it' };
  const SWAP = ['Perfection During THE SHOW', 'Perfection Throughout THE SHOW', 'Perfection Over THE SHOW', 'Perfection With THE SHOW',
    'PERFECTION ACROSS THE SHOW', 'FLAWLESS THROUGH THE SHOW', 'SUCCESS AFTER THE SHOW', 'PERFECT AND FLAWLESS', 'A SUCCESS WITHIN THE SHOW',
    // Self-review: more prepositions, and the verdict's own words beside praise (they name nothing flown either).
    'Perfection Beyond THE SHOW', 'Perfection Along THE SHOW', 'PERFECTION AROUND THE SHOW', 'Perfection Despite THE SHOW',
    'PERFECTLY STUCK THROUGHOUT THE SHOW', 'STUCK IT PERFECTLY AND CLEANLY'];
  for (const line of SWAP) {
    it(`swapped: "${line}" over "Stuck it"`, () => {
      expect(echoesVerdict(line, stuck)).toBe(true);
      const out = faithfulWords(words(line), stuck, localWords, userPrompt(stuck));
      expect(out.replaced).toEqual(['headline']);
      expect(out.reasons).toEqual(['echo']);
      expect(out.words.headline).toMatch(/over the row/);
    });
  }
  it('the docked strip never types one, while it streams or once closed', () => {
    const live = (w, done = false) => liveFaithful({ headline: '', engineer: '', coordinator: '', designer: '', ...w }, stuck, userPrompt(stuck), done).headline;
    for (const line of SWAP) {
      for (let i = 1; i <= line.length; i++) expect(live({ headline: line.slice(0, i) }), line.slice(0, i)).toBe('');
      expect(live({ headline: line, engineer: 'Sink' })).toBe('');
      expect(live({ headline: line }, true)).toBe('');
    }
  });
  const KEEP = [['OVER THE ROW, WITH ROOM TO SPARE', stuck], ['A PERFECT DESCENT', stuck], ['A FLAWLESS VERTICAL ASCENT', stuck],
    ['A FLAWLESS VERTICAL ASCENT', CARDS.wall], ['PERFECTION OVER THE ROW', stuck], ['FLAWLESS THROUGH THE CURL', stuck],
    ['A FLAWLESS DISPLAY OF CONTROL', stuck], ['A Kickflip Over Five', CARDS.lineup]];
  for (const [line, card] of KEEP) {
    it(`kept: "${line}" over "${card.verdict}"`, () => {
      expect(echoesVerdict(line, card)).toBe(false);
      expect(faithfulWords(words(line), card, localWords, userPrompt(card)).replaced).toEqual([]);
      const live = liveFaithful({ headline: line, engineer: 'x', coordinator: '', designer: '' }, card, userPrompt(card), true).headline;
      expect(live).toBe(line);
      // Once its last word is closed and a later remark has begun it is shown, and no prefix it typed was praise and linking words only.
      const L = (h, e = '') => liveFaithful({ headline: h, engineer: e, coordinator: '', designer: '' }, card, userPrompt(card)).headline;
      expect(L(`${line} `, 'Sink')).toBe(line);
      for (let i = 1; i <= line.length; i++) {
        const shown = L(line.slice(0, i));
        if (shown) expect(echoesVerdict(shown, card), shown).toBe(false);
      }
    });
  }
  it('a Perfect 10 with praise beside it is swapped too', () => {
    expect(echoesVerdict('PERFECT TEN, FLAWLESS AND CLEAN', CARDS.show)).toBe(true);
  });
  it('a headline of linking words only is not an echo and is shown once closed', () => {
    expect(echoesVerdict('OVER AND UNDER', stuck)).toBe(false);
    expect(liveFaithful({ headline: 'OVER AND UNDER', engineer: 'x', coordinator: '', designer: '' }, stuck, userPrompt(stuck), true).headline).toBe('OVER AND UNDER');
  });
});
