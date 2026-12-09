// custom (owner 2026-11-24): the Item Directory's catalog (`data/itemDirectory.json`): where every item comes from, built
// by the converter's `directory` stage from the server's own files (Resource/: propMoverEx.inc, propDropEvent.inc, the
// .rgn spawns, character.inc's shops, the quest files, propGiftbox.inc, propPackItem.inc, Exchange_Script.txt) with the
// World's own maths (docs/2026-11-24-item-directory.md). Optional: it is not one of GAME_DATA_KEYS, and the client loads
// it only when the Item Directory window first opens.
//
// 2026-12-02 (owner, "Hide items if it can only be found from GM bosses or GM events"): a monster nothing but a GM brings
// (no .rgn spawn, no dungeon, Secret Room, random event or chest that places it, no summoner that is met) is left out with
// its drops, and so is any source that needs such an item; an item left with no source is listed in `hidden`.
//
// A chance is a probability in 0..1 (never a percent), or null when it cannot be worked out reliably. `base` is the
// chance at item rate x1 (the data as written), `live` at the World's live item rate (`itemRate`).

export const ITEM_DIRECTORY_KEY = 'data/itemDirectory.json';
/** custom (owner 2026-12-10): the ids of every item an NPC shop sells (a chip shop too), ascending; the inventory's rarity
 *  light marks unsold weapons, armour and jewellery Rare. A small file so the client need not load the directory at login. */
export const SHOP_SOLD_KEY = 'data/shopSold.json';

/** The denominator of every monster drop roll: `xRandom( 3000000000 )` (CDropItemGenerator::GetAt, Project.cpp:169). */
export const DROP_ROLL = 3_000_000_000;

/** A chance pair: [base at x1, live at the World's item rate]; null when it cannot be worked out. */
export type ChancePair = [base: number | null, live: number | null];

/** One spawn of a monster (or a ground item, or a chest): the world, the centre of the .rgn rectangle, how many. */
export interface WebDirSpawn {
  /** The world id (`WI_*`). */
  w: number;
  /** The centre of the respawn rectangle, whole world units (x east, z north). */
  x: number;
  z: number;
  /** `m_nMaxcb`: how many stand there at once. */
  n: number;
  /** An index into `areas`, the titled region of the .rgn that holds the point; absent for none. */
  a?: number;
  /** The continent (`C_id` of WdMadrigal.wld.cnt) the point is on, Madrigal only; absent for none. */
  c?: number;
}

export interface WebDirMonster {
  /** The server's display name (propMover.txt + propMover.txt.txt). */
  name: string;
  level: number;
  /** `dwClass`: RANK_LOW 1, RANK_NORMAL 2, RANK_CAPTAIN 3, RANK_BOSS 4 (a giant), RANK_MIDBOSS 5, RANK_SUPER 7. */
  rank: number;
  /** `dwFlying == 1`: its drops go straight to the killer's bag. */
  flying?: true;
  /** `Maxitem` of propMoverEx.inc (`m_dwMax`), 0 when the block sets none. */
  maxItems: number;
  /** No level-gap cut of the drop roll (CMover::DropItem: MI_CLOCKWORK1, the MI_*5 event monsters, the giants, bosses and mid-bosses). */
  noLevelCut?: true;
  /** Killable (`bKillable == 1`): only these take the world-wide drops in the window. */
  killable?: true;
  /**
   * How its world-wide drops come out (WebDirReach). Absent: they do not follow that rule (a world-wide drop that counts),
   * and each is written out as a `drop` row with `event: true`.
   */
  reach?: WebDirReach;
  /**
   * Where it stands: the .rgn spawns, and (2026-12-02) the dungeons' and the Secret Room's script spawns and the chests that
   * let it out.
   */
  spawns: WebDirSpawn[];
  /** 2026-12-02: a random event monster (randomeventmonster.inc, Rangda): one at a time, moving between `spawns` (n 1 each). */
  roams?: true;
  /** 2026-12-02: the monsters that call it up in battle (propMoverEx.inc's AI `Summon`), by mover id. */
  summonedBy?: number[];
}

