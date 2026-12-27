import { afterEach, describe, expect, it } from 'vitest';
import type { WornPart } from '@flyffweb/protocol';
import { GAME_DATA_KEYS } from '@flyffweb/formats';
import type { WebItemModel, WebItemProp, WebMover } from '@flyffweb/formats';
import { DEFAULT_MALE, partKey } from '@flyffweb/scene';
import { loadGameData } from '../src/world/gameData';
import { heldModels, isWingCape, lookOf } from '../src/world/render/looks';
import { fashionShown, setFashionShown } from '../src/world/render/fashionView';
import { catalogFiles } from './helpers/gameDataFiles';
import { MI_FEMALE, MI_MALE, addedNpc, addedPlayer, gameDataOf, moverFrom, webMoverOf } from './helpers/movers';

/** `PARTS_*` (`Resource/defineNeuz.h:24-61`). */
const PARTS = { GLOVE: 28, HEAD: 0, HAIR: 1, UPPER: 2, LOWER: 3, HAND: 4, FOOT: 5, CAP: 6, CLOAK: 8, LWEAPON: 9, RWEAPON: 10, SHIELD: 11, HAT: 26, CLOTH: 27, CLOAK2: 30 };
/** `IK3_*` (`Resource/defineItemkind.h`): a sword, a knuckle, a yoyo, a bow and a shield. */
const IK3 = { SWD: 2, KNUCKLEHAMMER: 5, YOYO: 11, BOW: 12, SHIELD: 16, CLOAK: 24 };
/** NULL_ID, `=` in propItem.txt: no `dwExclusive` or `dwBasePartsIgnore`. */
const NONE = -1;

/** An item of items.json; `hides` is what propItem.txt says in `dwExclusive` and `dwBasePartsIgnore`. */
const item = (
  id: number, part: number, male: string | null, female: string | null = male,
  hides: { exclusive?: number; baseIgnore?: number } = {},
): WebItemModel => ({
  id, part, exclusive: hides.exclusive ?? NONE, baseIgnore: hides.baseIgnore ?? NONE, male, female,
});
const worn = (part: number, itemId: number, flag = 0): WornPart => ({ part, itemId, flag });

/** A row of itemProps.json: an item held in the hand, as the Wooden Sword's but with its own kind, slot and model. */
const held = (id: number, name: string, kind3: number, part: number, model: string | null): WebItemProp => ({
  id, name, kind1: 1, kind2: 2, kind3, handed: 1, part, abilityMin: 3, abilityMax: 4, weaponType: 1,
  attackSpeed: Math.fround(0.085), attackRange: 1, destParams: [-1, -1, -1], adjParams: [-1, -1, -1], sfxHit: 20, model,
  icon: null, packMax: 1,
});

const mover = (index: number, name: string, model: string | null, skeleton: string | null, motions: Record<string, string> = {}): WebMover =>
  webMoverOf({ index, name, model, skeleton, motions });
const MALE_MOTIONS = {
  0: 'motions/mvr_male/mvr_male_genstand.glb', 3: 'motions/mvr_male/mvr_male_genwalk.glb', 5: 'motions/mvr_male/mvr_male_genrun.glb',
};
const FEMALE_MOTIONS = { 0: 'motions/mvr_female/mvr_female_genstand.glb', 5: 'motions/mvr_female/mvr_female_genrun.glb' };

