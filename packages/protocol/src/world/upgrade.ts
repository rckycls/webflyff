// The upgrade cursor's packets (2026-11-05, docs/superpowers/specs/2026-11-05-buffs-premium-research.md §5): the
// inventory's upgrade mode sends one of these 4 s after the target item is clicked (`CWndInventory::Process`,
// `_Interface/WndField.cpp:1664-1745`), each its type and two inventory object ids:
//
//   CDPClient::SendEnchant                 Neuz/DPClient.cpp:14780   ENCHANT 0xf000b024: target, material
//   CDPClient::SendPiercing                DPClient.cpp:14806        PIERCING 0xf000b025: target, card
//   CDPClient::SendRandomScroll            DPClient.cpp:14772        RANDOMSCROLL 0xf000d00d: target, scroll
//   CDPClient::SendDoUseItemTarget         DPClient.cpp:10232        DO_USE_ITEM_TARGET 0x70000004: material, target
//   CDPClient::SendUltimateEnchantWeapon   DPClient.cpp:16379        ULTIMATE_ENCHANTWEAPON 0xf000f113: weapon, gem
//
// and the Ultimate gem's answer, ULTIMATE 0x0100 (`CUser::AddUltimate`): `BYTE state, int result`.
//
// 2026-11-10 (docs/superpowers/specs/2026-11-10-jewels-research.md §5): the jewel windows' two packets,
//
//   CDPClient::SendUltimateMakeGem         DPClient.cpp:16347        ULTIMATE_MAKEGEM 0xf000f111: weapon (Create Jewels)
//   CDPClient::SendUltimateSetGem          DPClient.cpp:16363        ULTIMATE_SETGEM 0xf000f114: weapon, jewel (Jewel Setting)
//
// and their answers in ULTIMATE: MAKEGEM's with the jewels' count after the result (`AddUltimateMakeGem`, User.cpp:7821).
//
// 2026-11-11 (docs/superpowers/specs/2026-11-11-item-npc-windows-research.md): the rest of the jewel menu and the Repair
// window,
//
//   CDPClient::SendUltimateMakeItem        DPClient.cpp:16281        ULTIMATE_MAKEITEM 0xf000f110: ten ids (Shining Oricalkum)
//   CDPClient::SendUltimateTransWeapon     DPClient.cpp:16299        ULTIMATE_TRANSWEAPON 0xf000f112: weapon, two stones
//   CDPClient::SendUltimateRemoveGem       DPClient.cpp:16316        ULTIMATE_REMOVEGEM 0xf000f115: weapon, Moonstone
//   CDPClient::SendRepairItem              DPClient.cpp:14150        REPAIRITEM 0x00ff00b5: a BYTE count, BYTE ids
//
// 2026-11-30: the Hero skill's level-up (`CWndHeroSkillUp`, MaDa_RedRobeGirl's MMI_LEGEND_SKILLUP),
//
//   CDPClient::SendLegendSkillUp           DPClient.cpp:16608        LEGENDSKILLUP_START 0xf000f500: five ids (the jewels)
//
// and its answer LEGENDSKILLUP_RESULT 0x0120, an int (`CUser::AddLegendSkillResult`, WORLDSERVER/User.cpp:8273-8282).

import type { ArReader } from '../ar/ArReader';
import { PacketType } from '../constants';
import { clientPacket } from './packet';
import type { MessageOf } from './types';
import { INVENTORY_SLOTS } from './bagSlots';

function checkId(id: number): void {
  if (!Number.isInteger(id) || id < 0 || id >= INVENTORY_SLOTS) throw new RangeError('invalid inventory index');
}

function two(type: number, first: number, second: number): Uint8Array {
  checkId(first);
  checkId(second);
  return clientPacket(type).u32(first).u32(second).toBytes();
}

/** Sunstone, Moonstone, an element card: the target, then the material. */
export const encodeEnchant = (targetId: number, materialId: number): Uint8Array => two(PacketType.ENCHANT, targetId, materialId);
/** A socket card: the target, then the card. */
export const encodePiercing = (targetId: number, cardId: number): Uint8Array => two(PacketType.PIERCING, targetId, cardId);
/** A random scroll: the target, then the scroll. */
export const encodeRandomScroll = (targetId: number, scrollId: number): Uint8Array =>
  two(PacketType.RANDOMSCROLL, targetId, scrollId);
/** An item that needs a target item (`IsNeedTarget`): the material first, then the target. */
export const encodeDoUseItemTarget = (materialId: number, targetId: number): Uint8Array =>
  two(PacketType.DO_USE_ITEM_TARGET, materialId, targetId);
