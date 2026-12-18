// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newVagrantOwn } from '@flyffweb/testkit';
import { InventoryWindow, LOCKED_PLACE_TEXT } from '../src/world/hud/inventoryWindow';
import { setLayoutBottom } from '../src/world/hud/frame';
import { OwnState } from '../src/world/OwnState';
import { STARTER_EQUIPMENT, newVagrant, ownAdded, ownGameData, itemProp } from './helpers/ownState';

/**
 * 2026-12-02 (phone-window-scale): the bag on a phone. frame.ts marks a phone's windows `data-mobile-window` itself
 * (phoneWindows.ts), and the bag takes the phone's size by it, so the screen is made a phone's (before, the mark was set
 * by hand, and the bag's first phone resize took it off again).
 */
function onPhone(ui: InventoryWindow, own: OwnState): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true, value: (query: string) => ({ matches: query.includes('pointer: coarse'), addEventListener() {}, removeEventListener() {} }),
  });
  ui.frame.refit();
  ui.update(own, true);
}

afterEach(() => { delete (window as { matchMedia?: unknown }).matchMedia; });

/**
 * 2026-12-01 (owner: "102 for all"): a new Vagrant whose server still sends the old regular limit, 54 (every character
 * has the 102 now; the lock stays for such a server).
 */
const lockedFrom54 = (data = ownGameData()): OwnState =>
  new OwnState(data, ownAdded(1, { ...newVagrantOwn(), bagLimit: 54 }), STARTER_EQUIPMENT);

