// 0376: a Lineup sheet never headlines "the Show". The brief gives the Lineup no `Event:` line (src/worker/ai/prompt.js,
// frozen; 0195 carries that half), so the edge model names the first event it knows: 7 of 9 Lineup headlines on
// production 2ee7093 said the Show. The client half: a remark that names an event the card isn't is unfaithful, and the
// sheet shows the game's own line (as 0282 and 0372).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { checkWords, faithfulWords, liveFaithful, replacedLine, namesOtherEvent } from '../../src/check-words.js';
import { localWords } from '../../src/panel.js';
import { userPrompt } from '../../src/worker/ai/prompt.js';
import { createRun, stepRun } from '../../src/sim/run.js';
import { createAutopilot } from '../../src/sim/autopilot.js';
import { scoreRun } from '../../src/sim/judge.js';

// The reference runs (autopilot, Assist), scored as production scores them.
const fly = (id) => {
  const run = createRun(id), ap = createAutopilot(id);
  while (run.phase !== 'done') stepRun(run, ap(run));
  return scoreRun(run.t, { assist: true });
};
const CARDS = { lineup: fly('lineup'), show: fly('show'), wall: fly('wall') };

// The edge model's headlines, verbatim (docs/critique/2026-11-29-1537/headline-probe.out.txt).
const PROBE = readFileSync(new URL('../../docs/critique/2026-11-29-1537/headline-probe.out.txt', import.meta.url), 'utf8')
  .trim().split('\n').map((l) => JSON.parse(l));
const byCourse = {};
for (let i = 0, c = null; i < PROBE.length; i++) {
  if (PROBE[i].course) { c = PROBE[i].course; byCourse[c] = []; } else byCourse[c].push(PROBE[i].headline);
}
const words = (headline, o = {}) => ({ headline, engineer: 'Clean.', coordinator: 'Brave.', designer: 'Bold.', source: 'ai', ...o });

describe('0376: the three reference cards', () => {
  it('the Lineup card names no course; the Show and the Wall carry theirs', () => {
    expect(CARDS.lineup.course ?? CARDS.lineup.facts.course).toBeUndefined();
    expect(CARDS.show.facts.course).toBe('show');
    expect(CARDS.wall.facts.course).toBe('wall');
  });
  it('the game\'s own words never name another event', () => {
    for (const [id, card] of Object.entries(CARDS)) expect(checkWords(localWords(card), card, userPrompt(card)), id).toEqual([]);
  });
  it('nor do its lines for a crash, a row hit, a flip, a fall or a no-jump on any course', () => {
    const variants = [{ contact: true }, { contact: true, jumped: false }, { jumped: false }, { flipped: true, crashed: true },
      { fellOff: true }, { landedOnRamp: true }, { crossedRow: false }, { damagePct: 72, integrity: 28, crashed: true }];
    for (const [id, card] of Object.entries(CARDS)) for (const v of variants) {
      const c = { ...card, facts: { ...card.facts, ...v } };
      for (const k of ['headline', 'engineer', 'coordinator', 'designer']) expect(namesOtherEvent(localWords(c)[k], c), `${id} ${JSON.stringify(v)} ${k}`).toBe(false);
    }
  });
});

describe('0376: the production probe, verbatim', () => {
  it('nine Lineup headlines: the seven that name the Show are rejected, the other two kept', () => {
    expect(byCourse.lineup).toHaveLength(9);
    const bad = byCourse.lineup.filter((h) => checkWords(words(h), CARDS.lineup).includes('headline'));
    expect(bad).toEqual(byCourse.lineup.filter((h) => /show/i.test(h)));
    expect(bad).toHaveLength(7);
  });
  it('the Lineup\'s own name and its other headlines are kept', () => {
    for (const h of ['Perfect Landing on The Lineup', 'Perfection on the Down-Jets', 'Perfection on the landing'])
      expect(checkWords(words(h), CARDS.lineup), h).toEqual([]);
  });
  it('the 11-28 wreck headline is rejected on a wrecked Lineup card', () => {
    const wreck = { ...CARDS.lineup, verdict: 'Wrecked', total: 4, facts: { ...CARDS.lineup.facts, crashed: true, damagePct: 66, integrity: 34 } };
    expect(checkWords(words('TOTAL DESTRUCTION DURING THE SHOW'), wreck)).toEqual(['headline']);
  });
  it('no false positive: every Show and Wall headline is kept on its own card', () => {
    expect(byCourse.show.length + byCourse.wall.length).toBe(6);
    for (const id of ['show', 'wall']) for (const h of byCourse[id]) expect(checkWords(words(h), CARDS[id]), `${id}: ${h}`).toEqual([]);
  });
});

