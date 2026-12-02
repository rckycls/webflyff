// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { ShopWindow } from '../src/world/hud/shopWindow';
import { fittedTabPieces, stripTabPieces } from '../src/world/hud/tiles';
import { newVagrant, ownGameData, itemProp } from './helpers/ownState';

it('uses confirmed stock/inventory, validates quantity and refuses stale, equipped or unavailable items', () => {
  let valid = true;
  const own = newVagrant(), data = ownGameData();
  own.gold = 100; data.itemProps.set(2800, { ...itemProp({ id: 2800, part: -1, kind2: 14, packMax: 99 }), cost: 10 });
  own.inventory!.set(6, { objectId: 6, itemId: 2800, count: 3 });
  const actions = { open: vi.fn(), close: vi.fn(), buy: vi.fn(), sell: vi.fn() };
  const ui = new ShopWindow({ url: () => '', sheets: null }, data, () => own, () => valid, actions);
  document.body.append(ui.frame.element); ui.open(7, 'Luda');
  expect(actions.open).toHaveBeenCalledWith(7);
  ui.receive(8, [[{ objectId: 1, itemId: 2800, count: 99 }], [], [], []]);
  expect(ui.frame.element.querySelector('[data-stock-id]')).toBeNull();
  ui.receive(7, [[{ objectId: 1, itemId: 2800, count: 99 }], [], [], []]);
  // a stock item is drawn by the shop, not a CWndButton: no click sound (Piece 6 M2)
  expect(ui.frame.element.querySelector('[data-stock-id="1"]')!.hasAttribute('data-silent')).toBe(true);
  ui.frame.element.querySelector<HTMLButtonElement>('[data-stock-id="1"]')!.click();
  const quantity = ui.frame.element.querySelector<HTMLInputElement>('[name=quantity]')!;
  const buy = ui.frame.element.querySelector<HTMLButtonElement>('[data-shop-action=buy]')!;
  quantity.value = '0'; buy.click(); expect(actions.buy).not.toHaveBeenCalled();
  quantity.value = '2'; buy.click(); expect(actions.buy).toHaveBeenCalledWith(0, 1, 2, 2800);
  expect(own.gold).toBe(100); expect(own.inventory!.get(6)!.count).toBe(3);
  ui.feedback('Not enough penya.'); expect(ui.frame.element.textContent).toContain('Not enough penya.');
  own.gold = 0; buy.click(); expect(actions.buy).toHaveBeenCalledTimes(1);
  own.gold = 100; ui.update();
  ui.selectSell(6);
  quantity.value = '2'; ui.frame.element.querySelector<HTMLButtonElement>('[data-shop-action=sell]')!.click();
  expect(actions.sell).toHaveBeenCalledWith(6, 2);
  valid = false; ui.update(); expect(ui.frame.isOpen).toBe(false); expect(actions.close).toHaveBeenCalled();
  ui.dispose();
});

it('recognizes native empty positions whose index still points at an empty object slot', () => {
  const own = newVagrant(), data = ownGameData(); own.gold = 1000; own.inventory!.clear();
  own.inventorySlots = Array.from({ length: 133 }, (_, i) => i < 102 ? i : 0xffffffff);
  data.itemProps.set(2800, { ...itemProp({ id: 2800, part: -1, packMax: 99 }), cost: 10 });
  const actions = { open: vi.fn(), close: vi.fn(), buy: vi.fn(), sell: vi.fn() };
  const ui = new ShopWindow({ url: () => '', sheets: null }, data, () => own, () => true, actions);
  document.body.append(ui.frame.element); ui.open(7, 'Luda');
  ui.receive(7, [[{ objectId: 1, itemId: 2800, count: 99 }], [], [], []]);
  ui.frame.element.querySelector<HTMLButtonElement>('[data-stock-id]')!.click();
  ui.frame.element.querySelector<HTMLButtonElement>('[data-shop-action=buy]')!.click();
  expect(actions.buy).toHaveBeenCalledWith(0, 1, 1, 2800); ui.dispose();
});

