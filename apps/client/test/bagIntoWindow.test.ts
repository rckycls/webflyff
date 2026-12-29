// @vitest-environment jsdom
// 2026-12-03 (owner: "Clicking equipped items on safe upgrade or piercing or any crafting or enhancing window shouldn't be
// allowed"): where a bag press goes while an upgrade or crafting window is open (items/bagIntoWindow.ts), and that a worn
// item goes in none of them by a double-click, an Equip or Unequip, or a phone's tap.

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import { isWornItem, itemWindowOpen, takeIntoItemWindow } from '../src/world/items/bagIntoWindow';
import type { ItemWindowsOpen } from '../src/world/items/bagIntoWindow';
import type { BagPress } from '../src/world/items/npcWindowKit';
import { SmeltSafetyWindow } from '../src/world/items/upgradeNpcWindows';
import type { UpgradeNpcHost } from '../src/world/items/upgradeNpcWindows';
import { itemProp, newVagrant } from './helpers/ownState';

type Kind = keyof ItemWindowsOpen;
const KINDS: Kind[] = ['safety', 'piercing', 'awaken', 'jewels', 'itemNpc'];

/** Each window a fake: open or not, its take and tap recorded; the jewels' and the item NPC windows' answers set. */
function fakes(open: readonly Kind[], answers: { jewels?: boolean; itemNpc?: BagPress } = {}) {
  return {
    safety: { isOpen: open.includes('safety'), take: vi.fn() },
    piercing: { isOpen: open.includes('piercing'), take: vi.fn() },
    awaken: { isOpen: open.includes('awaken'), take: vi.fn() },
    jewels: {
      isOpen: open.includes('jewels'), take: vi.fn(() => answers.jewels ?? true), tapItem: vi.fn(() => answers.jewels ?? true),
    },
    itemNpc: {
      isOpen: open.includes('itemNpc'), take: vi.fn((): BagPress => answers.itemNpc ?? 'taken'),
      tapItem: vi.fn((): BagPress => answers.itemNpc ?? 'taken'),
    },
  };
}

const calls = (w: ReturnType<typeof fakes>): number => w.safety.take.mock.calls.length + w.piercing.take.mock.calls.length
  + w.awaken.take.mock.calls.length + w.jewels.take.mock.calls.length + w.jewels.tapItem.mock.calls.length
  + w.itemNpc.take.mock.calls.length + w.itemNpc.tapItem.mock.calls.length;

/** A Vagrant with a sword in the bag (4) and one worn in the right hand (5). */
function ownWithSwords() {
  const own = newVagrant();
  own.inventory!.set(4, { objectId: 4, itemId: 500, count: 1 });
  own.inventory!.set(5, { objectId: 5, itemId: 500, count: 1 });
  own.equipmentObjectIds[10] = 5;
  return own;
}

describe('isWornItem (`m_Inventory.IsEquip`)', () => {
  it('an item in an equipment place is worn; a bag item, or no own state, is not', () => {
    const own = ownWithSwords();
    expect(isWornItem(own, 5)).toBe(true);
    expect(isWornItem(own, 4)).toBe(false);
    expect(isWornItem(undefined, 5)).toBe(false);
  });
});

describe('itemWindowOpen', () => {
  it('true while any of the upgrade and crafting windows is open', () => {
    expect(itemWindowOpen(fakes([]))).toBe(false);
    expect(itemWindowOpen({})).toBe(false);
    for (const kind of KINDS) expect(itemWindowOpen(fakes([kind]))).toBe(true);
  });
});

describe('takeIntoItemWindow: a worn item goes in no window', () => {
  it.each(KINDS)("the equipment's double-click (or Unequip) with %s open: no window sees it, nothing said, the bag takes it off", (kind) => {
    const own = ownWithSwords(), w = fakes([kind]), say = vi.fn();
    // false: the bag's own action runs, as `CWndInventory::OnLButtonDblClk` (SendDoEquip) whatever window is open
    expect(takeIntoItemWindow(w, own, 5, { shift: false, tap: false }, say)).toBe(false);
    expect(takeIntoItemWindow(w, own, 5, { shift: true, tap: false }, say)).toBe(false);
    expect(calls(w)).toBe(0);
    expect(say).not.toHaveBeenCalled();
  });

  it.each(KINDS)("a phone's tap on a worn item with %s open: ignored, nothing said", (kind) => {
    const own = ownWithSwords(), w = fakes([kind]), say = vi.fn();
    takeIntoItemWindow(w, own, 5, { shift: false, tap: true }, say);
    expect(calls(w)).toBe(0);
    expect(say).not.toHaveBeenCalled();
  });

  it('with every window open at once a worn item still reaches none of them', () => {
    const own = ownWithSwords(), w = fakes(KINDS), say = vi.fn();
    expect(takeIntoItemWindow(w, own, 5, { shift: false, tap: false }, say)).toBe(false);
    takeIntoItemWindow(w, own, 5, { shift: false, tap: true }, say);
    expect(calls(w)).toBe(0);
    expect(say).not.toHaveBeenCalled();
  });
});

