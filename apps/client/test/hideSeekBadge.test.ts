// @vitest-environment jsdom
// custom (owner 2026-12-07): Hide and Seek's side badge (world/hideSeek/hideSeekBadge.ts, hideSeekIcon.ts): its words from the
// World's HIDESEEK_STATE, counted down on the client from when the state came.
import { describe, expect, it } from 'vitest';
import type { HideSeekState } from '@flyffweb/protocol';
import { hideSeekBadgeText, hideSeekRulesTitle } from '../src/world/hideSeek/hideSeekBadge';
import { HideSeekIcon } from '../src/world/hideSeek/hideSeekIcon';

const state = (s: Partial<HideSeekState>): HideSeekState => ({ phase: 2, round: 1, rounds: 5, secLeft: 120, points: 0, minPoints: 3, ...s });

describe('hideSeekBadgeText', () => {
  it('the notice counts down to the first round', () => {
    expect(hideSeekBadgeText(state({ phase: 1, round: 1, secLeft: 581 }), 0, 0)).toBe('Hide and Seek 9:41');
    expect(hideSeekBadgeText(state({ phase: 1, secLeft: 600 }), 0, 0)).toBe('Hide and Seek 10:00');
  });

  it('a round shows the round, the points and the time left', () => {
    expect(hideSeekBadgeText(state({ phase: 2, round: 2, points: 1, secLeft: 84 }), 0, 0)).toBe('Round 2/5 · 1 pt · 1:24');
    expect(hideSeekBadgeText(state({ phase: 2, round: 2, points: 2, secLeft: 84 }), 0, 0)).toBe('Round 2/5 · 2 pts · 1:24');
    expect(hideSeekBadgeText(state({ phase: 2, round: 1, points: 0, secLeft: 120 }), 0, 0)).toBe('Round 1/5 · 0 pts · 2:00');
  });

  it('a break shows the next round', () => {
    expect(hideSeekBadgeText(state({ phase: 3, round: 3, secLeft: 12 }), 0, 0)).toBe('Round 3 in 0:12');
  });

  it('counts down from when the state came, in whole seconds', () => {
    expect(hideSeekBadgeText(state({ phase: 3, round: 2, secLeft: 10 }), 1000, 4500)).toBe('Round 2 in 0:07');
    expect(hideSeekBadgeText(state({ phase: 2, round: 2, points: 1, secLeft: 84 }), 0, 999)).toBe('Round 2/5 · 1 pt · 1:24');
  });

  it('never goes below 0:00', () => {
    expect(hideSeekBadgeText(state({ phase: 3, round: 2, secLeft: 10 }), 0, 60_000)).toBe('Round 2 in 0:00');
    expect(hideSeekBadgeText(state({ phase: 2, round: 5, secLeft: 3 }), 0, 9_000)).toBe('Round 5/5 · 0 pts · 0:00');
  });

  it('idle or no state: no badge', () => {
    expect(hideSeekBadgeText(state({ phase: 0, round: 0, secLeft: 0 }), 0, 0)).toBeNull();
    expect(hideSeekBadgeText(undefined, 0, 0)).toBeNull();
    expect(hideSeekBadgeText(null, 0, 0)).toBeNull();
  });

  it('the rules line', () => {
    expect(hideSeekRulesTitle(3)).toBe('Find Openg and click Found You! 3+ points = prize box');
  });
});

describe('HideSeekIcon', () => {
  it('is hidden with no text, shows the text and the rules as its title, and calls press on a click', () => {
    let pressed = 0;
    const icon = new HideSeekIcon(() => { pressed += 1; }, document);
    expect(icon.element.hidden).toBe(true);
    expect(icon.element.className).toBe('hud-hideseek-icon');
    icon.refresh('Hide and Seek 9:41', hideSeekRulesTitle(3));
    expect(icon.element.hidden).toBe(false);
    expect(icon.element.textContent).toBe('Hide and Seek 9:41');
    expect(icon.element.title).toBe('Find Openg and click Found You! 3+ points = prize box');
    icon.element.click();
    expect(pressed).toBe(1);
    icon.refresh(null, '');
    expect(icon.element.hidden).toBe(true);
  });
});
