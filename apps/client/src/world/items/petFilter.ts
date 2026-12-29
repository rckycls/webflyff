// custom (owner 2026-11-16, round 2 2026-11-29): the Pet Filter. V15 has none (a pick-up pet takes every drop its owner may
// take, `CAIPet::SubItemLoot`, _AIInterface/AIPet.cpp). Round 1 copied RaGEZONE's Wakazaki pet filter (19 checks); the owner
// then asked for one that covers what drops now ("it's not covering most of the drop items like Lower cards like 3% and D
// and C cards and some other items"), and chose "boxes for everything" (docs/superpowers/plans/2026-11-29-pet-filter-2.md).
//
// 36 boxes in seven groups (2026-12-18: Beads added, bit 35, after Everything Else so a kept filter's bits keep their meaning). Every item that can lie on the ground falls in exactly one box: the first rule of `petFilterBox`
// that fits, with "Everything Else" for the rest. A checked box is a kind the pet does NOT pick up; penya is always picked up.
// Auto Play's looting skips the same items. The World server has the same rules in `_Common/PetFilter.h` (the outer repo's
// patch); keep the two the same, box for box and bit for bit.

/** The boxes, in their bits' order (bit `index`; 0-31 in the packet's first DWORD, 32-35 in its second). */
export const PET_FILTER_BOXES = [
  'hpFood', 'mpFood', 'fpFood', 'buff',
  'weaponNormal', 'weaponGreen', 'weaponUltimate',
  'armourNormal', 'armourGreen', 'shield', 'fashion',
  'necklace', 'earring', 'ring',
  'eleCard', 'card2', 'card3', 'card4', 'card7', 'cardD', 'cardC', 'cardB', 'cardA', 'wingCard',
  'sunstone', 'moonstone', 'gems', 'craftStone',
  'quest', 'scroll', 'boxes', 'keys', 'egg', 'events', 'else', 'beads',
] as const;
export type PetFilterBox = typeof PET_FILTER_BOXES[number];

/** What the window shows for each box. */
export const PET_FILTER_LABELS: Readonly<Record<PetFilterBox, string>> = {
  hpFood: 'HP Food', mpFood: 'MP Food', fpFood: 'FP Food', buff: 'Buff Items',
  // under the Weapons and Armour bars, as the owner's chosen design wrote them
  weaponNormal: 'Normal', weaponGreen: 'Green', weaponUltimate: 'Ultimate',
  armourNormal: 'Normal Sets', armourGreen: 'Green Sets', shield: 'Shields', fashion: 'Fashion & Hats',
  necklace: 'Necklace', earring: 'Earring', ring: 'Ring',
  eleCard: 'Element Cards', card2: '4% Cards', card3: '6% Cards', card4: '8% Cards', card7: '14% Cards',
  cardD: 'D Cards', cardC: 'C Cards', cardB: 'B Cards', cardA: 'A Cards', wingCard: 'Wing Cape Cards',
  sunstone: 'Sunstone', moonstone: 'Moonstone', gems: 'Gems', craftStone: 'Craft Stone',
  quest: 'Quest Items', scroll: 'Scrolls', boxes: 'Boxes & Gifts', keys: 'Keys', egg: 'Egg', events: 'Event Items',
  else: 'Everything Else', beads: 'Beads',
};

/** A box's tooltip: what it takes in. */
export const PET_FILTER_TIPS: Readonly<Record<PetFilterBox, string>> = {
  hpFood: 'Food and pills', mpFood: 'Refreshers', fpFood: 'Vital drinks and cure potions', buff: 'Cotton candy and other buff items',
  weaponNormal: 'Weapons that are not green or Ultimate', weaponGreen: 'Green (unique) weapons',
  weaponUltimate: "Lusaka's and Ultimate weapons",
  armourNormal: 'Suits, helmets, gauntlets and boots that are not green', armourGreen: 'Green set pieces', shield: 'Shields',
  fashion: 'Fashion clothes, hats and wigs',
  necklace: 'Necklaces', earring: 'Earrings', ring: 'Rings',
  eleCard: 'Weapon element cards: Torch, Flame, Lake, River, Voltage, Generator, Stone, Desert, Gale, Cyclone',
  card2: 'Armour element cards (4%)', card3: 'Armour element cards (6%)', card4: 'Armour element cards (8%)',
  card7: 'Armour element cards (14%)', cardD: 'Fire, Water, Wind, Electric and Land Card (D)',
  cardC: 'Fire, Water, Wind, Electric and Land Card (C)', cardB: 'Fire, Water, Wind, Electric and Land Card (B), and the job cards (B)',
  cardA: 'Fire, Water, Wind, Electric and Land Card (A), and the job cards (A)', wingCard: 'The wing cape cards',
  sunstone: 'Sunstones and Sunstone Pieces', moonstone: 'Moonstones and Moonstone Pieces',
  gems: 'Diamond, Emerald, Sapphire, Ruby, Topaz and their pieces', craftStone: "Bozman's Craft Stone",
  quest: 'Monster parts and quest drops', scroll: 'Protect, Awakening, Reversion and other scrolls',
  boxes: 'Gift boxes, Aminus and Mystical boxes, Guardian, Historic and Angel boxes', keys: 'Keys', egg: 'Pet eggs',
  events: 'Flowers, Heart Pieces, fireworks, balloons and other event items',
  else: 'Anything not in another box (mounts, riding clouds, hover boards ...)',
  beads: 'Beads, Precious Beads and Sacred Beads',
};

