import type { WebItemProp } from '@flyffweb/formats';
import type { CharacterSummary, WornPart } from '@flyffweb/protocol';
import { DEFAULT_MOTION, motionKey, partKey, skeletonKey } from '@flyffweb/scene';
import type { Gender, HeldSlot } from '@flyffweb/scene';
import { Sex, defaultHairRgb } from '../../lobby/appearance';
import { Mti } from '../sim/constants';
import { NO_PART } from '../gameData';
import type { GameData } from '../gameData';
import { FASHION_MAIN, FASHION_OFF, isSmokeSkin, isWeaponFashion, shownFashion, weaponType } from '../items/weaponFashion';
import type { Mover } from '../WorldState';
import { fashionShown } from './fashionView';

/**
 * Which converted files make up a mover, as logical keys of the asset index, and how Neuz builds them. A player (and
 * a human NPC) is the skeleton of its sex with the parts `CMover::UpdateParts` loads onto it
 * (`Source/_Common/MoverEquip.cpp:279`); any other mover is the one model of its `propMover.txt` entry.
 */
export interface MoverLook {
  /** Skeleton of the mover; null for a model that is not animated. */
  skeleton: string | null;
  /** The models to draw, in slot order for a player. */
  parts: string[];
  /** The motion file the mover plays for an `MTI_*` motion: its standing motion for one it lacks, null if it has none. */
  motion: (motionId: number) => string | null;
  /**
   * `m_dwHairColor` as `CMover::SetHairColor` leaves it (0xAARRGGBB, always opaque; see `drawnHairColor`), for the scene
   * to tint the hair part with. Null if the mover has no hair part.
   */
  hairColor: number | null;
  /**
   * The item ids (`II_*`) in the hands, as `m_aEquipInfo` has them: `right` the PARTS_RWEAPON slot's, `left` the
   * PARTS_LWEAPON or the PARTS_SHIELD slot's (CMover::DoEquip never fills both: a left-hand weapon goes there only
   * without a shield, and a shield takes it off, `MoverEquip.cpp:505-506`, `:573-600`). Null for an empty hand, and for
   * every hand of a mover that is not dressed. `heldModels` says what is drawn there.
   *
   * 2026-11-17 (wing capes): `back` is the wing cape drawn on the back (`wingCapeShown`); absent or null for none.
   *
   * 2026-12-16 (weapon fashion, custom): `rightModel` and `leftModel` are the fashion items drawn over them
   * (`shownFashion`), absent or null for none. `right` and `left` stay the real items: the motions go by them.
   */
  held: {
    right: number | null; left: number | null; back?: number | null; rightModel?: number | null; leftModel?: number | null;
  };
  /**
   * 2026-11-09 (pets R1): the model's extra texture set (`WebMover.textureEx`, `m_nTextureEx`, 1 to 7), which every
   * material draws with in place of its own texture (`CMover::Render`, `MoverRender.cpp:388-391`); absent for none. A
   * raised pet's three stages are one mesh and differ only by this.
   */
  textureEx?: number;
}

/** `MI_MALE` and `MI_FEMALE` (`Resource/defineObj.h:954-955`): the bodies of players and human NPCs, with no model of their own. */
export const MI_MALE = 11;
export const MI_FEMALE = 12;
/** `CItemElem::expired` (`_Common/Item.h:119`), a bit of a worn part's flag: the item shows nothing (`MoverEquip.cpp:322,346`). */
const ITEM_EXPIRED = 0x01;

/** `PARTS_*` (`Resource/defineNeuz.h:24-61`): the slots of a body that the rules below (and the weapon sets) use. */
export const Parts = {
  HEAD: 0, HAIR: 1, UPPER_BODY: 2, LOWER_BODY: 3, HAND: 4, FOOT: 5, CAP: 6, CLOAK: 8, LWEAPON: 9, RWEAPON: 10, SHIELD: 11,
  BULLET: 25, HAT: 26, CLOTH: 27, GLOVE: 28, BOOTS: 29, CLOAK2: 30,
} as const;
/** `IK3_KNUCKLEHAMMER`, `IK3_YOYO` and `IK3_BOW` (`Resource/defineItemkind.h:71,77,78`): the weapons held elsewhere. */
const Ik3 = { KNUCKLEHAMMER: 5, YOYO: 11, BOW: 12 } as const;
/** `IK3_CLOAK` (`Resource/defineItemkind.h:92`). */
const IK3_CLOAK = 24;

