// The share card (0081): a run as an image, drawn on demand in a 2D canvas (no server, no third
// party). The Worker is frozen and static, so a per-run link preview can't exist; instead the
// results' Share hands the phone's share sheet a picture: a frame of the replay, the score, the
// verdict, three numbers and the address. Where files can't be shared it falls back to text + URL,
// and to copying the link with a toast.
import { one } from './units.js';
import { TIERS } from './sim/judge.js';
import { stuntName, dareText, courseOf, EVENT_NAME } from './stunt-name.js';
import { toast } from './toast.js';
import { pickShareFile } from './share-clip.js';

export const CARD_W = 1080, CARD_H = 1350;   // 4:5, what a phone's share targets show uncropped
export const CARD_FH = 860;                   // the photo's window: the card's top 860 px
// Where a fw×fh frame lands in the photo's window: scaled by s to cover it, drawn at (x, y). Centred across, and a
// little high down (the car flies in the upper half). Pure: the card camera (0383) frames the car in this same window.
export function cardCrop(fw, fh) {
  const s = Math.max(CARD_W / fw, CARD_FH / fh), w = fw * s, h = fh * s;
  return { s, x: (CARD_W - w) / 2, y: Math.min(0, (CARD_FH - h) * 0.4), w, h };
}
/** The photo's window on the frame itself, as fractions of its width and height (left, top, right, bottom). Pure. */
export function cardWindow(fw, fh) {
  const c = cardCrop(fw, fh);
  return { l: -c.x / c.w, t: -c.y / c.h, r: (CARD_W - c.x) / c.w, b: (CARD_FH - c.y) / c.h };
}
const BG = '#05070c', INK = '#f5f6f8', ICE = '#bfe6ff', SIGNAL = '#e8323c';
const LEN = { us: 0, metric: 1 };
// The verdict's colour is its state (judge.js's verdicts): a landing reads in ice, a run without
// a trick in ink, anything that went wrong (a crash, contact, short, no climb...) in the signal red.
const LANDED = new Set(['Perfect 10', 'Stuck it', 'Clean', 'Rough landing', 'Off the mark', 'Soft landing', 'Survived']);   // 0486: the soft touchdown's two words
const verdictColor = (v) => (LANDED.has(v) ? ICE : v === 'No trick' ? INK : SIGNAL);

// The three numbers a card carries (label, value in the player's primary units). Pure.
export function shareFacts(card) {
  const f = card.facts || {}, course = courseOf(card);
  const sink = ['Touchdown', one('rate', f.sink ?? 0, 1)];
  if (course === 'show' || course === 'wall') {
    const out = [['Up the wall', one('len', f.height ?? 0, LEN)], ['Inverted', `${f.invertedS ?? 0} s`]];
    if (course === 'show' && f.jumped && f.crossedRow && !f.contact) out[1] = ['Over the roofs', one('len', f.clearance ?? 0, LEN)];
    out.push(f.jumped ? sink : ['Peak', `${f.maxG ?? 0} g`]);
    return out;
  }
  return [['Roll', `${f.rollDeg ?? 0}°`], ['Apex', one('len', f.apex ?? 0, LEN)], sink];
}

// 0377: the event is read through courseOf (src/stunt-name.js), never card.facts.course: scoreLineup's card carries no
// course, so a Lineup share said "on the range" and drew no label. "the range" is only for a card nothing can place.
export function shareText(card) {
  return `COLD GAS ${card.total.toFixed(1)}: ${card.verdict} on ${EVENT_NAME[courseOf(card)] || 'the range'}. ${shareFacts(card).map(([k, v]) => `${k} ${v}`).join(' · ')}.`;
}

/** The drawn card's event label, top right ("THE LINEUP"); empty for a card nothing can place. Pure. */
export const eventLabel = (card) => (EVENT_NAME[courseOf(card)] || '').toUpperCase();

const loadImage = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
const fontsReady = () => Promise.race([
  Promise.all(['400 40px Michroma', '500 40px "Geist Variable"', '400 20px "Geist Mono"'].map((f) => document.fonts?.load(f))).catch(() => {}),
  new Promise((r) => setTimeout(r, 600)),
]);