/** A filter: the boxes checked. */
export type PetFilter = ReadonlySet<PetFilterBox>;
export const PET_FILTER_NONE: PetFilter = new Set();

// Resource/defineItemkind.h
const IK1_GOLD = 0, IK1_WEAPON = 1, IK1_ARMOR = 2;
const IK2_ARMOR = 7, IK2_ARMORETC = 8, IK2_REFRESHER = 11, IK2_POTION = 12, IK2_FOOD = 14, IK2_GEM = 16, IK2_SYSTEM = 19, IK2_BUFF = 29;
const IK3_SHIELD = 16, IK3_REFRESHER = 25, IK3_EARRING = 27, IK3_NECKLACE = 28, IK3_RING = 29, IK3_MAGICTRICK = 33, IK3_GEM = 34;
const IK3_DRINK = 35, IK3_ELECARD = 37, IK3_EVENTMAIN = 42, IK3_QUEST = 43, IK3_EVENTSUB = 46, IK3_SCROLL = 50, IK3_ULTIMATE = 102;
const IK3_BALLOON = 136, IK3_VIS = 138, IK3_KEY = 148, IK3_WINGCARD = 149;
/** `dwReferStat1`: WEAPON_UNIQUE, WEAPON_ULTIMATE, ARMOR_SET. */
const WEAPON_UNIQUE = 1, WEAPON_ULTIMATE = 2, ARMOR_SET = 3;

// Resource/defineItem.h: the items a box names by id
const II_PET_EGG = 21029, II_GEN_MAT_CRAFTSTONE = 20280;
const ids = (...list: number[]): ReadonlySet<number> => new Set(list);
/** Each card grade's five (fire, water, electricity, earth, wind): II_GEN_MAT_ELE_* and their (A)-(D) attack cards. */
const CARDS: ReadonlyArray<[PetFilterBox, ReadonlySet<number>]> = [
  ['card2', ids(3204, 3209, 3214, 3219, 3224)],
  ['card3', ids(3255, 3256, 3257, 3258, 3259)],
  ['card4', ids(3207, 3212, 3217, 3222, 3227)],
  ['card7', ids(3208, 3213, 3218, 3223, 3228)],
  ['cardD', ids(26594, 26598, 26602, 26606, 26610)],
  ['cardC', ids(26595, 26599, 26603, 26607, 26611)],
  // custom (owner 2026-12-29): and the job weapon cards' B (21620-21623, they drop as the B cards do) and A (21624-21627) grades
  ['cardB', ids(26596, 26600, 26604, 26608, 26612, 21620, 21621, 21622, 21623)],
  ['cardA', ids(26597, 26601, 26605, 26609, 26613, 21624, 21625, 21626, 21627)],
];
/** II_GEN_MAT_ORICHALCUM01, 02, 01_1 and the Sunstone Piece; II_GEN_MAT_MOONSTONE, _1 and the Moonstone Piece. */
const SUNSTONES = ids(2034, 2035, 2082, 26481);
const MOONSTONES = ids(2036, 2083, 26482);
/** The gems' pieces (Topaz, Ruby, Sapphire, Emerald, Diamond Piece), kept with the gems (IK3_ULTIMATE). */
const GEM_PIECES = ids(26483, 26484, 26485, 26486, 26487);
/** The boxes that drop: gift boxes, the Aminus and Mystical boxes, and the box items filed as scrolls. */
const BOXES = ids(6318, 6330, 6342, 30328, 30329, 30330, 30335, 30336, 20107, 20108, 22526, 26651, 26669, 26670);

/** What the rules read of an item (`ItemProp`): its id, three kinds and `dwReferStat1` (none for `=`). */
export interface PetFilterItem {
  id: number;
  kind1: number;
  kind2: number;
  kind3: number;
  referStat1?: number;
}