/**
 * 2026-11-17 (wing capes, a custom item of this server): a cloak drawn as wings on the back. Every other cloak's OT_ITEM
 * entry names a worn part, so it has no `model` of its own; a wing cape's entry is a flier's wings
 * (`"RidRidWinAngel01" II_ARM_S_CLO_WING_ANGEL01 MODELTYPE_ANIMATED_MESH ""`, Resource/mdlDyna.inc), so it has.
 */
export function isWingCape(prop: Pick<WebItemProp, 'kind3' | 'model'> | undefined): boolean {
  return prop !== undefined && prop.kind3 === IK3_CLOAK && !!prop.model;
}

/** `MAX_HUMAN_PARTS` (`Resource/defineNeuz.h`). */
const MAX_HUMAN_PARTS = 31;

/** What a slot shows with no item: `PARTSMESH_UPPER`, `_LOWER`, `_HAND` and `_FOOT` (`MoverEquip.cpp:75-78`, used at :426-445). */
const BARE_BODY = [
  [Parts.UPPER_BODY, 'upper'], [Parts.LOWER_BODY, 'lower'], [Parts.HAND, 'hand'], [Parts.FOOT, 'foot'],
] as const;

/**
 * The fashion slot that covers an armour slot (`nArryEquip2` over `nArryEquip1`, `CMover::OverCoatItemRenderCheck`,
 * `Mover.cpp:9122-9123`): the covered part is hidden while the covering one is there.
 */
const OVERCOATS = [
  [Parts.CAP, Parts.HAT], [Parts.UPPER_BODY, Parts.CLOTH], [Parts.HAND, Parts.GLOVE], [Parts.FOOT, Parts.BOOTS],
  [Parts.CLOAK, Parts.CLOAK2],
] as const;

/**
 * custom (owner 2026-12-17): a player's worn list as this client draws it: a fashion slot whose check is off
 * (`fashionView.ts`) is as empty, so the armour under it shows. Others than players (NPCs) are not touched.
 */
function drawnWorn(worn: readonly WornPart[]): readonly WornPart[] {
  return worn.filter((w) => fashionShown(w.part));
}

type MotionTable = Readonly<Record<string, string | undefined>>;

/** `CModelMng::MakeMotionName` (`ModelMng.cpp:124-133`) plays MTI_STAND for a motion the mover does not list. */
function motionOf(table: MotionTable, stand: string | null): (motionId: number) => string | null {
  return (motionId) => table[motionId] ?? table[Mti.STAND] ?? stand;
}

/** `"%02d"`. */
const twoDigits = (n: number): string => String(n).padStart(2, '0');

/**
 * The hair colour as `CMover::SetHairColor( m_dwHairColor )` leaves it, which both ADD_OBJ branches call
 * (`ObjSerializeOpt.cpp:432,:694`): `MoverEquip.cpp:193-221`. A hair colour of white (every channel 1.0f) is replaced by
 * the default of the hair mesh from the table of the sex, `nMaleHairColor` or `nFeMaleHairColor` (`:200-218`, `Sex.MALE`
 * picks the men's); the colour is then packed opaque (`D3DCOLOR_COLORVALUE( r, g, b, 1.0f )`, `:220`), so the alpha
 * ADD_OBJ sent does not matter. The replacement is compiled in because `__Y_HAIR_BUG_FIX` is off for `__MAINSERVER`: it
 * is defined at `Neuz/VersionCommon.h:312`, inside the `__INTERNALSERVER` block (:261-406). A channel survives the C++'s
 * `byte / 255.f * 255.f` unchanged (true for every byte), so the bytes are used as they are. A hair mesh past the
 * table's 10 rows is read beyond the table by the C++; here white stays white.
 */
