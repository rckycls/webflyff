// 2026-12-02 (owner: "blades unequipping the primary weapon not working. It should move the secondary weapon to the
// primary"): CMover::DoEquip's take-off block (MoverEquip.cpp:953-1006). With the right-hand weapon off, a left-hand
// weapon moves to the right hand: the own bag swaps the two part places (CItemContainer::Swap), a mover seen moves its
// worn piece. The web client did not, so the next Unequip named a part the server no longer had (OnDoEquip refused it).
import { describe, expect, it } from 'vitest';
import type { AddedMover, InventoryItem } from '@flyffweb/protocol';
import { ServerClock } from '../src/net/serverClock';
import { OwnState } from '../src/world/OwnState';
import { WorldState } from '../src/world/WorldState';
import { terrainGround } from '../src/world/sim/collision';
import { addedPlayer } from './helpers/movers';
import { WOODEN_SWORD, itemProp, movedBagSlots, ownAdded, ownGameData } from './helpers/ownState';

const NULL_ID = 0xffffffff;
const BAG_PLACES = 102;
const RIGHT = 10; // PARTS_RWEAPON
const LEFT = 9; // PARTS_LWEAPON
const SWORD = WOODEN_SWORD.id;

/** The own Blade with sword 44 in the right hand and sword 45 in the left, the bag empty. */
function dualWielder(): OwnState {
  const added = ownAdded();
  const own = added.player!.own!;
  const swords: InventoryItem[] = [{ objectId: 44, itemId: SWORD, count: 1 }, { objectId: 45, itemId: SWORD, count: 1 }];
  own.inventory = swords;
  own.inventorySlots = movedBagSlots({ [RIGHT]: 44, [LEFT]: 45 });
  return new OwnState(ownGameData(), added, []);
}

const takeOff = (objectId: number, part: number) =>
  ({ type: 'equipItem' as const, objectId, equip: false, itemId: SWORD, option: 0, flag: 0, part });

describe('Blade: taking off the right-hand weapon (own)', () => {
  it('moves the left-hand weapon to the right hand, so a second Unequip works too', () => {
    const own = dualWielder();
    own.apply(takeOff(44, RIGHT), own.objectId);
    expect(own.equipmentObjectIds[RIGHT]).toBe(45);
    expect(own.equipmentObjectIds[LEFT]).toBe(NULL_ID);
    expect(own.inventorySlots[BAG_PLACES + RIGHT]).toBe(45);
    expect(own.inventorySlots[0]).toBe(44); // the first empty bag place
    // the server now has sword 45 in the right hand: its Unequip names part 10
    own.apply(takeOff(45, RIGHT), own.objectId);
    expect(own.equipmentObjectIds[RIGHT]).toBe(NULL_ID);
    expect(own.equipmentObjectIds[LEFT]).toBe(NULL_ID);
    expect(own.inventorySlots[1]).toBe(45);
  });

  it('taking off the left-hand weapon leaves the right hand as it is', () => {
    const own = dualWielder();
    own.apply(takeOff(45, LEFT), own.objectId);
    expect(own.equipmentObjectIds[RIGHT]).toBe(44);
    expect(own.equipmentObjectIds[LEFT]).toBe(NULL_ID);
  });
});

describe('Blade: taking off the right-hand weapon (a player seen)', () => {
  it("moves the worn left-hand weapon to the right hand", () => {
    const time = { now: 1000 };
    const clock = new ServerClock(() => time.now);
    clock.start(1000, 1_000_000_000_000n);
    const world = new WorldState(ownGameData(), clock, terrainGround(() => 0));
    const other: AddedMover = addedPlayer(90, { name: 'Other' });
    other.player!.worn = [{ part: RIGHT, itemId: SWORD, flag: 0 }, { part: LEFT, itemId: SWORD, flag: 0 }];
    world.apply(90, { type: 'addMover', mover: other });
    world.apply(90, takeOff(6, RIGHT));
    expect(world.movers.get(90)?.added.player?.worn).toEqual([{ part: RIGHT, itemId: SWORD, flag: 0 }]);
  });
});

// Weapon fashion slots (custom, owner 2026-12-16): the World settles the fashions first (SettleWeaponFashions), each move a
// message of its own, then takes the sword off; the browser must end with the same places.
describe('Blade with two swords and two fashions: taking off the right-hand sword', () => {
  const FASHION = 20750, MAIN = 17, OFF = 18;
  const fashion = itemProp({ id: FASHION, name: 'Sword fashion', kind3: 150, part: MAIN, handed: -1, referTarget1: 2 });
  const base = ownGameData();
  const data = ownGameData({ itemProps: new Map([...base.itemProps, [FASHION, fashion]]) });
  const wear = (objectId: number, part: number, equip: boolean) =>
    ({ type: 'equipItem' as const, objectId, equip, itemId: FASHION, option: 0, flag: 0, part });
  const messages = [wear(46, MAIN, false), wear(47, OFF, false), wear(47, MAIN, true), takeOff(44, RIGHT)];

  it('own: the left sword and its fashion go to the right hand, the other fashion and sword to the bag', () => {
    const added = ownAdded();
    added.player!.own!.inventory = [
      { objectId: 44, itemId: SWORD, count: 1 }, { objectId: 45, itemId: SWORD, count: 1 },
      { objectId: 46, itemId: FASHION, count: 1 }, { objectId: 47, itemId: FASHION, count: 1 },
    ];
    added.player!.own!.inventorySlots = movedBagSlots({ [RIGHT]: 44, [LEFT]: 45, [MAIN]: 46, [OFF]: 47 });
    const own = new OwnState(data, added, []);
    for (const message of messages) own.apply(message, own.objectId);
    expect([RIGHT, LEFT, MAIN, OFF].map((part) => own.equipmentObjectIds[part])).toEqual([45, NULL_ID, 47, NULL_ID]);
    expect(own.inventorySlots.slice(0, 2)).toEqual([46, 44]);
  });

  it('a player seen: the same', () => {
    const clock = new ServerClock(() => 1000);
    clock.start(1000, 1_000_000_000_000n);
    const world = new WorldState(data, clock, terrainGround(() => 0));
    const other: AddedMover = addedPlayer(90, { name: 'Other' });
    other.player!.worn = [[RIGHT, SWORD], [LEFT, SWORD], [MAIN, FASHION], [OFF, FASHION]]
      .map(([part, itemId]) => ({ part: part!, itemId: itemId!, flag: 0 }));
    world.apply(90, { type: 'addMover', mover: other });
    for (const message of messages) world.apply(90, message);
    const worn = [...world.movers.get(90)!.added.player!.worn].sort((a, b) => a.part - b.part);
    expect(worn).toEqual([{ part: RIGHT, itemId: SWORD, flag: 0 }, { part: MAIN, itemId: FASHION, flag: 0 }]);
  });
});