const data = gameDataOf({
  movers: new Map([
    [MI_MALE, mover(MI_MALE, 'Male', null, 'skeletons/mvr_male.glb', MALE_MOTIONS)],
    [MI_FEMALE, mover(MI_FEMALE, 'Female', null, 'skeletons/mvr_female.glb', FEMALE_MOTIONS)],
    [21, mover(21, 'Aibatt', 'models/mvr_aibatt.glb', 'skeletons/mvr_aibatt.glb', {
      0: 'motions/mvr_aibatt/mvr_aibatt_stand.glb', 3: 'motions/mvr_aibatt/mvr_aibatt_walk.glb',
    })],
    [22, mover(22, 'Statue', 'models/mvr_statue.glb', null)],
    [23, mover(23, 'Lost', null, null)],
  ]),
  items: new Map([
    // the vagrant clothes a new character starts in (jobItem.inc: II_ARM_M_VAG_SUIT01, GAUNTLET01, BOOTS01); like
    // every suit of propItem.txt the upper takes the bare lower body off
    [502, item(502, PARTS.UPPER, 'models/part_mvag01upper.glb', undefined, { exclusive: PARTS.LOWER })],
    [506, item(506, PARTS.HAND, 'models/part_mvag01hand.glb')],
    [510, item(510, PARTS.FOOT, 'models/part_mvag01foot.glb')],
    [700, item(700, PARTS.UPPER, 'models/part_mmer01upper.glb', 'models/part_fmer01upper.glb', { exclusive: PARTS.LOWER })],
    [710, item(710, PARTS.CAP, 'models/part_mcap01cap.glb', undefined, { baseIgnore: PARTS.HAIR })], // a helmet
    [711, item(711, PARTS.CAP, 'models/part_mcap02cap.glb')], // a circlet: the hair shows
    [730, item(730, PARTS.HAT, 'models/part_mhat01hat.glb', undefined, { baseIgnore: PARTS.HAIR })],
    [731, item(731, PARTS.HAT, 'models/part_mhat02hat.glb')],
    [732, item(732, PARTS.HAT, 'models/part_mhat03hat.glb', undefined, { baseIgnore: PARTS.HEAD })], // covers the head too
    [720, item(720, PARTS.CLOTH, 'models/part_mfas01cloth.glb', undefined, { exclusive: PARTS.LOWER })],
    [740, item(740, PARTS.UPPER, null)], // listed, but no model for either sex
    [750, item(750, PARTS.UPPER, 'models/part_mglv01upper.glb', undefined, { exclusive: PARTS.HAND })], // a long sleeve: no bare hand
    [760, item(760, PARTS.UPPER, 'models/part_mshr01upper.glb')], // a short top: the bare lower body stays
    // made for women only: a man wears nothing of them, not even what they take off or hide
    [780, item(780, PARTS.UPPER, null, 'models/part_fsuit01upper.glb', { exclusive: PARTS.LOWER })],
    [781, item(781, PARTS.CAP, null, 'models/part_fhelm01cap.glb', { baseIgnore: PARTS.HAIR })],
    [790, item(790, -1, 'models/part_mnowhere.glb')], // an item that is worn nowhere (dwParts is NULL_ID)
    [4761, item(4761, PARTS.CLOAK, 'models/part_mcloakmonkey.glb')], // the Cloak of the Monkey: a cloth part
    [800, item(800, PARTS.CLOAK2, 'models/part_mfascloak01.glb')], // a fashion cloak over the cloak slot
  ]),
  itemProps: new Map([
    // the starter weapon (II_WEA_SWO_WOODEN) and the Long Sword, both one-handed: dwParts PARTS_RWEAPON
    [21, held(21, 'Wooden Sword', IK3.SWD, PARTS.RWEAPON, 'models/item_weaswowooden.glb')],
    [23, held(23, 'Long Sword', IK3.SWD, PARTS.RWEAPON, 'models/item_weaswonormal.glb')],
    [331, held(331, 'Overam Knuckle', IK3.KNUCKLEHAMMER, PARTS.RWEAPON, 'models/item_weaknucram.glb')],
    [381, held(381, 'Itun', IK3.YOYO, PARTS.RWEAPON, 'models/item_weayoyiron.glb')],
    [431, held(431, 'Woodness Bow', IK3.BOW, PARTS.RWEAPON, 'models/item_weabowwoode.glb')],
    [2001, held(2001, 'Green Shield', IK3.SHIELD, PARTS.SHIELD, 'models/item_armshiwooden.glb')],
    [24, held(24, 'Unseen Sword', IK3.SWD, PARTS.RWEAPON, null)], // no model was converted
    // 2026-11-17: II_ARM_S_CLO_WING_ANGEL01, a wing cape: its OT_ITEM entry is a flier's wings, so it has a model; the
    // Cloak of the Monkey's entry names a part, so it has none
    [20252, held(20252, 'Angelic Wings Cape', IK3.CLOAK, PARTS.CLOAK, 'models/item_ridridwinangel01.glb')],
    [4761, held(4761, 'Cloak of the Monkey', IK3.CLOAK, PARTS.CLOAK, null)],
  ]),
});

/** A player with these worn parts, as another client's ADD_OBJ lists them. */
const player = (parts: WornPart[], extra: Parameters<typeof addedPlayer>[1] = {}) =>
  moverFrom(addedPlayer(1, { worn: parts, ...extra }), data);