function drawnHairColor(gender: Gender, hairMesh: number, sent: number): number {
  let rgb = sent & 0xffffff;
  if (rgb === 0xffffff) {
    const row = defaultHairRgb(gender === 'male' ? Sex.MALE : Sex.FEMALE, hairMesh);
    if (row !== undefined) rgb = (row[0] << 16) | (row[1] << 8) | row[2];
  }
  return (0xff000000 | rgb) >>> 0;
}

interface Dressing {
  gender: Gender;
  hairMesh: number;
  headMesh: number;
  hairColor: number;
  worn: readonly WornPart[];
}

/** An item worn in a slot, with the columns of its row that `UpdateParts` and `CMover::Render` read. */
interface Equipped {
  /** The part model for the wearer's sex. */
  model: string;
  /** `dwExclusive` (`!= NULL_ID`, `MoverEquip.cpp:328`) and `dwBasePartsIgnore` (`!= -1`, `MoverRender.cpp:403`); `NO_PART` for none. */
  exclusive: number;
  baseIgnore: number;
  expired: boolean;
}

/**
 * What is worn, by slot (`m_aEquipInfo[i]`): the entries of `worn` whose item the catalog knows and has a model of for
 * the sex (any other is as no item, what it takes off or hides included), but not the head and hair slots
 * (`UpdateParts` skips them, `MoverEquip.cpp:306,338`).
 */
function equippedBy(worn: readonly WornPart[], gender: Gender, data: GameData): Map<number, Equipped> {
  const equipped = new Map<number, Equipped>();
  for (const w of worn) {
    const item = data.items.get(w.itemId);
    const model = item?.[gender];
    if (item === undefined || !model || w.part === Parts.HEAD || w.part === Parts.HAIR
      || w.part === FASHION_MAIN || w.part === FASHION_OFF) continue; // 2026-12-16: a weapon fashion is no body part
    equipped.set(w.part, { model, exclusive: item.exclusive, baseIgnore: item.baseIgnore, expired: (w.flag & ITEM_EXPIRED) !== 0 });
  }
  return equipped;
}

/**
 * The slots `CMover::Render` hides for the worn cap and fashion hat (`MoverRender.cpp:394-511`, the same for the own
 * character from the inventory and for others from `m_aEquipInfo`). The cap hides the slot its `dwBasePartsIgnore` names,
 * expired or not (no flag is tested for it, `:403,:462`). A fashion hat that is not expired (`:413,:471`) decides next:
 * with a `dwBasePartsIgnore` of its own it hides that slot as well, and PARTS_HEAD the hair too (`:416-421`); with none,
 * what the cap hid shows again (`:423-427`).
 */
function hiddenSlots(equipped: ReadonlyMap<number, Equipped>): Set<number> {
  const hidden = new Set<number>();
  const cap = equipped.get(Parts.CAP);
  if (cap !== undefined && cap.baseIgnore !== NO_PART) hidden.add(cap.baseIgnore);
  const hat = equipped.get(Parts.HAT);
  if (hat !== undefined && !hat.expired) {
    if (hat.baseIgnore !== NO_PART) {
      if (hat.baseIgnore === Parts.HEAD) hidden.add(Parts.HAIR);
      hidden.add(hat.baseIgnore);
    } else if (cap !== undefined) {
      hidden.delete(cap.baseIgnore);
    }
  }
  return hidden;
}

