// 2026-11-24 (vip-bag-slots): the own bag's usable places (54 to 102 of the 102) and what the client does with the locked
// ones, as the World server does (outer repo patch 2026-11-24-vip-bag-slots: CItemContainer::Add, IsFull, GetEmptyCount
// and UnEquip look below the limit only; CDPSrvr::OnMoveItem refuses a move into a locked place). 2026-12-01 (owner: "102
// for all"): every character has the 102; the tests below give the limit as a server that still sends a lower one would.
import { describe, expect, it, vi } from 'vitest';
import type { InventoryItem } from '@flyffweb/protocol';
import { OwnState } from '../src/world/OwnState';
import { ItemActions } from '../src/world/items/itemActions';
import { movedBagSlots, ownAdded, ownGameData, itemProp } from './helpers/ownState';

const NULL_ID = 0xffffffff;
const STONE = 2801; // does not stack (packMax 1 here)
const POTION = 2800; // stacks to 10 here
const SWORD = 21;

function bagOf(letter: string, sent: number | undefined, items: InventoryItem[], parts: Record<number, number> = {}): OwnState {
  const added = ownAdded();
  added.player!.authorization = letter.charCodeAt(0);
  const own = added.player!.own!;
  if (sent === undefined) delete own.bagLimit; else own.bagLimit = sent;
  own.inventory = items;
  own.inventorySlots = movedBagSlots(parts);
  const data = ownGameData();
  data.itemProps.set(STONE, itemProp({ id: STONE, part: -1, packMax: 1 }));
  data.itemProps.set(POTION, itemProp({ id: POTION, part: -1, packMax: 10 }));
  return new OwnState(data, added, []);
}

/** The slot of each bag place in `movedBagSlots`: 0-41 their own, 42-101 slots 73-132. */
const slotOf = (place: number): number => (place < 42 ? place : place + 31);

/** Stones in places `from` to `to` (included), but not in `except`. */
function stones(from: number, to: number, except: number[] = []): InventoryItem[] {
  const list: InventoryItem[] = [];
  for (let place = from; place <= to; place++) {
    if (!except.includes(place)) list.push({ objectId: slotOf(place), itemId: STONE, count: 1 });
  }
  return list;
}