it('refuses a full bag, clears stale stock selection, and never offers equipped items for sale', () => {
  const own = newVagrant(), data = ownGameData(); own.gold = 1000;
  own.equipmentObjectIds.fill(0xffffffff); own.inventorySlots.fill(0xffffffff); own.inventory!.clear();
  data.itemProps.set(2800, { ...itemProp({ id: 2800, part: -1, packMax: 99 }), cost: 10 });
  data.itemProps.set(2801, { ...itemProp({ id: 2801, part: -1, packMax: 99 }), cost: 10 });
  for (let i = 0; i < 42; i++) { own.inventorySlots[i] = i; own.inventory!.set(i, { objectId: i, itemId: 2801, count: 99 }); }
  const actions = { open: vi.fn(), close: vi.fn(), buy: vi.fn(), sell: vi.fn() };
  const ui = new ShopWindow({ url: () => '', sheets: null }, data, () => own, () => true, actions);
  document.body.append(ui.frame.element); ui.open(7, 'Luda');
  ui.receive(7, [[{ objectId: 1, itemId: 2800, count: 99 }], [], [], []]);
  ui.frame.element.querySelector<HTMLButtonElement>('[data-stock-id]')!.click();
  ui.frame.element.querySelector<HTMLButtonElement>('[data-shop-action=buy]')!.click();
  expect(actions.buy).not.toHaveBeenCalled(); expect(ui.frame.element.textContent).toContain('inventory is full');
  ui.receive(7, [[], [], [], []]);
  ui.frame.element.querySelector<HTMLButtonElement>('[data-shop-action=buy]')!.click(); expect(actions.buy).not.toHaveBeenCalled();
  own.equipmentObjectIds[10] = 6; own.inventoryRevision++; ui.update();
  ui.selectSell(6); ui.frame.element.querySelector<HTMLButtonElement>('[data-shop-action=sell]')!.click();
  expect(actions.sell).not.toHaveBeenCalled();
  expect(ui.frame.element.querySelector('[data-sell-id="6"]')).toBeNull();
  ui.dispose();
});

it('keeps later native stock tabs reachable and preserves the selected base price on refresh', () => {
  const own = newVagrant(), data = ownGameData(); own.gold = 100;
  data.itemProps.set(2800, { ...itemProp({ id: 2800, part: -1, packMax: 99 }), cost: 10 });
  const actions = { open: vi.fn(), close: vi.fn(), buy: vi.fn(), sell: vi.fn() };
  const ui = new ShopWindow({ url: () => '', sheets: null }, data, () => own, () => true, actions);
  document.body.append(ui.frame.element); ui.open(7, 'Vendor');
  ui.receive(7, [[], [], [{ objectId: 1, itemId: 2800, count: 99 }], []]);
  expect(ui.frame.element.querySelector<HTMLElement>('.shop-tabs')!.hidden).toBe(false);
  ui.frame.element.querySelector<HTMLButtonElement>('[aria-label="Stock tab 3"]')!.click();
  ui.frame.element.querySelector<HTMLButtonElement>('[data-stock-id="1"]')!.click();
  own.gold = 90; ui.update(); expect(ui.frame.element.querySelector('output')!.textContent).toBe('10');
  ui.frame.element.querySelector<HTMLButtonElement>('[data-shop-action=buy]')!.click();
  expect(actions.buy).toHaveBeenCalledWith(2, 1, 1, 2800); ui.dispose();
});

it('uses resource store labels below the list and removes search and placeholder categories', () => {
  const own = newVagrant(), data = ownGameData();
  const ui = new ShopWindow({ url: () => '', sheets: null }, data, () => own, () => true, { open: vi.fn(), close: vi.fn(), buy: vi.fn(), sell: vi.fn() });
  document.body.append(ui.frame.element); ui.open(7, 'Luda', { key: 'luda', name: 'Luda', vendorTabs: { 0: 'Weapons', 1: 'Armors', 2: 'Shields', 3: ' ' } });
  expect([...ui.frame.element.querySelectorAll('.shop-tabs button')].map(button => button.textContent)).toEqual(['Weapons', 'Armors', 'Shields', ' ']);
  const list = ui.frame.element.querySelector('.shop-stock-grid')!;
  expect(list.nextElementSibling!.className).toBe('shop-tabs');
  expect(ui.frame.element.querySelector('.shop-search, .shop-awaken, .shop-reference-filters')).toBeNull(); ui.dispose();
});