/**
 * `UpdateParts` with `bIfParts` on (a player's `MoverProp` has it) and `OverCoatItemRenderCheck`, then the parts hidden at
 * render time:
 * - the hair and head meshes, numbered from 1 (`MoverEquip.cpp:293-298`);
 * - the model of each worn item that is not expired, in its slot (`:334-366`);
 * - in an empty upper body, lower body, hand or foot slot the bare body part (`:426-445`), unless a worn item names the
 *   slot in `dwExclusive` (`:300-333`): its bare part is not loaded. An item worn in that slot still shows;
 * - a worn fashion slot (hat, cloth, glove, boots, second cloak) takes the part of the armour slot it covers away
 *   (`Mover.cpp:9122-9150`);
 * - the slots `hiddenSlots` names are dropped.
 * An item the catalog lacks, or has no model for the sex, is as no item: the bare part shows. The hands hold the items
 * of their slots (`heldBy`), which are no parts: they hang from the skeleton (`heldModels`).
 */
function humanLook({ gender, hairMesh, headMesh, hairColor, worn }: Dressing, data: GameData): MoverLook {
  const equipped = equippedBy(worn, gender, data);
  const taken = new Set<number>(); // abExclusiveParts
  const slots = new Map<number, string>();
  slots.set(Parts.HEAD, partKey(`part_${gender}head${twoDigits(headMesh + 1)}`));
  slots.set(Parts.HAIR, partKey(`part_${gender}hair${twoDigits(hairMesh + 1)}`));
  for (const [slot, item] of equipped) {
    if (item.expired) continue; // :322,:346: an expired item is none
    if (item.exclusive !== NO_PART) taken.add(item.exclusive);
    slots.set(slot, item.model);
  }
  for (const [slot, name] of BARE_BODY) {
    if (!taken.has(slot) && !slots.has(slot)) slots.set(slot, partKey(`part_${gender}${name}`));
  }
  for (const [armour, overcoat] of OVERCOATS) if (slots.has(overcoat)) slots.delete(armour);
  const hidden = hiddenSlots(equipped);
  for (const slot of hidden) slots.delete(slot);
  const back = slots.has(Parts.CLOAK2) || hidden.has(Parts.CLOAK) ? null : wingCapeShown(worn, data);

  const parts = [...slots].sort(([a], [b]) => a - b).map(([, key]) => key);
  // the body mover's motions are the gender's; the viewer's standing motion stands in where the game data lacks them
  const body = data.movers.get(gender === 'male' ? MI_MALE : MI_FEMALE);
  return {
    skeleton: skeletonKey(gender),
    parts,
    motion: motionOf(body?.motions ?? {}, motionKey(gender, DEFAULT_MOTION[gender])),
    hairColor: drawnHairColor(gender, hairMesh, hairColor),
    held: back === null ? heldBy(worn, data) : { ...heldBy(worn, data), back },
  };
}

/**
 * 2026-11-17 (wing capes): the wing cape worn in PARTS_CLOAK (`isWingCape`), unless it is expired; null for none. It has
 * no part model (`data.items`), so the slot shows no cloth; the caller drops it where a fashion cloak covers the slot
 * or a hat hides it, as for any cloak.
 */
function wingCapeShown(worn: readonly WornPart[], data: GameData): number | null {
  const cloak = worn.find((w) => w.part === Parts.CLOAK);
  if (cloak === undefined || (cloak.flag & ITEM_EXPIRED) !== 0) return null;
  return isWingCape(data.itemProps.get(cloak.itemId)) ? cloak.itemId : null;
}

/**
 * The items of the hand slots of `worn` (`MoverLook.held`). An expired one is none: `UpdateParts` takes its part off
 * (`MoverEquip.cpp:346-347`, `:407-408`, `:416-417`, `:423-424`). The id is kept whether the catalog knows it or not.
 */
