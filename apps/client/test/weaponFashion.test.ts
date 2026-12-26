import { describe, expect, it } from 'vitest';
import type { WornPart } from '@flyffweb/protocol';
import type { WebItemProp } from '@flyffweb/formats';
import { lookKey } from '../src/world/beauty/beautyPictures';
import { equipmentPart, fitsEquipmentSlot } from '../src/world/items/equipment';
import { IK3_WEAPON_SKIN, fashionGlow, fashionIn, handGlow, isWeaponFashion, shownFashion, weaponType } from '../src/world/items/weaponFashion';
import { beautyLook, heldModels, lookOf, ownWorn, sexChangeLook } from '../src/world/render/looks';
import { glowOf } from '../src/world/render/weaponGlow';
import { MI_MALE, addedPlayer, gameDataOf, moverFrom, webMoverOf } from './helpers/movers';

// Weapon fashion slots (custom, owner 2026-12-16): the server's rules are tools/weapon-fashion-test's

const SWORD = 21, AXE = 60, YOYO = 381, SHIELD = 2001, TWO_SWORD = 25;
const FAS_SWO = 20750, FAS_AXE = 20751, FAS_YOY = 20754, FAS_SHI = 20760;
const L = 9, R = 10, SH = 11, MAIN = 17, OFF = 18;

const row = (id: number, kind3: number, part: number, model: string | null, over: Partial<WebItemProp> = {}): WebItemProp => ({
  id, name: `item ${id}`, kind1: 1, kind2: 2, kind3, handed: 1, part, abilityMin: 1, abilityMax: 1, weaponType: 1,
  attackSpeed: 0.1, attackRange: 1, destParams: [-1, -1, -1], adjParams: [-1, -1, -1], sfxHit: 20, model, icon: null, packMax: 1,
  ...over,
});
const fashion = (id: number, type: number, part: number, over: Partial<WebItemProp> = {}): WebItemProp =>
  row(id, 150, part, `models/fashion${id}.glb`, { handed: -1, referTarget1: type, ...over });
const rows = [
  row(SWORD, 2, R, 'models/sword.glb'), row(AXE, 3, R, 'models/axe.glb'), row(YOYO, 11, R, 'models/yoyo.glb'),
  row(TWO_SWORD, 2, R, 'models/two.glb', { handed: 2 }), row(SHIELD, 16, SH, 'models/shield.glb'),
  fashion(FAS_SWO, 2, MAIN), fashion(FAS_AXE, 3, MAIN), fashion(FAS_YOY, 11, MAIN), fashion(FAS_SHI, 16, OFF),
];
const data = gameDataOf({
  movers: new Map([[MI_MALE, webMoverOf({ index: MI_MALE, name: 'Male', model: null, skeleton: 'skeletons/mvr_male.glb', motions: {} })]]),
  itemProps: new Map(rows.map((r) => [r.id, r])),
});
const prop = (id: number): WebItemProp => data.itemProps.get(id)!;
const worn = (...parts: Array<[part: number, itemId: number]>): WornPart[] => parts.map(([part, itemId]) => ({ part, itemId, flag: 0 }));
const look = (...parts: Array<[number, number]>) => lookOf(moverFrom(addedPlayer(1, { worn: worn(...parts) }), data), data)!;

describe('the type and glow codes', () => {
  it('a weapon type is its kind, plus 1000 for two hands; a shield is always its kind', () => {
    expect(weaponType({ kind3: 2, handed: 1 })).toBe(2);
    expect(weaponType({ kind3: 2, handed: 2 })).toBe(1002);
    expect(weaponType({ kind3: 16, handed: 2 })).toBe(16);
    expect(isWeaponFashion(prop(FAS_SWO))).toBe(true);
    expect(isWeaponFashion(prop(SWORD))).toBe(false);
    expect(isWeaponFashion(undefined)).toBe(false);
  });
  it('a fashion shows only over its own type', () => {
    expect(shownFashion(prop(SWORD), prop(FAS_SWO))?.id).toBe(FAS_SWO);
    expect(shownFashion(prop(TWO_SWORD), prop(FAS_SWO))).toBeUndefined();
    expect(shownFashion(undefined, prop(FAS_SWO))).toBeUndefined();
    expect(shownFashion(prop(SWORD), undefined)).toBeUndefined();
  });
  it('the glow is the fashion\'s own: an Ultimate, an element, or none', () => {
    expect(fashionGlow({ referTarget2: 100010 })).toEqual({ option: { upgrade: 10, element: 0, elementLevel: 0 }, referStat1: 2 });
    expect(fashionGlow({ referTarget2: 3106 })).toEqual({ option: { upgrade: 6, element: 1, elementLevel: 3 }, referStat1: 0 });
    for (const referTarget2 of [undefined, -1, 0]) {
      const { option, referStat1 } = fashionGlow({ ...(referTarget2 === undefined ? {} : { referTarget2 }) });
      expect(glowOf({ referStat1 }, option)).toBeNull();
    }
  });
});

