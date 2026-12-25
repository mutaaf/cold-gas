import { describe, it, expect } from 'vitest';
import { unzoom } from '../../src/unzoom.js';

// 0100: a pinch-zoomed sheet is zoomed back out when a run starts, and the menus get their zoom back after.
describe('unzoom', () => {
  const base = 'width=device-width, initial-scale=1, viewport-fit=cover';
  const frames = () => { const q = []; return { raf: (f) => q.push(f), step: () => q.splice(0).forEach((f) => f()) }; };
  it('caps the viewport at 1 for two frames, then restores the meta', () => {
    const meta = { content: base }, f = frames();
    expect(unzoom(meta, { scale: 2 }, f.raf)).toBe(true);
    expect(meta.content).toBe(`${base}, minimum-scale=1, maximum-scale=1`);
    f.step(); expect(meta.content).toMatch(/maximum-scale=1/);
    f.step(); expect(meta.content).toBe(base);
  });
  it('does nothing when the page is not zoomed, or with no visual viewport or meta', () => {
    const meta = { content: base }, f = frames();
    for (const vv of [{ scale: 1 }, { scale: 1.005 }, undefined, null]) expect(unzoom(meta, vv, f.raf)).toBe(false);
    expect(unzoom(null, { scale: 2 }, f.raf)).toBe(false);
    expect(meta.content).toBe(base);
  });
  it('a second call inside the two frames neither stacks the cap nor loses the original', () => {
    const meta = { content: base }, f = frames();
    unzoom(meta, { scale: 2 }, f.raf);
    expect(unzoom(meta, { scale: 2 }, f.raf)).toBe(false);
    f.step(); f.step();
    expect(meta.content).toBe(base);
  });
});