/** The Ultimate gem: the weapon, then the gem. */
export const encodeUltimateEnchantWeapon = (weaponId: number, gemId: number): Uint8Array =>
  two(PacketType.ULTIMATE_ENCHANTWEAPON, weaponId, gemId);

/** Create Jewels: the weapon to break into jewels. */
export function encodeUltimateMakeGem(weaponId: number): Uint8Array {
  checkId(weaponId);
  return clientPacket(PacketType.ULTIMATE_MAKEGEM).u32(weaponId).toBytes();
}
/** Jewel Setting: the Ultimate weapon, then the jewel. */
export const encodeUltimateSetGem = (weaponId: number, jewelId: number): Uint8Array =>
  two(PacketType.ULTIMATE_SETGEM, weaponId, jewelId);

/** `MAX_JEWEL` (_Common/UltimateWeapon.h:12): Create Shining Oricalkum's ten slots. */
export const MAX_JEWEL = 10;
/** `MAX_REPAIRINGITEM` (_Common/ProjectCmn.h:13): the Repair window's slots. */
export const MAX_REPAIRINGITEM = 25;

/**
 * 2026-11-11: Create Shining Oricalkum (`CDPClient::SendUltimateMakeItem`, DPClient.cpp:16281-16289): its ten slots as
 * ten object ids, `ar.Write( pdwItemId, sizeof(OBJID) * MAX_JEWEL )`.
 */
export function encodeUltimateMakeItem(itemIds: readonly number[]): Uint8Array {
  if (itemIds.length !== MAX_JEWEL) throw new RangeError(`${itemIds.length} slots, not ${MAX_JEWEL}`);
  const w = clientPacket(PacketType.ULTIMATE_MAKEITEM);
  for (const id of itemIds) {
    checkId(id);
    w.u32(id);
  }
  return w.toBytes();
}

/** 2026-11-11: Create Unique / Ultimate Weapon (`SendUltimateTransWeapon`, :16299-16306): the weapon, then the two stones. */
export function encodeUltimateTransWeapon(weaponId: number, gem1Id: number, gem2Id: number): Uint8Array {
  checkId(weaponId);
  checkId(gem1Id);
  checkId(gem2Id);
  return clientPacket(PacketType.ULTIMATE_TRANSWEAPON).u32(weaponId).u32(gem1Id).u32(gem2Id).toBytes();
}

/** 2026-11-11: Remove Jewel (`SendUltimateRemoveGem`, :16316-16322): the Ultimate weapon, then the Moonstone. */
export const encodeUltimateRemoveGem = (weaponId: number, gemId: number): Uint8Array =>
  two(PacketType.ULTIMATE_REMOVEGEM, weaponId, gemId);

/** 2026-11-30: `CWndHeroSkillUp`'s five slots: the Diamond, the Emerald, the Sapphire, the Ruby and the Topaz. */
export const HERO_SKILLUP_JEWELS = 5;

/**
 * 2026-11-30: the Hero skill's level-up (`CDPClient::SendLegendSkillUp( itemobjId, 5 )`, DPClient.cpp:16608-16617): the five
 * slots' object ids in their order, Diamond, Emerald, Sapphire, Ruby, Topaz (`CDPSrvr::OnLegendSkillStart` checks each).
 */
export function encodeLegendSkillUp(itemIds: readonly number[]): Uint8Array {
  if (itemIds.length !== HERO_SKILLUP_JEWELS) throw new RangeError(`${itemIds.length} jewels, not ${HERO_SKILLUP_JEWELS}`);
  const w = clientPacket(PacketType.LEGENDSKILLUP_START);
  for (const id of itemIds) {
    checkId(id);
    w.u32(id);
  }
  return w.toBytes();
}

/**
 * 2026-11-11: the Repair window (`CDPClient::SendRepairItem`, DPClient.cpp:14150-14190): a BYTE count, then each item to
 * repair as a BYTE object id. Neuz sends only the items worn below their endurance and not at their repair limit, and
 * nothing at all when none is (TID_GAME_REPAIR_NO): the caller filters, and an empty list is an error here.
 */
export function encodeRepairItem(objectIds: readonly number[]): Uint8Array {
  if (objectIds.length === 0 || objectIds.length > MAX_REPAIRINGITEM) throw new RangeError(`${objectIds.length} items to repair`);
  const w = clientPacket(PacketType.REPAIRITEM).u8(objectIds.length);
  for (const id of objectIds) {
    checkId(id);
    w.u8(id);
  }
  return w.toBytes();
}

