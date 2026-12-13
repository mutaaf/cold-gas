// 0468: a run whose controls differ from the last run's says so at its countdown, and a tip worded for other controls is
// never shown (the Pro day's "Try it on Pro" on one thumb: the countdown coached the amber dot over the full pad).
import { describe, it, expect } from 'vitest';
import { controlsLine, tipFor } from '../../src/pointer.js';

const thumb = { device: 'touch', scheme: 'thumb', tier: 'assist', course: 'wall' };
const classicPro = { device: 'touch', scheme: 'classic', tier: 'pro', course: 'wall' };

describe('a tip is shown only on the controls it was worded for (0468)', () => {
  it('a one-thumb tip is dropped at the start of a classic Pro run', () => {
    const tip = { text: 'Aim for the rings: holding the pad in the air, slide onto the amber dot', ...thumb };
    expect(tipFor(tip, classicPro)).toBe('');
  });
  it('a tip worded for another tier on the same scheme is dropped', () => {
    const tip = { text: 'Brake sooner: hold LIFT at the BRAKE line', ...classicPro };
    expect(tipFor(tip, { ...classicPro, tier: 'advanced' })).toBe('');
    expect(tipFor(tip, { ...classicPro, tier: 'assist' })).toBe('');
  });
  it('a tip worded for another device is dropped', () => {
    expect(tipFor({ text: 'Brake sooner: hold Space', device: 'key', scheme: 'classic', tier: 'pro' }, classicPro)).toBe('');
  });
  it('the same controls keep the tip, on any course', () => {
    const tip = { text: 'Stay on the Wall: hold the pad', ...thumb };
    expect(tipFor(tip, thumb)).toBe(tip.text);
    expect(tipFor(tip, { ...thumb, course: 'show' })).toBe(tip.text);
  });
  it('no tip, no line', () => {
    expect(tipFor(null, thumb)).toBe('');
    expect(tipFor({ text: '', ...thumb }, thumb)).toBe('');
  });
});

describe('the countdown names the controls when they change (0468)', () => {
  it('one thumb → Pro on the full pad names GO, RELEASE and LIFT, never the pad or the amber dot', () => {
    const line = controlsLine(thumb, classicPro);
    expect(line).toMatch(/^Pro pad: /);
    expect(line.length).toBeLessThanOrEqual(60);   // it shares the cue's box with the HUD on a 360 px phone
    for (const w of ['GO', 'RELEASE', 'LIFT', 'BRAKE line']) expect(line).toContain(w);
    expect(line).not.toMatch(/amber dot|holding the pad|the pad:? (to|in)/i);
  });
  it('Pro → back to one thumb names the pad', () => {
    expect(controlsLine(classicPro, thumb)).toMatch(/^One thumb: hold the pad/);
  });
  it('Advanced on the full pad names the down-jet pads', () => {
    expect(controlsLine(classicPro, { ...classicPro, tier: 'advanced' })).toContain('the down-jet pads');
  });
  it('the Lineup names LIFT at the line', () => {
    expect(controlsLine(thumb, { ...classicPro, course: 'lineup' })).toContain('LIFT at the line');
  });
  it('every line is short: the cue shares its box with the HUD on a 360 px phone', () => {
    for (const tier of ['assist', 'pro', 'advanced']) for (const course of ['show', 'wall', 'lineup']) {
      expect(controlsLine(thumb, { ...classicPro, tier, course }).length, `${tier} ${course}`).toBeLessThanOrEqual(64);
    }
    for (const course of ['show', 'wall', 'lineup']) expect(controlsLine(classicPro, { ...thumb, course }).length).toBeLessThanOrEqual(64);
  });
  it('the compact HUD has no room for it: no line there', () => {
    expect(controlsLine(thumb, classicPro, { compact: true })).toBe('');
    expect(controlsLine(classicPro, thumb, { compact: true })).toBe('');
  });
  it('nothing when the controls are the same, on a first run, or off touch (the keys never move)', () => {
    expect(controlsLine(thumb, { ...thumb, course: 'show' })).toBe('');
    expect(controlsLine(null, classicPro)).toBe('');
    const keys = { device: 'key', scheme: 'classic', tier: 'assist', course: 'wall' };
    expect(controlsLine(keys, { ...keys, tier: 'pro' })).toBe('');
  });
});
