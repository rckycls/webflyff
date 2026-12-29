// custom (owner 2026-12-29): the Combine Stone's client rules (items/combineRules.ts), the World's `OnCombineBlessing` checks.
import { describe, expect, it } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import type { InventoryItem } from '@flyffweb/protocol';
import { AWAKE_SAFE_FLAG, ITEM_LOCKED } from '@flyffweb/protocol';
import { COMBINE_STONE } from '../src/world/items/newScrolls';
import { combinePairRefusal, combineRefusal, combineSecondRefusal, combineSlotRefusal, isCombineStone } from '../src/world/items/combineRules';
import type { CombinePiece } from '../src/world/items/combineRules';
import { isBlessable } from '../src/world/items/itemTooltip';
import { itemProp } from './helpers/ownState';

/** One option as `SetParam` packs it (randomoption.cpp): dst << 10 | adj, at bit 8 + 18 * place. */
const line = (dst: number, adj: number, place = 0): bigint => ((BigInt(dst) << 10n) | BigInt(adj)) << BigInt(8 + 18 * place);
const STR = 1, DEX = 2;
const STR_35 = line(STR, 35);
const DEX_7 = line(DEX, 7);
const TWO_LINES = line(STR, 35) | line(DEX, 7, 1);

// `PARTS_CLOTH` 27, `PARTS_HAT` 26, `PARTS_CLOAK` 8, `PARTS_GLOVE` 28, `PARTS_BOOTS` 29; `PARTS_RWEAPON` 10
const suitM = itemProp({ id: 5000, name: 'Casual suit(M)', kind2: 7, kind3: 18, part: 27 });
const suitF = itemProp({ id: 5001, name: 'Casual suit(F)', kind2: 7, kind3: 18, part: 27 });
const hat = itemProp({ id: 5010, name: 'Casual beanie(M)', kind2: 7, kind3: 20, part: 26 });
const cloak = itemProp({ id: 5020, name: 'Cloak', kind2: 7, kind3: 21, part: 8 });
const gloves = itemProp({ id: 5030, name: 'Casual gloves(M)', kind2: 7, kind3: 22, part: 28 });
const shoes = itemProp({ id: 5040, name: 'Casual shoes(M)', kind2: 7, kind3: 23, part: 29 });
const sword = itemProp({ id: 500, name: 'Sword', kind1: 1, kind2: 2, kind3: 3, part: 10 });

let next = 1;
const piece = (prop: WebItemProp, item: Partial<InventoryItem> = {}, worn = false): CombinePiece => {
  const objectId = next++;
  return { objectId, prop, worn, item: { objectId, itemId: prop.id, count: 1, ...item } };
};
const blessed = (prop: WebItemProp, raw: bigint = STR_35, item: Partial<InventoryItem> = {}): CombinePiece =>
  piece(prop, { randomOption: raw, ...item });

describe('isCombineStone', () => {
  it('is item 20787 and nothing else', () => {
    expect(COMBINE_STONE).toBe(20787);
    expect(isCombineStone(20787)).toBe(true);
    expect(isCombineStone(20998)).toBe(false);
  });
});

describe('isBlessable', () => {
  it('a fashion suit, hat, gloves, shoes and cloak; not a weapon', () => {
    expect([suitM, hat, cloak, gloves, shoes].map(isBlessable)).toEqual([true, true, true, true, true]);
    expect(isBlessable(sword)).toBe(false);
  });
});

describe('combineRefusal: what goes through', () => {
  it('two suits with one blessing each', () => {
    expect(combineRefusal(blessed(suitM, STR_35), blessed(suitM, DEX_7))).toBeNull();
  });

  it('a male and a female suit: the part is what counts, not the look', () => {
    expect(combineRefusal(blessed(suitM), blessed(suitF, DEX_7))).toBeNull();
  });

  it('the same stat on both pieces (it shows as two lines)', () => {
    expect(combineRefusal(blessed(suitM, STR_35), blessed(suitF, STR_35))).toBeNull();
  });

  it('a locked main piece: it is kept, not used up', () => {
    expect(combineRefusal(blessed(suitM, STR_35, { flag: ITEM_LOCKED }), blessed(suitF, DEX_7))).toBeNull();
  });

  it('every blessed part with its own kind', () => {
    for (const prop of [hat, cloak, gloves, shoes]) expect(combineRefusal(blessed(prop), blessed(prop, DEX_7))).toBeNull();
  });
});