describe('0376: which names are wrong where', () => {
  it('on the Lineup: the Show and the Wall', () => {
    for (const s of ['PERFECT LANDING IN THE SHOW', 'A clean pass over the Wall', 'The Show stuck it']) expect(namesOtherEvent(s, CARDS.lineup), s).toBe(true);
  });
  it('on the Wall: the Show and the Lineup', () => {
    for (const s of ['A flawless run on The Show', 'THE SHOW STUCK IT', 'Better than the Lineup', 'The Line-up never looked so good']) expect(namesOtherEvent(s, CARDS.wall), s).toBe(true);
    expect(namesOtherEvent('PERFECT TEN ON THE WALL', CARDS.wall)).toBe(false);
  });
  it('on the Show: the Lineup is wrong, but the wall it climbs is a thing it may name', () => {
    expect(namesOtherEvent('A kickflip worthy of the Lineup', CARDS.show)).toBe(true);
    expect(namesOtherEvent('Perfect Landing on The Lineup', CARDS.show)).toBe(true);
    for (const s of ['a clean climb up the wall', 'PERFECT TEN FOR THE SHOW', 'Off the wall and onto the pad']) expect(namesOtherEvent(s, CARDS.show), s).toBe(false);
  });
  it('an idiom or a plain word is not an event: "stole the show", "the line", "showed"', () => {
    for (const s of ['That roll stole the show.', 'Stealing the show at the apex', 'It showed real nerve at the line.', 'A wall of noise from the crowd'])
      expect(namesOtherEvent(s, CARDS.lineup), s).toBe(false);
  });
  it('all-caps idioms and plain words are not the event (review)', () => {
    for (const s of ['WHAT A SHOW!', 'PUT ON A SHOW', 'A SHOW OF FORCE', 'SHOW STOPPER', 'STOLE THE ENTIRE SHOW', 'STOLE THE SHOW',
      'Show some restraint', 'the show must go on', 'Up the wall and back', 'OFF THE WALL', 'It hit the Wall of noise'])
      expect(namesOtherEvent(s, CARDS.lineup), s).toBe(false);
    expect(namesOtherEvent('OFF THE WALL', CARDS.wall)).toBe(false);
  });
  it('on the Show, its own row of cars may be called a lineup (review)', () => {
    for (const s of ['clean over the lineup', 'the lineup’s roofs never came close', 'over the EV Lineup', 'a lineup of five EVs'])
      expect(namesOtherEvent(s, CARDS.show), s).toBe(false);
    for (const s of ['The Lineup is the other event', 'PERFECT LANDING ON THE LINEUP']) expect(namesOtherEvent(s, CARDS.show), s).toBe(true);
  });
  it('a card of another course (the Sandbox, the Daily\'s own) is never checked', () => {
    const other = { ...CARDS.show, course: 'custom', facts: { ...CARDS.show.facts, course: 'custom' } };
    expect(namesOtherEvent('THE SHOW STUCK IT', other)).toBe(false);
    expect(namesOtherEvent('THE SHOW STUCK IT', null)).toBe(false);
  });
});