describe('what is drawn', () => {
  it('a sword fashion over a sword: its model, in the hand of the sword, which stays the real item', () => {
    const { held } = look([R, SWORD], [MAIN, FAS_SWO]);
    expect(held).toEqual({ right: SWORD, left: null, rightModel: FAS_SWO });
    expect(heldModels(held, data)).toEqual([{ model: `models/fashion${FAS_SWO}.glb`, slot: 'right', hand: 'right' }]);
  });
  it('a fashion of another type is not drawn', () => {
    const { held } = look([R, AXE], [MAIN, FAS_SWO]);
    expect(held).toEqual({ right: AXE, left: null });
    expect(heldModels(held, data)).toEqual([{ model: 'models/axe.glb', slot: 'right', hand: 'right' }]);
  });
  it('a yoyo fashion is in both hands, a shield fashion on the forearm, a second sword\'s in the left hand', () => {
    expect(heldModels(look([R, YOYO], [MAIN, FAS_YOY]).held, data)).toEqual([
      { model: `models/fashion${FAS_YOY}.glb`, slot: 'right', hand: 'right' }, { model: `models/fashion${FAS_YOY}.glb`, slot: 'left', hand: null, twin: true },
    ]);
    expect(heldModels(look([R, SWORD], [SH, SHIELD], [OFF, FAS_SHI]).held, data)).toEqual([
      { model: 'models/sword.glb', slot: 'right', hand: 'right' }, { model: `models/fashion${FAS_SHI}.glb`, slot: 'shield', hand: null },
    ]);
    expect(heldModels(look([R, SWORD], [L, AXE], [OFF, FAS_AXE]).held, data)).toEqual([
      { model: 'models/sword.glb', slot: 'right', hand: 'right' }, { model: `models/fashion${FAS_AXE}.glb`, slot: 'left', hand: 'left' },
    ]);
  });
  it('the body parts are the same with fashions worn', () => {
    expect(look([R, SWORD], [MAIN, FAS_SWO], [OFF, FAS_SHI]).parts).toEqual(look([R, SWORD]).parts);
  });
  it('the sex change and the beauty shop show them with the hands, and leave them out with the hands', () => {
    const all = worn([R, SWORD], [MAIN, FAS_SWO]);
    expect(sexChangeLook(0, 0, 0, all, data).held.rightModel).toBe(FAS_SWO);
    const hair = { hairMesh: 0, hairColor: 0, headMesh: 0 };
    expect(beautyLook(0, hair, all, true, data).held.rightModel).toBe(FAS_SWO);
    expect(heldModels(beautyLook(0, hair, all, false, data).held, data)).toEqual([]);
  });
});

describe('the beauty shop\'s pictures', () => {
  it('are drawn again when only a fashion changed', () => {
    expect(lookKey(look([R, SWORD], [MAIN, FAS_SWO]))).not.toBe(lookKey(look([R, SWORD])));
    expect(lookKey(look([R, SWORD], [L, SWORD], [OFF, FAS_SWO]))).not.toBe(lookKey(look([R, SWORD], [L, SWORD])));
  });
});

describe('the own character\'s places (ownWorn)', () => {
  const partOf = (ids: number[], id: number): number | undefined => ownWorn(ids, data).find((w) => w.itemId === id)?.part;
  it('the character list: by type, the main place first, whatever the order', () => {
    expect(partOf([SWORD, FAS_SWO], FAS_SWO)).toBe(MAIN);
    expect(partOf([FAS_SWO, SWORD], FAS_SWO)).toBe(MAIN);
    expect(partOf([AXE, SWORD, FAS_AXE], FAS_AXE)).toBe(OFF);
    expect(partOf([SWORD, SHIELD, FAS_SHI], FAS_SHI)).toBe(OFF);
    expect(partOf([SWORD, SWORD, FAS_SWO], FAS_SWO)).toBe(MAIN);
    expect(ownWorn([SWORD, SWORD, FAS_SWO, FAS_SWO], data).filter((w) => w.itemId === FAS_SWO).map((w) => w.part)).toEqual([MAIN, OFF]);
  });
  it('in game the list has an entry for every place: the fashion keeps its own', () => {
    const places = new Array<number>(31).fill(0);
    places[L] = SWORD; places[R] = SWORD; places[OFF] = FAS_SWO;
    expect(partOf(places, FAS_SWO)).toBe(OFF);
  });
});