describe('takeIntoItemWindow: a bag item goes in as before', () => {
  it("the double-click's order: Safe Upgrade (with Shift), Piercing, Awaken, the jewel windows, the item NPC windows", () => {
    const own = ownWithSwords(), say = vi.fn();
    let w = fakes(KINDS);
    expect(takeIntoItemWindow(w, own, 4, { shift: true, tap: false }, say)).toBe(true);
    expect(w.safety.take).toHaveBeenCalledWith(4, true);
    expect(calls(w)).toBe(1);
    w = fakes(['piercing', 'awaken', 'jewels', 'itemNpc']);
    expect(takeIntoItemWindow(w, own, 4, { shift: false, tap: false }, say)).toBe(true);
    expect(w.piercing.take).toHaveBeenCalledWith(4);
    expect(calls(w)).toBe(1);
    w = fakes(['awaken', 'jewels', 'itemNpc']);
    expect(takeIntoItemWindow(w, own, 4, { shift: false, tap: false }, say)).toBe(true);
    expect(w.awaken.take).toHaveBeenCalledWith(4);
    expect(calls(w)).toBe(1);
    w = fakes(['jewels', 'itemNpc']);
    expect(takeIntoItemWindow(w, own, 4, { shift: false, tap: false }, say)).toBe(true);
    expect(w.jewels.take).toHaveBeenCalledWith(4);
    expect(calls(w)).toBe(1);
    w = fakes(['itemNpc']);
    expect(takeIntoItemWindow(w, own, 4, { shift: true, tap: false }, say)).toBe(true);
    expect(w.itemNpc.take).toHaveBeenCalledWith(4, true);
    expect(say).not.toHaveBeenCalled();
  });

  // custom (owner 2026-12-21): the Transfer Piercing and Transfer Awakening windows take a press as Awaken does
  it('the transfer windows take a double-click or a tap, after Awaken, and count as an open window', () => {
    const own = ownWithSwords(), say = vi.fn();
    const transfer = { isOpen: true, take: vi.fn() };
    expect(itemWindowOpen({ transfer })).toBe(true);
    expect(itemWindowOpen({ transfer: { isOpen: false, take: vi.fn() } })).toBe(false);
    expect(takeIntoItemWindow({ transfer }, own, 4, { shift: false, tap: false }, say)).toBe(true);
    expect(takeIntoItemWindow({ transfer }, own, 4, { shift: false, tap: true }, say)).toBe(true);
    expect(transfer.take.mock.calls).toEqual([[4], [4]]);
    // a worn item goes to none, and Awaken (if both were open) is asked first
    expect(takeIntoItemWindow({ transfer }, own, 5, { shift: false, tap: false }, say)).toBe(false);
    const awaken = { isOpen: true, take: vi.fn() };
    expect(takeIntoItemWindow({ awaken, transfer }, own, 4, { shift: false, tap: false }, say)).toBe(true);
    expect(awaken.take).toHaveBeenCalledWith(4);
    expect(transfer.take).toHaveBeenCalledTimes(2);
  });

  // custom (owner 2026-12-29): the Combine window takes a press as the transfer windows do
  it('the Combine window takes a double-click or a tap, after the transfer windows, and counts as an open window', () => {
    const own = ownWithSwords(), say = vi.fn();
    const combine = { isOpen: true, take: vi.fn() };
    expect(itemWindowOpen({ combine })).toBe(true);
    expect(itemWindowOpen({ combine: { isOpen: false, take: vi.fn() } })).toBe(false);
    expect(takeIntoItemWindow({ combine }, own, 4, { shift: false, tap: false }, say)).toBe(true);
    expect(takeIntoItemWindow({ combine }, own, 4, { shift: false, tap: true }, say)).toBe(true);
    expect(combine.take.mock.calls).toEqual([[4], [4]]);
    // a worn item goes to none
    expect(takeIntoItemWindow({ combine }, own, 5, { shift: false, tap: false }, say)).toBe(false);
    const transfer = { isOpen: true, take: vi.fn() };
    expect(takeIntoItemWindow({ transfer, combine }, own, 4, { shift: false, tap: false }, say)).toBe(true);
    expect(transfer.take).toHaveBeenCalledWith(4);
    expect(combine.take).toHaveBeenCalledTimes(2);
    expect(say).not.toHaveBeenCalled();
  });

  it("the refusals: a jewel window's false and an item NPC window's 'refused' say TID_SBEVE_NOTUSEITEM; 'pass' lets the bag use it", () => {
    const own = ownWithSwords(), say = vi.fn();
    expect(takeIntoItemWindow(fakes(['jewels'], { jewels: false }), own, 4, { shift: false, tap: false }, say)).toBe(true);
    expect(takeIntoItemWindow(fakes(['itemNpc'], { itemNpc: 'refused' }), own, 4, { shift: false, tap: false }, say)).toBe(true);
    expect(say.mock.calls).toEqual([['TID_SBEVE_NOTUSEITEM'], ['TID_SBEVE_NOTUSEITEM']]);
    expect(takeIntoItemWindow(fakes(['itemNpc'], { itemNpc: 'pass' }), own, 4, { shift: false, tap: false }, say)).toBe(false);
    expect(takeIntoItemWindow(fakes([]), own, 4, { shift: false, tap: false }, say)).toBe(false);
    expect(say).toHaveBeenCalledTimes(2);
  });

  it("a phone's tap: the jewel windows' and the item NPC windows' taps first (Shift kept), then Safe Upgrade, Piercing, Awaken", () => {
    const own = ownWithSwords(), say = vi.fn();
    let w = fakes(KINDS);
    takeIntoItemWindow(w, own, 4, { shift: true, tap: true }, say);
    expect(w.jewels.tapItem).toHaveBeenCalledWith(4);
    expect(calls(w)).toBe(1);
    w = fakes(['safety', 'itemNpc']);
    takeIntoItemWindow(w, own, 4, { shift: true, tap: true }, say);
    expect(w.itemNpc.tapItem).toHaveBeenCalledWith(4, true);
    expect(calls(w)).toBe(1);
    w = fakes(['safety', 'piercing']);
    takeIntoItemWindow(w, own, 4, { shift: true, tap: true }, say);
    expect(w.safety.take).toHaveBeenCalledWith(4, false); // a tap fills one cell, as before
    expect(calls(w)).toBe(1);
    takeIntoItemWindow(fakes(['jewels'], { jewels: false }), own, 4, { shift: false, tap: true }, say);
    takeIntoItemWindow(fakes(['itemNpc'], { itemNpc: 'refused' }), own, 4, { shift: false, tap: true }, say);
    expect(say.mock.calls).toEqual([['TID_SBEVE_NOTUSEITEM'], ['TID_SBEVE_NOTUSEITEM']]);
  });
});