describe('0376: the swap, the live strip and the receipt', () => {
  it('a wrong headline becomes the local headline, with the reason "event"', () => {
    const card = CARDS.lineup, w = words('Perfect Landing on THE SHOW', { coordinator: 'A Show-stopping roll over the Semi... on the Show.' });
    const out = faithfulWords(w, card, localWords, userPrompt(card));
    expect(out.replaced).toEqual(['headline', 'coordinator']);
    expect(out.reasons).toEqual(['event', 'event']);
    expect(out.words.headline).toBe(localWords(card).headline);
    expect(out.words.coordinator).toBe(localWords(card).coordinator);
    expect(out.words.engineer).toBe('Clean.');
  });
  it('the live strip never types a headline that names the wrong event, not even the words before it (0460)', () => {
    const card = CARDS.lineup;
    expect(liveFaithful(words('Perfect Landing on THE SHOW'), card, '', true).headline).toBe('');
    // 0451: "Perfect Landing on The Lineup" is praise only now (held as an echo); a line that names the trick keeps its event.
    expect(liveFaithful(words('Perfect Kickflip Over Five on The Lineup'), card, '', true).headline).toBe('Perfect Kickflip Over Five on The Lineup');
  });
  it('mid-stream, a trailing "the" is held until its word lands, so the strip never takes a word back', () => {
    // The call open: the headline's line is still growing, no remark has begun (parseWords sees ENGINEER only after it ends).
    const card = CARDS.lineup, open = (h) => liveFaithful(words(h, { engineer: '', coordinator: '', designer: '' }), card, '', false).headline;
    // 0460: "on THE" waits with its "the", and once THE SHOW lands the whole headline is held, never "Perfect Landing on".
    expect(open('Perfect Landing on THE SH')).toBe('');
    expect(open('Perfect Landing on THE SHOW and')).toBe('');
    expect(open('Clean over the row and')).toBe('Clean over the row');
    expect(open('Perfect Kickflip Over Five on The Li')).toBe('Perfect Kickflip Over Five');
  });
  it('on a Lineup row hit, praise first then the wrong event: one remark, the first wrong thing decides', () => {
    const hit = { ...CARDS.lineup, verdict: 'Wrecked', total: 4, facts: { ...CARDS.lineup.facts, jumped: false, contact: true, crashed: true } };
    const out = faithfulWords(words('PERFECT LANDING ON THE SHOW'), hit, localWords);
    expect(out.replaced).toEqual(['headline']);
    expect(out.reasons).toEqual(['touchdown']);
    expect(faithfulWords(words('THE SHOW: A PERFECT LANDING'), hit, localWords).reasons).toEqual(['event']);
  });
  it('a wrong number before a wrong name is still a number; the first wrong thing decides', () => {
    const card = CARDS.lineup;
    const out = faithfulWords(words('A 90 m apex on the Show'), card, localWords, userPrompt(card));
    expect(out.reasons).toEqual(['number']);
  });
  it('the receipt says it named the wrong event', () => {
    expect(replacedLine(1, ['event'])).toBe('1 remark replaced with the game’s own line: it named the wrong event');
    expect(replacedLine(2, ['event', 'event'])).toBe('2 remarks replaced with the game’s own lines: they named the wrong event');
    expect(replacedLine(2, ['event', 'number'])).toBe('2 remarks replaced with the game’s own lines: they got the run wrong');
    expect(replacedLine(2, ['touchdown', 'number'])).toBe('2 remarks replaced with the game’s own lines: they said what the run didn’t do');
  });
});

