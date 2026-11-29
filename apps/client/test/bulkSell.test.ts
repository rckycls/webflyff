// @vitest-environment jsdom
// custom (owner 2026-11-29): the NPC shop's bulk sale (items/bulkSell.ts, shopWindow.ts, inventoryWindow.ts).
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BULK_SELL_GAP_MS, SELL_GOLD_LIMIT, bulkSellPlan, bulkSellQuestion, saleOfStack, sellRefusal,
} from '../src/world/items/bulkSell';
import { shopSellPrice } from '../src/world/items/itemTooltip';
import { ShopWindow } from '../src/world/hud/shopWindow';
import { InventoryWindow } from '../src/world/hud/inventoryWindow';
import { itemProp, newVagrant, ownGameData } from './helpers/ownState';

const ART = { url: () => '', sheets: null };
const POTION = 2800, CARD = 2801, QUEST = 2802, PERIN = 26456;

afterEach(() => { vi.useRealTimers(); document.body.replaceChildren(); });

describe('bulk sell rules', () => {
  it('refuses what OnSellItem refuses: worn, quest, event, Perin, seal, the vagrant board, a held item', () => {
    const plain = itemProp({ id: 1, kind3: 18, part: 2 });
    expect(sellRefusal({ itemId: 1 }, plain, false, false)).toBeNull();
    expect(sellRefusal({ itemId: 1 }, plain, true, false)).toBe('equipped');
    expect(sellRefusal({ itemId: 1 }, plain, false, true)).toBe('inUse');
    expect(sellRefusal({ itemId: 1 }, undefined, false, false)).toBe('notForSale');
    expect(sellRefusal({ itemId: 1 }, itemProp({ kind3: 43 }), false, false)).toBe('quest');
    expect(sellRefusal({ itemId: 1 }, itemProp({ kind3: 42 }), false, false)).toBe('notForSale');
    expect(sellRefusal({ itemId: PERIN }, itemProp({ kind3: 0 }), false, false)).toBe('notForSale');
    expect(sellRefusal({ itemId: 26476 }, itemProp({ kind3: 0 }), false, false)).toBe('notForSale');
    expect(sellRefusal({ itemId: 1 }, itemProp({ part: 13, job: 0 }), false, false)).toBe('notForSale');
    // another job's board sells
    expect(sellRefusal({ itemId: 1 }, itemProp({ part: 13, job: 1 }), false, false)).toBeNull();
  });

  it('prices a piece as the tooltip does: the upgrade raises GetCost, the tax comes off the quarter', () => {
    const prop = itemProp({ id: 1, cost: 1000 });
    expect(shopSellPrice(prop, 0, null)).toBe(250);
    // (int)( 1000 + 1000 * ( 0.1 + 9 / 18 ) ) = 1600, a quarter 400
    expect(shopSellPrice(prop, 3, null)).toBe(400);
    expect(shopSellPrice(prop, 0, { sales: 0.1, purchase: 0 })).toBe(225);
    expect(shopSellPrice(itemProp({ id: 1, cost: 2 }), 0, null)).toBe(1);
    expect(shopSellPrice(itemProp({ id: 1 }), 0, null)).toBe(0);
  });

  it('sells whole stacks, and leaves the ones that would pass 2,100,000,000 penya', () => {
    expect(saleOfStack({ objectId: 4, count: 40000 }, 3)).toEqual({ objectId: 4, count: 32767, total: 98301 });
    const sales = [{ objectId: 1, count: 1, total: 600 }, { objectId: 2, count: 1, total: 500 }, { objectId: 3, count: 1, total: 100 }];
    expect(bulkSellPlan(sales, 0)).toEqual({ go: sales, left: [], total: 1200 });
    // 1,000 under the limit: the 600 goes, the 500 would reach it, the 100 still fits
    const plan = bulkSellPlan(sales, SELL_GOLD_LIMIT - 1000);
    expect(plan.go.map((s) => s.objectId)).toEqual([1, 3]);
    expect(plan.left.map((s) => s.objectId)).toEqual([2]);
    expect(plan.total).toBe(700);
    expect(bulkSellQuestion(plan, 0)).toBe('Sell 2 items for about 700 penya?\n1 more stays in the bag: your penya would pass 2,100,000,000.');
    expect(bulkSellQuestion({ go: [sales[0]!], left: [], total: 600 }, 1)).toBe('Sell 1 item for about 600 penya?\nIt is a premium item. Once it is sold, it cannot be recovered.');
    expect(bulkSellQuestion({ go: sales, left: [], total: 1_234_567 }, 2)).toContain('2 of them are premium items.');
  });
});