describe('inventory window', () => {
  it('keeps the dressed preview through inventory updates and displays server-confirmed penya', () => {
    const own = newVagrant();
    const ui = new InventoryWindow({ url: () => '', sheets: null }, ownGameData(), {
      use: vi.fn(), equip: vi.fn(), drop: vi.fn(), move: vi.fn(), shortcut: vi.fn(),
    });
    document.body.append(ui.frame.element); ui.toggle(own);
    ui.frame.open({ x: 0, y: 0 }); ui.update(own);
    expect(ui.frame.element.classList.contains('inventory-actions-right')).toBe(true);
    const canvas = document.createElement('canvas'); ui.setPreview(canvas);
    own.apply({ type: 'setPointParam', param: 10000, value: 123456 }, own.objectId);
    ui.update(own);
    expect(ui.frame.element.querySelector('.inventory-preview canvas')).toBe(canvas);
    expect(ui.frame.element.querySelector('.inventory-money')?.textContent).toBe('123,456');
    ui.dispose();
  });
  it('2026-12-02: a click on the penya sack puts penya in an open trade on a PC too (not without a trade)', () => {
    const own = newVagrant();
    const ui = new InventoryWindow({ url: () => '', sheets: null }, ownGameData(), {
      use: vi.fn(), equip: vi.fn(), drop: vi.fn(), move: vi.fn(), shortcut: vi.fn(),
    });
    let open = false;
    const tapPenya = vi.fn();
    ui.trade = { active: () => open, tapItem: vi.fn(), tapPenya };
    document.body.append(ui.frame.element); ui.toggle(own);
    ui.frame.open({ x: 0, y: 0 }); ui.update(own);
    const sack = () => ui.frame.element.querySelector<HTMLElement>('.inventory-money')!;
    sack().click();
    expect(tapPenya).not.toHaveBeenCalled();
    open = true;
    sack().click();
    expect(tapPenya).toHaveBeenCalledTimes(1);
    expect(sack().draggable).toBe(true);
    ui.dispose();
  });
  it('has 102 bag cells, inspects unknown items safely, and keeps counts while requests wait', () => {
    const own = newVagrant(), data = ownGameData();
    own.inventory!.set(6, { objectId: 6, itemId: 999999, count: 7 });
    const use = vi.fn(), move = vi.fn();
    const ui = new InventoryWindow({ url: () => '', sheets: null }, data, {
      use, equip: vi.fn(), drop: vi.fn(), move, shortcut: vi.fn(),
    });
    document.body.append(ui.frame.element);
    ui.toggle(own);
    expect(ui.frame.element.style.width).toBe('240px');
    // 2026-12-01 ("Taller, 6 across"): 9 bag rows on a layer not laid out (jsdom's): V15's 464 px and 5 rows of 32
    expect(ui.frame.element.style.height).toBe('624px');
    expect(ui.frame.element.querySelector('[data-equipment-part="10"]')).not.toBeNull();
    expect(ui.frame.element.querySelector('.inventory-preview')).not.toBeNull();
    expect(ui.frame.element.querySelectorAll('[data-bag-slot]')).toHaveLength(102); // 2026-11-24 (vip-bag-slots)
    const cell = ui.frame.element.querySelector<HTMLButtonElement>('[data-bag-slot="6"]')!;
    expect(cell.textContent).toContain('7'); cell.click();
    cell.dispatchEvent(new MouseEvent('mouseenter'));
    expect(ui.frame.element.textContent).toContain('Unknown item');
    expect(ui.frame.element.querySelector('[data-item-action]')).toBeNull();
    expect(own.inventory!.get(6)?.count).toBe(7);
    ui.dispose();
  });

  it('weapon fashion (custom, 2026-12-16): a box of its own for each, and a drop on one asks for its place', () => {
    const FASHION = 20750, itemProps = new Map(ownGameData().itemProps);
    itemProps.set(FASHION, itemProp({ id: FASHION, name: 'Sword Fashion', kind3: 150, part: 17 }));
    const data = ownGameData({ itemProps });
    const own = newVagrant(1, STARTER_EQUIPMENT, data), equip = vi.fn();
    own.inventory!.set(10, { objectId: 10, itemId: FASHION, count: 1 });
    own.inventory!.set(43, { objectId: 43, itemId: FASHION, count: 1 });
    own.equipmentObjectIds[17] = 43;
    const ui = new InventoryWindow({ url: () => '', sheets: null }, data, {
      use: vi.fn(), equip, drop: vi.fn(), move: vi.fn(), shortcut: vi.fn(),
    });
    document.body.append(ui.frame.element); ui.toggle(own);
    const box = (part: number): HTMLButtonElement => ui.frame.element.querySelector(`[data-equipment-part="${part}"]`)!;
    expect(box(17).getAttribute('aria-label')).toBe('Equipped Sword Fashion');
    expect(box(18).getAttribute('aria-label')).toBe('Empty Weapon Fashion (off) slot');
    expect(box(18).title).toBe('Weapon Fashion (off)');
    expect(box(4)).not.toBeNull();
    expect(box(5)).not.toBeNull();
    const bag = ui.frame.element.querySelector(`[data-bag-slot="${own.inventorySlots.indexOf(10)}"]`)!;
    bag.dispatchEvent(new Event('dragstart', { bubbles: true }));
    box(18).dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
    expect(equip).toHaveBeenCalledWith(10, false, 18);
    ui.dispose();
  });

  // custom (owner 2026-12-10, docs/superpowers/specs/2026-12-10-gear-rarity-glow-design.md): the rarity light
  it('custom (owner 2026-12-10): rarity light classes on bag and worn cells', () => {
    const itemProps = new Map(ownGameData().itemProps);
    for (const prop of [
      itemProp({ id: 20148, name: 'Ultimate Sword', kind2: 2, part: 10, referStat1: 2 }),
      itemProp({ id: 22029, name: 'Legendary Golden Sword', kind2: 2, part: 10, referStat1: 1 }),
      itemProp({ id: 61, name: 'Crimson Sword', kind2: 2, part: 10 }),
      itemProp({ id: 136, name: 'Clock Slayer', kind2: 2, part: 10 }),
      itemProp({ id: 4701, name: 'Cloak', kind2: 9, part: 8 }),
    ]) itemProps.set(prop.id, prop);
    const data = ownGameData({ itemProps, shopSold: new Set([61, 21]) });
    const own = newVagrant(1, STARTER_EQUIPMENT, data);
    // bag places 10-15 (the starter objects hold 0-2): Ultimate, Unique, sold, unsold, a cloak, an unknown item
    [20148, 22029, 61, 136, 4701, 999999].forEach((itemId, i) => own.inventory!.set(10 + i, { objectId: 10 + i, itemId, count: 1 }));
    own.equipmentObjectIds[2] = 0; own.equipmentObjectIds[10] = 44; // the starter Cotton Suit 502 and Wooden Sword 21, worn
    const ui = new InventoryWindow({ url: () => '', sheets: null }, data, {
      use: vi.fn(), equip: vi.fn(), drop: vi.fn(), move: vi.fn(), shortcut: vi.fn(),
    });
    document.body.append(ui.frame.element);
    ui.toggle(own);
    const rarityOf = (selector: string): string[] =>
      [...ui.frame.element.querySelector(selector)!.classList].filter((name) => name.startsWith('rarity-'));
    expect([10, 11, 12, 13, 14, 15].map((slot) => rarityOf(`[data-bag-slot="${slot}"]`)))
      .toEqual([['rarity-ultimate'], ['rarity-unique'], [], ['rarity-rare'], [], []]);
    expect(rarityOf('[data-equipment-part="2"]')).toEqual(['rarity-rare']); // Cotton Suit 502, not in the list
    expect(rarityOf('[data-equipment-part="10"]')).toEqual([]); // Wooden Sword 21, sold
    // a redraw after a move: the light goes with the item, none is left behind
    own.apply({ type: 'moveItem', itemType: 0, source: 13, destination: 19 }, own.objectId);
    ui.update(own, true);
    expect(rarityOf('[data-bag-slot="19"]')).toEqual(['rarity-rare']);
    expect(rarityOf('[data-bag-slot="13"]')).toEqual([]);
    ui.dispose();
  });
  it('2026-12-01 ("Taller, 6 across"): a PC shows 9 bag rows, fewer (never under 4) on a short layer, art from V15 strips', () => {
    const own = newVagrant();
    const layer = document.createElement('div'); document.body.append(layer);
    let height = 720;
    Object.defineProperty(layer, 'clientHeight', { configurable: true, get: () => height });
    Object.defineProperty(layer, 'clientWidth', { configurable: true, get: () => 1280 });
    setLayoutBottom(layer, 48);
    const ui = new InventoryWindow({ url: () => '', sheets: null }, ownGameData(), {
      use: vi.fn(), equip: vi.fn(), drop: vi.fn(), move: vi.fn(), shortcut: vi.fn(),
    });
    layer.append(ui.frame.element);
    const art = () => [...ui.frame.element.querySelectorAll<HTMLElement>('.hud-window-frame > .inventory-frame-art')]
      .map((piece) => [piece.style.top, piece.style.height, piece.style.backgroundPosition].join(' '));
    // 1280 x 720 less the task bar's 48: 672 px of room, the 9 rows' 624 fit
    ui.toggle(own);
    expect(ui.frame.element.style.height).toBe('624px');
    expect(ui.frame.element.style.getPropertyValue('--inventory-bag-rows')).toBe('9');
    expect(art()).toEqual([
      '0px 304px 0px 0px',
      ...Array.from({ length: 7 }, (_, i) => `${304 + i * 32}px 32px 0px -304px`),
      '528px 96px 0px -368px',
    ]);
    expect(ui.frame.element.querySelectorAll('[data-bag-slot]')).toHaveLength(102);
    ui.frame.close();
    // 1366 x 650: 602 px of room, 8 rows (592 px)
    height = 650; ui.toggle(own);
    expect(ui.frame.element.style.height).toBe('592px');
    expect(ui.frame.element.dataset.bagRows).toBe('8');
    // a screen made shorter while the bag is open: the next update lays it out again; never under 4 rows (V15's 464 px)
    height = 400; ui.update(own);
    expect(ui.frame.element.dataset.bagRows).toBe('4');
    expect(art()).toEqual(['0px 304px 0px 0px', '304px 32px 0px -304px', '336px 32px 0px -304px', '368px 96px 0px -368px']);
    height = 720; ui.update(own);
    expect(ui.frame.element.dataset.bagRows).toBe('9');
    ui.dispose(); layer.remove();
  });
  it('2026-12-01 ("102 for all"): with no limit sent every one of the 102 places is open, and nothing says VIP', () => {
    const own = newVagrant();
    expect(own.bagLimit).toBe(102);
    const ui = new InventoryWindow({ url: () => '', sheets: null }, ownGameData(), {
      use: vi.fn(), equip: vi.fn(), drop: vi.fn(), move: vi.fn(), shortcut: vi.fn(),
    });
    document.body.append(ui.frame.element); ui.toggle(own);
    expect(ui.frame.element.querySelectorAll('[data-bag-slot]')).toHaveLength(102);
    expect(ui.frame.element.querySelectorAll('[data-bag-slot][data-locked], .inventory-lock')).toHaveLength(0);
    expect(LOCKED_PLACE_TEXT).not.toMatch(/VIP/);
    ui.dispose();
  });
  it("2026-11-24 (vip-bag-slots): from a server's limit of 54 the places are locked, drawn so, and take no dropped item", () => {
    // the bag's own catalog knows the potion stacks (OwnState's packMax), as the window's does
    const data = ownGameData();
    data.itemProps.set(2800, itemProp({ id: 2800, part: -1, packMax: 10 }));
    const own = lockedFrom54(data);
    expect(own.bagLimit).toBe(54);
    own.inventory!.set(6, { objectId: 6, itemId: 2800, count: 2 });
    own.inventory!.set(90, { objectId: 90, itemId: 2800, count: 3 }); // place 59 (slot 90): locked, the potions still there
    own.inventory!.set(20, { objectId: 20, itemId: 21, count: 1 });
    const move = vi.fn(), notice = vi.fn();
    const ui = new InventoryWindow({ url: () => '', sheets: null }, data, {
      use: vi.fn(), equip: vi.fn(), drop: vi.fn(), move, shortcut: vi.fn(), notice,
    });
    document.body.append(ui.frame.element); ui.toggle(own);
    const cell = (place: number) => ui.frame.element.querySelector<HTMLButtonElement>(`[data-bag-slot="${place}"]`)!;
    const locked = [...ui.frame.element.querySelectorAll<HTMLElement>('[data-bag-slot][data-locked]')].map((c) => Number(c.dataset.bagSlot));
    expect(locked).toEqual(Array.from({ length: 48 }, (_, i) => 54 + i));
    expect(cell(53).classList.contains('is-locked')).toBe(false);
    expect(cell(59).classList.contains('is-locked')).toBe(true);
    expect(cell(59).getAttribute('aria-label')).toMatch(/slot 60, locked$/);
    expect(cell(59).querySelector('span')?.textContent).toBe('3'); // its item still drawn
    expect(cell(59).querySelector('.inventory-lock')).not.toBeNull();
    const drag = (from: number, to: number) => {
      cell(from).dispatchEvent(new Event('dragstart', { bubbles: true, cancelable: true }));
      cell(to).dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
    };
    // into a locked place: said here, not sent
    drag(6, 70);
    expect(move).not.toHaveBeenCalled();
    expect(notice).toHaveBeenCalledWith(LOCKED_PLACE_TEXT);
    // out of a locked place to an empty usable one, and onto a stack of its own kind: sent
    drag(59, 30);
    expect(move).toHaveBeenLastCalledWith(59, 30);
    drag(59, 6);
    expect(move).toHaveBeenLastCalledWith(59, 6);
    // a swap with an item of another kind would put it into the locked place: refused
    drag(59, 20);
    expect(move).toHaveBeenCalledTimes(2);
    expect(notice).toHaveBeenCalledTimes(2);
    ui.dispose();
  });
  it('2026-11-24 (vip-bag-slots): on the phone an item in a locked place has Move out, to the first free usable place', () => {
    const data = ownGameData(), own = lockedFrom54(data);
    data.itemProps.set(2800, itemProp({ id: 2800, part: -1, kind2: 14 }));
    own.inventory!.set(90, { objectId: 90, itemId: 2800, count: 3 }); // place 59: locked
    own.inventory!.set(6, { objectId: 6, itemId: 2800, count: 1 }); // place 6: usable
    const move = vi.fn();
    const ui = new InventoryWindow({ url: () => '', sheets: null }, data, { use: vi.fn(), equip: vi.fn(), drop: vi.fn(), move, shortcut: vi.fn() });
    document.body.append(ui.frame.element); ui.toggle(own);
    onPhone(ui, own);
    const tap = (selector: string) => ui.frame.element.querySelector<HTMLButtonElement>(selector)!.click();
    const actions = () => [...ui.frame.element.querySelectorAll<HTMLElement>('[data-item-action]')].map((el) => el.dataset.itemAction);
    tap('[data-bag-slot="6"]');
    expect(actions()).not.toContain('unlock');
    tap('[data-bag-slot="59"]');
    expect(actions()).toContain('unlock');
    expect(ui.frame.element.querySelector('[data-item-action="unlock"]')!.textContent).toBe('Move out');
    tap('[data-item-action="unlock"]');
    // the new Vagrant's places 0-2 hold its items, so 3 is the first free usable one
    expect(move).toHaveBeenCalledWith(59, own.firstFreeUsablePlace());
    expect(own.firstFreeUsablePlace()).toBe(3);
    ui.dispose();
  });
  it('shows native descriptions only while hovering the desktop item and wheels exactly one row', () => {
    const own = newVagrant(), data = ownGameData();
    data.itemProps.set(2800, { ...itemProp({ id: 2800, part: -1, kind2: 14 }), description: 'Restores 100 HP.' });
    (data.texts as Map<string, { id: string; text: string; color: number }>).set('TID_ITEM_INFO', { id: 'TID_ITEM_INFO', text: 'Description: %s', color: 0xffffffff });
    own.inventory!.set(6, { objectId: 6, itemId: 2800, count: 2 });
    const ui = new InventoryWindow({ url: () => '', sheets: null }, data, { use: vi.fn(), equip: vi.fn(), drop: vi.fn(), move: vi.fn(), shortcut: vi.fn() });
    document.body.append(ui.frame.element); ui.toggle(own);
    const cell = ui.frame.element.querySelector('[data-bag-slot="6"]')!;
    cell.dispatchEvent(new MouseEvent('mouseenter'));
    expect(ui.frame.element.querySelector('.inventory-details')?.textContent).toContain('Restores 100 HP.');
    cell.dispatchEvent(new MouseEvent('mouseleave'));
    expect(ui.frame.element.querySelector('.inventory-details')).toBeNull();
    const scroll = ui.frame.element.querySelector<HTMLElement>('.inventory-bag-scroll')!;
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
    scroll.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, cancelable: true }));
    expect(scroll.scrollTop).toBe(32);
    scroll.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, cancelable: true }));
    expect(scroll.scrollTop).toBe(32); // a burst must not race through the bag
    clock.mockReturnValue(1200);
    scroll.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, cancelable: true }));
    expect(scroll.scrollTop).toBe(64);
    scroll.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, cancelable: true }));
    expect(scroll.scrollTop).toBe(32); // reversing direction responds immediately
    clock.mockRestore();
    ui.dispose();
  });
  it('slows touch travel by half and moves the items a whole row at a time, never across the dividers', () => {
    // 2026-11-10 (mobile-ux-fixes): Neuz scrolls the bag in rows (`GetScrollPos() * nWidth`, WndItemCtrl.cpp:446-454); a
    // finger's drag went pixel by pixel, so the items slid across the bag's fixed dividers while it moved
    const ui = new InventoryWindow({ url: () => '', sheets: null }, ownGameData(), {
      use: vi.fn(), equip: vi.fn(), drop: vi.fn(), move: vi.fn(), shortcut: vi.fn(),
    });
    document.body.append(ui.frame.element); ui.toggle(newVagrant());
    const scroll = ui.frame.element.querySelector<HTMLElement>('.inventory-bag-scroll')!;
    const touch = (type: string, y?: number) => {
      const event = new Event(type, { cancelable: true });
      Object.defineProperty(event, 'touches', { value: y === undefined ? [] : [{ clientY: y }] });
      scroll.dispatchEvent(event); return event;
    };
    expect(touch('touchstart', 100).defaultPrevented).toBe(false);
    expect(touch('touchmove', 80).defaultPrevented).toBe(true);
    expect(scroll.scrollTop).toBe(0); // 10 px of travel: not yet half a row
    touch('touchmove', 60);
    expect(scroll.scrollTop).toBe(32); // 20 px: past half a row, the next row
    touch('touchmove', 30);
    expect(scroll.scrollTop).toBe(32); // 35 px: still the same row
    touch('touchend'); expect(scroll.scrollTop).toBe(32);
    expect(scroll.style.scrollSnapType).toBe('');
    touch('touchstart', 100); touch('touchend'); expect(scroll.scrollTop).toBe(32);
    ui.dispose();
  });
  it("the phone's item buttons close the tooltip they are on (2026-11-10, owner)", () => {
    const own = newVagrant(), data = ownGameData();
    data.itemProps.set(2800, itemProp({ id: 2800, part: -1, kind2: 14 }));
    own.inventory!.set(6, { objectId: 6, itemId: 2800, count: 2 });
    own.inventory!.set(7, { objectId: 7, itemId: 21, count: 1 });
    const use = vi.fn(), equip = vi.fn();
    const ui = new InventoryWindow({ url: () => '', sheets: null }, data, { use, equip, drop: vi.fn(), move: vi.fn(), shortcut: vi.fn() });
    document.body.append(ui.frame.element); ui.toggle(own);
    onPhone(ui, own);
    const details = () => ui.frame.element.querySelector('.inventory-details');
    const tap = (selector: string) => ui.frame.element.querySelector<HTMLButtonElement>(selector)!.click();
    // Use: the action runs and the tooltip closes
    tap('[data-bag-slot="6"]');
    expect(details()).not.toBeNull();
    tap('[data-item-action="use"]');
    expect(use).toHaveBeenCalledWith(6);
    expect(details()).toBeNull();
    // and stays closed when the bag draws again (the server's answer)
    own.inventoryRevision++; ui.update(own);
    expect(details()).toBeNull();
    // Equip
    tap('[data-bag-slot="7"]');
    tap('[data-item-action="equip"]');
    expect(equip).toHaveBeenCalledWith(7);
    expect(details()).toBeNull();
    // Unequip, from the worn piece's cell
    own.equipmentObjectIds[10] = 7; own.inventoryRevision++; ui.update(own);
    tap('[data-equipment-part="10"]');
    tap('[data-item-action="unequip"]');
    expect(equip).toHaveBeenLastCalledWith(7);
    expect(details()).toBeNull();
    // Drop: its quantity box opens in the tooltip's place
    tap('[data-bag-slot="6"]');
    tap('[data-item-action="drop"]');
    expect(details()).toBeNull();
    // 2026-11-20 (mouse-drag-ui): Neuz's count box (APP_DROP_ITEM), in the windows' layer, filled with the whole stack
    const box = document.querySelector<HTMLElement>('.hud-drop-item');
    expect(box?.hidden).toBe(false);
    expect(box!.querySelector('input')!.value).toBe('2');
    // a tap on the item again opens the tooltip again
    tap('[data-bag-slot="6"]');
    expect(details()).not.toBeNull();
    ui.dispose();
  });
  it('keeps desktop double click working after single-click inspection', () => {
    const own = newVagrant(), data = ownGameData();
    data.itemProps.set(2800, itemProp({ id: 2800, name: 'Food', part: -1, kind2: 14 }));
    own.inventory!.set(6, { objectId: 6, itemId: 2800, count: 2 });
    const use = vi.fn(), equip = vi.fn();
    const ui = new InventoryWindow({ url: () => '', sheets: null }, data, { use, equip, drop: vi.fn(), move: vi.fn(), shortcut: vi.fn() });
    document.body.append(ui.frame.element); ui.toggle(own);
    const cell = ui.frame.element.querySelector<HTMLButtonElement>('[data-bag-slot="6"]')!;
    cell.click();
    expect(ui.frame.element.querySelector('[data-bag-slot="6"]')).toBe(cell);
    expect(use).not.toHaveBeenCalled();
    cell.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    // with Shift up (2026-11-05: Shift fills the safe upgrade's column)
    expect(use).toHaveBeenCalledWith(6, false);
    expect(ui.frame.element.querySelector('[data-item-action]')).toBeNull();
    ui.dispose();
  });
  it('offers only relevant mobile actions and hides equipment in an incorrect slot', () => {
    const own = newVagrant(), data = ownGameData();
    data.itemProps.set(2800, itemProp({ id: 2800, part: -1, kind2: 14 }));
    own.inventory!.set(6, { objectId: 6, itemId: 2800, count: 2 });
    own.inventory!.set(7, { objectId: 7, itemId: 21, count: 1 });
    own.equipmentObjectIds[2] = 7; // sword cannot occupy the suit slot
    const equip = vi.fn();
    const ui = new InventoryWindow({ url: () => '', sheets: null }, data, { use: vi.fn(), equip, drop: vi.fn(), move: vi.fn(), shortcut: vi.fn() });
    document.body.append(ui.frame.element); ui.toggle(own);
    onPhone(ui, own);
    expect(ui.frame.element.querySelector('[data-equipment-part="2"]')!.getAttribute('aria-label')).toBe('Empty equipment slot 2');
    ui.frame.element.querySelector<HTMLButtonElement>('[data-bag-slot="6"]')!.click();
    const actions = () => [...ui.frame.element.querySelectorAll<HTMLElement>('[data-item-action]')].map((el) => el.dataset.itemAction);
    expect(actions()).toEqual(['use', 'drop']);
    ui.frame.element.querySelector<HTMLButtonElement>('[data-bag-slot="7"]')!.click();
    expect(actions()).toEqual(['equip', 'drop']);
    own.equipmentObjectIds[2] = 0xffffffff; own.equipmentObjectIds[10] = 7;
    own.inventoryRevision++; ui.update(own);
    ui.frame.element.querySelector<HTMLButtonElement>('[data-equipment-part="10"]')!.click();
    expect(actions()).toEqual(['unequip']);
    ui.frame.element.querySelector<HTMLButtonElement>('[data-item-action="unequip"]')!.click();
    expect(equip).toHaveBeenCalledWith(7);
    ui.dispose();
  });

  it("2026-11-12: the phone's Task bar button picks a bag item for the bar and closes the bag; a worn piece has none", () => {
    const own = newVagrant(), data = ownGameData();
    data.itemProps.set(2800, itemProp({ id: 2800, part: -1, kind2: 14 }));
    own.inventory!.set(6, { objectId: 6, itemId: 2800, count: 2 });
    own.inventory!.set(7, { objectId: 7, itemId: 21, count: 1 });
    const pickShortcut = vi.fn();
    // the bag's closing comes before the pick (its `closed` lets an earlier pick go)
    const closed = vi.fn(() => expect(pickShortcut).not.toHaveBeenCalled());
    const ui = new InventoryWindow({ url: () => '', sheets: null }, data, {
      use: vi.fn(), equip: vi.fn(), drop: vi.fn(), move: vi.fn(), shortcut: vi.fn(), pickShortcut, closed,
    });
    document.body.append(ui.frame.element); ui.toggle(own);
    onPhone(ui, own);
    const actions = () => [...ui.frame.element.querySelectorAll<HTMLElement>('[data-item-action]')].map((el) => el.dataset.itemAction);
    const tap = (selector: string) => ui.frame.element.querySelector<HTMLButtonElement>(selector)!.click();
    tap('[data-bag-slot="7"]');
    expect(actions()).toEqual(['equip', 'taskbar', 'drop']);
    // worn: Unequip only, as the desktop drags no worn piece to the bar (dragstart)
    own.equipmentObjectIds[10] = 7; own.inventoryRevision++; ui.update(own);
    tap('[data-equipment-part="10"]');
    expect(actions()).toEqual(['unequip']);
    // Task bar: the item picked, the tooltip gone, and the bag closed (it covers the quick slots by Attack)
    tap('[data-bag-slot="6"]');
    expect(actions()).toEqual(['use', 'taskbar', 'drop']);
    expect(ui.frame.element.querySelector('[data-item-action="taskbar"]')!.textContent).toBe('Task bar');
    expect(closed).not.toHaveBeenCalled();
    tap('[data-item-action="taskbar"]');
    expect(closed).toHaveBeenCalledOnce();
    expect(pickShortcut).toHaveBeenCalledWith(6, ui.frame.element);
    expect(ui.frame.element.querySelector('.inventory-details')).toBeNull();
    expect(ui.frame.isOpen).toBe(false);
    ui.dispose();
  });

  it('2026-12-03 (owner: "Inventory tool tip cannot close"): a phone tooltip closes on a second tap, a tap outside, and the bag\'s close', () => {
    const own = newVagrant(), data = ownGameData();
    data.itemProps.set(2800, itemProp({ id: 2800, part: -1, kind2: 14 }));
    own.inventory!.set(6, { objectId: 6, itemId: 2800, count: 2 });
    const ui = new InventoryWindow({ url: () => '', sheets: null }, data, { use: vi.fn(), equip: vi.fn(), drop: vi.fn(), move: vi.fn(), shortcut: vi.fn() });
    document.body.append(ui.frame.element); ui.toggle(own);
    onPhone(ui, own);
    const details = () => ui.frame.element.querySelector('.inventory-details');
    const cell = () => ui.frame.element.querySelector<HTMLButtonElement>('[data-bag-slot="6"]')!;
    cell().click();
    expect(details()).not.toBeNull();
    // the buttons in their own row under the text
    expect(details()!.querySelector('.inventory-details-actions [data-item-action="use"]')).not.toBeNull();
    cell().click();
    expect(details()).toBeNull();
    // a press outside the bag (the world) closes it; one on the tooltip does not
    cell().click();
    details()!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(details()).not.toBeNull();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(details()).toBeNull();
    // closing the bag takes it away, and the bag opens again without it
    cell().click();
    ui.toggle(own);
    expect(details()).toBeNull();
    ui.toggle(own);
    expect(details()).toBeNull();
    ui.dispose();
  });

  // 2026-12-03 (owner: worn items went into the Safe Upgrade, Piercing and crafting windows): the desktop drags no worn
  // piece, so no window's drop gets one; its double-click is the bag's `equip` (the route items/bagIntoWindow.ts passes)
  it('2026-12-03: a worn piece is never dragged (no window takes it by a drop); its double-click goes to equip', () => {
    const own = newVagrant(), data = ownGameData(), equip = vi.fn();
    own.inventory!.set(7, { objectId: 7, itemId: 21, count: 1 });
    const ui = new InventoryWindow({ url: () => '', sheets: null }, data, { use: vi.fn(), equip, drop: vi.fn(), move: vi.fn(), shortcut: vi.fn() });
    document.body.append(ui.frame.element); ui.toggle(own);
    const bagCell = () => ui.frame.element.querySelector<HTMLButtonElement>('[data-bag-slot="7"]')!;
    const dragStart = () => {
      const event = new Event('dragstart', { bubbles: true, cancelable: true });
      bagCell().dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(bagCell().draggable).toBe(true);
    expect(dragStart()).toBe(false); // a bag item's drag starts
    own.equipmentObjectIds[10] = 7; own.inventoryRevision++; ui.update(own);
    const worn = ui.frame.element.querySelector<HTMLButtonElement>('[data-equipment-part="10"]')!;
    expect(worn.getAttribute('aria-label')).toMatch(/^Equipped /);
    expect(worn.draggable).toBe(false); // the equipment cell is no drag source
    expect(dragStart()).toBe(true); // and a worn id's drag is refused at its start
    worn.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(equip).toHaveBeenCalledWith(7);
    ui.dispose();
  });

  it('a ride shows Use on the phone, and its equipment cell lands it (Piece 7 M5)', () => {
    const own = newVagrant(), data = ownGameData();
    data.itemProps.set(5000, itemProp({
      id: 5000, part: 13, kind1: 4, kind2: 20,
      flight: { speed: Math.fround(0.0023), speedText: '0.0023', turn: Math.fround(0.6), pitch: 1, limit: 1, fuelMax: 1200, accelFuelMax: 12, motion: 31 },
    }));
    data.itemProps.set(5100, itemProp({ id: 5100, part: -1, kind2: 23 }));
    own.inventory!.set(3, { objectId: 3, itemId: 5000, count: 1 });
    own.inventory!.set(4, { objectId: 4, itemId: 5100, count: 1 });
    const use = vi.fn(), equip = vi.fn(), land = vi.fn();
    const ui = new InventoryWindow({ url: () => '', sheets: null }, data, { use, equip, land, drop: vi.fn(), move: vi.fn(), shortcut: vi.fn() });
    document.body.append(ui.frame.element); ui.toggle(own);
    // the PC: a ride's double-click in the bag uses it
    ui.frame.element.querySelector<HTMLButtonElement>('[data-bag-slot="3"]')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(use).toHaveBeenCalledWith(3, false);
    expect(equip).not.toHaveBeenCalled();
    // worn, its equipment cell's double-click lands it
    own.equipmentObjectIds[13] = 3; own.inventoryRevision++; ui.update(own);
    ui.frame.element.querySelector<HTMLButtonElement>('[data-equipment-part="13"]')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(land).toHaveBeenCalledWith(3);
    expect(equip).not.toHaveBeenCalled();
    // the phone: Use for the ride and the fuel; the worn ride's Unequip lands
    own.equipmentObjectIds[13] = 0xffffffff; own.inventoryRevision++;
    onPhone(ui, own);
    const actions = () => [...ui.frame.element.querySelectorAll<HTMLElement>('[data-item-action]')].map((el) => el.dataset.itemAction);
    ui.frame.element.querySelector<HTMLButtonElement>('[data-bag-slot="3"]')!.click();
    expect(actions()).toEqual(['use', 'drop']);
    ui.frame.element.querySelector<HTMLButtonElement>('[data-bag-slot="4"]')!.click();
    expect(actions()).toEqual(['use', 'drop']);
    own.equipmentObjectIds[13] = 3; own.inventoryRevision++; ui.update(own);
    ui.frame.element.querySelector<HTMLButtonElement>('[data-equipment-part="13"]')!.click();
    expect(actions()).toEqual(['unequip']);
    ui.frame.element.querySelector<HTMLButtonElement>('[data-item-action="unequip"]')!.click();
    expect(land).toHaveBeenLastCalledWith(3);
    ui.dispose();
  });

  it("the phone's Use shows for a Blinkwing and the Scroll of Return (Piece 7 M3)", () => {
    const own = newVagrant(), data = ownGameData();
    data.itemProps.set(4805, itemProp({ id: 4805, part: -1, kind2: 22, kind3: 47 }));
    data.itemProps.set(10469, itemProp({ id: 10469, part: -1, kind2: 19, kind3: 50 }));
    data.itemProps.set(15083, itemProp({ id: 15083, part: -1, kind2: 19 }));
    own.inventory!.set(2, { objectId: 2, itemId: 4805, count: 5 });
    own.inventory!.set(8, { objectId: 8, itemId: 10469, count: 1 });
    own.inventory!.set(9, { objectId: 9, itemId: 15083, count: 1 });
    const use = vi.fn();
    const ui = new InventoryWindow({ url: () => '', sheets: null }, data, { use, equip: vi.fn(), drop: vi.fn(), move: vi.fn(), shortcut: vi.fn() });
    document.body.append(ui.frame.element); ui.toggle(own);
    onPhone(ui, own);
    const actions = () => [...ui.frame.element.querySelectorAll<HTMLElement>('[data-item-action]')].map((el) => el.dataset.itemAction);
    ui.frame.element.querySelector<HTMLButtonElement>('[data-bag-slot="2"]')!.click();
    expect(actions()).toEqual(['use', 'drop']);
    ui.frame.element.querySelector<HTMLButtonElement>('[data-item-action="use"]')!.click();
    expect(use).toHaveBeenCalledWith(2);
    ui.frame.element.querySelector<HTMLButtonElement>('[data-bag-slot="8"]')!.click();
    expect(actions()).toEqual(['use', 'drop']);
    // 2026-11-10 (bank-mail): the Custody scroll opens the bank: Use
    ui.frame.element.querySelector<HTMLButtonElement>('[data-bag-slot="9"]')!.click();
    expect(actions()).toEqual(['use', 'drop']);
    ui.dispose();
  });
  it('only requests a drop after dragging a bag item to the game canvas and confirming its quantity', () => {
    const own = newVagrant(), data = ownGameData(), drop = vi.fn(), equip = vi.fn();
    own.inventory!.set(6, { objectId: 6, itemId: 21, count: 2 });
    const ui = new InventoryWindow({ url: () => '', sheets: null }, data, { use: vi.fn(), equip, drop, move: vi.fn(), shortcut: vi.fn() });
    const world = document.createElement('div'); world.className = 'world-view';
    const canvas = document.createElement('canvas'); world.append(canvas); document.body.append(world, ui.frame.element); ui.toggle(own);
    const cell = ui.frame.element.querySelector<HTMLButtonElement>('[data-bag-slot="6"]')!;
    cell.dispatchEvent(new Event('dragstart', { bubbles: true, cancelable: true }));
    ui.frame.element.querySelector('[data-equipment-part="5"]')!.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
    expect(equip).not.toHaveBeenCalled(); // sword cannot be dropped onto boots
    cell.dispatchEvent(new Event('dragstart', { bubbles: true, cancelable: true }));
    canvas.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
    expect(drop).not.toHaveBeenCalled();
    // 2026-11-20 (mouse-drag-ui): Neuz's count box (APP_DROP_ITEM) in the windows' layer, filled with the whole stack
    const dialog = document.querySelector<HTMLElement>('.hud-drop-item')!;
    expect(dialog.hidden).toBe(false);
    expect(dialog.querySelector('input')!.value).toBe('2');
    dialog.querySelector<HTMLButtonElement>('[data-control="WIDC_OK"]')!.click();
    expect(drop).toHaveBeenCalledWith(6, 2); expect(own.inventory!.get(6)?.count).toBe(2);
    expect(dialog.hidden).toBe(true);
    cell.dispatchEvent(new Event('dragstart', { bubbles: true, cancelable: true }));
    own.inventory!.set(6, { objectId: 6, itemId: 502, count: 1 }); // server reuses the object while the drag is pending
    canvas.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
    expect(document.querySelector('.hud-drop-window:not([hidden])')).toBeNull();
    ui.dispose(); world.remove();
  });
  it('2026-12-03 (desktop-drag-fix): a carried bag item is taken only where its drop does something (CUR_NO elsewhere)', () => {
    const own = newVagrant(), data = ownGameData();
    own.inventory!.set(6, { objectId: 6, itemId: 21, count: 1 }); // a Wooden Sword (part 10)
    const ui = new InventoryWindow({ url: () => '', sheets: null }, data, { use: vi.fn(), equip: vi.fn(), drop: vi.fn(), move: vi.fn(), shortcut: vi.fn() });
    const world = document.createElement('div'); world.className = 'world-view';
    const canvas = document.createElement('canvas'); world.append(canvas);
    const slot = document.createElement('div'); slot.className = 'hud-slot'; slot.dataset.row = 'item'; slot.dataset.slot = '0';
    const elsewhere = document.createElement('div');
    document.body.append(world, slot, elsewhere, ui.frame.element); ui.toggle(own);
    const el = ui.frame.element;
    const taken = (target: Element): boolean => {
      const event = new Event('dragover', { bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    };
    el.querySelector('[data-bag-slot="6"]')!.dispatchEvent(new Event('dragstart', { bubbles: true, cancelable: true }));
    expect(taken(el.querySelector('[data-bag-slot="30"]')!)).toBe(true); // a place of the bag
    expect(taken(el.querySelector('[data-bag-slot="6"]')!)).toBe(true); // its own (put back)
    expect(taken(el.querySelector('[data-equipment-part="10"]')!)).toBe(true); // the hand it is worn in
    expect(taken(el.querySelector('[data-equipment-part="5"]')!)).toBe(false); // not the feet
    expect(taken(slot)).toBe(true); // a task bar item slot
    expect(taken(canvas)).toBe(true); // the ground
    expect(taken(el.querySelector('.inventory-preview')!)).toBe(false); // the bag's picture of the character
    expect(taken(elsewhere)).toBe(false); // another window's part that takes nothing
    ui.dispose(); world.remove(); slot.remove(); elsewhere.remove();
  });
});

describe('custom (owner 2026-12-17): the fashion slots\' checks', () => {
  const open = (fashion?: { shown(part: number): boolean; set(part: number, on: boolean): void }): InventoryWindow => {
    const own = newVagrant();
    const ui = new InventoryWindow({ url: () => '', sheets: null }, ownGameData(), {
      use: vi.fn(), equip: vi.fn(), drop: vi.fn(), move: vi.fn(), shortcut: vi.fn(), ...(fashion ? { fashion } : {}),
    });
    document.body.append(ui.frame.element); ui.toggle(own);
    ui.frame.open({ x: 0, y: 0 }); ui.update(own);
    return ui;
  };
  const checks = (ui: InventoryWindow): HTMLInputElement[] => [...ui.frame.element.querySelectorAll<HTMLInputElement>('input.inventory-fashion-check')];

  it('has a check for each of the four fashion slots, each with its own choice, and sends a change of that one', () => {
    const set = vi.fn();
    const ui = open({ shown: (part) => part !== 27, set });
    const boxes = checks(ui);
    expect(boxes.map((box) => box.dataset.fashionPart)).toEqual(['26', '27', '28', '29']);
    expect(boxes.map((box) => box.checked)).toEqual([true, false, true, true]);
    // in the top right corner of the slot's box (the equipment panel's slots are at left 52, 82, 114, 144; top 210; 31 px)
    expect(boxes[0]!.style.left).toBe('70px');
    expect(boxes[0]!.style.top).toBe('211px');
    boxes[2]!.checked = false; boxes[2]!.dispatchEvent(new Event('change'));
    expect(set).toHaveBeenCalledWith(28, false);
  });

  it('is not there for a window without the choice', () => {
    expect(checks(open())).toHaveLength(0);
  });
});

describe('custom (owner 2026-12-18): Lock Item', () => {
  const draw = (lock = vi.fn(), notice = vi.fn(), drop = vi.fn()) => {
    const own = newVagrant();
    own.inventory!.set(10, { objectId: 10, itemId: 21, count: 1, flag: 0x08 }); // the Wooden Sword, locked
    own.inventory!.set(11, { objectId: 11, itemId: 21, count: 1 });
    const ui = new InventoryWindow({ url: () => '', sheets: null }, ownGameData(), {
      use: vi.fn(), equip: vi.fn(), drop, move: vi.fn(), shortcut: vi.fn(), lock, notice,
    });
    document.body.append(ui.frame.element); ui.toggle(own);
    return { own, ui, lock, notice, drop };
  };

  it('a locked item shows the lock icon (at 45% in the style), an unlocked one none', () => {
    const { ui } = draw();
    expect(ui.frame.element.querySelector('[data-bag-slot="10"] .inventory-itemlock')).not.toBeNull();
    expect(ui.frame.element.querySelector('[data-bag-slot="10"]')!.classList.contains('is-item-locked')).toBe(true);
    expect(ui.frame.element.querySelector('[data-bag-slot="11"] .inventory-itemlock')).toBeNull();
    expect(ui.frame.element.querySelector('[data-bag-slot="10"]')!.getAttribute('aria-label')).toContain('locked item');
  });

  it('a PC\'s right click on a bag item locks it, or unlocks a locked one; the card says so', () => {
    const { ui, lock } = draw();
    const cell = (slot: number) => ui.frame.element.querySelector<HTMLElement>(`[data-bag-slot="${slot}"]`)!;
    const click = (slot: number): boolean => cell(slot).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(click(10)).toBe(false); // the browser's own menu is stopped
    expect(lock).toHaveBeenLastCalledWith(10, false);
    click(11);
    expect(lock).toHaveBeenLastCalledWith(11, true);
    cell(11).dispatchEvent(new MouseEvent('mouseenter'));
    expect(ui.frame.element.querySelector('.inventory-lock-hint')?.textContent).toBe('Right-click to lock');
    cell(10).dispatchEvent(new MouseEvent('mouseenter'));
    expect(ui.frame.element.querySelector('.inventory-lock-hint')?.textContent).toBe('Right-click to unlock');
  });

  it('on a phone the item card has a Lock or Unlock button that sends the change', () => {
    const { ui, own, lock } = draw();
    onPhone(ui, own);
    const open = (slot: number) => {
      ui.frame.element.querySelector<HTMLElement>(`[data-bag-slot="${slot}"]`)!.click();
      return ui.frame.element.querySelector<HTMLButtonElement>('[data-item-action$="lock-item"]');
    };
    const unlock = open(10);
    expect(unlock?.textContent).toBe('Unlock');
    unlock!.click();
    expect(lock).toHaveBeenLastCalledWith(10, false);
    const free = open(11);
    expect(free?.textContent).toBe('Lock');
    free!.click();
    expect(lock).toHaveBeenLastCalledWith(11, true);
  });

  it('a locked item is not dropped from the bag, and the player is told', () => {
    const { ui, own, notice, drop } = draw();
    onPhone(ui, own);
    ui.frame.element.querySelector<HTMLElement>('[data-bag-slot="10"]')!.click();
    ui.frame.element.querySelector<HTMLButtonElement>('[data-item-action="drop"]')!.click();
    expect(notice).toHaveBeenCalledWith('That item is locked.');
    expect(drop).not.toHaveBeenCalled();
  });
});