/** 2026-11-11: Remove a Pierced Card (`CDPClient::SendPiercingRemove`, DPClient.cpp:14760-14765): the item. */
export function encodePiercingRemove(itemId: number): Uint8Array {
  checkId(itemId);
  return clientPacket(PacketType.PIERCINGREMOVE).u32(itemId).toBytes();
}

/** 2026-11-11: Remove Element upgrading (`CDPClient::SendRemoveAttribute`, DPClient.cpp:14734-14739): the item. */
export function encodeRemoveAttribute(itemId: number): Uint8Array {
  checkId(itemId);
  return clientPacket(PacketType.REMOVE_ATTRIBUTE).u32(itemId).toBytes();
}

/** 2026-12-14: Remove Level Reduction (`CDPClient::SendRemoveItemLevelDown`, DPClient.cpp:10276-10281): the item. */
export function encodeRemoveItemLevelDown(itemId: number): Uint8Array {
  checkId(itemId);
  return clientPacket(PacketType.REMOVE_ITEM_LEVEL_DOWN).u32(itemId).toBytes();
}

/** 2026-12-14: Remove Premium Item Blessing (`CDPClient::SendBlessednessCancel`, DPClient.cpp:10297-10305): the item. */
export function encodeBlessednessCancel(itemId: number): Uint8Array {
  checkId(itemId);
  return clientPacket(PacketType.BLESSEDNESS_CANCEL).u32(itemId).toBytes();
}

/** ULTIMATE's states (`MsgHdr.h:1585-1590`). */
export const UltimateState = { MAKEITEM: 1, TRANSWEAPON: 2, MAKEGEM: 3, SETGEM: 4, REMOVEGEM: 5, ENCHANTWEAPON: 6, EXARMOR: 7, EXPROTECT: 8 } as const;
/** ULTIMATE's results (`CUltimateWeapon`'s enum, `_Common/UltimateWeapon.h:19`). */
export const UltimateResult = { SUCCESS: 0, FAILED: 1, CANCEL: 2, ISULTIMATE: 3, INVENTORY: 4, ISNOTULTIMATE: 5 } as const;

/** custom (owner 2026-12-20, "Extreme Armor"): one try of Create Extreme Armor (`CDPSrvr::OnExArmorCreate`): the armor, the
 * Shining Oricalkum, the Diamond or Obsidian Stone and the Scroll of SProtect; answered by ULTIMATE state EXARMOR. */
export function encodeExArmorCreate(armorId: number, oriId: number, gemId: number, scrollId: number): Uint8Array {
  for (const id of [armorId, oriId, gemId, scrollId]) checkId(id);
  return clientPacket(PacketType.EXARMOR_CREATE).u32(armorId).u32(oriId).u32(gemId).u32(scrollId).toBytes();
}

/** custom (owner 2026-12-23): Create EX Protection Scroll (`CDPSrvr::OnExProtectCreate`): how many, 1 to 9999. The World finds the
 * four scrolls in the bag; answered by ULTIMATE state EXPROTECT. */
export function encodeExProtectCreate(count: number): Uint8Array {
  if (!Number.isInteger(count) || count < 1 || count > 9999) throw new RangeError(`bad count ${count}`);
  return clientPacket(PacketType.EXPROTECT_CREATE).u16(count).toBytes();
}

/** An inventory object id, or NULL_ID for none (the last fields of PIERCING_SIZE and SMELT_SAFETY). */
function checkIdOrNull(id: number): void {
  if (id !== 0xffffffff) checkId(id);
}

/**
 * 2026-11-05: the Upgrade Specialist's piercing (`CDPClient::SendPiercingSize`, `DPClient.cpp:14824-14831`): the item, the
 * Moonstone, and the GProtect or NULL_ID. custom (owner 2026-12-07): then the Scroll of Greater Smelting or NULL_ID; the
 * World reads that word only when the packet is long enough, so an old Neuz still pierces.
 */
export function encodePiercingSize(itemId: number, moonstoneId: number, protectId: number, greaterId: number): Uint8Array {
  checkId(itemId);
  checkId(moonstoneId);
  checkIdOrNull(protectId);
  checkIdOrNull(greaterId);
  return clientPacket(PacketType.PIERCING_SIZE).u32(itemId).u32(moonstoneId).u32(protectId).u32(greaterId).toBytes();
}