// 0497: on a Show card the headline stands where the sheet prints the event's name, so "the Wall" as a name there is the
// wrong event (the brief calls the Show's structure "the Wall": 0195, frozen). A remark may still call the curl the wall.
describe('0497: a Show headline that names the Wall', () => {
  // A real no-climb Show run: nothing pressed, as the critic's r3 newcomer flew it ("No climb" 11.7).
  const run = createRun('show');
  while (run.phase !== 'done') stepRun(run, {});
  const noClimb = scoreRun(run.t, { assist: true });
  const BAD = ['TOTAL FAILURE ON THE WALL', 'PERFECT TEN ON THE WALL', 'The Wall delivers', 'Stalled on the Wall', 'THE WALL WINS',
    'Total failure on the wall'];
  const GOOD = ['OFF THE WALL LANDING', 'UP THE WALL AND OVER THE ROW', 'THE SHOW PERFECT TEN'];

  it('the no-climb card is a Show card', () => expect(noClimb.facts.course).toBe('show'));
  it('is replaced with the game\'s own headline, reason "event", on the no-climb card and the reference', () => {
    for (const card of [noClimb, CARDS.show]) for (const h of BAD) {
      expect(checkWords(words(h), card), h).toEqual(['headline']);
      const out = faithfulWords(words(h), card, localWords, userPrompt(card));
      expect(out.replaced, h).toEqual(['headline']);
      expect(out.reasons, h).toEqual(['event']);
      expect(out.words.headline, h).toBe(localWords(card).headline);
      expect(out.words.engineer).toBe('Clean.');
    }
  });
  it('the idioms and the Show\'s own name are not the Wall\'s name', () => {
    for (const card of [noClimb, CARDS.show]) for (const h of GOOD) expect(checkWords(words(h), card), h).not.toContain('headline');
  });
  it('a remark on the Show may still call the curl the wall', () => {
    for (const card of [noClimb, CARDS.show]) for (const k of ['engineer', 'coordinator', 'designer'])
      for (const s of ['a clean climb up the wall', 'stuck on the wall', 'It never reached the Wall', 'THE WALL beat it today'])
        expect(checkWords(words('UP THE WALL AND OVER THE ROW', { [k]: s }), card), `${k}: ${s}`).toEqual([]);
  });
  it('the game\'s own Show headlines never name the Wall', () => {
    const variants = [{}, { contact: true }, { jumped: false }, { flipped: true, crashed: true }, { fellOff: true }, { crossedRow: false },
      { damagePct: 72, integrity: 28, crashed: true }, { damagePct: 72, integrity: 28, crashed: true, jumped: false }];
    for (const card of [noClimb, CARDS.show]) for (const v of variants) {
      const c = { ...card, facts: { ...card.facts, ...v } };
      // Review: the eyebrow is set in capitals, so the game's own line may not say the wall in any case ("written off on the wall").
      expect(localWords(c).headline, JSON.stringify(v)).not.toMatch(/\bwall\b/i);
      expect(checkWords({ headline: localWords(c).headline }, c), JSON.stringify(v)).toEqual([]);
    }
  });
  it('on a wrecked no-jump Show card, the swapped-in line says the curl, not the wall (review)', () => {
    const c = { ...noClimb, verdict: 'Wrecked', facts: { ...noClimb.facts, damagePct: 72, integrity: 28, crashed: true, jumped: false } };
    const out = faithfulWords(words('TOTAL FAILURE ON THE WALL'), c, localWords);
    expect(out.reasons).toEqual(['event']);
    expect(out.words.headline).toBe('The Show · written off on the curl');
  });
  it('the Wall keeps its own wreck line', () => {
    const c = { ...CARDS.wall, verdict: 'Wrecked', facts: { ...CARDS.wall.facts, damagePct: 72, integrity: 28, crashed: true, jumped: false } };
    expect(localWords(c).headline).toBe('The Wall · written off on the wall');
  });
  it('the Wall and the Lineup are unchanged: "ON THE WALL" is the Wall\'s own name, still wrong on the Lineup', () => {
    for (const h of ['PERFECT TEN ON THE WALL', 'TOTAL FAILURE ON THE WALL']) {
      expect(checkWords(words(h), CARDS.wall), h).toEqual([]);
      expect(checkWords(words(h), CARDS.lineup), h).toEqual(['headline']);
    }
  });
  it('the live strip never types it, and every shown prefix extends the last until the headline is held', () => {
    for (const h of BAD) {
      const open = (s) => liveFaithful(words(s, { engineer: '', coordinator: '', designer: '' }), noClimb, '', false).headline;
      let last = '';
      for (let i = 1; i <= h.length; i++) {
        const shown = open(h.slice(0, i));
        if (!shown) continue;
        expect(shown.startsWith(last) || last.startsWith(shown), `${h} @${i}: "${last}" → "${shown}"`).toBe(true);
        expect(/\bwall\b/i.test(shown), `${h} @${i}: "${shown}"`).toBe(false);
        last = shown;
      }
      expect(liveFaithful(words(h), noClimb, '', true).headline, h).toBe('');
      expect(liveFaithful(words(h, { engineer: 'Clean.' }), noClimb, '', false).headline, h).toBe('');
    }
  });
});
