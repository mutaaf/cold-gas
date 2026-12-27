import { describe, it, expect } from 'vitest';
import { pinchedIn, ZOOM_HOLD, createZoomHold } from '../../src/zoom-hold.js';

// 0503: a countdown started while the page is pinch-zoomed in waits for the player to pinch out.
const vv = (scale) => {
  const on = {};
  return { scale, width: 390 / scale, height: 844 / scale, offsetLeft: 0, offsetTop: 0, on,
    addEventListener: (t, f) => { on[t] = f; }, removeEventListener: (t) => { delete on[t]; } };
};
const doc = () => {
  const attrs = new Set(), el = { hidden: true, style: {} };
  return { attrs, el, body: { toggleAttribute: (n, v) => (v ? attrs.add(n) : attrs.delete(n)) } };
};

describe('zoom hold (0503)', () => {
  it('holds above 1.05 and only there', () => {
    expect(ZOOM_HOLD).toBe(1.05);
    expect(pinchedIn(null)).toBe(false);
    expect(pinchedIn(vv(1))).toBe(false);
    expect(pinchedIn(vv(1.05))).toBe(false);
    expect(pinchedIn(vv(1.06))).toBe(true);
    expect(pinchedIn(vv(2))).toBe(true);
  });

  it('marks the body, shows the line in the visual viewport, and lets go once pinched out', () => {
    const d = doc(), v = vv(2);
    const z = createZoomHold({ body: d.body, line: d.el, viewport: v });
    expect(z.hold()).toBe(true);
    expect(d.attrs.has('data-zoomed')).toBe(true);
    expect(d.el.hidden).toBe(false);
    expect(d.el.style.transform).toContain('translate(97.5px, 211px)');
    expect(d.el.style.transform).toContain('scale(0.5)');
    expect(typeof v.on.resize).toBe('function');
    v.scale = 1; v.width = 390; v.height = 844;
    expect(z.hold()).toBe(false);
    expect(d.attrs.has('data-zoomed')).toBe(false);
    expect(d.el.hidden).toBe(true);
    expect(v.on.resize).toBeUndefined();
  });

  it('release drops the hold whatever the scale (leaving the countdown)', () => {
    const d = doc(), v = vv(2);
    const z = createZoomHold({ body: d.body, line: d.el, viewport: v });
    z.hold(); z.release();
    expect(d.attrs.has('data-zoomed')).toBe(false);
    expect(d.el.hidden).toBe(true);
  });

  it('never holds without a visualViewport (scale 1 everywhere else)', () => {
    const d = doc();
    const z = createZoomHold({ body: d.body, line: d.el, viewport: undefined });
    expect(z.hold()).toBe(false);
    expect(d.attrs.size).toBe(0);
  });
});