function shopWith(stacks: Array<{ objectId: number; itemId: number; count: number; charged?: number }>) {
  const own = newVagrant(), data = ownGameData();
  own.gold = 1000;
  data.itemProps.set(POTION, { ...itemProp({ id: POTION, part: -1, kind3: 0, packMax: 99 }), cost: 40 });
  data.itemProps.set(CARD, { ...itemProp({ id: CARD, part: -1, kind3: 0, packMax: 99 }), cost: 400 });
  data.itemProps.set(QUEST, { ...itemProp({ id: QUEST, part: -1, kind3: 43, packMax: 99 }), cost: 400 });
  for (const stack of stacks) own.inventory!.set(stack.objectId, stack);
  const confirm = vi.fn<(text: string, ok: () => void) => void>();
  const actions = { open: vi.fn(), close: vi.fn(), buy: vi.fn(), sell: vi.fn(), confirm, held: (id: number) => id === 9 };
  const ui = new ShopWindow(ART, data, () => own, () => true, actions);
  document.body.append(ui.frame.element); ui.open(7, 'Luda');
  ui.receive(7, [[{ objectId: 1, itemId: POTION, count: 99 }], [], [], []]);
  return { own, data, ui, actions, confirm };
}
const text = (ui: ShopWindow): string => ui.frame.element.textContent ?? '';
const sellButton = (ui: ShopWindow): HTMLButtonElement => ui.frame.element.querySelector<HTMLButtonElement>('[data-shop-action=sell]')!;

describe('the shop\'s bulk sale', () => {
  it('ticks bag items, shows their total, asks once, then sells each stack a little apart', () => {
    vi.useFakeTimers();
    const { own, ui, actions, confirm } = shopWith([
      { objectId: 6, itemId: POTION, count: 10 }, { objectId: 7, itemId: CARD, count: 2 }, { objectId: 8, itemId: QUEST, count: 1 },
      { objectId: 9, itemId: POTION, count: 5 }, { objectId: 10, itemId: CARD, count: 1, charged: 1 },
    ]);
    const changed = vi.fn(); ui.onPickChange = changed;
    ui.toggleBulk();
    expect(ui.bulkPicking).toBe(true); expect(changed).toHaveBeenCalled();
    expect(text(ui)).toContain('Tap the items to sell');
    ui.tick(6); ui.tick(7); ui.tick(10);
    // a quest item, a held item and a worn one are refused, each with its words
    ui.tick(8); expect(text(ui)).toContain('Quest items cannot be sold.');
    ui.tick(9); expect(text(ui)).toContain('in use');
    own.inventory!.set(12, { objectId: 12, itemId: CARD, count: 1 }); own.equipmentObjectIds[10] = 12;
    ui.tick(12); expect(text(ui)).toContain('cannot be'); expect(ui.isTicked(12)).toBe(false);
    expect([6, 7, 8, 9, 10].filter((id) => ui.isTicked(id))).toEqual([6, 7, 10]);
    // 10 x 10 + 2 x 100 + 1 x 100
    expect(ui.frame.element.querySelector('[data-shop-price="caption"]')!.textContent).toBe('Total (3)');
    expect(ui.frame.element.querySelector('.shop-price output')!.textContent).toBe('400');
    // a second tap unticks
    ui.tick(7); expect(ui.isTicked(7)).toBe(false); ui.tick(7);
    sellButton(ui).click();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0]![0]).toBe('Sell 3 items for about 400 penya?\n1 of them is a premium item. Once sold, they cannot be recovered.');
    expect(actions.sell).not.toHaveBeenCalled();
    confirm.mock.calls[0]![1]();
    // the first at once with the sound, the rest one a gap apart, quiet
    expect(actions.sell.mock.calls).toEqual([[6, 10, false]]);
    expect(ui.bulkSelling).toBe(true);
    vi.advanceTimersByTime(BULK_SELL_GAP_MS - 1); expect(actions.sell).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1); expect(actions.sell.mock.calls[1]).toEqual([7, 2, true]);
    // ticks are kept as they are while it sells
    ui.tick(6); expect(ui.isTicked(6)).toBe(true);
    vi.advanceTimersByTime(BULK_SELL_GAP_MS); expect(actions.sell.mock.calls[2]).toEqual([10, 1, true]);
    vi.advanceTimersByTime(BULK_SELL_GAP_MS * 5); expect(actions.sell).toHaveBeenCalledTimes(3);
    expect(text(ui)).toContain('Selling 3 of 3');
    // the server takes them: the stacks go, the penya comes; the sale ends and says so, Select off
    for (const id of [6, 7, 10]) own.inventory!.delete(id);
    own.inventoryRevision++; own.gold += 400; ui.update();
    expect(ui.bulkSelling).toBe(false); expect(ui.bulkPicking).toBe(false);
    expect(text(ui)).toContain('Sold 3 items.');
    ui.dispose();
  });

  it('says how many stayed when the server keeps some, and stops when the shop shuts', () => {
    vi.useFakeTimers();
    const { own, ui, actions, confirm } = shopWith([{ objectId: 6, itemId: POTION, count: 10 }, { objectId: 7, itemId: CARD, count: 2 }]);
    ui.toggleBulk(); ui.tick(6); ui.tick(7); sellButton(ui).click(); confirm.mock.calls[0]![1]();
    vi.advanceTimersByTime(BULK_SELL_GAP_MS);
    own.inventory!.delete(6); own.inventoryRevision++; ui.update();
    expect(ui.bulkSelling).toBe(true);
    vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 6000);
    ui.update();
    expect(text(ui)).toContain('Sold 1. 1 not sold');
    vi.restoreAllMocks();
    // again, and the shop shut half-way: no more sales
    ui.toggleBulk(); ui.tick(7); own.inventory!.set(11, { objectId: 11, itemId: POTION, count: 1 }); ui.tick(11);
    sellButton(ui).click(); confirm.mock.calls[1]![1]();
    expect(actions.sell).toHaveBeenCalledTimes(3);
    ui.frame.close();
    vi.advanceTimersByTime(BULK_SELL_GAP_MS * 3);
    expect(actions.sell).toHaveBeenCalledTimes(3);
    ui.dispose();
  });

  it('keeps the single sale when Select is off, and refuses Sell with nothing ticked', () => {
    const { ui, actions, confirm } = shopWith([{ objectId: 6, itemId: POTION, count: 10 }]);
    ui.selectSell(6); sellButton(ui).click();
    expect(actions.sell).toHaveBeenCalledWith(6, 1);
    ui.update();
    const fresh = shopWith([{ objectId: 6, itemId: POTION, count: 10 }]);
    fresh.ui.toggleBulk(); sellButton(fresh.ui).click();
    expect(fresh.confirm).not.toHaveBeenCalled(); expect(text(fresh.ui)).toContain('Tap the items to sell first.');
    expect(confirm).not.toHaveBeenCalled();
    ui.dispose(); fresh.ui.dispose();
  });

  it('sells nothing when every sale would pass the penya limit', () => {
    const { own, ui, actions, confirm } = shopWith([{ objectId: 6, itemId: POTION, count: 10 }]);
    own.gold = SELL_GOLD_LIMIT - 50;
    ui.toggleBulk(); ui.tick(6); sellButton(ui).click();
    expect(confirm).not.toHaveBeenCalled(); expect(actions.sell).not.toHaveBeenCalled();
    expect(text(ui)).toContain('would pass 2,100,000,000');
    ui.dispose();
  });
});

