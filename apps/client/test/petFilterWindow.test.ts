// @vitest-environment jsdom
// custom (owner 2026-11-16, round 2 2026-11-29): the Pet Filter window (hud/petFilterWindow.ts): a box for every item kind.

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UiArt } from '../src/world/hud/art';
import { PET_FILTER_LAYOUT, PetFilterWindow } from '../src/world/hud/petFilterWindow';
import type { PetFilterBox } from '../src/world/items/petFilter';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };

afterEach(() => document.body.replaceChildren());

function opened(filter: ReadonlySet<PetFilterBox>): { window: PetFilterWindow; checks: HTMLButtonElement[] } {
  const window = new PetFilterWindow(art);
  document.body.append(window.window.element);
  window.open(filter);
  return { window, checks: [...window.window.frame.body.querySelectorAll<HTMLButtonElement>('[role="checkbox"]')] };
}

const check = (checks: HTMLButtonElement[], name: string): HTMLButtonElement => checks.find((c) => c.getAttribute('aria-label') === name)!;
const ticked = (checks: HTMLButtonElement[]): string[] =>
  checks.filter((c) => c.getAttribute('aria-checked') === 'true').map((c) => c.getAttribute('aria-label')!);
const word = (window: PetFilterWindow, name: string): HTMLButtonElement =>
  window.window.frame.body.querySelector<HTMLButtonElement>(`[data-pet-filter="${name}"]`)!;

describe('the Pet Filter window', () => {
  it('has seven groups, 35 checks in five columns, Check All, Clear All, Apply and the bottom line', () => {
    const { window, checks } = opened(new Set());
    expect(window.window.frame.element.querySelector('.hud-window-title')!.textContent).toBe('Pet Filter');
    expect([PET_FILTER_LAYOUT.width, PET_FILTER_LAYOUT.height]).toEqual([660, 250]);
    const bars = ['WIDC_PF_FOOD', 'WIDC_PF_JEWELLERY', 'WIDC_PF_WEAPONS', 'WIDC_PF_ARMOUR', 'WIDC_PF_CARDS', 'WIDC_PF_MATERIALS', 'WIDC_PF_MISC']
      .map((id) => window.window.control(id).textContent);
    expect(bars).toEqual(['Food', 'Jewellery', 'Weapons', 'Armour', 'Cards', 'Materials', 'Misc.']);
    expect(window.window.control('WIDC_PF_LINE').textContent).toBe('Choose the items you DO NOT want to pick up');
    expect(checks).toHaveLength(35);
    // the cards in two columns under one bar: 3% under 2% in the first, C beside it in the second
    const card3 = check(checks, '3% Cards'), cardC = check(checks, 'C Cards');
    expect([card3.style.left, card3.style.top, card3.style.width, card3.style.height]).toEqual(['264px', '68px', '124px', '16px']);
    expect([cardC.style.left, cardC.style.top]).toEqual(['392px', '48px']);
    expect(check(checks, 'Everything Else').title).toContain('not in another box');
    // nothing outside the window's 648 px client area
    for (const c of checks) expect(parseFloat(c.style.left) + parseFloat(c.style.width)).toBeLessThanOrEqual(648);
    const apply = window.window.button('WIDC_BUTTON1');
    expect(apply.style.backgroundImage).toContain('buttcharapply');
    expect(apply.dataset.word).toBe('Apply');
    expect([word(window, 'all').textContent, word(window, 'none').textContent]).toEqual(['Check All', 'Clear All']);
    expect(word(window, 'none').disabled).toBe(true);
  });

  it("shows the kept filter checked; Apply hands over the window's copy and closes", () => {
    const { window, checks } = opened(new Set<PetFilterBox>(['card2', 'scroll']));
    expect(ticked(checks)).toEqual(['2% Cards', 'Scrolls']);
    const applied = vi.fn();
    window.onApply = applied;
    check(checks, '2% Cards').click();
    check(checks, 'D Cards').click();
    window.window.button('WIDC_BUTTON1').click();
    expect([...applied.mock.calls[0]![0]].sort()).toEqual(['cardD', 'scroll']);
    expect(window.isOpen).toBe(false);
  });

  it('Check All and Clear All fill and empty the copy, greyed when there is nothing to do', () => {
    const { window, checks } = opened(new Set());
    word(window, 'all').click();
    expect(ticked(checks)).toHaveLength(35);
    expect(word(window, 'all').disabled).toBe(true);
    expect(word(window, 'none').disabled).toBe(false);
    word(window, 'none').click();
    expect(ticked(checks)).toEqual([]);
  });

  it('drops the changes when it closes another way, and the Start menu line toggles it', () => {
    const { window, checks } = opened(new Set());
    const applied = vi.fn();
    window.onApply = applied;
    check(checks, 'Keys').click();
    window.toggle(new Set());
    expect(window.isOpen).toBe(false);
    expect(applied).not.toHaveBeenCalled();
    window.toggle(new Set());
    expect(window.isOpen).toBe(true);
    expect(ticked(checks)).toEqual([]);
  });
});