describe('the server\'s equip messages', () => {
  it('name the place the fashion goes to or leaves', () => {
    const none = (): undefined => undefined;
    expect(equipmentPart(prop(FAS_SWO), OFF, true, 7, none)).toBe(OFF);
    expect(equipmentPart(prop(FAS_SWO), MAIN, true, 7, none)).toBe(MAIN);
    expect(equipmentPart(prop(FAS_SWO), -1, false, 7, none, OFF)).toBe(OFF);
  });
});

describe('the boxes', () => {
  it('take weapon fashions alone: the gauntlet and boots boxes no more, and a shield fashion only the off one', () => {
    const skin = (part: number) => ({ part, handed: -1, kind3: IK3_WEAPON_SKIN });
    expect(fitsEquipmentSlot(skin(17), 4)).toBe(false);
    expect(fitsEquipmentSlot(skin(17), 17)).toBe(true);
    expect(fitsEquipmentSlot(skin(17), 18)).toBe(true);
    expect(fitsEquipmentSlot(skin(18), 18)).toBe(true);
    expect(fitsEquipmentSlot(skin(18), 17)).toBe(false);
    expect(fitsEquipmentSlot(skin(18), 5)).toBe(false);
    expect(fitsEquipmentSlot({ part: 4, handed: -1, kind3: 20 }, 17)).toBe(false);
  });
  it('refuse every other kind, even one whose row names these places; a skin goes nowhere else', () => {
    for (const kind3 of [-1, 2, 16, 20, 149, 151]) {
      for (const box of [17, 18]) {
        expect(fitsEquipmentSlot({ part: 17, handed: -1, kind3 }, box)).toBe(false);
        expect(fitsEquipmentSlot({ part: 18, handed: -1, kind3 }, box)).toBe(false);
      }
    }
    expect(fitsEquipmentSlot({ part: 10, handed: 1, kind3: IK3_WEAPON_SKIN }, 10)).toBe(false);
    expect(fitsEquipmentSlot(prop(SWORD), 10)).toBe(true);
    expect(fitsEquipmentSlot(prop(SWORD), 17)).toBe(false);
  });
});

describe('the glow of a hand', () => {
  const plus10 = { upgrade: 10, element: 0, elementLevel: 0 }, plain = { upgrade: 0, element: 0, elementLevel: 0 };
  const glowing = fashion(FAS_SWO, 2, MAIN, { referTarget2: 100010 });
  // owner 2026-12-26: the weapon's glow goes over to the fashion worn on it; the fashion's own glow never makes it less
  it('goes over to the fashion: a +10 sword\'s under one with none, the Ultimate +10 of one that has it over a plain sword', () => {
    expect(handGlow(prop(SWORD), plus10, prop(FAS_SWO))).toEqual(glowOf(prop(SWORD), plus10));
    expect(handGlow(prop(SWORD), plain, prop(FAS_SWO))).toBeNull();
    expect(handGlow(prop(SWORD), plain, glowing)).toEqual(glowOf({ referStat1: 2 }, plus10));
    // a +7 sword under the Ultimate +10 fashion keeps the fashion's stronger glow
    expect(handGlow(prop(SWORD), { upgrade: 7, element: 0, elementLevel: 0 }, glowing)).toEqual(glowOf({ referStat1: 2 }, plus10));
  });
  it('is not an expired fashion\'s, which is not drawn either', () => {
    const props = new Map([[FAS_SWO, glowing]]);
    expect(fashionIn({ itemId: FAS_SWO, flag: 0 }, props)).toBe(glowing);
    expect(fashionIn({ itemId: FAS_SWO }, props)).toBe(glowing);
    expect(fashionIn({ itemId: FAS_SWO, flag: 1 }, props)).toBeUndefined();
    expect(fashionIn(undefined, props)).toBeUndefined();
  });
  it('is the weapon\'s without a fashion, or under one of another type', () => {
    const own = glowOf(prop(SWORD), plus10);
    expect(own).not.toBeNull();
    expect(handGlow(prop(SWORD), plus10, undefined)).toEqual(own);
    expect(handGlow(prop(SWORD), plus10, prop(FAS_AXE))).toEqual(own);
    expect(handGlow(undefined, plus10, glowing)).toBeNull();
  });
});
