// @vitest-environment jsdom
// custom (owner 2026-12-01): Shop Buyback, the shop window's Buyback tab (hud/shopWindow.ts). The World keeps the list and
// decides every buy-back (outer repo patches/2026-12-01-shop-buyback.patch); the tab shows it, counts the minutes down,
// makes the client's own checks (penya, room), asks once and sends the sale's key.
import { afterEach, expect, it, vi } from 'vitest';
import type { ShopBuybackEntry } from '@flyffweb/protocol';
import { BUYBACK_EMPTY, ShopWindow, buybackQuestion } from '../src/world/hud/shopWindow';
import { newVagrant, ownGameData, itemProp } from './helpers/ownState';

afterEach(() => { vi.useRealTimers(); document.body.replaceChildren(); });

const SWORD: ShopBuybackEntry = { key: 5, secondsLeft: 1790, price: 1250, item: { objectId: 5, itemId: 21, count: 1, abilityOption: 7 } };
const POTIONS: ShopBuybackEntry = { key: 4, secondsLeft: 70, price: 125, item: { objectId: 4, itemId: 2800, count: 40 } };

function setup() {
  const own = newVagrant(), data = ownGameData();
  own.gold = 10_000;
  data.itemProps.set(21, { ...itemProp({ id: 21, part: 2, packMax: 1 }), cost: 4000, name: 'Sword' });
  data.itemProps.set(2800, { ...itemProp({ id: 2800, part: -1, packMax: 99 }), cost: 10, name: 'Potion' });
  let confirmed: (() => void) | null = null;
  const actions = {
    open: vi.fn(), close: vi.fn(), buy: vi.fn(), sell: vi.fn(), buybackList: vi.fn(), buyback: vi.fn(),
    confirm: vi.fn((_text: string, ok: () => void) => { confirmed = ok; }), alert: vi.fn(),
  };
  const ui = new ShopWindow({ url: () => '', sheets: null }, data, () => own, () => true, actions);
  document.body.append(ui.frame.element);
  const q = <T extends Element = HTMLElement>(selector: string): T | null => ui.frame.element.querySelector<T>(selector);
  return { own, ui, actions, q, ok: () => { confirmed?.(); confirmed = null; } };
}

it('asks for the list when the shop opens; the tab shows only once the World answers', () => {
  const { ui, actions, q } = setup();
  ui.open(7, 'Luda');
  expect(actions.buybackList).toHaveBeenCalledTimes(1);
  ui.receive(7, [[], [], [], []]);
  expect(q('[data-shop-tab="buyback"]')).toBeNull();
  ui.receiveBuyback([]);
  const tab = q<HTMLButtonElement>('[data-shop-tab="buyback"]')!;
  expect(tab.textContent).toBe('Buyback');
  // the empty, unnamed stock tabs 2-4 make room (tab 1 is the chosen one)
  expect([...ui.frame.element.querySelectorAll('.shop-tabs button')].map((b) => b.getAttribute('aria-label'))).toEqual(['Stock tab 1', 'Buyback']);
  ui.receive(7, [[], [], [{ objectId: 1, itemId: 2800, count: 99 }], []]);
  expect([...ui.frame.element.querySelectorAll('.shop-tabs button')].map((b) => b.getAttribute('aria-label'))).toEqual(['Stock tab 1', 'Stock tab 3', 'Buyback']);
  tab.click();
  expect(q('.shop-buyback-empty')!.textContent).toBe(BUYBACK_EMPTY);
  // the shop opened again: no tab until the World answers again
  ui.open(7, 'Luda');
  expect(actions.buybackList).toHaveBeenCalledTimes(2);
  expect(q('[data-shop-tab="buyback"]')).toBeNull();
  ui.dispose();
});