function heldBy(worn: readonly WornPart[], data: GameData): MoverLook['held'] {
  const bySlot = new Map(worn.map((w) => [w.part, w]));
  const inSlot = (slot: number): number | null => {
    const w = bySlot.get(slot);
    return w === undefined || (w.flag & ITEM_EXPIRED) !== 0 ? null : w.itemId;
  };
  const right = inSlot(Parts.RWEAPON), left = inSlot(Parts.LWEAPON) ?? inSlot(Parts.SHIELD);
  const over = (real: number | null, place: number): number | null => {
    const fashion = inSlot(place);
    if (real === null || fashion === null) return null;
    return shownFashion(data.itemProps.get(real), data.itemProps.get(fashion))?.id ?? null;
  };
  const rightModel = over(right, FASHION_MAIN), leftModel = over(left, FASHION_OFF);
  return { right, left, ...(rightModel === null ? {} : { rightModel }), ...(leftModel === null ? {} : { leftModel }) };
}

/** A held item to draw: its model and where it hangs (`attachHeld`). */
export interface HeldModel {
  model: string;
  slot: HeldSlot;
  /** 2026-11-09: the weapon part it is (PARTS_RWEAPON or _LWEAPON, for its glow); null for a shield or a yoyo's copy. */
  hand?: 'right' | 'left' | null;
  /** custom (owner 2026-12-26, element glow revamp): a yoyo's copy in the left hand: it shows the right-hand item's element glow. */
  twin?: true;
  /** 2026-12-18 (weapon fashion, custom): a black skin shown, which gives off smoke strands (`isSmokeSkin`). */
  smoke?: true;
}

/**
 * What the hands of `held` show, as `UpdateParts` hangs the items (`MoverEquip.cpp:378-425`), each the model of its
 * OT_ITEM entry (`WebItemProp.model`, `MakeModelName`, :367):
 * - the right-hand item in the right hand; a knuckle on the right forearm (`IK3_KNUCKLEHAMMER`, :386-387), a bow in the
 *   left hand (:390-391), and a yoyo in both hands, its model loaded a second time for the left (:393-396);
 * - the left-hand item in the left hand (PARTS_LWEAPON, :410-414), or on the left forearm for a shield (PARTS_SHIELD,
 *   :419-422). Which of the two slots it is in, its row says: a shield's `dwParts` is PARTS_SHIELD, and a left-hand
 *   weapon's is PARTS_RWEAPON, a one-handed weapon `DoEquip` put in the left hand (:488-506, and the note at :573).
 * An item with no model, or one the catalog lacks, shows nothing in its hand.
 * 2026-12-16 (weapon fashion): a fashion over the item gives only the model; the hand and grip stay the real item's.
 */
export function heldModels(held: MoverLook['held'], data: GameData): HeldModel[] {
  const out: HeldModel[] = [];
  const modelOf = (real: WebItemProp | undefined, fashion: number | null | undefined): string | null | undefined =>
    (fashion == null ? undefined : data.itemProps.get(fashion)?.model) ?? real?.model;
  const smoke = (fashion: number | null | undefined) => (isSmokeSkin(fashion) ? { smoke: true as const } : {});
  const right = held.right === null ? undefined : data.itemProps.get(held.right);
  const model = modelOf(right, held.rightModel);
  if (right !== undefined && model) {
    const s = smoke(held.rightModel);
    if (right.kind3 === Ik3.KNUCKLEHAMMER) out.push({ model, slot: 'knuckle', hand: 'right', ...s });
    else if (right.kind3 === Ik3.BOW) out.push({ model, slot: 'left', hand: 'right', ...s });
    else if (right.kind3 === Ik3.YOYO) out.push({ model, slot: 'right', hand: 'right', ...s }, { model, slot: 'left', hand: null, twin: true, ...s });
    else out.push({ model, slot: 'right', hand: 'right', ...s });
  }
  const left = held.left === null ? undefined : data.itemProps.get(held.left);
  const leftModel = modelOf(left, held.leftModel);
  if (left !== undefined && leftModel) {
    const shield = left.part === Parts.SHIELD;
    out.push({ model: leftModel, slot: shield ? 'shield' : 'left', hand: shield ? null : 'left', ...smoke(held.leftModel) });
  }
  // 2026-11-17 (wing capes): the wings on the back, the cape's own model
  const back = held.back == null ? undefined : data.itemProps.get(held.back);
  if (back?.model) out.push({ model: back.model, slot: 'back', hand: null });
  return out;
}