// 2026-12-02 (owner, "There are lines in the tabs of shops"): the strip one canvas at the row's width (in jsdom, nothing
// measured, 56 px a tab), its pieces CWndTabCtrl's in order; no tile element (each one's edge drew a seam)
it('paints the tab strip on one canvas, CWndTabCtrl\'s pieces, the chosen tab over them', () => {
  const own = newVagrant(), data = ownGameData();
  const ui = new ShopWindow({ url: () => '', sheets: null }, data, () => own, () => true, { open: vi.fn(), close: vi.fn(), buy: vi.fn(), sell: vi.fn() });
  document.body.append(ui.frame.element); ui.open(7, 'Luda', { key: 'luda', name: 'Luda', vendorTabs: { 0: 'Weapons', 1: 'Armors', 2: 'Shields', 3: 'Food' } });
  const strip = ui.frame.element.querySelector<HTMLElement>('.shop-tab-strip')!;
  expect(strip.children).toHaveLength(1);
  const canvas = strip.querySelector('canvas')!;
  expect([canvas.width, canvas.height]).toEqual([4 * 56, 20]);
  expect(canvas.dataset.tiles).toBe(fittedTabPieces(4 * 56, 4, 0).map(({ index }) => index).join(' '));
  ui.frame.element.querySelectorAll<HTMLButtonElement>('.shop-tabs button')[2]!.click();
  expect(ui.frame.element.querySelector('.shop-tab-strip canvas')!.getAttribute('data-tiles')).toBe(fittedTabPieces(4 * 56, 4, 2).map(({ index }) => index).join(' '));
  ui.dispose();
});

it('fittedTabPieces: CWndTabCtrl\'s tabs over any width, each a whole number of px, the chosen tab over them', () => {
  const at = (width: number, tabs: number, chosen: number) => fittedTabPieces(width, tabs, chosen).map(({ index, left, width: w }) => `${index}@${left}+${w}`);
  // 250 px in three tabs: 0-83, 83-167, 167-250; each tab 0 or 4, 1 across, 2, then 3 (5 at the end)
  expect(at(250, 3, 1)).toEqual([
    '0@0+8', '1@8+59', '2@67+8', '3@75+8', '4@83+8', '1@91+60', '2@151+8', '3@159+8', '4@167+8', '1@175+59', '2@234+8', '5@242+8',
    // the chosen tab: 11 (not first), 11 across, 12, 13, and 14 over the next tab's start
    '11@83+8', '11@91+60', '12@151+8', '13@159+8', '14@167+8',
  ]);
  expect(at(250, 3, 0).slice(12)).toEqual(['10@0+8', '11@8+59', '12@67+8', '13@75+8', '14@83+8']);
  expect(at(250, 3, 2).slice(12)).toEqual(['11@167+8', '11@175+59', '12@234+8', '15@242+8']);
  for (const piece of fittedTabPieces(301, 5, 3)) expect(Number.isInteger(piece.left) && Number.isInteger(piece.width)).toBe(true);
});

it('stripTabPieces: a V15 strip\'s tiles every 8 px, then the chosen tab\'s', () => {
  expect(stripTabPieces(9, 3, 1).map(({ index, left, width }) => `${index}@${left}+${width}`)).toEqual([
    '0@0+8', '2@8+8', '3@16+8', '4@24+8', '2@32+8', '3@40+8', '4@48+8', '2@56+8', '5@64+8',
    '11@24+8', '11@32+0', '12@32+8', '13@40+8', '14@48+8',
  ]);
});