describe('lookOf: players', () => {
  it("a new male vagrant looks like the viewer's default", () => {
    const look = lookOf(player([worn(PARTS.UPPER, 502), worn(PARTS.HAND, 506), worn(PARTS.FOOT, 510)]), data);
    expect(look?.parts).toEqual([
      'models/part_malehead01.glb', 'models/part_malehair01.glb', 'models/part_mvag01upper.glb',
      'models/part_mvag01hand.glb', 'models/part_mvag01foot.glb',
    ]);
    expect(look?.parts).toEqual(Object.values(DEFAULT_MALE).map(partKey));
    expect(look?.skeleton).toBe('skeletons/mvr_male.glb');
  });

  it('a player who wears nothing shows the bare body parts', () => {
    // UpdateParts loads Part_maleUpper, Part_maleLower, Part_maleHand and Part_maleFoot for a slot without an item
    expect(lookOf(player([]), data)?.parts).toEqual([
      'models/part_malehead01.glb', 'models/part_malehair01.glb', 'models/part_maleupper.glb',
      'models/part_malelower.glb', 'models/part_malehand.glb', 'models/part_malefoot.glb',
    ]);
  });

  it('a worn upper replaces the default upper, and takes the lower body off with it', () => {
    expect(lookOf(player([worn(PARTS.UPPER, 700)]), data)?.parts).toEqual([
      'models/part_malehead01.glb', 'models/part_malehair01.glb', 'models/part_mmer01upper.glb',
      'models/part_malehand.glb', 'models/part_malefoot.glb',
    ]);
  });

  it('a female gets the female part', () => {
    const look = lookOf(moverFrom(addedPlayer(1, { sex: 1, worn: [worn(PARTS.UPPER, 700)] }, { index: MI_FEMALE }), data), data);
    expect(look?.parts).toEqual([
      'models/part_femalehead01.glb', 'models/part_femalehair01.glb', 'models/part_fmer01upper.glb',
      'models/part_femalehand.glb', 'models/part_femalefoot.glb',
    ]);
    expect(look?.skeleton).toBe('skeletons/mvr_female.glb');
  });

  it('numbers the head and hair meshes from 1', () => {
    // PARTSMESH_HAIR( nSex ) with nHairMesh + 1, and the same for the head: "%02d"
    const look = lookOf(player([], { hairMesh: 9, headMesh: 14 }), data);
    expect(look?.parts.slice(0, 2)).toEqual(['models/part_malehead15.glb', 'models/part_malehair10.glb']);
  });

  it('an expired item, an unknown item and an item without a model leave the default in place', () => {
    const bare = lookOf(player([]), data)?.parts;
    expect(lookOf(player([worn(PARTS.UPPER, 700, 0x01)]), data)?.parts).toEqual(bare); // CItemElem::expired
    expect(lookOf(player([worn(PARTS.UPPER, 9999)]), data)?.parts).toEqual(bare);
    expect(lookOf(player([worn(PARTS.UPPER, 740)]), data)?.parts).toEqual(bare);
    // the flag's other bits (binds, isusing) do not matter
    expect(lookOf(player([worn(PARTS.UPPER, 700, 0x06)]), data)?.parts).toContain('models/part_mmer01upper.glb');
  });

  it('the head and hair slots are not dressed from the worn list', () => {
    expect(lookOf(player([worn(PARTS.HEAD, 502), worn(PARTS.HAIR, 506)]), data)?.parts).toEqual(lookOf(player([]), data)?.parts);
  });

  it('an overcoat hides the armour it covers', () => {
    // OverCoatItemRenderCheck: PARTS_HAT over PARTS_CAP, PARTS_CLOTH over PARTS_UPPER_BODY
    const look = lookOf(player([worn(PARTS.UPPER, 700), worn(PARTS.CAP, 711), worn(PARTS.HAT, 731), worn(PARTS.CLOTH, 720)]), data);
    expect(look?.parts).toEqual([
      'models/part_malehead01.glb', 'models/part_malehair01.glb', 'models/part_malehand.glb', 'models/part_malefoot.glb',
      'models/part_mhat02hat.glb', 'models/part_mfas01cloth.glb',
    ]);
    // an expired overcoat is not drawn, and the armour shows again
    const expired = lookOf(player([worn(PARTS.CAP, 711), worn(PARTS.HAT, 731, 0x01)]), data);
    expect(expired?.parts).toContain('models/part_mcap02cap.glb');
    expect(expired?.parts).not.toContain('models/part_mhat02hat.glb');
  });

  describe('the parts a worn item hides', () => {
    const HAIR = 'models/part_malehair01.glb';
    const HEAD = 'models/part_malehead01.glb';
    const partsOf = (...items: WornPart[]): string[] => lookOf(player(items), data)?.parts ?? [];

    it('a helmet that hides the hair gives no hair part', () => {
      // dwBasePartsIgnore = PARTS_HAIR: MoverRender.cpp:400-406 hides the hair element
      const parts = partsOf(worn(PARTS.CAP, 710));
      expect(parts).not.toContain(HAIR);
      expect(parts).toContain(HEAD);
      expect(parts).toContain('models/part_mcap01cap.glb');
    });

    it('a cap that does not hide the hair keeps it', () => {
      expect(partsOf(worn(PARTS.CAP, 711))).toContain(HAIR);
    });

    it('a fashion hat hides the hair when its row says so, and keeps it when not', () => {
      expect(partsOf(worn(PARTS.HAT, 730))).not.toContain(HAIR);
      expect(partsOf(worn(PARTS.HAT, 731))).toContain(HAIR);
    });

    it('a hat that covers the head hides the head and the hair', () => {
      // :418-421: dwBasePartsIgnore == PARTS_HEAD hides PARTS_HAIR as well
      const parts = partsOf(worn(PARTS.HAT, 732));
      expect(parts).not.toContain(HEAD);
      expect(parts).not.toContain(HAIR);
      expect(parts).toContain('models/part_mhat03hat.glb');
    });

    it('a fashion hat decides over the cap under it: it shows the hair a helmet hid, and hides what a circlet showed', () => {
      expect(partsOf(worn(PARTS.CAP, 710), worn(PARTS.HAT, 731))).toContain(HAIR); // :423-427 un-hides it
      expect(partsOf(worn(PARTS.CAP, 710), worn(PARTS.HAT, 730))).not.toContain(HAIR);
      expect(partsOf(worn(PARTS.CAP, 711), worn(PARTS.HAT, 730))).not.toContain(HAIR);
      // an expired hat is not looked at (:413), so the cap decides
      expect(partsOf(worn(PARTS.CAP, 710), worn(PARTS.HAT, 731, 0x01))).not.toContain(HAIR);
    });

    it('an expired cap still hides the hair, as Neuz checks no flag there', () => {
      // the cap is not drawn (UpdateParts skips it), but MoverRender.cpp:403,462 hides what it ignores all the same
      const parts = partsOf(worn(PARTS.CAP, 710, 0x01));
      expect(parts).not.toContain(HAIR);
      expect(parts).not.toContain('models/part_mcap01cap.glb');
    });

    it('an exclusive item takes the bare part it names off', () => {
      // 750 names PARTS_HAND: no bare hand, but the bare lower body and foot stay (it names no PARTS_LOWER_BODY)
      expect(partsOf(worn(PARTS.UPPER, 750))).toEqual([
        HEAD, HAIR, 'models/part_mglv01upper.glb', 'models/part_malelower.glb', 'models/part_malefoot.glb',
      ]);
      // the slot it names still shows an item worn in it (UpdateParts loads the item before it asks abExclusiveParts)
      expect(partsOf(worn(PARTS.UPPER, 750), worn(PARTS.HAND, 506))).toContain('models/part_mvag01hand.glb');
    });

    it('the lower body goes only under an item whose row names it', () => {
      expect(partsOf(worn(PARTS.UPPER, 760))).toContain('models/part_malelower.glb');
      expect(partsOf(worn(PARTS.UPPER, 700))).not.toContain('models/part_malelower.glb');
      expect(partsOf(worn(PARTS.CLOTH, 720))).not.toContain('models/part_malelower.glb');
    });

    it('an expired item takes nothing off', () => {
      expect(partsOf(worn(PARTS.UPPER, 700, 0x01))).toContain('models/part_malelower.glb');
    });

    it('an item with no model for the sex is as no item, what it takes off or hides included', () => {
      const bare = partsOf();
      expect(partsOf(worn(PARTS.UPPER, 780), worn(PARTS.CAP, 781))).toEqual(bare);
      const woman = moverFrom(
        addedPlayer(1, { sex: 1, worn: [worn(PARTS.UPPER, 780), worn(PARTS.CAP, 781)] }, { index: MI_FEMALE }), data,
      );
      expect(lookOf(woman, data)?.parts).toEqual([
        'models/part_femalehead01.glb', 'models/part_fsuit01upper.glb', 'models/part_femalehand.glb',
        'models/part_femalefoot.glb', 'models/part_fhelm01cap.glb',
      ]); // no lower body under the suit, no hair under the helmet
    });

    it('hides the hair of the own character too, from the character list', () => {
      const own = moverFrom(addedPlayer(7, { self: true }), data);
      expect(lookOf(own, data, [710])?.parts).not.toContain(HAIR);
      expect(lookOf(own, data, [711])?.parts).toContain(HAIR);
    });
  });

  it("the player's own character is dressed from the character list's item ids, each in the slot its item says", () => {
    const own = moverFrom(addedPlayer(7, { self: true }), data);
    // the foot first, an id the converter has no model for (a weapon), then the upper: the parts come out in slot order
    expect(lookOf(own, data, [510, 12345, 502])?.parts).toEqual([
      'models/part_malehead01.glb', 'models/part_malehair01.glb', 'models/part_mvag01upper.glb',
      'models/part_malehand.glb', 'models/part_mvag01foot.glb',
    ]);
    // without the list it shows the bare body
    expect(lookOf(own, data)?.parts).toEqual(lookOf(player([]), data)?.parts);
    // an item worn nowhere has no slot to show in
    expect(lookOf(own, data, [790])?.parts).toEqual(lookOf(player([]), data)?.parts);
    // another player is dressed from what its ADD_OBJ lists, not from the own character's list
    expect(lookOf(player([worn(PARTS.UPPER, 700)]), data, [502])?.parts).toContain('models/part_mmer01upper.glb');
  });

});

