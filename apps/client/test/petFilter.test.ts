// custom (owner 2026-11-16, round 2 2026-11-29): the Pet Filter's rules (items/petFilter.ts): a box for every item that drops.

import { describe, expect, it } from 'vitest';
import {
  PET_FILTER_BOXES, PET_FILTER_KEY, PET_FILTER_LABELS, PET_FILTER_NONE, PET_FILTER_TIPS, loadPetFilter, petFilterBlocks,
  petFilterBox, petFilterFromRound1, petFilterFromWords, petFilterWords, savePetFilter,
} from '../src/world/items/petFilter';
import type { PetFilterBox, PetFilterItem } from '../src/world/items/petFilter';

const item = (id: number, kind1: number, kind2: number, kind3: number, referStat1?: number): PetFilterItem =>
  (referStat1 === undefined ? { id, kind1, kind2, kind3 } : { id, kind1, kind2, kind3, referStat1 });

/** V15 items that drop (the Item Directory's monster, event, chest and ground sources), their kinds and `dwReferStat1`. */
const DROPS: ReadonlyArray<[name: string, item: PetFilterItem, box: PetFilterBox | null]> = [
  ['Penya', item(12, 0, 0, 0), null],
  ['Pizza', item(2807, 3, 14, 30), 'hpFood'],
  ['Gray Pill', item(2525, 3, 14, 59), 'hpFood'],
  ['First Refresher', item(2530, 3, 11, 25), 'mpFood'],
  ['VitalDrink 100', item(2544, 3, 12, 35), 'fpFood'],
  ['Antidote Potion', item(2540, 3, 12, 26), 'fpFood'],
  ['Pink Cotton Candy (Event)', item(26549, 5, 29, 26), 'buff'],
  ['Wings of an Angel', item(10223, 6, 29, 33), 'buff'],
  ['Wooden Sword', item(21, 1, 2, 2, 0), 'weaponNormal'],
  ['Kehin Sword (no grade)', item(6500, 1, 2, 2), 'weaponNormal'],
  ['Guardian Sword', item(22026, 1, 2, 2, 1), 'weaponGreen'],
  ["Lusaka's Sword", item(20148, 1, 2, 2, 2), 'weaponUltimate'],
  ['Pike Helmet', item(500, 2, 8, 17), 'armourNormal'],
  ['Cotton Suit', item(502, 2, 7, 18), 'armourNormal'],
  ['Recorn Suit', item(22067, 2, 7, 18, 3), 'armourGreen'],
  ['Green Shield', item(2001, 2, 7, 16), 'shield'],
  ['Jester Hat of Iblis', item(20109, 2, 10, 21), 'fashion'],
  ["Champion's Gore Necklace", item(20217, 3, 13, 28), 'necklace'],
  ['Speedo+1', item(2707, 3, 13, 27), 'earring'],
  ["Champion's Ring", item(20211, 3, 13, 29), 'ring'],
  ['Flame Card', item(3206, 3, 17, 37), 'eleCard'],
  ['Volcano Card(2%)', item(3204, 3, 17, 62), 'card2'],
  ['Vacuum Card(3%)', item(3257, 3, 17, 62), 'card3'],
  ['Earthquake Card(4%)', item(3222, 3, 17, 62), 'card4'],
  ['Ocean Card(7%)', item(3213, 3, 17, 62), 'card7'],
  ['Fire Card (D)', item(26594, 3, 17, 63), 'cardD'],
  ['Land Card (C)', item(26611, 3, 17, 63), 'cardC'],
  ['Wind Card (B)', item(26604, 3, 17, 63), 'cardB'],
  ['Electric Card (A)', item(26609, 3, 17, 63), 'cardA'],
  ['Viper Card (B)', item(21622, 3, 17, 63), 'cardB'], // custom (owner 2026-12-29): the job weapon cards' B and A grades
  ['Glyph Card (A)', item(21627, 3, 17, 63), 'cardA'],
  ['Wing Card STR', item(20290, 3, 17, 149), 'wingCard'],
  ['Sunstone', item(2035, 3, 17, 119), 'sunstone'],
  ['Sunstone Piece', item(26481, 5, 19, 50), 'sunstone'],
  ['Moonstone', item(2036, 3, 17, 61), 'moonstone'],
  ['Moonstone Piece', item(26482, 5, 19, 50), 'moonstone'],
  ['Diamond', item(2029, 3, 17, 102), 'gems'],
  ['Ruby Piece', item(26484, 5, 19, 50), 'gems'],
  ['Craft Stone', item(20280, 3, 17, 39), 'craftStone'],
  ['Twinkle Stone', item(2950, 3, 16, 34), 'quest'],
  ['Small Burudeng Tooth', item(3100, 5, 19, 43), 'quest'],
  ['Soulstone of Hero', item(10245, 5, 19, 42), 'quest'],
  ['Scroll of SProtect', item(10464, 5, 19, 50), 'scroll'],
  ['Scroll of Reversion', item(26462, 5, 19, 50), 'scroll'],
  ['Gift Box', item(6330, 5, 19, 46), 'boxes'],
  ['Aminus Treasure Box', item(30329, 5, 19, 46), 'boxes'],
  ['Mysterious Box (a scroll)', item(22526, 5, 19, 50), 'boxes'],
  ['Angel Box (a scroll)', item(26670, 5, 19, 50), 'boxes'],
  ['Copper Key', item(10267, 5, 19, 148), 'keys'],
  ['Egg', item(21029, 3, 28, 120), 'egg'],
  ['White Tiger Cage (a hatched pet)', item(21039, 3, 28, 120), 'else'],
  ['Flower', item(6317, 5, 19, 46), 'events'],
  ['Couple Ring', item(3600, 3, 30, 46), 'events'],
  ['Ruby of Joy', item(26244, 5, 19, 34), 'events'],
  ['Fireshower', item(2905, 3, 15, 33), 'events'],
  ['Pink Balloons (Event)', item(26554, 5, 19, 136), 'events'],
  ['Hover Board', item(6315, 4, 20, 40), 'else'],
  ['Sacred Bead of Iblis', item(26897, 5, 19, 138), 'beads'],
  ['Bead of the Tiger', item(26848, 5, 19, 138), 'beads'],
  ['Bead Slot Key (a scroll)', item(26855, 5, 19, 50), 'scroll'],
];

