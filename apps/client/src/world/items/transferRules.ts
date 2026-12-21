// custom (owner 2026-12-21): the Scroll of Transfer Piercing and the Scroll of Transfer Awakening (Same Kind), the client's
// copy of the World's rules (spec docs/2026-12-21-transfer-scrolls.md; the World checks all of it again, `OnTransferWindow`).
// Pure: the window (transferWindow.ts) asks these before it puts an item in a slot and before it sends.
//
// Both items: in the bag (not worn), not expired, not the same item.
// - Piercing: the kind is one of three groups: a weapon (IK2_WEAPON_DIRECT or _MAGIC), a suit (IK3_SUIT) or a wing cape (the
//   capes that take wing cards, `isWingCapeId`). Both in the same group; From has at least one piercing slot. The slots and
//   the cards in them move to To (its own are lost) and From ends with none.
// - Awakening: both can be awakened (a suit, weapon, shield, gauntlet, boots or helmet) and have the same item kind3 (sword
//   with sword, axe with axe, helmet with helmet, ...); From holds an awakening. Its lines move to To, replacing To's.

import type { WebItemProp } from '@flyffweb/formats';
import type { InventoryItem } from '@flyffweb/protocol';
import { awakeningOptionCount } from '@flyffweb/protocol';
import { isAwakenable } from './itemTooltip';
import { TRANSFER_AWAKEN, TRANSFER_PIERCE } from './newScrolls';
import { isWingCapeId } from './wingCards';

export type TransferMode = 'pierce' | 'awaken';
export type PierceGroup = 'weapon' | 'suit' | 'wing';

/** A refusal: a V15 line by its TID, or one of this window's own lines (no TID has these words). */
export type TransferRefusal = { tid: string } | { text: string };

/** `IK2_WEAPON_DIRECT` 2, `IK2_WEAPON_MAGIC` 3 and `IK3_SUIT` 18. */
const IK2_WEAPON_DIRECT = 2, IK2_WEAPON_MAGIC = 3, IK3_SUIT = 18;
/** `CItemElem::expired` (`m_byFlag`, Item.h:119). */
const EXPIRED = 0x01;

/** What a scroll's item id transfers: piercing, awakening, or null for any other item. */
export function transferModeOf(itemId: number): TransferMode | null {
  return itemId === TRANSFER_PIERCE ? 'pierce' : itemId === TRANSFER_AWAKEN ? 'awaken' : null;
}

/** The piercing group of an item: a wing cape first, then a suit, then a weapon; null for anything else. */
export function pierceGroupOf(prop: Pick<WebItemProp, 'id' | 'kind2' | 'kind3'>): PierceGroup | null {
  if (isWingCapeId(prop.id)) return 'wing';
  if (prop.kind3 === IK3_SUIT) return 'suit';
  if (prop.kind2 === IK2_WEAPON_DIRECT || prop.kind2 === IK2_WEAPON_MAGIC) return 'weapon';
  return null;
}

/** The item holds a real awakening: lines, not just the Awakening Protection flag (which waits for a roll). */
export const holdsAwakening = (raw: bigint | undefined): boolean => raw !== undefined && awakeningOptionCount(raw) > 0;

/** An item in a slot: its bag object, its row of the catalog, and whether it is worn. */
export interface TransferPiece {
  objectId: number;
  item: InventoryItem;
  prop: WebItemProp;
  worn: boolean;
}

const WORN: TransferRefusal = { tid: 'TID_GAME_EQUIPPUT' };

const WRONG_PIERCE: TransferRefusal = { text: 'Piercing moves only between two weapons, two suits or two wings.' };
const WRONG_AWAKEN: TransferRefusal = { text: 'Only a suit, weapon, shield, gauntlet, boots or helmet holds an awakening.' };
const OTHER_KIND: TransferRefusal = {
  text: 'Awakening moves only between items of the same kind (sword to sword, helmet to helmet, suit to suit, and so on).',
};
const OTHER_GROUP: TransferRefusal = { text: 'Both items must be of the same kind: two weapons, two suits or two wings.' };

/** Whether `piece` may go into a From or To slot of `mode` at all: in the bag, not expired, of a kind the transfer moves. */
export function slotRefusal(mode: TransferMode, piece: TransferPiece): TransferRefusal | null {
  if (piece.worn) return WORN;
  if (((piece.item.flag ?? 0) & EXPIRED) !== 0) return { text: 'An expired item cannot be used here.' };
  if (mode === 'pierce') return pierceGroupOf(piece.prop) === null ? WRONG_PIERCE : null;
  return isAwakenable(piece.prop) ? null : WRONG_AWAKEN;
}

/** Whether `a` and `b` are of one kind for `mode` (both already pass `slotRefusal`). */
export function sameKind(mode: TransferMode, a: TransferPiece, b: TransferPiece): boolean {
  return mode === 'pierce' ? pierceGroupOf(a.prop) === pierceGroupOf(b.prop) : a.prop.kind3 === b.prop.kind3;
}

/** Why `to` cannot go in with `from` (the second slot filled): the kinds differ, or it is the same item. */
export function pairRefusal(mode: TransferMode, from: TransferPiece, to: TransferPiece): TransferRefusal | null {
  if (from.objectId === to.objectId) return { text: 'From and To must be two different items.' };
  return sameKind(mode, from, to) ? null : mode === 'pierce' ? OTHER_GROUP : OTHER_KIND;
}

/** The piercing sockets of an item: one entry each, 0 for an empty one. */
export const socketsOf = (item: InventoryItem): readonly number[] => item.piercing ?? [];

/** The press's checks, in order: both pieces, each one's own rules, the pair, and what From has to give. Null to go on. */
export function transferRefusal(mode: TransferMode, from: TransferPiece | null, to: TransferPiece | null): TransferRefusal | null {
  if (from === null) return { text: 'Put the item to take the ' + (mode === 'pierce' ? 'piercing' : 'awakening') + ' from in the From slot.' };
  if (to === null) return { text: 'Put the item to give it to in the To slot.' };
  const own = slotRefusal(mode, from) ?? slotRefusal(mode, to);
  if (own !== null) return own;
  const pair = pairRefusal(mode, from, to);
  if (pair !== null) return pair;
  if (mode === 'pierce') return socketsOf(from.item).length >= 1 ? null : { text: 'The From item has no piercing slots.' };
  return holdsAwakening(from.item.randomOption) ? null : { text: 'The From item has no awakening.' };
}