describe('combineSlotRefusal: one piece on its own', () => {
  it('a worn piece', () => {
    expect(combineSlotRefusal(piece(suitM, { randomOption: STR_35 }, true))).toEqual({ tid: 'TID_GAME_EQUIPPUT' });
  });

  it('an expired piece', () => {
    expect(combineSlotRefusal(blessed(suitM, STR_35, { flag: 0x01 }))).toEqual({ text: 'An expired item cannot be used here.' });
  });

  it('an item that takes no blessing', () => {
    expect(combineSlotRefusal(blessed(sword))).toEqual({
      text: 'Only fashion that takes a blessing goes here: a suit, hat, gloves, shoes or cape.',
    });
  });

  it('a piece with no blessing', () => {
    expect(combineSlotRefusal(piece(suitM))).toEqual({ text: 'This piece has no blessing.' });
    expect(combineSlotRefusal(piece(suitM, { randomOption: 0n }))).toEqual({ text: 'This piece has no blessing.' });
  });

  it('a piece that already holds two blessings', () => {
    expect(combineSlotRefusal(blessed(suitM, TWO_LINES))).toEqual({ text: 'This piece already holds two blessings.' });
  });

  it('a piece whose value has the protection flag', () => {
    expect(combineSlotRefusal(blessed(suitM, STR_35 | AWAKE_SAFE_FLAG))).toEqual({ text: 'This piece cannot be combined.' });
  });
});

describe('combineSecondRefusal: the piece that is used up, on its own', () => {
  it('a locked piece is refused; one that is not locked is fine', () => {
    expect(combineSecondRefusal(blessed(suitF, DEX_7, { flag: ITEM_LOCKED }))).toEqual({ text: 'That item is locked.' });
    expect(combineSecondRefusal(blessed(suitF, DEX_7))).toBeNull();
    expect(combineSecondRefusal(blessed(suitF, DEX_7, { flag: 0x02 }))).toBeNull(); // soul-linked, not locked
  });
});

describe('combinePairRefusal: the two together', () => {
  it('the same item twice', () => {
    const one = blessed(suitM);
    expect(combinePairRefusal(one, one)).toEqual({ text: 'Put in two different pieces.' });
  });

  it('a suit with a hat', () => {
    expect(combinePairRefusal(blessed(suitM), blessed(hat))).toEqual({
      text: 'Both pieces must be of the same kind: suit with suit, hat with hat, and so on.',
    });
  });

  it('a locked second piece: a locked item is not used up', () => {
    expect(combinePairRefusal(blessed(suitM), blessed(suitF, DEX_7, { flag: ITEM_LOCKED }))).toEqual({ text: 'That item is locked.' });
  });
});

describe('combineRefusal: the press, in order', () => {
  it('an empty Main slot, then an empty Second slot', () => {
    expect(combineRefusal(null, blessed(suitM))).toEqual({ text: 'Put the piece to keep in the Main slot.' });
    expect(combineRefusal(blessed(suitM), null)).toEqual({ text: 'Put the piece to use up in the Second slot.' });
  });

  it('each piece\'s own rules come before the pair\'s', () => {
    expect(combineRefusal(blessed(suitM, TWO_LINES), blessed(hat))).toEqual({ text: 'This piece already holds two blessings.' });
    expect(combineRefusal(blessed(suitM), blessed(suitF, TWO_LINES))).toEqual({ text: 'This piece already holds two blessings.' });
    expect(combineRefusal(blessed(suitM), piece(suitF))).toEqual({ text: 'This piece has no blessing.' });
  });

  it('then the pair\'s', () => {
    expect(combineRefusal(blessed(suitM), blessed(hat))).toEqual({
      text: 'Both pieces must be of the same kind: suit with suit, hat with hat, and so on.',
    });
    expect(combineRefusal(blessed(suitM), blessed(suitF, DEX_7, { flag: ITEM_LOCKED }))).toEqual({ text: 'That item is locked.' });
  });
});