describe('lookOf: what the hands hold', () => {
  const own = moverFrom(addedPlayer(7, { self: true }), data);
  const NOTHING = { right: null, left: null };

  it('the own look takes item 21 into held.right', () => {
    // the character list of a new vagrant: the clothes and the Wooden Sword, which takes PARTS_RWEAPON (dwParts)
    const look = lookOf(own, data, [502, 506, 510, 21]);
    expect(look?.held).toEqual({ right: 21, left: null });
    // held, not worn: the parts are the clothes' alone
    expect(look?.parts).toEqual(lookOf(own, data, [502, 506, 510])?.parts);
  });

  it("the own look puts a second right-hand weapon of the list in the right hand and the first in the left, and a shield on the left", () => {
    // CDPLoginClient::OnPlayerList (DPLoginClient.cpp:485-493): the list has the hands the other way round
    expect(lookOf(own, data, [21, 23])?.held).toEqual({ right: 23, left: 21 });
    expect(lookOf(own, data, [2001, 21])?.held).toEqual({ right: 21, left: 2001 });
    expect(lookOf(own, data, [12345])?.held).toEqual(NOTHING); // an id the catalogs lack has no slot
    expect(lookOf(own, data)?.held).toEqual(NOTHING);
  });

  it('another player holds what its ADD_OBJ lists in the hand slots, and an expired item is none', () => {
    expect(lookOf(player([worn(PARTS.RWEAPON, 23), worn(PARTS.SHIELD, 2001)]), data)?.held).toEqual({ right: 23, left: 2001 });
    expect(lookOf(player([worn(PARTS.RWEAPON, 23), worn(PARTS.LWEAPON, 21)]), data)?.held).toEqual({ right: 23, left: 21 });
    // CItemElem::expired: UpdateParts takes the part off (MoverEquip.cpp:346-347, 407-408, 423-424)
    expect(lookOf(player([worn(PARTS.RWEAPON, 23, 0x01), worn(PARTS.SHIELD, 2001, 0x01)]), data)?.held).toEqual(NOTHING);
    // the id is what the server says is held, whether the catalog knows it or not
    expect(lookOf(player([worn(PARTS.RWEAPON, 9999)]), data)?.held).toEqual({ right: 9999, left: null });
    expect(lookOf(player([worn(PARTS.UPPER, 700)]), data)?.held).toEqual(NOTHING);
  });

  it('a human NPC holds what its ADD_OBJ lists, and a monster or a disguised player holds nothing', () => {
    const npc = moverFrom(addedNpc(5, MI_MALE, { characterKey: 'MaFl_Guard', worn: [worn(PARTS.RWEAPON, 23)] }), data);
    expect(lookOf(npc, data)?.held).toEqual({ right: 23, left: null });
    expect(lookOf(moverFrom(addedNpc(9, 21), data), data)?.held).toEqual(NOTHING);
    const disguised = moverFrom(addedPlayer(1, { worn: [worn(PARTS.RWEAPON, 23)] }, { index: 21 }), data);
    expect(lookOf(disguised, data)?.held).toEqual(NOTHING);
  });
});

