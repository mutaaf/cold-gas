// 0100: the menus and sheets pinch-zoom (WCAG 1.4.4), a run doesn't. A sheet the player zoomed must not carry its zoom into
// the run, which takes no pinch to undo it: the run's start caps the viewport at 1 for two frames (the browser zooms back
// out), then puts the meta back so the menus can zoom again. A no-op when the page isn't zoomed. Pure but for its arguments.
export const unzoom = (meta, vv, raf) => {
  if (!meta || !(vv?.scale > 1.01)) return false;
  const was = meta.content;
  if (/maximum-scale\s*=\s*1(?![\d.])/.test(was)) return false;   // already capped: a second call inside the two frames
  meta.content = `${was}, minimum-scale=1, maximum-scale=1`;
  raf(() => raf(() => { meta.content = was; }));
  return true;
};