it('shows each sale newest first with its count and minutes; Buy asks once and sends the key', () => {
  const { ui, actions, q, ok } = setup();
  ui.open(7, 'Luda'); ui.receive(7, [[], [], [], []]); ui.receiveBuyback([SWORD, POTIONS]);
  q<HTMLButtonElement>('[data-shop-tab="buyback"]')!.click();
  const cells = [...ui.frame.element.querySelectorAll<HTMLElement>('[data-buyback-key]')];
  expect(cells.map((cell) => cell.dataset.buybackKey)).toEqual(['5', '4']);
  expect(cells[0]!.querySelector('.shop-buyback-left')!.textContent).toBe('30m');
  expect(cells[0]!.querySelector('.shop-buyback-count')).toBeNull();
  expect(cells[1]!.querySelector('.shop-buyback-count')!.textContent).toBe('40');
  expect(cells[1]!.querySelector('.shop-buyback-left')!.textContent).toBe('2m');
  // Buy with nothing chosen
  q<HTMLButtonElement>('[data-shop-action=buy]')!.click();
  expect(q('.shop-feedback')!.textContent).toBe('Select an item to buy back.');
  cells[0]!.click();
  expect(q('[data-shop-price="caption"]')!.textContent).toBe('Buyback Price');
  expect(q('.shop-price output')!.textContent).toBe('1250');
  expect(q<HTMLInputElement>('[name=quantity]')!.disabled).toBe(true);
  q<HTMLButtonElement>('[data-shop-action=buy]')!.click();
  expect(actions.confirm).toHaveBeenCalledWith('Buy back Sword for 1,250 penya?', expect.any(Function));
  expect(actions.buyback).not.toHaveBeenCalled();
  ok();
  expect(actions.buyback).toHaveBeenCalledWith(5);
  expect(actions.buy).not.toHaveBeenCalled();
  // the World's next list without it: the choice goes
  ui.receiveBuyback([POTIONS]);
  expect(q('[data-buyback-key="5"]')).toBeNull();
  expect(q('[data-shop-price="caption"]')!.textContent).toBe('Item Price');
  ui.dispose();
});

it('refuses without the penya or the room, and never sends', () => {
  const { own, ui, actions, q } = setup();
  ui.open(7, 'Luda'); ui.receive(7, [[], [], [], []]); ui.receiveBuyback([SWORD]);
  q<HTMLButtonElement>('[data-shop-tab="buyback"]')!.click();
  q<HTMLButtonElement>('[data-buyback-key="5"]')!.click();
  own.gold = 1249;
  q<HTMLButtonElement>('[data-shop-action=buy]')!.click();
  expect(actions.alert).toHaveBeenCalled();
  own.gold = 10_000;
  own.inventorySlots.fill(0xffffffff); own.inventory!.clear();
  for (let i = 0; i < 102; i++) { own.inventorySlots[i] = i; own.inventory!.set(i, { objectId: i, itemId: 2800, count: 99 }); }
  q<HTMLButtonElement>('[data-shop-action=buy]')!.click();
  expect(q('.shop-feedback')!.textContent).toBe('Your inventory is full.');
  expect(actions.confirm).not.toHaveBeenCalled();
  expect(actions.buyback).not.toHaveBeenCalled();
  ui.dispose();
});

it('the amount is fixed only while a sale is chosen: a bag item sells by its own amount from the Buyback tab', () => {
  const { own, ui, actions, q } = setup();
  own.inventory!.set(6, { objectId: 6, itemId: 2800, count: 3 });
  ui.open(7, 'Luda'); ui.receive(7, [[], [], [], []]); ui.receiveBuyback([SWORD]);
  q<HTMLButtonElement>('[data-shop-tab="buyback"]')!.click();
  const quantity = q<HTMLInputElement>('[name=quantity]')!;
  expect(quantity.disabled).toBe(false);
  q<HTMLButtonElement>('[data-buyback-key="5"]')!.click();
  expect(quantity.disabled).toBe(true);
  ui.selectSell(6);
  expect(quantity.disabled).toBe(false);
  quantity.value = '2'; q<HTMLButtonElement>('[data-shop-action=sell]')!.click();
  expect(actions.sell).toHaveBeenCalledWith(6, 2);
  ui.dispose();
});

it('counts the minutes down and drops a sale whose time ran out', () => {
  vi.useFakeTimers();
  const { ui, q } = setup();
  ui.open(7, 'Luda'); ui.receive(7, [[], [], [], []]); ui.receiveBuyback([SWORD, POTIONS]);
  q<HTMLButtonElement>('[data-shop-tab="buyback"]')!.click();
  q<HTMLButtonElement>('[data-buyback-key="4"]')!.click();
  vi.advanceTimersByTime(65_000); ui.update();
  expect(q('[data-buyback-key="5"] .shop-buyback-left')!.textContent).toBe('29m');
  vi.advanceTimersByTime(10_000); ui.update();
  expect(q('[data-buyback-key="4"]')).toBeNull();
  expect(q('[data-buyback-key="5"]')).not.toBeNull();
  expect(q('[data-shop-price="caption"]')!.textContent).toBe('Item Price');
  ui.dispose();
});

it('the question names the stack', () => {
  expect(buybackQuestion('Potion', 40, 125)).toBe('Buy back Potion ×40 for 125 penya?');
  expect(buybackQuestion('Sword', 1, 2_100_000_000)).toBe('Buy back Sword for 2,100,000,000 penya?');
});