/**
 * The own character's item ids as `m_aEquipInfo`, slotted as `CDPLoginClient::OnPlayerList` slots the character list's
 * (`Neuz/DPLoginClient.cpp:478-494`): each in the slot its item takes (`dwParts`), but a second right-hand weapon moves
 * the first one to the left hand (the list has them the other way round). Ids the catalogs lack are skipped, and so are
 * items worn nowhere (`dwParts` is NULL_ID, -1 here).
 *
 * 2026-12-16 (weapon fashion): a fashion goes over the hand whose weapon is its type, the right one first, as the World
 * puts it there. In game the ids come one for every part (`equipmentObjectIds`), so a fashion keeps its own place.
 */
export function ownWorn(itemIds: readonly number[], data: GameData): WornPart[] {
  const slots = new Map<number, number>();
  const fashions: Array<[itemId: number, place: number]> = [];
  for (const [at, itemId] of itemIds.entries()) {
    if (isWeaponFashion(data.itemProps.get(itemId))) {
      fashions.push([itemId, at]);
      continue;
    }
    const part = data.items.get(itemId)?.part ?? data.itemProps.get(itemId)?.part;
    if (part === undefined || part < 0) continue;
    const right = slots.get(Parts.RWEAPON);
    if (part === Parts.RWEAPON && right !== undefined) slots.set(Parts.LWEAPON, right);
    slots.set(part, itemId);
  }
  const typeAt = (...parts: number[]): number | undefined => {
    const id = parts.map((part) => slots.get(part)).find((worn) => worn !== undefined);
    const prop = id === undefined ? undefined : data.itemProps.get(id);
    return prop === undefined ? undefined : weaponType(prop);
  };
  for (const [itemId, at] of fashions) {
    const type = data.itemProps.get(itemId)!.referTarget1;
    const place = itemIds.length === MAX_HUMAN_PARTS ? at
      : !slots.has(FASHION_MAIN) && typeAt(Parts.RWEAPON) === type ? FASHION_MAIN : FASHION_OFF;
    if (place === FASHION_MAIN || place === FASHION_OFF) slots.set(place, itemId);
  }
  return [...slots].map(([part, itemId]) => ({ part, itemId, flag: 0 }));
}

/** The login server's saved appearance, dressed by the same V15 rules as the inventory preview. */
export function characterLook(character: CharacterSummary, data: GameData): MoverLook {
  return humanLook({
    gender: character.sex === Sex.FEMALE ? 'female' : 'male', hairMesh: character.hairMesh,
    headMesh: character.headMesh, hairColor: character.hairColor, worn: drawnWorn(ownWorn(character.equipment, data)),
  }, data);
}

/**
 * The look of a mover, or null when nothing it needs was converted (the scene shows a placeholder):
 * - A player is dressed from its ADD_OBJ: sex, head and hair meshes, hair colour and the worn parts. The own character's
 *   ADD_OBJ lists no item ids (`AddedPlayer.equipmentObjectIds` are inventory object ids), so it is dressed from
 *   `ownEquipment`, the item ids of the character list, as Neuz's character select dresses it.
 * - An NPC whose body is `MI_MALE` or `MI_FEMALE` is dressed the same way from the NPC part of its ADD_OBJ. Its sex comes
 *   from the body here. Neuz never sets an NPC's sex: it stays `SEX_FEMALE` from the constructor (`Mover.cpp:243`) and the
 *   NPC branch of `Serialize` reads none (`ObjSerializeOpt.cpp:689-695`), so `UpdateParts( GetSex(), ... )` and
 *   `SetHairColor` would use the women's parts and table for a male body too. The body is what the data means.
 * - A player disguised as another mover (`IsDisguise`, `Mover.cpp:8932`: its index is neither body) is not dressed
 *   (`Mover.cpp:8918` only does for the two bodies): like a monster or any other NPC, it is the model and skeleton of
 *   its `propMover.txt` entry.
 * The skin set picks a texture of the bare body parts (`PARTSTEX_UPPER`, `MoverEquip.cpp:81`), which the converted
 * models do not offer, so it is not part of the look.
 */