/**
 * 2026-11-05: one safe upgrade (`CDPClient::SendSmeltSafety`, `DPClient.cpp:18740-18746`): the item, the material, the
 * protection scroll, and the smelting scroll or NULL_ID. custom (owner 2026-12-07): then the Scroll of Greater Smelting
 * or NULL_ID (read by the World only when present).
 */
export function encodeSmeltSafety(
  itemId: number, materialId: number, scrollId: number, smeltingId: number, greaterId: number,
): Uint8Array {
  checkId(itemId);
  checkId(materialId);
  checkId(scrollId);
  checkIdOrNull(smeltingId);
  checkIdOrNull(greaterId);
  return clientPacket(PacketType.SMELT_SAFETY)
    .u32(itemId).u32(materialId).u32(scrollId).u32(smeltingId).u32(greaterId).toBytes();
}

/**
 * custom (owner 2026-11-19): the Awaken window's press: the item, the Scroll of Awakening, and the Scroll of Reversion or
 * NULL_ID. The World server's patch (outer repo, patches/2026-11-19-awaken-window.patch) checks them all, takes the scrolls
 * and 50,000 Penya, and rolls a new awakening; a World server without the patch ignores it.
 */
export function encodeAwakenWindow(itemId: number, awakeId: number, reversionId: number): Uint8Array {
  checkId(itemId);
  checkId(awakeId);
  checkIdOrNull(reversionId);
  return clientPacket(PacketType.AWAKEN_WINDOW).u32(itemId).u32(awakeId).u32(reversionId).toBytes();
}

/**
 * custom (owner 2026-12-21): the Transfer Piercing / Transfer Awakening window's press: the scroll, the item to take from and
 * the item to give to (bag object ids). The World server's patch (outer repo, transfer-scrolls) checks them all, uses one
 * scroll and moves the piercing or the awakening; a World server without the patch ignores it.
 */
export function encodeTransferWindow(scrollId: number, fromId: number, toId: number): Uint8Array {
  checkId(scrollId);
  checkId(fromId);
  checkId(toId);
  return clientPacket(PacketType.TRANSFER_WINDOW).u32(scrollId).u32(fromId).u32(toId).toBytes();
}

/**
 * custom (owner 2026-12-29): the Combine window's press: the Combine Stone, the piece that is kept (it gets both blessings) and
 * the piece that is used up (bag object ids). The World server's patch (outer repo, combine-stone) checks them all, uses one
 * stone and removes the second piece; a World server without the patch ignores it.
 */
export function encodeCombineBlessing(stoneId: number, mainId: number, secondId: number): Uint8Array {
  checkId(stoneId);
  checkId(mainId);
  checkId(secondId);
  return clientPacket(PacketType.COMBINE_BLESSING).u32(stoneId).u32(mainId).u32(secondId).toBytes();
}

/** 2026-11-11: REMOVE_ATTRIBUTE (`CDPClient::OnRemoveAttributeResult`, DPClient.cpp:6415-6423): its BOOL. */
export function readRemoveAttribute(r: ArReader): MessageOf<'removeAttribute'> {
  return { type: 'removeAttribute', success: r.i32() !== 0 };
}

/** SMELT_SAFETY (`CDPClient::OnSmeltSafety`, `DPClient.cpp:18748-18783`): its result byte. */
export function readSmeltSafety(r: ArReader): MessageOf<'smeltSafety'> {
  return { type: 'smeltSafety', result: r.u8() };
}

/**
 * ULTIMATE (`CDPClient::OnUltimateWeapon`, DPClient.cpp:11577-11655): its state and result; MAKEGEM's also the count of
 * jewels made (`OnUltimateMakeGem`, :11624-11633).
 */
export function readUltimate(r: ArReader): MessageOf<'ultimate'> {
  const state = r.u8();
  const result = r.i32();
  if (state === UltimateState.MAKEGEM) return { type: 'ultimate', state, result, count: r.i32() };
  return { type: 'ultimate', state, result };
}

/**
 * 2026-11-30: LEGENDSKILLUP_RESULT (`CDPClient::OnLegendSkillUp`, DPClient.cpp:11644-11652): -1 the Hero skill is at its last
 * level (nothing taken), 0 failed (the jewels taken), 1 raised a level (the jewels taken; its DOUSESKILLPOINT came first).
 */
export function readLegendSkillUpResult(r: ArReader): MessageOf<'legendSkillUpResult'> {
  return { type: 'legendSkillUpResult', result: r.i32() };
}
