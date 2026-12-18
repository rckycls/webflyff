// @vitest-environment jsdom
// custom (owner 2026-12-16, vendor-stall): the My Stall window (world/hud/stall/myStallWindow.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MyStall } from '@flyffweb/protocol';
import type { UiArt } from '../src/world/hud/art';
import { MyStallWindow } from '../src/world/hud/stall/myStallWindow';
import { AppId } from '../src/world/hud/applets';
import { TaskMenu } from '../src/world/hud/taskMenu';
import type { GameData } from '../src/world/gameData';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };
const data = {
  texts: new Map(),
  itemProps: new Map([
    [21, { id: 21, name: 'Sword', icon: 'ui/item/sword.png', packMax: 1 }],
    [2800, { id: 2800, name: 'Sunstone', icon: 'ui/item/sunstone.png', packMax: 9999 }],
  ]),
} as unknown as GameData;

const open: MyStall = {
  state: 'open', character: '', secondsLeft: 6 * 3600 + 20 * 60 + 5, slots: 8,
  goods: [
    { slot: 0, item: { objectId: 1, itemId: 21, count: 1, abilityOption: 5 }, count: 1, price: 5_000_000, currency: 0 },
    { slot: 1, item: { objectId: 2, itemId: 2800, count: 12 }, count: 12, price: 3, currency: 2 },
  ],
  penya: 2_400_000, perin: 0, chips: 9,
  sales: [{ itemId: 2800, count: 4, price: 3, currency: 2, buyer: 'Ben', at: 1_800_000_000 }],
  offers: [
    { slot: 0, buyer: 'Cy', online: true, penya: 2_000_000, perin: 1, chips: 5, at: 1_800_000_000 },
    { slot: 0, buyer: 'Dee', online: false, penya: 0, perin: 2, chips: 0, at: 1_800_000_000 },
  ],
};

function setUp(mine: MyStall | null) {
  const actions = { takeBack: vi.fn(), collect: vi.fn(), takeDown: vi.fn(), openAgain: vi.fn(), whisper: vi.fn() };
  const window = new MyStallWindow(art, actions, data, document);
  document.body.append(window.element);
  window.open();
  window.set(mine);
  const names = (): string[] => [...window.element.querySelectorAll<HTMLElement>('[data-button]')]
    .map((b) => b.dataset.button!);
  const press = (name: string, at = 0): void => window.element.querySelectorAll<HTMLButtonElement>(`[data-button="${name}"]`)[at]!.click();
  return { window, actions, names, press, text: () => window.element.textContent ?? '' };
}

beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); });
afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });

describe('My Stall', () => {
  it('lists the items, the money, the sales and the time left', () => {
    const { text } = setUp(open);
    expect(text()).toContain('6h 20m left today');
    expect(text()).toContain('Sword +5');
    expect(text()).toContain('5,000,000 penya');
    expect(text()).toContain('12 left');
    expect(text()).toContain('2,400,000 penya, 9 Red Chips');
    expect(text()).toContain('Sunstone x4');
  });

  it('says there is no time limit', () => {
    expect(setUp({ ...open, secondsLeft: -1 }).text()).toContain('no time limit');
  });

  it('shows each offer on its item, with Whisper only for a buyer online', () => {
    const { names, press, actions, text } = setUp(open);
    expect(text()).toContain('Cy (online) offers 2,000,000 penya, 1 Perin, 5 Red Chips');
    expect(text()).toContain('Dee offers 2 Perin');
    expect(names().filter((n) => n === 'whisper')).toHaveLength(1);
    press('whisper');
    expect(actions.whisper).toHaveBeenCalledWith('Cy');
  });

  it('takes one item back by its slot', () => {
    const { press, actions } = setUp(open);
    press('take-back', 1);
    expect(actions.takeBack).toHaveBeenCalledWith(1);
  });

  it('has Collect and Take down while open, and Open again too once closed', () => {
    const stall = setUp(open);
    expect(stall.names()).toEqual(expect.arrayContaining(['collect', 'take-down']));
    expect(stall.names()).not.toContain('open-again');
    stall.press('collect');
    stall.press('take-down');
    expect(stall.actions.collect).toHaveBeenCalled();
    expect(stall.actions.takeDown).toHaveBeenCalled();
    stall.window.set({ ...open, state: 'closed' });
    expect(stall.names()).toEqual(expect.arrayContaining(['collect', 'take-down', 'open-again']));
    expect(stall.text()).toContain('Closed');
    stall.press('open-again');
    expect(stall.actions.openAgain).toHaveBeenCalled();
  });

  it("has no buttons for another character's stall, and says whose it is", () => {
    const stall = setUp({ ...open, state: 'other', character: 'Ana', goods: [], sales: [], offers: [] });
    expect(stall.text()).toContain('Ana');
    expect(stall.names()).toEqual([]);
  });

  it('says how to set one up with none, and waits for the answer before that', () => {
    expect(setUp({ ...open, state: 'none', goods: [], sales: [], offers: [] }).text()).toContain('Set up stall');
    expect(setUp(null).names()).toEqual([]);
  });
});

describe('the look (owner 2026-12-19: game buttons, sections, a bigger window)', () => {
  it('is bigger than the first 440 x 340', () => {
    const { window } = setUp(open);
    expect(parseInt(window.element.style.width, 10)).toBeGreaterThanOrEqual(560);
    expect(parseInt(window.element.style.height, 10)).toBeGreaterThanOrEqual(460);
  });

  it('draws every button with the game art, its word on the Start button picture', () => {
    const { window } = setUp({ ...open, state: 'closed' });
    const buttons = [...window.element.querySelectorAll<HTMLButtonElement>('.hud-window-body [data-button]')];
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) expect(button.classList.contains('hud-word-button')).toBe(true);
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(expect.arrayContaining(['Take back', 'Whisper', 'Collect money', 'Take down stall', 'Open again']));
  });

  it('puts the items, their offers, the sales and the money in sections of their own', () => {
    const { window } = setUp(open);
    const titles = [...window.element.querySelectorAll('.stall-section')].map((t) => t.textContent);
    expect(titles).toEqual(['Items on sale (2)', 'Sales']);
    const sword = window.element.querySelectorAll('.stall-good')[0]!;
    expect(sword.querySelector('.stall-offers-title')?.textContent).toBe('Offers (2)');
    expect(window.element.querySelector('.stall-money-box [data-button="collect"]')).not.toBeNull();
  });
});

describe('the Start menu', () => {
  it('has My Stall, with a dot on it and on its folder while there is news', () => {
    const menu = new TaskMenu(art, [{ folder: 'Systems', items: [{ id: AppId.MY_STALL, text: 'My Stall', enabled: true }] }],
      () => {}, () => null, document);
    const line = menu.element.querySelector<HTMLElement>('[aria-label="My Stall"].hud-menu-line')!;
    const folder = menu.element.querySelector<HTMLElement>('.hud-menu-folder')!;
    menu.setAlert(AppId.MY_STALL, true);
    expect([line.hasAttribute('data-alert'), folder.hasAttribute('data-alert')]).toEqual([true, true]);
    menu.setAlert(AppId.MY_STALL, false);
    expect([line.hasAttribute('data-alert'), folder.hasAttribute('data-alert')]).toEqual([false, false]);
  });
});
