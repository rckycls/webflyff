// Where a bag press goes while an upgrade or crafting window is open (2026-12-03): the PC's double-click on an item (and so
// its Equip or Unequip through the bag's `equip`), and a phone's tap on a bag item, as `CWndInventory::OnChildNotify`'s
// WNM_DBLCLK routes them (WndField.cpp:2140-2600). The windows: Safe Upgrade (Safe Accessory, Piercing and Element among
// its modes) and Piercing (upgradeNpcWindows.ts), Awaken (awakenWindow.ts), Create Jewels and Jewel Setting
// (jewelWindows.ts), and the item NPC windows (itemNpcWindows.ts: Shining Oricalkum, the Unique/Ultimate change, the
// jewel and element and card removals, Repair, ResistItem, the Craft Card, the Hero skill level-up).
//
// 2026-12-03 (owner: "Clicking equipped items on safe upgrade or piercing or any crafting or enhancing window shouldn't be
// allowed. Although it wont let you upgrade, it is still weird that it is allowed to put the item there"): a worn item
// goes in none of them. Neuz never sends one there: its bag (`CWndItemCtrl`) shows only the bag's items, and a
// double-click on a worn piece of the equipment takes it off (`CWndInventory::OnLButtonDblClk`, WndField.cpp:2743-2762,
// SendDoEquip) whatever window is open. The browser's equipment cells sent their double-click, and the phone card's
// Unequip, through the bag's `equip`, which put the worn item in the open window. Now a worn item passes it by: the bag
// takes it off, as Neuz does; a phone's tap (bag items only) on one does nothing. The desktop drags no worn piece (the
// bag's `dragstart`), so no window's drop gets one either.

import type { OwnState } from '../OwnState';
import type { BagPress } from './npcWindowKit';

/** The windows a bag press can go into, each as the world screen holds it (none when it was never made). */
export interface ItemWindowsOpen {
  /** Safe Upgrade (`CWndSmeltSafety`): Shift fills a column. */
  safety?: { readonly isOpen: boolean; take(objectId: number, shift?: boolean): void } | undefined;
  /** Piercing (`CWndPiercing`). */
  piercing?: { readonly isOpen: boolean; take(objectId: number): void } | undefined;
  /** custom (owner 2026-11-19): the Awaken window. */
  awaken?: { readonly isOpen: boolean; take(objectId: number): void } | undefined;
  /** custom (owner 2026-12-21): the Transfer Piercing and Transfer Awakening windows (transferWindow.ts). */
  transfer?: { readonly isOpen: boolean; take(objectId: number): void } | undefined;
  /** custom (owner 2026-12-29): the Combine window (combineWindow.ts). */
  combine?: { readonly isOpen: boolean; take(objectId: number): void } | undefined;
  /** Create Jewels and Jewel Setting: true when taken, false when the bag refuses it. */
  jewels?: { readonly isOpen: boolean; take(objectId: number): boolean; tapItem(objectId: number): boolean } | undefined;
  /** The item NPC windows. */
  itemNpc?: {
    readonly isOpen: boolean; take(objectId: number, shift?: boolean): BagPress; tapItem(objectId: number, shift?: boolean): BagPress;
  } | undefined;
}

/** `m_Inventory.IsEquip( dwObjId )`: the own item `objectId` is worn (in an equipment place). */
export const isWornItem = (own: Pick<OwnState, 'equipmentObjectIds'> | undefined, objectId: number): boolean =>
  own?.equipmentObjectIds.includes(objectId) === true;

/** Any of the windows is open. */
export const itemWindowOpen = (windows: ItemWindowsOpen): boolean =>
  windows.safety?.isOpen === true || windows.piercing?.isOpen === true || windows.awaken?.isOpen === true || windows.transfer?.isOpen === true ||
  windows.combine?.isOpen === true ||
  windows.jewels?.isOpen === true || windows.itemNpc?.isOpen === true;

/**
 * A bag press on `objectId` while the windows are as `windows`: into the open one, in the world screen's order (the
 * double-click's: Safe Upgrade, Piercing, Awaken, the jewel windows, the item NPC windows; a phone's tap: the jewel windows'
 * and the item NPC windows' taps first). A jewel window's or an item NPC window's refusal says TID_SBEVE_NOTUSEITEM
 * (WndField.cpp:2552-2584). True when a window had it; false when the bag uses it as it would: no window open, an item NPC
 * window's 'pass', or a worn item, which no window takes.
 */
export function takeIntoItemWindow(
  windows: ItemWindowsOpen, own: Pick<OwnState, 'equipmentObjectIds'> | undefined, objectId: number,
  press: { shift: boolean; tap: boolean }, say: (tid: string) => void,
): boolean {
  if (isWornItem(own, objectId)) return false;
  const { safety, piercing, awaken, transfer, combine, jewels, itemNpc } = windows;
  if (press.tap) {
    if (jewels?.isOpen === true) {
      if (!jewels.tapItem(objectId)) say('TID_SBEVE_NOTUSEITEM');
      return true;
    }
    if (itemNpc?.isOpen === true) {
      const answer = itemNpc.tapItem(objectId, press.shift);
      if (answer === 'refused') say('TID_SBEVE_NOTUSEITEM');
      return answer !== 'pass';
    }
  }
  // a phone's tap fills one cell of Safe Upgrade, as before (its Shift is the item NPC windows')
  if (safety?.isOpen === true) safety.take(objectId, press.tap ? false : press.shift);
  else if (piercing?.isOpen === true) piercing.take(objectId);
  else if (awaken?.isOpen === true) awaken.take(objectId);
  else if (transfer?.isOpen === true) transfer.take(objectId);
  else if (combine?.isOpen === true) combine.take(objectId);
  else if (jewels?.isOpen === true) {
    if (!jewels.take(objectId)) say('TID_SBEVE_NOTUSEITEM');
  } else if (itemNpc?.isOpen === true) {
    const answer = itemNpc.take(objectId, press.shift);
    if (answer === 'pass') return false;
    if (answer === 'refused') say('TID_SBEVE_NOTUSEITEM');
  } else return false;
  return true;
}