it('shows shared inventory-style hover details and keeps descriptions out of the button footer', () => {
  const own = newVagrant(), data = ownGameData(); own.gold = 100;
  data.itemProps.set(2800, { ...itemProp({ id: 2800, part: 2, abilityMin: 3, abilityMax: 7, endurance: 100 }), name: 'Test Suit', description: '<script>safe text</script>', cost: 10 });
  // the tooltip's texts (2026-11-05: the item tooltip as Neuz writes it)
  for (const [id, text] of [['TID_GAME_TOOLTIP_DEFENSE_B', 'DEF'], ['TID_ITEM_INFO', 'Description: %s'], ['TID_GAME_TOOLTIP_COST2', 'Price : %s']]) {
    (data.texts as Map<string, { id: string; text: string; color: number }>).set(id!, { id: id!, text: text!, color: 0xffffffff });
  }
  const ui = new ShopWindow({ url: () => '', sheets: null }, data, () => own, () => true, { open: vi.fn(), close: vi.fn(), buy: vi.fn(), sell: vi.fn() });
  document.body.append(ui.frame.element); ui.open(7, 'Luda'); ui.receive(7, [[{ objectId: 1, itemId: 2800, count: 99 }], [], [], []]);
  const item = ui.frame.element.querySelector<HTMLButtonElement>('[data-stock-id="1"]')!;
  item.dispatchEvent(new MouseEvent('mouseenter'));
  const tooltip = document.querySelector('.shop-item-details')!;
  // the name, the defence, the description and the buy price; never the count, which is on the icon
  expect(tooltip.textContent).toContain('Test Suit'); expect(tooltip.textContent).not.toContain('99');
  expect(tooltip.textContent).toContain('DEF 3 ~ 7'); expect(tooltip.textContent).toContain('Price : 10'); expect(tooltip.textContent).toContain('<script>safe text</script>'); expect(tooltip.querySelector('script')).toBeNull();
  item.dispatchEvent(new MouseEvent('mouseleave')); expect(document.querySelector('.shop-item-details')).toBeNull();
  item.click(); expect(ui.frame.element.querySelector<HTMLElement>('.shop-feedback')!.hidden).toBe(true);
  expect(ui.frame.body.lastElementChild!.className).toBe('shop-controls');
  ui.feedback('Not enough penya.'); const feedback = ui.frame.element.querySelector<HTMLElement>('.shop-feedback')!;
  expect(feedback.hidden).toBe(false); expect(feedback.nextElementSibling!.className).toBe('shop-controls');
  item.dispatchEvent(new MouseEvent('mouseenter')); ui.frame.close(); expect(document.querySelector('.shop-item-details')).toBeNull(); ui.dispose();
});