describe('the bag\'s Select', () => {
  it('shows Select while the shop is open; with it on a tap ticks, and the ticks are drawn on the cells', () => {
    const own = newVagrant();
    own.inventory!.set(6, { objectId: 6, itemId: POTION, count: 3 });
    const ticked = new Set<number>(); let on = false;
    const shopSelect = vi.fn();
    const ui = new InventoryWindow(ART, ownGameData(), { use: vi.fn(), equip: vi.fn(), drop: vi.fn(), move: vi.fn(), shortcut: vi.fn() });
    document.body.append(ui.frame.element); ui.toggle(own);
    expect(ui.frame.element.querySelector('[data-bag-tool="select"]')).toBeNull();
    ui.shopSelect = shopSelect;
    ui.bulkSell = {
      on: () => on, busy: () => false, switch: () => { on = !on; ui.drawTicks(); },
      ticked: (id) => ticked.has(id), tick: (id) => { if (!ticked.delete(id)) ticked.add(id); ui.drawTicks(); },
    };
    ui.update(own, true);
    const select = ui.frame.element.querySelector<HTMLButtonElement>('[data-bag-tool="select"]')!;
    expect(select.textContent).toBe('Select'); expect(select.getAttribute('aria-pressed')).toBe('false');
    const cell = (): HTMLButtonElement => ui.frame.element.querySelector<HTMLButtonElement>('[data-bag-slot="6"]')!;
    // off: a tap picks the item for the single sale, as before
    cell().click(); expect(shopSelect).toHaveBeenCalledWith(6);
    select.click(); expect(select.getAttribute('aria-pressed')).toBe('true');
    cell().click();
    expect(shopSelect).toHaveBeenCalledTimes(1);
    expect(cell().classList.contains('is-ticked')).toBe(true);
    expect(cell().getAttribute('aria-pressed')).toBe('true');
    expect(cell().querySelector('.inventory-tick')).not.toBeNull();
    // the ticks stay through a rebuild of the bag
    own.inventoryRevision++; ui.update(own);
    expect(cell().querySelector('.inventory-tick')).not.toBeNull();
    cell().click(); expect(cell().classList.contains('is-ticked')).toBe(false); expect(cell().querySelector('.inventory-tick')).toBeNull();
    // the shop shut: no Select
    ui.bulkSell = undefined; ui.shopSelect = undefined; ui.update(own, true);
    expect(ui.frame.element.querySelector('[data-bag-tool="select"]')).toBeNull();
    ui.dispose();
  });
});