describe('heldModels', () => {
  // CMover::UpdateParts (MoverEquip.cpp:378-425): the bone each held part hangs from; `hand` the weapon part it is, for
  // its glow (2026-11-09), null for a shield and a yoyo's copy
  it('a weapon goes to the right hand, and in the left hand to the left one', () => {
    expect(heldModels({ right: 21, left: null }, data)).toEqual([{ model: 'models/item_weaswowooden.glb', slot: 'right', hand: 'right' }]);
    expect(heldModels({ right: 23, left: 21 }, data)).toEqual([
      { model: 'models/item_weaswonormal.glb', slot: 'right', hand: 'right' },
      { model: 'models/item_weaswowooden.glb', slot: 'left', hand: 'left' },
    ]);
  });

  it('a shield goes to the shield grip', () => {
    expect(heldModels({ right: 21, left: 2001 }, data)).toEqual([
      { model: 'models/item_weaswowooden.glb', slot: 'right', hand: 'right' },
      { model: 'models/item_armshiwooden.glb', slot: 'shield', hand: null },
    ]);
  });

  it('a knuckle goes to the right forearm, a bow to the left hand, and a yoyo to both hands', () => {
    expect(heldModels({ right: 331, left: null }, data)).toEqual([{ model: 'models/item_weaknucram.glb', slot: 'knuckle', hand: 'right' }]);
    expect(heldModels({ right: 431, left: null }, data)).toEqual([{ model: 'models/item_weabowwoode.glb', slot: 'left', hand: 'right' }]);
    expect(heldModels({ right: 381, left: null }, data)).toEqual([
      { model: 'models/item_weayoyiron.glb', slot: 'right', hand: 'right' },
      { model: 'models/item_weayoyiron.glb', slot: 'left', hand: null, twin: true },
    ]);
  });

  it('an item with no model, or one the catalog lacks, shows nothing in the hand', () => {
    expect(heldModels({ right: 24, left: 9999 }, data)).toEqual([]);
    expect(heldModels({ right: null, left: null }, data)).toEqual([]);
  });
});

