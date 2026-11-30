// 2026-11-30 (attack-speed): the owner's phone showed a Lv 91 Blade swinging at a Grrr whose HP never moved, with "Please
// wait a moment before attacking again." (TID_GAME_MODIFY_ATTACK_SPEED) once per swing. The World sends that text only when
// the MELEE_ATTACK's float differs from its own right hand's `fAttackSpeed` (`CDPSrvr::OnMeleeAttack`,
// `WORLDSERVER/DPSrvr.cpp:2040-2047`, `GetActiveHandItemProp`, `_Common/Mover.cpp:2951-2961`: the item in PARTS_RWEAPON, the
// fists II_WEA_HAN_HAND for none). The browser sends `OwnState.attackSpeed()`, its own idea of that hand.
import { describe, expect, it } from 'vitest';
import type { AddedMover, OwnCharacter } from '@flyffweb/protocol';
import { newVagrantOwn } from '@flyffweb/testkit';
import { OwnState } from '../src/world/OwnState';
import { FISTS } from '../src/world/sim/params';
import { MERCENARY, OWN_ID, STARTER_EQUIPMENT, VAGRANT, WOODEN_SWORD, itemProp, movedBagSlots, ownAdded, ownGameData } from './helpers/ownState';

const f32 = Math.fround;
const JOB_BLADE = 7;
/**
 * `II_WEA_SWO_SUHO` (`Resource/defineItem.h:4001`), the job change's Guardian Sword, `propItem.txt:1488`: `IK3_SWD`,
 * `HD_ONE`, `PARTS_RWEAPON`, `fAttackSpeed` 0.085.
 */
const GUARDIAN_SWORD = itemProp({
  id: 22026, name: 'Guardian Sword', kind1: 1, kind2: 2, kind3: 2, handed: 1, part: 10, weaponType: 1,
  attackSpeed: f32(0.085), attackRange: 1,
});
/** The two swords' bag objects (bag places 6 and 7 of a moved save, `movedBagSlots`). */
const RIGHT = 6, LEFT = 7;

function bladeData() {
  const jobs = [VAGRANT];
  jobs[JOB_BLADE] = { ...MERCENARY, name: 'JOB_BLADE', title: 'Blade' };
  const data = ownGameData({ jobs });
  data.itemProps.set(GUARDIAN_SWORD.id, GUARDIAN_SWORD);
  return data;
}

/** The Blade's own ADD_OBJ: a new Vagrant's bag with the two swords, and `slots` as its `m_apIndex` (the parts worn last). */
function bladeAdded(slots: number[]): AddedMover {
  const own: OwnCharacter = newVagrantOwn();
  own.inventory = [...own.inventory!, { objectId: RIGHT, itemId: GUARDIAN_SWORD.id, count: 1 }, { objectId: LEFT, itemId: GUARDIAN_SWORD.id, count: 1 }]
    .sort((a, b) => a.objectId - b.objectId);
  own.inventorySlots = [...slots];
  const added = ownAdded(91, own);
  added.player!.job = JOB_BLADE;
  return added;
}

const equip = (state: OwnState, objectId: number): void =>
  void state.apply({ type: 'equipItem', objectId, equip: true, itemId: GUARDIAN_SWORD.id, option: 0, flag: 0, part: -1 }, OWN_ID);

describe('the own right hand, as the World holds it (2026-11-30, attack-speed)', () => {
  it('a world change arms the hand from the new own ADD_OBJ, not from the log-in\'s character list', () => {
    const data = bladeData();
    // the log-in: the character list (empty-handed) and the ADD_OBJ (nothing worn) agree: the fists
    const login = new OwnState(data, bladeAdded(movedBagSlots()), []);
    expect(login.attackSpeed()).toBe(FISTS.attackSpeed);
    // the two swords put on (the World's DOEQUIP answers): the first in the right hand, the Blade's second in the left
    equip(login, RIGHT);
    equip(login, LEFT);
    expect([login.equipmentObjectIds[10], login.equipmentObjectIds[9]]).toEqual([RIGHT, LEFT]);
    expect(login.attackSpeed()).toBe(GUARDIAN_SWORD.attackSpeed);
    // a world change (REPLACE, then the new world's own ADD_OBJ, which wears them where the World has them); the
    // character list the world screen still holds is the log-in's, empty-handed
    const after = new OwnState(data, bladeAdded(login.inventorySlots), []);
    expect(after.equipmentObjectIds[10]).toBe(RIGHT);
    expect(after.equipped.weapon?.id).toBe(GUARDIAN_SWORD.id);
    // the float of every MELEE_ATTACK: the fists' 0.07 before, which the World refused each time
    expect(after.attackSpeed()).toBe(GUARDIAN_SWORD.attackSpeed);
    expect(after.equipped.armour.map((p) => p.id)).toContain(GUARDIAN_SWORD.id); // the left hand's, with the rest
  });

  it('a log-in whose character list is out of date (it lists a weapon the ADD_OBJ does not wear) swings with the fists', () => {
    const state = new OwnState(bladeData(), bladeAdded(movedBagSlots()), STARTER_EQUIPMENT);
    expect(state.equipped.weapon).toBeNull();
    expect(state.attackSpeed()).toBe(FISTS.attackSpeed);
  });

  it('only the right hand (PARTS_RWEAPON) is the weapon: a sword left in the left hand alone is not', () => {
    const slots = movedBagSlots({ 9: LEFT });
    slots[LEFT] = 46; // its bag place empty while it is worn
    const state = new OwnState(bladeData(), bladeAdded(slots), []);
    expect(state.equipped.weapon).toBeNull();
    expect(state.attackSpeed()).toBe(FISTS.attackSpeed);
  });

  it('with no bag read from the ADD_OBJ (it could not be read), the character list still arms it', () => {
    const own: OwnCharacter = { ...newVagrantOwn(), inventory: null, inventoryError: 'test' };
    const state = new OwnState(ownGameData(), ownAdded(1, own), STARTER_EQUIPMENT);
    expect(state.equipped.weapon?.id).toBe(WOODEN_SWORD.id);
    expect(state.attackSpeed()).toBe(WOODEN_SWORD.attackSpeed);
  });
});