/**
 * A world-wide drop (propDropEvent.inc), in file order: every monster of the level range carries it at the end of its list,
 * after its own drops (LoadDropEvent runs after LoadPropMoverEx). except.txt's `worldDrop = 0` items are not in it.
 */
export interface WebDirEventDrop {
  item: number;
  /** The configured chance out of DROP_ROLL (the Buff Breaker's already halved, as the World does outside Korea). */
  raw: number;
  minLevel: number;
  maxLevel: number;
}

/**
 * How a monster's world-wide drops come out: world-wide drop j (of those whose level range holds the monster, in order)
 * drops with `p_j * ( a * prod_{i < j} ( 1 - p_i ) + b )`, p its own roll at the rate. `b` is the chance the loop reaches
 * the world-wide drops and cannot stop before them (the Maxitem cap is never met by them, as they count nothing);
 * `a` the chance it reaches them where the first of them to drop ends it (no Maxitem on the ground with no counted
 * drop yet; a flying monster with no Maxitem). Each pair is [base, live]. 2026-12-09: an item the monster's own list also
 * has drops once a kill, so its world-wide lines roll less there: they are written out as `event` drops of the monster,
 * and those rows replace the rule for that item and monster.
 */
export interface WebDirReach {
  a: ChancePair;
  b: ChancePair;
}

export type WebDirSource =
  /** propMoverEx.inc `DropItem` (or a non-uniform world-wide drop, `event`): the item itself. */
  | { t: 'drop'; m: number; raw: number; p: ChancePair; count: number; plus?: number; event?: true }
  /** propMoverEx.inc `DropKind`: a random item of the kind and level range; `pick` items share the roll. */
  | { t: 'kind'; m: number; p: ChancePair; pick: number }
  /** A quest's `QuestItem`: dropped only while the killer has the quest in that state. Not touched by the item rate. */
  | { t: 'questDrop'; m: number; quest: number; state: number; raw: number; p: number; count: number }
  /** An NPC shop: penya, or Red Chips (`chip`); `at` where the NPC stands (its world's .dyo), when it is placed. */
  | { t: 'shop'; npc: string; tab: string; chip?: true; at?: WebDirSpawn[] }
  /** A quest's end reward. */
  | { t: 'reward'; quest: number; count: number; sex?: number; job?: number }
  /** A gift box (propGiftbox.inc) that gives one of its items; `p` the chance of this one. */
  | { t: 'box'; box: number; p: number; count: number }
  /** A package (propPackItem.inc) that gives all its items. */
  | { t: 'pack'; box: number; count: number }
  /** An NPC exchange (Exchange_Script.txt): `needs` taken, this item given with chance `p` (null: not worked out). */
  | { t: 'exchange'; npcs: string[]; set: string; needs: Array<[item: number, count: number]>; p: number | null; count: number }
  /** A chest (an OT_CTRL respawn): `p` the chance one opening gives it (null: not worked out). */
  | { t: 'chest'; ctrl: number; at: WebDirSpawn; p: number | null }
  /** An item that lies on the ground and comes back (an OT_ITEM respawn). */
  | { t: 'ground'; at: WebDirSpawn };

export interface WebItemDirectory {
  version: 1;
  /** The World's live item drop rate, and the file it was read from. */
  itemRate: { value: number; source: string };
  /** The worlds' display names (world.txt.txt), by world id. */
  worlds: Record<string, string>;
  /** The titled regions' names (the .rgn titles), the `a` of a spawn. */
  areas: string[];
  /** The monsters any row names, and every monster with a spawn, by mover id. */
  monsters: Record<string, WebDirMonster>;
  /** The quests the rows name: their titles. */
  quests: Record<string, string>;
  /** Every source, by item id. */
  items: Record<string, WebDirSource[]>;
  /** The world-wide drops, in file order. */
  events: WebDirEventDrop[];
  /**
   * 2026-12-02: the items whose every source needs a GM (a GM-only monster's drop, a box or exchange of such an item), sorted:
   * the search does not list them. Absent in a catalog made before.
   */
  hidden?: number[];
}
