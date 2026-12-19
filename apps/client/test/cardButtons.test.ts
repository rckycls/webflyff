// @vitest-environment jsdom
// custom (owner 2026-12-20): the phone item card's close box (the window's own) and its buttons as icons with a small name
import { describe, expect, it } from 'vitest';
import type { UiArt } from '../src/world/hud/art';
import { CARD_ACTION_ICONS, cardCloseButton, dressCardButton } from '../src/world/hud/cardButtons';
import { OWN_ICONS } from '../src/world/hud/ownIcons';

const art = { url: (key: string) => `/assets/${key}` } as unknown as UiArt;

describe('the phone item card buttons', () => {
  it('shows an action as its icon with its name under it, the name kept for a screen reader', () => {
    const el = document.createElement('button');
    dressCardButton(el, art, 'taskbar', 'Task bar');
    expect(el.dataset.itemAction).toBe('taskbar');
    expect(el.classList.contains('hud-card-action')).toBe(true);
    expect(el.querySelector('img')!.getAttribute('src')).toBe('/assets/ui/act/taskbar.png');
    expect(el.querySelector('span')!.textContent).toBe('Task bar');
    expect(el.getAttribute('aria-label')).toBe('Task bar');
  });

  it('keeps the words of an action with no icon, and of any without the art', () => {
    const buy = document.createElement('button');
    dressCardButton(buy, art, 'buy', 'Buy');
    expect(buy.textContent).toBe('Buy');
    expect(buy.querySelector('img')).toBeNull();
    const equip = document.createElement('button');
    dressCardButton(equip, undefined, 'equip', 'Equip');
    expect(equip.textContent).toBe('Equip');
  });

  it('has a drawn icon for every action', () => {
    for (const key of Object.values(CARD_ACTION_ICONS)) expect(OWN_ICONS.has(key), key).toBe(true);
  });

  it('closes with the window\'s own close button', () => {
    let closed = 0;
    const el = cardCloseButton(document, art, () => closed++);
    expect(el.classList.contains('is-window-exit')).toBe(true);
    expect(el.style.backgroundImage).toMatch(/buttwndexit/i);
    expect(el.textContent).toBe('');
    el.click();
    expect(closed).toBe(1);
    expect(cardCloseButton(document, undefined, () => {}).textContent).toBe('×');
  });
});
