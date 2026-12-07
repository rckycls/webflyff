// @vitest-environment jsdom
// custom (owner 2026-12-08, "a dedicated quick sell/buy window where you can open anywhere"): the shop window as Quick Sell
// (hud/shopWindow.ts `openQuick`). No vendor: a Sell tab listing the bag's ticked items, the Buyback tab; its sales and
// buy-backs go as QUICK_SELL / QUICK_BUYBACK, and the World makes the shop's checks (outer repo
// patches/2026-12-08-quick-sell.patch).
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ShopBuybackEntry } from '@flyffweb/protocol';
import { BULK_SELL_GAP_MS } from '../src/world/items/bulkSell';
import { QUICK_SELL_EMPTY, QUICK_SELL_ONE, QUICK_SELL_TITLE, ShopWindow } from '../src/world/hud/shopWindow';
import { itemProp, newVagrant, ownGameData } from './helpers/ownState';

const POTION = 2800, CARD = 2801;
const SOLD: ShopBuybackEntry = { key: 9, secondsLeft: 1790, price: 125, item: { objectId: 9, itemId: POTION, count: 10 } };

afterEach(() => { vi.useRealTimers(); document.body.replaceChildren(); });

function setup() {
  const own = newVagrant(), data = ownGameData();
  own.gold = 1000;
  data.itemProps.set(POTION, { ...itemProp({ id: POTION, part: -1, kind3: 0, packMax: 99 }), cost: 40, name: 'Potion' });
  data.itemProps.set(CARD, { ...itemProp({ id: CARD, part: -1, kind3: 0, packMax: 99 }), cost: 400, name: 'Card' });
  own.inventory!.set(6, { objectId: 6, itemId: POTION, count: 10 });
  own.inventory!.set(7, { objectId: 7, itemId: CARD, count: 2 });
  let confirmed: (() => void) | null = null;
  const actions = {
    open: vi.fn(), close: vi.fn(), buy: vi.fn(), sell: vi.fn(), buybackList: vi.fn(), buyback: vi.fn(),
    quickSell: vi.fn(), quickBuyback: vi.fn(),
    confirm: vi.fn((_text: string, ok: () => void) => { confirmed = ok; }), alert: vi.fn(),
  };
  // a vendor check that always fails: Quick Sell has no vendor to check
  const ui = new ShopWindow({ url: () => '', sheets: null }, data, () => own, () => false, actions);
  document.body.append(ui.frame.element);
  const q = <T extends Element = HTMLElement>(selector: string): T | null => ui.frame.element.querySelector<T>(selector);
  const text = (): string => ui.frame.element.textContent ?? '';
  return { own, ui, actions, q, text, ok: () => { confirmed?.(); confirmed = null; } };
}