// Draws the card. `frame` is the 3D canvas, copied synchronously before anything awaits (a WebGL
// canvas's buffer is only valid until the browser composites); `render` redraws it first so the
// copy is never a cleared buffer. Resolves to a JPEG Blob (0260).
// 0260: the stunt's name is the headline (src/stunt-name.js), "Personal best" rides the verdict's line when it is one
// (`pb`), and the address printed at the foot is the run's challenge link (`url` may be a promise: the link is packed as
// the sheet opens; if it isn't ready within a beat, the plain address is printed instead).
// 0383: `render` draws the run's own moment for the card (main.js cardShot), and `after` puts the live frame back once it
// is copied, so the screen never shows the card's shot.
export function drawShareCard({ frame, render, after, card, url, mark, pb = false }) {
  const c = document.createElement('canvas');
  c.width = CARD_W; c.height = CARD_H;
  const g = c.getContext('2d');
  g.fillStyle = BG; g.fillRect(0, 0, CARD_W, CARD_H);
  const FH = CARD_FH;
  // The frame covers the top 860 px, centred a little high (the car flies in the upper half), and
  // is clipped there: a portrait phone's canvas is taller than that window and would spill under
  // the score.
  g.save();
  try {
    render?.();
    const fw = frame?.width || 0, fh = frame?.height || 0;
    if (fw && fh) {
      const k = cardCrop(fw, fh);
      g.beginPath(); g.rect(0, 0, CARD_W, FH); g.clip();
      g.drawImage(frame, k.x, k.y, k.w, k.h);
    }
  } catch { /* no frame: the card still reads */ } finally {
    g.restore();
    try { after?.(); } catch { /* the live frame comes back on the next draw anyway */ }
  }
  return (async () => {
    const [img, , link] = await Promise.all([mark ? loadImage(mark) : null, fontsReady(),
      Promise.race([Promise.resolve(url).catch(() => ''), new Promise((r) => setTimeout(() => r(''), 250))])]);
    paint(g, card, link || BASE(), img, FH, pb);
    // 0260: a JPEG. The card is a photograph of the replay under its type, and on a 4×-throttled CPU a PNG of it took 475 ms to
    // encode against the share's 300 ms bar (a JPEG at 0.92: ≈ 46 ms, and a fifth of the bytes on a phone's uplink).
    return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob'))), 'image/jpeg', 0.92));
  })();
}