describe('lookOf: hair colour', () => {
  // CMover::SetHairColor (MoverEquip.cpp:193-221), called for both ADD_OBJ branches (ObjSerializeOpt.cpp:432,:694)
  const hairOf = (hairColor: number, hairMesh = 0): number | null | undefined =>
    lookOf(player([], { hairColor, hairMesh }), data)?.hairColor;

  it('keeps the colour ADD_OBJ sent', () => {
    expect(hairOf(0xff8a5a3c)).toBe(0xff8a5a3c);
  });

  it('comes out with alpha 0xff, as D3DCOLOR_COLORVALUE( r, g, b, 1.0f ) makes it', () => {
    expect(hairOf(0x008a5a3c)).toBe(0xff8a5a3c);
    expect(hairOf(0x808a5a3c)).toBe(0xff8a5a3c);
    expect(hairOf(0x00000000)).toBe(0xff000000);
  });

  it('turns white into the default colour of the hair mesh, by sex', () => {
    // nMaleHairColor[3] = { 199, 156, 100 }, nFeMaleHairColor[2] = { 147, 118, 103 }, the later rows { 100, 100, 100 }
    expect(hairOf(0xffffffff, 3)).toBe(0xffc79c64);
    expect(hairOf(0xffffffff, 7)).toBe(0xff646464);
    const woman = lookOf(moverFrom(addedPlayer(2, { sex: 1, hairMesh: 2, hairColor: 0xffffffff }, { index: MI_FEMALE }), data), data);
    expect(woman?.hairColor).toBe(0xff937667);
  });

  it('counts white by its colour channels, whatever the alpha', () => {
    expect(hairOf(0x00ffffff, 3)).toBe(0xffc79c64);
    expect(hairOf(0xfffefefe, 3)).toBe(0xfffefefe); // a hair short of white stays
  });

  it('keeps white for a hair mesh past the table, where the C++ would read beyond it', () => {
    expect(hairOf(0xffffffff, 10)).toBe(0xffffffff);
  });

  it('treats a human NPC the same way, by its body', () => {
    const hairOfNpc = (index: number, hairMesh: number, hairColor: number): number | null | undefined =>
      lookOf(moverFrom(addedNpc(5, index, { characterKey: 'MaFl_Npc', hairMesh, hairColor }), data), data)?.hairColor;
    expect(hairOfNpc(MI_FEMALE, 2, 0xffffffff)).toBe(0xff937667);
    expect(hairOfNpc(MI_MALE, 3, 0xffffffff)).toBe(0xffc79c64);
    expect(hairOfNpc(MI_FEMALE, 2, 0x00112233)).toBe(0xff112233);
  });
});

describe('lookOf: the stored item catalog', () => {
  it('an items.json from before exclusive and baseIgnore loads as hiding nothing, as an "=" cell does', async () => {
    const files = catalogFiles({
      [GAME_DATA_KEYS.items]: [
        { id: 770, part: PARTS.UPPER, male: 'models/part_mold01upper.glb', female: null },
        { id: 771, part: PARTS.CAP, male: 'models/part_mold02cap.glb', female: null },
      ],
    });
    const old = await loadGameData({
      url: (key) => (key in files ? key : null),
      json: async <T>(key: string): Promise<T> => files[key] as T,
    });
    expect(old.items.get(770)).toMatchObject({ exclusive: -1, baseIgnore: -1 });
    const parts = lookOf(moverFrom(addedPlayer(1, { worn: [worn(PARTS.UPPER, 770), worn(PARTS.CAP, 771)] }), old), old)?.parts;
    expect(parts).toContain('models/part_malelower.glb'); // nothing takes it off
    expect(parts).toContain('models/part_malehair01.glb'); // nothing hides it
    expect(parts).toContain('models/part_mold01upper.glb');
  });
});