describe('Quick Sell', () => {
  it('opens anywhere with Select on, asks for the buy-back list and sends no OpenShop', () => {
    const { ui, actions, q, text } = setup();
    const opened = vi.fn(); ui.onOpen = opened;
    ui.openQuick();
    expect(ui.frame.isOpen).toBe(true); expect(ui.isQuick).toBe(true); expect(opened).toHaveBeenCalledTimes(1);
    expect(ui.frame.element.getAttribute('aria-label')).toBe(QUICK_SELL_TITLE);
    expect(actions.open).not.toHaveBeenCalled(); expect(actions.buybackList).toHaveBeenCalledTimes(1);
    expect(ui.bulkPicking).toBe(true);
    expect(q('.shop-buyback-empty')!.textContent).toBe(QUICK_SELL_EMPTY);
    expect(q('.shop-heading')!.textContent).toBe('Items to Sell');
    // the Sell tab alone until the World answers, then the Buyback tab after it
    expect([...ui.frame.element.querySelectorAll('.shop-tabs button')].map((b) => b.textContent)).toEqual(['Sell']);
    ui.receiveBuyback([]);
    expect([...ui.frame.element.querySelectorAll('.shop-tabs button')].map((b) => b.textContent)).toEqual(['Sell', 'Buyback']);
    // no buying on the Sell tab
    expect(q<HTMLButtonElement>('[data-shop-action=buy]')!.disabled).toBe(true);
    expect(text()).not.toContain('Vendor items');
    // shut: no CloseShop either
    ui.frame.close();
    expect(actions.close).not.toHaveBeenCalled(); expect(ui.isQuick).toBe(false);
    ui.dispose();
  });

  it('lists the ticked items, a tap unticks; Sell asks once, then sends QUICK_SELL a stack at a time', () => {
    vi.useFakeTimers();
    const { own, ui, actions, q, text, ok } = setup();
    ui.openQuick();
    ui.tick(6); ui.tick(7);
    expect([...ui.frame.element.querySelectorAll<HTMLElement>('[data-quick-sell-id]')].map((cell) => cell.dataset.quickSellId)).toEqual(['6', '7']);
    expect(q('[data-quick-sell-id="6"] .shop-buyback-count')!.textContent).toBe('10');
    // 10 x 10 + 2 x 100
    expect(q('[data-shop-price="caption"]')!.textContent).toBe('Total (2)');
    expect(q('.shop-price output')!.textContent).toBe('300');
    q<HTMLButtonElement>('[data-quick-sell-id="7"]')!.click();
    expect(ui.isTicked(7)).toBe(false);
    expect([...ui.frame.element.querySelectorAll<HTMLElement>('[data-quick-sell-id]')].map((cell) => cell.dataset.quickSellId)).toEqual(['6']);
    ui.tick(7);
    q<HTMLButtonElement>('[data-shop-action=sell]')!.click();
    expect(actions.confirm).toHaveBeenCalledTimes(1);
    expect(actions.confirm.mock.calls[0]![0]).toBe('Sell 2 items for about 300 penya?');
    ok();
    vi.advanceTimersByTime(BULK_SELL_GAP_MS);
    expect(actions.quickSell.mock.calls).toEqual([[6, 10, false], [7, 2, true]]);
    expect(actions.sell).not.toHaveBeenCalled();
    // the World takes them: the sale ends, Select stays on with nothing ticked
    own.inventory!.delete(6); own.inventory!.delete(7); own.inventoryRevision++; own.gold += 300; ui.update();
    expect(ui.bulkSelling).toBe(false); expect(ui.bulkPicking).toBe(true);
    expect(text()).toContain('Sold 2 items.');
    expect(q('.shop-buyback-empty')!.textContent).toBe(QUICK_SELL_EMPTY);
    ui.dispose();
  });

  it('with Select off sells part of a stack; a World refusal shows in the status line', () => {
    const { ui, actions, q, text } = setup();
    ui.openQuick();
    ui.toggleBulk();
    expect(ui.bulkPicking).toBe(false);
    expect(q('.shop-buyback-empty')!.textContent).toBe(QUICK_SELL_ONE);
    ui.selectSell(6);
    expect(q('[data-quick-sell-id="6"]')!.classList.contains('is-selected')).toBe(true);
    const amount = q<HTMLInputElement>('input[name=quantity]')!;
    amount.value = '4';
    q<HTMLButtonElement>('[data-shop-action=sell]')!.click();
    expect(actions.quickSell).toHaveBeenCalledWith(6, 4);
    expect(actions.sell).not.toHaveBeenCalled();
    ui.feedback("Quick Sell can't be used while trading or at a personal shop.");
    expect(text()).toContain("Quick Sell can't be used while trading");
    ui.dispose();
  });

  it('buys back on the Buyback tab with QUICK_BUYBACK; a tick shows the Sell tab again', () => {
    const { ui, actions, q, ok } = setup();
    ui.openQuick(); ui.receiveBuyback([SOLD]);
    q<HTMLButtonElement>('[data-shop-tab="buyback"]')!.click();
    expect(q<HTMLButtonElement>('[data-shop-action=buy]')!.disabled).toBe(false);
    q<HTMLButtonElement>('[data-buyback-key="9"]')!.click();
    q<HTMLButtonElement>('[data-shop-action=buy]')!.click();
    expect(actions.confirm.mock.calls[0]![0]).toBe('Buy back Potion ×10 for 125 penya?');
    ok();
    expect(actions.quickBuyback).toHaveBeenCalledWith(9); expect(actions.buyback).not.toHaveBeenCalled();
    ui.tick(6);
    expect(q('[data-shop-tab="sell"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(q('[data-quick-sell-id="6"]')).not.toBeNull();
    ui.dispose();
  });

  it('the Start menu toggles it; an NPC shop opened over it is a shop again', () => {
    const { ui, actions } = setup();
    ui.toggleQuick(); expect(ui.isQuick).toBe(true);
    ui.toggleQuick(); expect(ui.frame.isOpen).toBe(false);
    ui.toggleQuick();
    // the NPC shop (its vendor check passes here)
    const shop = new ShopWindow({ url: () => '', sheets: null }, ownGameData(), () => newVagrant(), () => true, actions);
    document.body.append(shop.frame.element);
    shop.openQuick(); shop.open(7, 'Luda');
    expect(shop.isQuick).toBe(false); expect(shop.frame.element.getAttribute('aria-label')).toBe('Shop');
    expect(actions.open).toHaveBeenCalledWith(7); expect(shop.bulkPicking).toBe(false);
    shop.dispose(); ui.dispose();
  });
});