/** The item's box (the first rule that fits), or null for penya, which is always picked up. */
export function petFilterBox(item: PetFilterItem): PetFilterBox | null {
  const { id, kind1: k1, kind2: k2, kind3: k3, referStat1: refer } = item;
  if (k1 === IK1_GOLD) return null;
  if (k2 === IK2_FOOD) return 'hpFood';
  if (k2 === IK2_REFRESHER || k3 === IK3_REFRESHER) return 'mpFood';
  if (k2 === IK2_POTION || k3 === IK3_DRINK) return 'fpFood';
  if (k2 === IK2_BUFF) return 'buff';
  if (k1 === IK1_WEAPON) return refer === WEAPON_UNIQUE ? 'weaponGreen' : refer === WEAPON_ULTIMATE ? 'weaponUltimate' : 'weaponNormal';
  if (k1 === IK1_ARMOR) {
    if (k3 === IK3_SHIELD) return 'shield';
    if (refer === ARMOR_SET) return 'armourGreen';
    return k2 === IK2_ARMOR || k2 === IK2_ARMORETC ? 'armourNormal' : 'fashion';
  }
  if (k3 === IK3_NECKLACE) return 'necklace';
  if (k3 === IK3_EARRING) return 'earring';
  if (k3 === IK3_RING) return 'ring';
  if (k3 === IK3_ELECARD) return 'eleCard';
  for (const [box, list] of CARDS) if (list.has(id)) return box;
  if (k3 === IK3_WINGCARD) return 'wingCard';
  if (SUNSTONES.has(id)) return 'sunstone';
  if (MOONSTONES.has(id)) return 'moonstone';
  if (k3 === IK3_ULTIMATE || GEM_PIECES.has(id)) return 'gems';
  if (id === II_GEN_MAT_CRAFTSTONE) return 'craftStone';
  if (id === II_PET_EGG) return 'egg';
  if (k2 === IK2_GEM || k3 === IK3_QUEST || k3 === IK3_EVENTMAIN) return 'quest';
  if (BOXES.has(id)) return 'boxes';
  if (k3 === IK3_SCROLL) return 'scroll';
  if (k3 === IK3_KEY) return 'keys';
  if (k3 === IK3_EVENTSUB || k3 === IK3_BALLOON || k3 === IK3_MAGICTRICK || (k2 === IK2_SYSTEM && k3 === IK3_GEM)) return 'events';
  if (k3 === IK3_VIS) return 'beads';
  return 'else';
}

/** Whether the filter leaves the item on the ground. Penya and an item the data does not know are always picked up. */
export function petFilterBlocks(filter: PetFilter, item: PetFilterItem | undefined): boolean {
  if (filter.size === 0 || item === undefined) return false;
  const box = petFilterBox(item);
  return box !== null && filter.has(box);
}

/** The packet's two DWORDs: boxes 0-31, then 32-35. */
export function petFilterWords(filter: PetFilter): [lo: number, hi: number] {
  let lo = 0, hi = 0;
  PET_FILTER_BOXES.forEach((box, i) => {
    if (!filter.has(box)) return;
    if (i < 32) lo = (lo | (1 << i)) >>> 0;
    else hi |= 1 << (i - 32);
  });
  return [lo, hi];
}

/** 2026-12-03 (pet-filter-save): the two DWORDs back to boxes (`petFilterWords`'s inverse), as the World saved them. */
export function petFilterFromWords(lo: number, hi: number): PetFilter {
  return new Set(PET_FILTER_BOXES.filter((_, i) => (i < 32 ? ((lo >>> i) & 1) : ((hi >>> (i - 32)) & 1)) === 1));
}

/** Round 1's 19 checks (the Wakazaki bits 1 ... 262144) as boxes, for a filter kept before round 2. */
const ROUND1: readonly PetFilterBox[] = [
  'hpFood', 'mpFood', 'fpFood', 'weaponNormal', 'weaponGreen', 'armourNormal', 'armourGreen', 'necklace', 'earring', 'ring',
  'egg', 'sunstone', 'moonstone', 'quest', 'eleCard', 'card4', 'card7', 'cardB', 'cardA',
];
export function petFilterFromRound1(mask: number): PetFilter {
  return new Set(ROUND1.filter((_, i) => (mask & (1 << i)) !== 0));
}

/** The browser's one setting, for every character (as the Wakazaki filter kept it in Neuz.ini): the checked boxes' names. */
export const PET_FILTER_KEY = 'flyffweb.petFilter';

/**
 * The kept filter: a list of box names (round 2), or round 1's number turned into boxes; nothing checked where there is
 * none, it cannot be read, or the browser blocks storage.
 */
export function loadPetFilter(storage: Pick<Storage, 'getItem'> | null): PetFilter {
  try {
    const raw = storage?.getItem(PET_FILTER_KEY);
    if (raw === null || raw === undefined) return PET_FILTER_NONE;
    const value: unknown = JSON.parse(raw);
    if (typeof value === 'number') {
      return Number.isInteger(value) && value >= 0 && value <= 0x7ffff ? petFilterFromRound1(value) : PET_FILTER_NONE;
    }
    if (!Array.isArray(value)) return PET_FILTER_NONE;
    return new Set(PET_FILTER_BOXES.filter((box) => value.includes(box)));
  } catch {
    return PET_FILTER_NONE;
  }
}

/** Keeps the filter; a browser that blocks storage keeps it for this visit only. */
export function savePetFilter(storage: Pick<Storage, 'setItem'> | null, filter: PetFilter): void {
  try {
    storage?.setItem(PET_FILTER_KEY, JSON.stringify(PET_FILTER_BOXES.filter((box) => filter.has(box))));
  } catch {
    // storage full or blocked: the filter still holds until the page closes
  }
}