export function lookOf(mover: Mover, data: GameData, ownEquipment: readonly number[] = []): MoverLook | null {
  const { added } = mover;
  if (added.index === MI_MALE || added.index === MI_FEMALE) {
    const player = added.player;
    if (mover.kind === 'player') {
      if (player === undefined) return null;
      return humanLook({
        gender: player.sex === Sex.MALE ? 'male' : 'female',
        hairMesh: player.hairMesh,
        headMesh: player.headMesh,
        hairColor: player.hairColor,
        worn: drawnWorn(mover.isSelf ? ownWorn(ownEquipment, data) : player.worn),
      }, data);
    }
    const npc = added.npc;
    return humanLook({
      gender: added.index === MI_MALE ? 'male' : 'female',
      hairMesh: npc?.hairMesh ?? 0,
      headMesh: npc?.headMesh ?? 0,
      hairColor: npc?.hairColor ?? 0,
      worn: npc?.worn ?? [],
    }, data);
  }
  const prop = data.movers.get(added.index);
  if (prop === undefined || prop.model === null) return null;
  // a monster's "weapon" (IK3_VIRTUAL) is a row of the rules, with no model to hold
  return {
    skeleton: prop.skeleton, parts: [prop.model], motion: motionOf(prop.motions, null), hairColor: null,
    held: { right: null, left: null },
    ...(prop.textureEx !== undefined && prop.textureEx > 0 ? { textureEx: prop.textureEx } : {}), // pets R1
  };
}

/**
 * 2026-11-05: the sex change's preview (`CWndChangeSex::OnInitialUpdate`, `_Interface/WndChangeFace.cpp:245-267`): the
 * other sex's bones and bare parts (`UpdateParts` with the other sex), the player's hair mesh with its colour not set (the
 * lines are commented out, :225-229: the raw texture), the head `face` (0 to 4), and the player's weapons and shield.
 */
export function sexChangeLook(sex: number, hairMesh: number, face: number, worn: readonly WornPart[], data: GameData): MoverLook {
  const held = new Set<number>([Parts.LWEAPON, Parts.RWEAPON, Parts.SHIELD, FASHION_MAIN, FASHION_OFF]);
  const look = humanLook({
    gender: sex === Sex.MALE ? 'female' : 'male', hairMesh, headMesh: face, hairColor: 0xffffffff,
    worn: worn.filter((w) => held.has(w.part)),
  }, data);
  return { ...look, hairColor: null };
}

/**
 * 2026-11-15: the beauty shop's models (`CWndBeautyShop`, `CWndFaceShop`): the body of the player's sex (whatever mover it
 * is disguised as) dressed as the player, with another hair style, hair colour or face when given. `worn` is the own
 * equipment (`ownWorn`); `held` false takes the hands' items out (the small boxes' close-ups).
 */
export function beautyLook(
  sex: number, look: { hairMesh: number; hairColor: number; headMesh: number }, worn: readonly WornPart[], held: boolean,
  data: GameData,
): MoverLook {
  const hands = new Set<number>([Parts.LWEAPON, Parts.RWEAPON, Parts.SHIELD, FASHION_MAIN, FASHION_OFF]);
  return humanLook({
    gender: sex === Sex.MALE ? 'male' : 'female', hairMesh: look.hairMesh, headMesh: look.headMesh, hairColor: look.hairColor,
    worn: held ? worn : worn.filter((w) => !hands.has(w.part)),
  }, data);
}

/** 2026-11-15: the hair colour a mover's look draws (`drawnHairColor`: white is its style's default), for the beauty shop. */
export function drawnHair(sex: number, hairMesh: number, hairColor: number): number {
  return drawnHairColor(sex === Sex.MALE ? 'male' : 'female', hairMesh, hairColor);
}
