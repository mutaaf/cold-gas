// 0503: a countdown started while the page is pinch-zoomed in (the player zoomed a sheet to read it and tapped Again)
// waits for the player to pinch out. A run takes no pinch (styles.css, 0100), so a zoomed run would be flown blind:
// the pad and the car off screen, no way back until the sheet. Browsers don't let a page undo a pinch, so the
// countdown holds, the page keeps pinch-zoom while it does (body[data-zoomed]), and one line in the visual viewport
// says what to do. Only visualViewport is read, never a window resize, so a pinch can't reach the fold pause.
export const ZOOM_HOLD = 1.05;
export const pinchedIn = (vv) => !!vv && vv.scale > ZOOM_HOLD;

export function createZoomHold({ body, line, viewport }) {
  let on = false;
  // Centred in what the player sees, at its unzoomed size (a 2× line would overflow a 195 px wide view).
  const place = () => {
    const v = viewport;
    line.style.transform = `translate(${v.offsetLeft + v.width / 2}px, ${v.offsetTop + v.height / 2}px) translate(-50%, -50%) scale(${1 / v.scale})`;
  };
  const set = (z) => {
    if (z === on) return;
    on = z;
    body.toggleAttribute('data-zoomed', z);
    line.hidden = !z;
    if (z) { place(); viewport.addEventListener('resize', place); viewport.addEventListener('scroll', place); }
    else if (viewport) { viewport.removeEventListener('resize', place); viewport.removeEventListener('scroll', place); }
  };
  return {
    /** True while the countdown must wait (read once a countdown frame). */
    hold() { set(pinchedIn(viewport)); return on; },
    release() { set(false); },
  };
}