describe('lookOf: human NPCs', () => {
  it('is dressed like a player from the NPC part of its ADD_OBJ', () => {
    const npc = moverFrom(addedNpc(5, MI_FEMALE, {
      characterKey: 'MaFl_Female', hairMesh: 2, headMesh: 1, hairColor: 0xff112233, worn: [worn(PARTS.UPPER, 700)],
    }), data);
    expect(npc.kind).toBe('npc');
    const look = lookOf(npc, data);
    expect(look?.parts).toEqual([
      'models/part_femalehead02.glb', 'models/part_femalehair03.glb', 'models/part_fmer01upper.glb',
      'models/part_femalehand.glb', 'models/part_femalefoot.glb',
    ]);
    expect(look?.skeleton).toBe('skeletons/mvr_female.glb');
    expect(look?.hairColor).toBe(0xff112233);
  });

  it('takes its sex from the body index', () => {
    const look = lookOf(moverFrom(addedNpc(5, MI_MALE, { characterKey: 'MaFl_Male' }), data), data);
    expect(look?.parts[0]).toBe('models/part_malehead01.glb');
    expect(look?.skeleton).toBe('skeletons/mvr_male.glb');
  });
});

describe('lookOf: disguised players', () => {
  // CMover::IsDisguise (Mover.cpp:8932): a player whose index is not MI_MALE or MI_FEMALE; it is the mover it was turned into
  it('is drawn from the model of the mover it was turned into, not dressed', () => {
    const disguised = moverFrom(addedPlayer(1, { worn: [worn(PARTS.UPPER, 502)], hairColor: 0xffffffff }, { index: 21 }), data);
    expect(disguised.kind).toBe('player');
    const look = lookOf(disguised, data);
    expect(look?.parts).toEqual(['models/mvr_aibatt.glb']);
    expect(look?.skeleton).toBe('skeletons/mvr_aibatt.glb');
    expect(look?.hairColor).toBeNull();
    expect(look?.motion(3)).toBe('motions/mvr_aibatt/mvr_aibatt_walk.glb');
  });

  it('gives null when the model it was turned into was not converted', () => {
    expect(lookOf(moverFrom(addedPlayer(1, {}, { index: 23 }), data), data)).toBeNull();
  });
});

describe('lookOf: monsters and other NPCs', () => {
  it('a monster uses its model and skeleton', () => {
    const look = lookOf(moverFrom(addedNpc(9, 21), data), data);
    expect(look?.skeleton).toBe('skeletons/mvr_aibatt.glb');
    expect(look?.parts).toEqual(['models/mvr_aibatt.glb']);
    expect(look?.hairColor).toBeNull();
  });

  it('an NPC with a model of its own is drawn from it, not dressed', () => {
    const npc = moverFrom(addedNpc(9, 21, { characterKey: 'MaFl_Aibatt', hairColor: 0xff112233 }), data);
    expect(npc.kind).toBe('npc');
    const look = lookOf(npc, data);
    expect(look?.parts).toEqual(['models/mvr_aibatt.glb']);
    expect(look?.hairColor).toBeNull();
  });

  it('a model that is not animated has no skeleton', () => {
    const look = lookOf(moverFrom(addedNpc(9, 22), data), data);
    expect(look?.skeleton).toBeNull();
    expect(look?.parts).toEqual(['models/mvr_statue.glb']);
  });

  it('an unconverted model gives null', () => {
    expect(lookOf(moverFrom(addedNpc(9, 23), data), data)).toBeNull();
    expect(lookOf(moverFrom(addedNpc(9, 4242), data), data)).toBeNull(); // an index the table does not have
  });
});

describe('lookOf: motions', () => {
  it('names the motion file of the mover, and plays the standing one for a motion it lacks', () => {
    const look = lookOf(moverFrom(addedNpc(9, 21), data), data);
    expect(look?.motion(3)).toBe('motions/mvr_aibatt/mvr_aibatt_walk.glb');
    expect(look?.motion(9)).toBe('motions/mvr_aibatt/mvr_aibatt_stand.glb'); // CModelMng::MakeMotionName: MTI_STAND
  });

  it('gives null when even the standing motion is missing', () => {
    expect(lookOf(moverFrom(addedNpc(9, 22), data), data)?.motion(0)).toBeNull();
    expect(lookOf(moverFrom(addedNpc(9, 22), data), data)?.motion(3)).toBeNull();
  });

  it("uses the gender's motion files for a player", () => {
    const man = lookOf(player([]), data);
    expect(man?.motion(5)).toBe('motions/mvr_male/mvr_male_genrun.glb');
    expect(man?.motion(99)).toBe('motions/mvr_male/mvr_male_genstand.glb');
    const woman = lookOf(moverFrom(addedPlayer(2, { sex: 1 }, { index: MI_FEMALE }), data), data);
    expect(woman?.motion(5)).toBe('motions/mvr_female/mvr_female_genrun.glb');
  });

  it("falls back to the viewer's standing motion when the game data does not list the body", () => {
    const bare = gameDataOf();
    const man = lookOf(moverFrom(addedPlayer(1), bare), bare);
    expect(man?.motion(5)).toBe('motions/mvr_male/mvr_male_genstand.glb');
    const woman = lookOf(moverFrom(addedPlayer(2, { sex: 1 }, { index: MI_FEMALE }), bare), bare);
    expect(woman?.motion(0)).toBe('motions/mvr_female/mvr_female_genstand.glb');
  });
});