// The owner's own case end to end: the real Safe Upgrade window behind the route
describe('Safe Upgrade (CWndSmeltSafety) behind the route', () => {
  const PROPS = new Map<number, WebItemProp>([
    [500, itemProp({ id: 500, kind1: 1, kind2: 2, kind3: 3, part: 10, name: 'Sword', icon: 'items/sword.png' })],
  ]);
  afterEach(() => document.body.replaceChildren());

  it('the worn sword stays out of the target slot; the bag sword goes in', () => {
    const own = ownWithSwords();
    const reserved = new Map<number, number>();
    const said: string[] = [];
    const layer = document.createElement('div');
    document.body.append(layer);
    const host: UpgradeNpcHost = {
      own: () => own, props: PROPS, text: (tid) => tid, say: (tid) => void said.push(tid), ask: () => {},
      reserve: (id, on) => {
        const n = (reserved.get(id) ?? 0) + (on ? 1 : -1);
        if (n > 0) reserved.set(id, n); else reserved.delete(id);
      },
      reserved: (id) => reserved.get(id) ?? 0,
      dieFlag: () => {}, openBag: () => {}, effect: () => {}, sendPiercingSize: () => {}, sendExArmor: () => {}, inSet: () => false, sayText: () => {}, sendSmeltSafety: () => {},
      now: () => 0, ui: { art: { url: (key) => `/assets/${key}`, sheets: null }, doc: document, layer: () => layer },
    };
    const safety = new SmeltSafetyWindow(host);
    safety.open('normal');
    const windows: ItemWindowsOpen = { safety };
    expect(takeIntoItemWindow(windows, own, 5, { shift: false, tap: false }, (tid) => void said.push(tid))).toBe(false);
    takeIntoItemWindow(windows, own, 5, { shift: false, tap: true }, (tid) => void said.push(tid));
    expect(reserved.size).toBe(0);
    expect(layer.querySelector('.hud-smelt-safety [data-control="WIDC_NOW_GRADE"]')!.textContent).toBe('--');
    expect(said).toEqual([]);
    expect(takeIntoItemWindow(windows, own, 4, { shift: false, tap: false }, (tid) => void said.push(tid))).toBe(true);
    expect([...reserved]).toEqual([[4, 1]]);
    expect(layer.querySelector('.hud-smelt-safety [data-control="WIDC_NOW_GRADE"]')!.textContent).toBe('0');
  });
});