it("the Red Chip merchant: chip prices, the bag's chips, BUYCHIPITEM, and V15's message (2026-11-15)", () => {
  const own = newVagrant(), data = ownGameData(); own.gold = 0;
  own.equipmentObjectIds.fill(0xffffffff); own.inventorySlots.fill(0xffffffff); own.inventory!.clear();
  data.itemProps.set(26499, { ...itemProp({ id: 26499, part: -1, packMax: 99 }), name: 'Set Box', cost: 4, referValue1: 10000 });
  data.itemProps.set(26460, { ...itemProp({ id: 26460, part: -1, packMax: 9999 }), name: 'Red Chips', cost: 200000 });
  for (const [id, text] of [['TID_GAME_TOOLTIP_COST2', 'Price : %s'], ['TID_GAME_REDCHIP', 'Red Chip'], ['TID_GAME_CANNTBUY_REDCHIP', 'More Red Chips are needed.']]) {
    (data.texts as Map<string, { id: string; text: string; color: number }>).set(id!, { id: id!, text: text!, color: 0xffffffff });
  }
  own.inventorySlots[0] = 6; own.inventory!.set(6, { objectId: 6, itemId: 26460, count: 9999 });
  own.inventorySlots[1] = 7; own.inventory!.set(7, { objectId: 7, itemId: 26460, count: 10001 });
  const actions = { open: vi.fn(), close: vi.fn(), buy: vi.fn(), buyChip: vi.fn(), sell: vi.fn(), alert: vi.fn() };
  const ui = new ShopWindow({ url: () => '', sheets: null }, data, () => own, () => true, actions);
  document.body.append(ui.frame.element);
  ui.open(7, 'Wafor', { key: 'MaFl_Waforu', name: 'Wafor', vendorType: 1, vendorTabs: { 0: 'Mercenary' } });
  ui.receive(7, [[{ objectId: 1, itemId: 26499, count: 99 }], [], [], []]);
  const box = ui.frame.element.querySelector<HTMLButtonElement>('[data-stock-id="1"]')!;
  // the tooltip's price is in Red Chips (PutItemGold)
  box.dispatchEvent(new MouseEvent('mouseenter'));
  expect(document.querySelector('.shop-item-details')!.textContent).toContain('Price : 10,000 Red Chip');
  box.dispatchEvent(new MouseEvent('mouseleave'));
  // the price box too (CWndShop::OnDraw)
  box.click(); expect(ui.frame.element.querySelector('output')!.textContent).toBe('10000');
  const quantity = ui.frame.element.querySelector<HTMLInputElement>('[name=quantity]')!;
  const buy = ui.frame.element.querySelector<HTMLButtonElement>('[data-shop-action=buy]')!;
  // three boxes need 30000 chips, the bag holds 20000: V15's message box, nothing sent
  quantity.value = '3'; buy.click();
  expect(actions.alert).toHaveBeenCalledWith('More Red Chips are needed.');
  expect(actions.buyChip).not.toHaveBeenCalled(); expect(actions.buy).not.toHaveBeenCalled();
  // two are paid in chips (no penya needed): BUYCHIPITEM, never BUYITEM
  quantity.value = '2'; buy.click();
  expect(actions.buyChip).toHaveBeenCalledWith(0, 1, 2, 26499); expect(actions.buy).not.toHaveBeenCalled();
  // a sale is penya as at every vendor: a quarter of the cost
  own.inventoryRevision++; ui.update(); ui.selectSell(6);
  expect(ui.frame.element.querySelector('output')!.textContent).toBe('50000');
  ui.dispose();
});

it('the Red Chip merchant with a full bag: refused unless the chips paid free a slot (OnBuyChipItem, 2026-11-15)', () => {
  const own = newVagrant(), data = ownGameData();
  own.equipmentObjectIds.fill(0xffffffff); own.inventorySlots.fill(0xffffffff); own.inventory!.clear();
  data.itemProps.set(26499, { ...itemProp({ id: 26499, part: -1, packMax: 99 }), cost: 4, referValue1: 3000 });
  data.itemProps.set(26460, { ...itemProp({ id: 26460, part: -1, packMax: 9999 }), cost: 200000 });
  data.itemProps.set(2801, { ...itemProp({ id: 2801, part: -1, packMax: 99 }), cost: 10 });
  own.inventorySlots[0] = 0; own.inventory!.set(0, { objectId: 0, itemId: 26460, count: 5000 });
  for (let i = 1; i < 42; i++) { own.inventorySlots[i] = i; own.inventory!.set(i, { objectId: i, itemId: 2801, count: 99 }); }
  const actions = { open: vi.fn(), close: vi.fn(), buy: vi.fn(), buyChip: vi.fn(), sell: vi.fn(), alert: vi.fn() };
  const ui = new ShopWindow({ url: () => '', sheets: null }, data, () => own, () => true, actions);
  document.body.append(ui.frame.element); ui.open(7, 'Wafor', { key: 'MaFl_Waforu', name: 'Wafor', vendorType: 1 });
  ui.receive(7, [[{ objectId: 1, itemId: 26499, count: 99 }], [], [], []]);
  ui.frame.element.querySelector<HTMLButtonElement>('[data-stock-id="1"]')!.click();
  const buy = ui.frame.element.querySelector<HTMLButtonElement>('[data-shop-action=buy]')!;
  buy.click(); expect(actions.buyChip).not.toHaveBeenCalled(); expect(ui.frame.element.textContent).toContain('inventory is full');
  // the chip stack is used up by the price: its slot frees, so the buy goes
  own.inventory!.set(0, { objectId: 0, itemId: 26460, count: 3000 }); own.inventoryRevision++; ui.update();
  buy.click(); expect(actions.buyChip).toHaveBeenCalledWith(0, 1, 1, 26499);
  ui.dispose();
});
