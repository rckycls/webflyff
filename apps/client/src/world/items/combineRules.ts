// custom (owner 2026-12-29): the Combine Stone's rules, as the World server's `CDPSrvr::OnCombineBlessing` checks them (outer
// repo, patches/2026-12-29-combine-stone.patch, `CombineStoneRules.h`). Not in V15.
//
// The stone joins the blessings of two fashion pieces: both take a blessing (`GetRandomOptionKind == eBlessing`: suit, hat,
// gloves, shoes, cape), both are of the same part (suit with suit, hat with hat; the look and the sex do not matter), and each
// holds exactly one blessing line. The main piece keeps its look and ends with both lines; the second piece and one stone are
// used up. It always works. Both pieces are in the bag (not worn), not expired, and two different items; a locked second piece
// is refused (Lock Item: a locked item is not used up), a locked main piece is fine.
//
// The World decides in the end; these checks keep a press that cannot work from being sent, and word the refusal.

import { AWAKE_SAFE_FLAG, ITEM_LOCKED, awakeningOptionCount } from '@flyffweb/protocol';
import { isBlessable } from './itemTooltip';
import { COMBINE_STONE } from './newScrolls';
import type { TransferPiece, TransferRefusal } from './transferRules';

/** An item in a slot: its bag object, its row of the catalog, and whether it is worn (the transfer windows' shape). */
export type CombinePiece = TransferPiece;
/** A refusal: a V15 line by its TID, or one of this window's own lines. */
export type CombineRefusal = TransferRefusal;

/** `CItemElem::expired` (`m_byFlag`, Item.h:119). */
const EXPIRED = 0x01;
/** The blessing lines each piece must hold (`COMBINE_LINES_EACH`). */
export const COMBINE_LINES_EACH = 1;

export const isCombineStone = (itemId: number): boolean => itemId === COMBINE_STONE;

/** Whether `piece` may go into the Main or the Second slot at all: in the bag, not expired, fashion with exactly one blessing. */
export function combineSlotRefusal(piece: CombinePiece): CombineRefusal | null {
  if (piece.worn) return { tid: 'TID_GAME_EQUIPPUT' };
  if (((piece.item.flag ?? 0) & EXPIRED) !== 0) return { text: 'An expired item cannot be used here.' };
  if (!isBlessable(piece.prop)) return { text: 'Only fashion that takes a blessing goes here: a suit, hat, gloves, shoes or cape.' };
  const raw = piece.item.randomOption ?? 0n;
  // the protection flag is an awakening's; a fashion piece never has it, and the World refuses one that does
  if ((BigInt.asUintN(64, raw) & AWAKE_SAFE_FLAG) !== 0n) return { text: 'This piece cannot be combined.' };
  const lines = awakeningOptionCount(raw);
  if (lines < COMBINE_LINES_EACH) return { text: 'This piece has no blessing.' };
  if (lines > COMBINE_LINES_EACH) return { text: 'This piece already holds two blessings.' };
  return null;
}

/** Why `second` cannot be the piece that is used up, whatever Main holds: it is locked (Lock Item). */
export function combineSecondRefusal(second: CombinePiece): CombineRefusal | null {
  return ((second.item.flag ?? 0) & ITEM_LOCKED) !== 0 ? { text: 'That item is locked.' } : null;
}

/** Why `second` cannot go in with `main` (both already pass `combineSlotRefusal`): the same item, another part, or locked. */
export function combinePairRefusal(main: CombinePiece, second: CombinePiece): CombineRefusal | null {
  if (main.objectId === second.objectId) return { text: 'Put in two different pieces.' };
  if (main.prop.part !== second.prop.part) return { text: 'Both pieces must be of the same kind: suit with suit, hat with hat, and so on.' };
  return combineSecondRefusal(second);
}

/** The press's checks, in order: both pieces, each one's own rules, then the pair. Null to go on. */
export function combineRefusal(main: CombinePiece | null, second: CombinePiece | null): CombineRefusal | null {
  if (main === null) return { text: 'Put the piece to keep in the Main slot.' };
  if (second === null) return { text: 'Put the piece to use up in the Second slot.' };
  return combineSlotRefusal(main) ?? combineSlotRefusal(second) ?? combinePairRefusal(main, second);
}