describe('petFilterBox', () => {
  it('has 36 boxes, each with its label and tooltip', () => {
    expect(PET_FILTER_BOXES).toHaveLength(36);
    for (const box of PET_FILTER_BOXES) {
      expect(PET_FILTER_LABELS[box]).not.toBe('');
      expect(PET_FILTER_TIPS[box]).not.toBe('');
    }
  });

  it.each(DROPS)('%s goes in its box', (_name, it_, box) => {
    expect(petFilterBox(it_)).toBe(box);
  });

  it('every box takes in at least one of the items above', () => {
    const used = new Set(DROPS.map(([, , box]) => box));
    expect(PET_FILTER_BOXES.filter((box) => !used.has(box))).toEqual([]);
  });
});

describe('petFilterBlocks', () => {
  it('leaves nothing behind with no box checked, and always picks up penya and an unknown item', () => {
    for (const [, it_] of DROPS) expect(petFilterBlocks(PET_FILTER_NONE, it_)).toBe(false);
    const all = new Set(PET_FILTER_BOXES);
    expect(petFilterBlocks(all, DROPS[0]![1])).toBe(false);
    expect(petFilterBlocks(all, undefined)).toBe(false);
    for (const [, it_, box] of DROPS.slice(1)) expect(petFilterBlocks(all, it_), String(box)).toBe(true);
  });

  it('leaves an item behind only when its own box is checked', () => {
    const card3 = item(3257, 3, 17, 62);
    expect(petFilterBlocks(new Set<PetFilterBox>(['card3']), card3)).toBe(true);
    expect(petFilterBlocks(new Set<PetFilterBox>(['card2', 'card4', 'eleCard']), card3)).toBe(false);
  });
});

describe('the packet and the kept filter', () => {
  it('puts boxes 0-31 in the first DWORD and 32-35 in the second', () => {
    expect(petFilterWords(PET_FILTER_NONE)).toEqual([0, 0]);
    expect(petFilterWords(new Set<PetFilterBox>(['hpFood', 'card3', 'keys', 'egg', 'else']))).toEqual([(1 | (1 << 16) | (1 << 31)) >>> 0, 1 | 4]);
    expect(petFilterWords(new Set(PET_FILTER_BOXES))).toEqual([0xffffffff, 15]);
    expect(petFilterWords(new Set<PetFilterBox>(['beads']))).toEqual([0, 8]);
  });

  it('2026-12-03 (pet-filter-save): the two DWORDs the World saved back to the same boxes', () => {
    const some = new Set<PetFilterBox>(['hpFood', 'card3', 'keys', 'egg', 'else']);
    for (const filter of [PET_FILTER_NONE, some, new Set(PET_FILTER_BOXES)]) {
      const [lo, hi] = petFilterWords(filter);
      expect([...petFilterFromWords(lo, hi)].sort()).toEqual([...filter].sort());
    }
    // bits past box 35 are not boxes
    expect(petFilterFromWords(0, 0xfffffff0).size).toBe(0);
  });

  it("turns round 1's 19 Wakazaki bits into boxes", () => {
    // FILTER_RING 512 | FILTER_4PCARD 32768 | FILTER_BSET 32
    expect([...petFilterFromRound1(512 | 32768 | 32)].sort()).toEqual(['armourNormal', 'card4', 'ring']);
    expect(petFilterFromRound1(0x7ffff).size).toBe(19);
  });

  it("keeps the boxes by name, reads round 1's number, and survives a blocked or broken store", () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } };
    expect(loadPetFilter(storage).size).toBe(0);
    savePetFilter(storage, new Set<PetFilterBox>(['cardD', 'card2']));
    expect(store.get(PET_FILTER_KEY)).toBe('["card2","cardD"]');
    expect([...loadPetFilter(storage)]).toEqual(['card2', 'cardD']);
    store.set(PET_FILTER_KEY, String(1 | 8192));
    expect([...loadPetFilter(storage)].sort()).toEqual(['hpFood', 'quest']);
    store.set(PET_FILTER_KEY, '["card3","nope"]');
    expect([...loadPetFilter(storage)]).toEqual(['card3']);
    store.set(PET_FILTER_KEY, 'junk');
    expect(loadPetFilter(storage).size).toBe(0);
    expect(loadPetFilter(null).size).toBe(0);
    const throwing = { getItem: (): string => { throw new Error('blocked'); }, setItem: (): void => { throw new Error('blocked'); } };
    expect(loadPetFilter(throwing).size).toBe(0);
    expect(() => savePetFilter(throwing, new Set())).not.toThrow();
  });
});