const BASE = () => `${globalThis.location?.origin || ''}${import.meta.env?.BASE_URL || '/coldgas/'}`;
// The address as print: host and path, and for a challenge its first characters (a screenshot still says where it goes).
export function printedAddress(url) {
  const u = String(url || '').replace(/^https?:\/\//, '');
  const [head, vs] = u.split('#vs=');
  const path = head.replace(/\?.*$/, '').replace(/\/$/, '');
  return vs ? `${path}/#vs=${vs.slice(0, 10)}…` : path;
}

function paint(g, card, url, mark, FH, pb = false) {
  const W = CARD_W, H = CARD_H, M = 72;
  g.fillStyle = 'rgba(5,7,12,0.14)'; g.fillRect(0, 0, W, FH);   // the replay's bloom, held down a stop
  let grd = g.createLinearGradient(0, 0, 0, 240);
  grd.addColorStop(0, 'rgba(5,7,12,0.78)'); grd.addColorStop(1, 'rgba(5,7,12,0)');
  g.fillStyle = grd; g.fillRect(0, 0, W, 240);
  grd = g.createLinearGradient(0, FH - 330, 0, FH);
  grd.addColorStop(0, 'rgba(5,7,12,0)'); grd.addColorStop(1, BG);
  g.fillStyle = grd; g.fillRect(0, FH - 330, W, 331);
  grd = g.createRadialGradient(W / 2, FH * 0.45, FH * 0.35, W / 2, FH * 0.45, W * 0.85);
  grd.addColorStop(0, 'rgba(2,3,6,0)'); grd.addColorStop(1, 'rgba(2,3,6,0.6)');
  g.fillStyle = grd; g.fillRect(0, 0, W, FH);

  const text = (s, x, y, font, color, { align = 'left', spacing = 0 } = {}) => {
    g.font = font; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'alphabetic';
    if ('letterSpacing' in g) g.letterSpacing = `${spacing}px`;
    g.fillText(s, x, y);
    if ('letterSpacing' in g) g.letterSpacing = '0px';
  };

  // header: the mark and the wordmark; the event on the right
  if (mark) g.drawImage(mark, M, 62, 52, 52);
  text('COLD GAS', M + (mark ? 74 : 0), 98, '400 26px Michroma', INK, { spacing: 7 });
  text(eventLabel(card), W - M, 97, '400 20px "Geist Mono"', 'rgba(245,246,248,0.78)', { align: 'right', spacing: 5 });

  // 0260: the stunt as the headline (shrunk to the width), then the verdict (and a personal best), then the score
  const name = stuntName(card);
  g.font = '400 44px Michroma';
  const nsize = Math.min(44, Math.floor(44 * (W - 2 * M) / Math.max(1, g.measureText(name).width)));
  text(name, M, 902, `400 ${nsize}px Michroma`, INK);
  text(`${String(card.verdict).toUpperCase()}${pb ? '  ·  PERSONAL BEST' : ''}`, M, 952, '400 22px "Geist Mono"', verdictColor(card.verdict), { spacing: 6 });
  const score = card.total.toFixed(1);
  g.font = '400 170px Michroma';
  // 94.0 sets at 170 px; a wider number (100.0) shrinks to the same width so the row never collides
  const size = Math.min(170, Math.floor(170 * 520 / g.measureText(score).width));
  g.font = `400 ${size}px Michroma`;
  const sw = g.measureText(score).width;
  const chrome = g.createLinearGradient(0, 960, 0, 1105);
  chrome.addColorStop(0, '#ffffff'); chrome.addColorStop(0.45, '#e6ebf1'); chrome.addColorStop(0.52, '#98a2af');
  chrome.addColorStop(0.58, '#d9dfe6'); chrome.addColorStop(1, '#f4f6f8');
  text(score, M - 6, 1105, `400 ${size}px Michroma`, chrome);
  text('/ 100', M + sw + 18, 1105, '400 32px "Geist Variable"', 'rgba(245,246,248,0.6)');
  const tier = TIERS[card.tier] || TIERS.assist;
  text(`${tier.label.toUpperCase()}${tier.factor > 1 ? ` ×${tier.factor.toFixed(2)}` : ''}`, W - M, 1105, '400 20px "Geist Mono"', 'rgba(245,246,248,0.7)', { align: 'right', spacing: 4 });

  // a hairline, then three numbers
  g.fillStyle = 'rgba(245,246,248,0.18)'; g.fillRect(M, 1140, W - 2 * M, 1);
  const facts = shareFacts(card), col = (W - 2 * M) / 3;
  facts.forEach(([k, v], i) => {
    text(k.toUpperCase(), M + i * col, 1190, '400 18px "Geist Mono"', 'rgba(245,246,248,0.6)', { spacing: 3.5 });
    text(v, M + i * col, 1238, '500 40px "Geist Variable"', INK);
  });

  // the address: the challenge itself where the run carries one (0260)
  text(printedAddress(url), M, H - 52, '400 18px "Geist Mono"', 'rgba(245,246,248,0.55)', { spacing: 2 });
  text('Stick it, or wreck it.', W - M, H - 52, '400 20px "Geist Variable"', 'rgba(245,246,248,0.55)', { align: 'right' });
}

// A link that carries the run (`#vs=`, src/challenge.js) is a rematch: the words are the dare (0260: "Beat my 82.4 on
// The Show · 360"; a wreck asks for a landing); a plain address (the reference's run) keeps the summary.
export const isChallengeUrl = (url) => /#vs=/.test(String(url || ''));
export function inviteText(card, url) {
  return isChallengeUrl(url) ? dareText(card) : shareText(card);
}

// Share a run: the card as a file where the platform takes files (phones, desktop Safari), else
// text + link, else copy the link. `cardPromise` is started on pointerdown so it's usually ready by
// the click (the share sheet must open inside the tap's user activation). `url` may be a promise (the
// challenge link is packed when the results open, src/comeback.js); `text` overrides the words
// ("Send it back").
// 0504: `clip` is the replay's clip (src/share-clip.js), a ready Blob or null; where the sheet takes it, it goes in the
// card's place (one file). A clip the sheet then refuses falls back to the card, then to the words. `sent(kind)` hears
// which file left: 'clip' or 'still'; `refused()` that the sheet turned the clip down.
export async function shareRun({ card, url: urlIn, cardPromise, text: said = '', clip = null, sent = null, refused = null }) {
  let url = '';
  try { url = await urlIn; } catch { /* the plain address below */ }
  url ||= `${location.origin}${import.meta.env.BASE_URL}`;
  const text = said || inviteText(card, url);
  const data = { title: 'COLD GAS', text, url };
  // What it resolves to says how it left (0245 share_done's via): 'file' (the sheet, with the picture or the clip), 'link'
  // (the sheet, words and link only), 'copy' (the clipboard); or 'cancelled', or 'shown' (the address in a toast).
  if (navigator.share) {
    // The card is awaited only for a sheet: the copy below never uses it, so it never waits on the render, the mark or
    // the encode (a slow phone would spend the tap's activation the clipboard asks for; CI's software GL took > 5 s).
    const canShare = (d) => navigator.canShare?.(d);
    const makeFile = (parts, name, o) => new File(parts, name, o);
    let pick = null;
    try { pick = await pickShareFile({ clip, cardPromise, total: card.total, canShare, makeFile }); } catch { /* share the words */ }
    if (pick) data.files = [pick.file];
    try { await navigator.share(data); if (pick) sent?.(pick.kind); return data.files ? 'file' : 'link'; } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
      // A clip the sheet refused (a corrupt recording, a target that takes no video): this run's next Share sends the still
      // card (`refused`), and this tap tries it now, unless the tap's activation is already spent (NotAllowedError).
      if (pick?.kind === 'clip') refused?.();
      if (pick?.kind === 'clip' && e?.name !== 'NotAllowedError') {
        let still = null;
        try { still = await pickShareFile({ clip: null, cardPromise, total: card.total, canShare, makeFile }); } catch { /* the words */ }
        if (still) {
          data.files = [still.file];
          try { await navigator.share(data); sent?.('still'); return 'file'; } catch (e2) { if (e2?.name === 'AbortError') return 'cancelled'; }
        }
      }
      if (data.files) { delete data.files; try { await navigator.share(data); return 'link'; } catch (e2) { if (e2?.name === 'AbortError') return 'cancelled'; } }
    }
  }
  try { await navigator.clipboard.writeText(`${text} ${url}`); toast(isChallengeUrl(url) ? 'Challenge link copied' : 'Link copied'); return 'copy'; } catch { toast(isChallengeUrl(url) ? 'Copy failed: share from a phone or try again' : url, 4000); return 'shown'; }
}