describe('wing capes (2026-11-17)', () => {
  const vagrant = [worn(PARTS.UPPER, 502), worn(PARTS.HAND, 506), worn(PARTS.FOOT, 510)];

  it('a cloak with a model of its own is a wing cape; a cloth cloak and a weapon are not', () => {
    expect(isWingCape(data.itemProps.get(20252))).toBe(true);
    expect(isWingCape(data.itemProps.get(4761))).toBe(false);
    expect(isWingCape(data.itemProps.get(21))).toBe(false);
    expect(isWingCape(undefined)).toBe(false);
  });

  it('another player in a wing cape has it on the back and no cloth in the cloak slot', () => {
    const look = lookOf(player([...vagrant, worn(PARTS.CLOAK, 20252)]), data);
    expect(look?.held).toEqual({ right: null, left: null, back: 20252 });
    expect(look?.parts).toEqual(lookOf(player(vagrant), data)?.parts);
    expect(heldModels(look!.held, data)).toEqual([{ model: 'models/item_ridridwinangel01.glb', slot: 'back', hand: null }]);
  });

  it('the own look takes the wing cape from the character list, a woman too', () => {
    const own = moverFrom(addedPlayer(7, { self: true }), data);
    expect(lookOf(own, data, [502, 506, 510, 20252])?.held.back).toBe(20252);
    const woman = moverFrom(addedPlayer(8, { sex: 1, worn: [worn(PARTS.CLOAK, 20252)] }, { index: MI_FEMALE }), data);
    expect(lookOf(woman, data)?.held.back).toBe(20252);
  });

  it('an expired wing cape, one under a fashion cloak, and a cloth cloak put nothing on the back', () => {
    expect(lookOf(player([worn(PARTS.CLOAK, 20252, 0x01)]), data)?.held.back).toBeUndefined();
    expect(lookOf(player([worn(PARTS.CLOAK, 20252), worn(PARTS.CLOAK2, 800)]), data)?.held.back).toBeUndefined();
    const cloth = lookOf(player([worn(PARTS.CLOAK, 4761)]), data);
    expect(cloth?.held.back).toBeUndefined();
    expect(cloth?.parts).toContain('models/part_mcloakmonkey.glb');
  });
});

describe('custom (owner 2026-12-17): a fashion part\'s check off', () => {
  afterEach(() => { for (const part of [26, 27, 28, 29]) setFashionShown(part, true); });
  const dressed = [worn(PARTS.UPPER, 700), worn(PARTS.CAP, 711), worn(PARTS.HAT, 731), worn(PARTS.CLOTH, 720), worn(PARTS.CLOAK2, 800)];

  it('only that part is as empty: the armour under it shows, the other fashion stays', () => {
    setFashionShown(PARTS.HAT, false);
    const parts = lookOf(player(dressed), data)?.parts ?? [];
    expect(parts).toContain('models/part_mcap02cap.glb');
    expect(parts).not.toContain('models/part_mhat02hat.glb');
    expect(parts).toContain('models/part_mfas01cloth.glb');
    expect(parts).toEqual(lookOf(player(dressed.filter((w) => w.part !== PARTS.HAT)), data)?.parts);
  });

  it('every part off is the armour alone; the choice is kept, and on again the fashion shows as before', () => {
    setFashionShown(PARTS.HAT, false); setFashionShown(PARTS.CLOTH, false);
    expect(fashionShown(PARTS.HAT)).toBe(false);
    expect(fashionShown(PARTS.GLOVE)).toBe(true);
    const parts = lookOf(player(dressed), data)?.parts ?? [];
    expect(parts).toContain('models/part_mmer01upper.glb');
    setFashionShown(PARTS.HAT, true); setFashionShown(PARTS.CLOTH, true);
    expect(lookOf(player(dressed), data)?.parts).toContain('models/part_mhat02hat.glb');
  });

  it('an NPC is not touched', () => {
    setFashionShown(PARTS.HAT, false);
    const npc = moverFrom(addedNpc(2, MI_MALE, { worn: [worn(PARTS.HAT, 731)] }), data);
    expect(lookOf(npc, data)?.parts).toContain('models/part_mhat02hat.glb');
  });
});