describe('the own bag limit (vip-bag-slots)', () => {
  it("is the server's number from the own ADD_OBJ, else the letter's: since 2026-12-01 the whole bag for all", () => {
    expect(bagOf('F', 54, []).bagLimit).toBe(54);
    expect(bagOf('F', 90, []).bagLimit).toBe(90); // the server's word counts, whatever the letter
    expect(bagOf('F', 102, []).bagLimit).toBe(102);
    // 2026-12-01 (owner: "102 for all"): no number sent, every letter has the 102 (until 2026-11-30: F 54, A 66, B 78,
    // C 90, E and P 102)
    for (const letter of ['F', 'A', 'B', 'C', 'E', 'P']) expect(bagOf(letter, undefined, []).bagLimit, letter).toBe(102);
    expect(bagOf('F', undefined, []).isLockedPlace(101)).toBe(false);
  });

  it('marks the places from the limit to 101 locked, and counts the empty usable ones as GetEmptyCount does', () => {
    const own = bagOf('F', 54, [...stones(0, 52), { objectId: slotOf(70), itemId: STONE, count: 1 }]);
    expect(own.isLockedPlace(53)).toBe(false);
    expect(own.isLockedPlace(54)).toBe(true);
    expect(own.isLockedPlace(101)).toBe(true);
    expect(own.isLockedPlace(102)).toBe(false); // a part, not a bag place
    // place 53 is the one empty usable place; the item in locked place 70 and its empty neighbours do not count
    expect(own.freeUsablePlaces()).toBe(1);
    expect(own.firstFreeUsablePlace()).toBe(53);
    // VIP4: every place usable
    expect(bagOf('E', 102, [...stones(0, 52)]).freeUsablePlaces()).toBe(49);
  });

  it('a bank item (Add) takes the first empty usable place, never a locked one, and tops up no stack in a locked one', () => {
    const own = bagOf('F', 54, [...stones(0, 53, [10]), { objectId: slotOf(59), itemId: POTION, count: 3 }]);
    own.apply({ type: 'getItemBank', item: { objectId: 7, itemId: POTION, count: 2 } }, own.objectId);
    expect(own.inventory!.get(slotOf(10))).toMatchObject({ itemId: POTION, count: 2 });
    expect(own.inventory!.get(slotOf(59))?.count).toBe(3); // the locked stack did not grow
    // 9 more: 8 top up the stack at place 10, 1 would need an empty usable place: none, so nothing at all (IsFull)
    own.apply({ type: 'getItemBank', item: { objectId: 7, itemId: POTION, count: 9 } }, own.objectId);
    expect(own.inventory!.get(slotOf(10))?.count).toBe(2);
    expect(own.inventory!.get(slotOf(59))?.count).toBe(3);
    for (let place = 54; place < 102; place++) if (place !== 59) expect(own.inventory!.has(slotOf(place)), `place ${place}`).toBe(false);
  });

  it('VIP1 fills places 54-65 too, and still none from 66', () => {
    const own = bagOf('A', 66, stones(0, 53));
    own.apply({ type: 'getItemBank', item: { objectId: 7, itemId: STONE, count: 1 } }, own.objectId);
    expect(own.inventory!.has(slotOf(54))).toBe(true);
    const full = bagOf('A', 66, stones(0, 65));
    full.apply({ type: 'getItemBank', item: { objectId: 7, itemId: STONE, count: 1 } }, full.objectId);
    expect(full.inventory!.has(slotOf(66))).toBe(false);
  });

  it('unequipping puts the piece in the first empty usable place; with none, nothing moves (UnEquip fails)', () => {
    const sword: InventoryItem = { objectId: 44, itemId: SWORD, count: 1 };
    const own = bagOf('F', 54, [...stones(0, 53), sword], { 10: 44 });
    expect(own.equipmentObjectIds[10]).toBe(44);
    const unequip = { type: 'equipItem' as const, objectId: 44, equip: false, itemId: SWORD, option: 0, flag: 0, part: 10 };
    own.apply(unequip, own.objectId);
    expect(own.equipmentObjectIds[10]).toBe(44); // the locked places 54-101 are empty, but not used
    own.inventory!.delete(slotOf(20));
    own.apply(unequip, own.objectId);
    expect(own.equipmentObjectIds[10]).toBe(NULL_ID);
    expect(own.inventorySlots[20]).toBe(44);
  });

  it('moves: nothing into a locked place; out of one to an empty place or onto a stack of its own kind', () => {
    const own = bagOf('F', 54, [
      { objectId: slotOf(5), itemId: POTION, count: 4 }, { objectId: slotOf(6), itemId: STONE, count: 1 },
      { objectId: slotOf(60), itemId: POTION, count: 3 }, { objectId: slotOf(61), itemId: STONE, count: 1 },
    ]);
    expect(own.canMoveInBag(5, 7)).toBe(true); // usable to usable
    expect(own.canMoveInBag(5, 70)).toBe(false); // into an empty locked place
    expect(own.canMoveInBag(5, 61)).toBe(false); // a swap with a locked place's item
    expect(own.canMoveInBag(60, 7)).toBe(true); // out to an empty usable place
    expect(own.canMoveInBag(60, 5)).toBe(true); // onto a stack of its own kind (Swap merges)
    expect(own.canMoveInBag(60, 6)).toBe(false); // a swap would put the stone into the locked place
    expect(own.canMoveInBag(61, 60)).toBe(false); // locked to locked
    expect(own.canMoveInBag(8, 9)).toBe(false); // nothing to move
    expect(own.canMoveInBag(5, 102)).toBe(false); // the parts are not bag places
    // the server's MOVEITEM answer is applied as it comes (the server decided)
    own.apply({ type: 'moveItem', itemType: 0, source: 60, destination: 7 }, own.objectId);
    expect(own.inventorySlots[7]).toBe(slotOf(60));
    expect(own.inventorySlots[60]).toBe(slotOf(7));
  });

  it('ItemActions sends only the moves the server allows', () => {
    const own = bagOf('F', 54, [{ objectId: slotOf(5), itemId: STONE, count: 1 }, { objectId: slotOf(60), itemId: STONE, count: 1 }]);
    const sender = { sendEquipItem: vi.fn(), sendDropItem: vi.fn(), sendMoveItem: vi.fn(), sendDestObj: vi.fn() };
    const actions = new ItemActions(() => own, () => [0, 0, 0], () => new Map(), ownGameData().itemProps, sender, vi.fn());
    expect(actions.move(5, 70)).toBe(false);
    expect(actions.move(5, 101)).toBe(false);
    expect(actions.move(60, 3)).toBe(true);
    expect(sender.sendMoveItem).toHaveBeenCalledTimes(1);
    expect(sender.sendMoveItem).toHaveBeenCalledWith(60, 3);
    expect(actions.move(5, 102)).toBe(false);
  });

  it("a trade's end puts the partner's items in the usable places only", () => {
    const own = bagOf('F', 54, [...stones(0, 53, [30]), { objectId: slotOf(80), itemId: POTION, count: 1 }]);
    const partner = {
      items: new Map<number, InventoryItem>([[5, { objectId: 5, itemId: POTION, count: 2 }]]),
      slots: movedBagSlots(), positions: 102,
    };
    own.tradeConsent([], [{ objectId: 5, count: 2 }], partner, 0);
    expect(own.inventory!.get(slotOf(30))).toMatchObject({ itemId: POTION, count: 2 });
    expect(own.inventory!.get(slotOf(80))?.count).toBe(1); // the locked stack of the same potion did not grow
  });

  it('the items in locked places stay where they are: nothing deletes or moves them when the limit is lower', () => {
    // a VIP4 bag full to place 101, read again as a regular player's: every item still there, at its place
    const items = stones(0, 101);
    const own = bagOf('F', 54, items);
    expect(own.inventory!.size).toBe(102);
    for (let place = 0; place < 102; place++) expect(own.inventory!.has(own.inventorySlots[place]!), `place ${place}`).toBe(true);
    expect(own.freeUsablePlaces()).toBe(0);
  });
});
