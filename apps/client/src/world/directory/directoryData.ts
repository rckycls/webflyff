// custom (owner 2026-11-24): the Item Directory's data side (docs/2026-11-24-item-directory.md): the catalog the converter's
// `directory` stage writes (`data/itemDirectory.json`, loaded the first time the window opens), the search over the item
// table the client already holds (`GameData.itemProps`), and the rows the window lists for one item. Nothing here touches
// the DOM, so it is tested on its own (test/itemDirectory.test.ts).

import { ITEM_DIRECTORY_KEY, dropRoll, itemChanceFactor } from '@flyffweb/formats';
import type { WebDirMonster, WebDirSource, WebDirSpawn, WebItemDirectory, WebItemProp } from '@flyffweb/formats';
import type { AssetStore } from '@flyffweb/scene';
import { GUILD_BANNERS } from '../items/guildBanners';

/**
 * The catalog, or null when the asset index lacks it (said through `report`, with what to run) or it cannot be downloaded or
 * read (said the same way). A catalog of an unknown version counts as missing.
 */
export async function loadItemDirectory(
  store: Pick<AssetStore, 'json' | 'url'>, report: (error: Error) => void,
): Promise<WebItemDirectory | null> {
  if (store.url(ITEM_DIRECTORY_KEY) === null) {
    report(new Error('itemDirectory.json missing: run npm run convert -- --only directory'));
    return null;
  }
  try {
    const catalog = await store.json<WebItemDirectory>(ITEM_DIRECTORY_KEY);
    if (catalog === null || typeof catalog !== 'object' || catalog.version !== 1 || typeof catalog.items !== 'object') {
      report(new Error('itemDirectory.json is not a catalog this client reads'));
      return null;
    }
    return catalog;
  } catch (error) {
    report(error instanceof Error ? error : new Error(String(error)));
    return null;
  }
}

// ---- search --------------------------------------------------------------------------------------------------------

/** One searchable item. */
export interface SearchEntry {
  id: number;
  name: string;
  /** The name in lower case, for the search. */
  lower: string;
  /** The catalog lists a source for it. */
  known: boolean;
}

/** The items worth listing: every item with a name (the table's empty and placeholder rows are left out). */
export function buildSearchIndex(
  itemProps: ReadonlyMap<number, WebItemProp>, directory: WebItemDirectory | null,
): SearchEntry[] {
  const entries: SearchEntry[] = [];
  const worldWide = new Set(directory?.events.map((e) => e.item) ?? []);
  // 2026-12-02 (owner): an item only a GM boss or a GM event gives is not listed
  // nor a guild buff's banner (2026-12-15): nobody can own one
  const hidden = new Set([...(directory?.hidden ?? []), ...GUILD_BANNERS.map((banner) => banner.item)]);
  for (const prop of itemProps.values()) {
    const name = prop.name.trim();
    if (name === '' || name === '0' || /^[=*-]+$/.test(name) || hidden.has(prop.id)) continue;
    const known = directory !== null && ((directory.items[String(prop.id)]?.length ?? 0) > 0 || worldWide.has(prop.id));
    entries.push({ id: prop.id, name, lower: name.toLowerCase(), known });
  }
  return entries.sort((a, b) => a.lower.localeCompare(b.lower) || a.id - b.id);
}

/** Whether the catalog lists any source of the item (its own rows or a world-wide drop). */
export function hasSource(directory: WebItemDirectory, itemId: number): boolean {
  return (directory.items[String(itemId)]?.length ?? 0) > 0 || directory.events.some((e) => e.item === itemId);
}

/**
 * The items whose name holds `query` (any case, any part), best first: the whole name, then a name that starts with it,
 * then a word that does, then the rest; items with a known source before those without; then by name and id. `limit`
 * caps what comes back; `total` is how many matched.
 */
export function searchItems(index: readonly SearchEntry[], query: string, limit: number): { results: SearchEntry[]; total: number } {
  const q = query.trim().toLowerCase().replace(/\s+/g, ' ');
  if (q === '') return { results: [], total: 0 };
  const scored: Array<{ entry: SearchEntry; score: number }> = [];
  for (const entry of index) {
    const at = entry.lower.indexOf(q);
    if (at < 0) continue;
    let score = entry.lower === q ? 0 : at === 0 ? 1 : /[\s(\-[]/.test(entry.lower[at - 1] ?? '') ? 2 : 3;
    if (!entry.known) score += 4;
    scored.push({ entry, score });
  }
  scored.sort((a, b) => a.score - b.score || a.entry.lower.localeCompare(b.entry.lower) || a.entry.id - b.entry.id);
  return { results: scored.slice(0, limit).map((s) => s.entry), total: scored.length };
}

// ---- the rows of one item ------------------------------------------------------------------------------------------

/** A place a monster stands or an NPC is: its words, and how many stand there over how many spots. */
export interface PlaceLine {
  label: string;
  count: number;
  spots: number;
  /** The first spot's centre, for its tooltip. */
  x: number;
  z: number;
}

/** The continents' names (CContinent::GetContinentName's TIDs; Estia has none in V15's texts). */
const CONTINENT_TIDS: ReadonlyMap<number, string> = new Map([
  [1, 'TID_GAME_CONT_FLARIS'], [2, 'TID_GAME_CONT_SAINTMORNING'], [3, 'TID_GAME_CONT_RICIS'],
  [241, 'TID_GAME_CONT_DARKON12'], [242, 'TID_GAME_CONT_DARKON3'], [243, 'TID_GAME_CONT_HARMONIN'],
]);

/** WI_WORLD_MADRIGAL. */
const MADRIGAL = 1;

/** A spawn's place in words: the titled region, else the continent, in its world. */
export function placeLabel(directory: WebItemDirectory, spawn: WebDirSpawn, texts: ReadonlyMap<string, { text: string }>): string {
  const world = directory.worlds[String(spawn.w)] ?? `World ${spawn.w}`;
  const area = spawn.a === undefined ? undefined : directory.areas[spawn.a];
  const tid = spawn.c === undefined ? undefined : CONTINENT_TIDS.get(spawn.c);
  const continent = tid === undefined ? undefined : texts.get(tid)?.text.trim() || undefined;
  if (spawn.w !== MADRIGAL) return area === undefined ? world : `${world}: ${area}`;
  if (area !== undefined) return continent !== undefined && !area.toLowerCase().includes(continent.toLowerCase()) ? `${area} (${continent})` : area;
  return continent ?? world;
}

/** Spawns grouped by their words, the biggest first. */
export function placeLines(
  directory: WebItemDirectory, spawns: readonly WebDirSpawn[], texts: ReadonlyMap<string, { text: string }>,
): PlaceLine[] {
  const lines = new Map<string, PlaceLine>();
  for (const spawn of spawns) {
    const label = placeLabel(directory, spawn, texts);
    const line = lines.get(label);
    if (line === undefined) lines.set(label, { label, count: spawn.n, spots: 1, x: spawn.x, z: spawn.z });
    else { line.count += spawn.n; line.spots += 1; }
  }
  return [...lines.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/** How a monster gives the item. */
export type DropWay = 'drop' | 'kind' | 'event' | 'quest';

export interface MonsterRow {
  monster: number;
  name: string;
  level: number;
  rank: number;
  giant: boolean;
  boss: boolean;
  way: DropWay;
  /** The chance per kill at the live rate and at x1; null where it cannot be worked out. */
  live: number | null;
  base: number | null;
  /** The configured number out of 3,000,000,000, where the row has one. */
  raw?: number;
  /** How many drop at once: 1 to `count`. */
  count: number;
  /** A drop's upgrade (+N). */
  plus?: number;
  /** DropKind: how many items share the roll. */
  pick?: number;
  /** A quest drop: the quest's id and title, and the state it must be in. */
  quest?: { id: number; title: string; state: number };
  maxItems: number;
  flying: boolean;
  noLevelCut: boolean;
  places: PlaceLine[];
  /** 2026-12-02: a random event monster (Rangda): one at a time, moving between `places`. */
  roams: boolean;
  /** 2026-12-02: the names of the monsters that call it up in battle. */
  summonedBy: string[];
}

/** The MonsterRow fields every row takes from its monster. */
type FromMonster = 'monster' | 'name' | 'level' | 'rank' | 'giant' | 'boss' | 'maxItems' | 'flying' | 'noLevelCut' | 'places' | 'roams' | 'summonedBy';

/** RANK_BOSS: a giant; RANK_MIDBOSS and RANK_SUPER: the dungeon and world bosses. */
const RANK_BOSS = 4;
const BOSS_RANKS: ReadonlySet<number> = new Set([5, 7]);

/**
 * Every monster that gives the item, the best chance first: its own drops, its random-kind drops, the world-wide drops
 * (worked out here for each monster of their level range, WebDirReach) and the quest drops.
 */
export function monsterRows(
  directory: WebItemDirectory, itemId: number, texts: ReadonlyMap<string, { text: string }>,
): MonsterRow[] {
  const rows: MonsterRow[] = [];
  const row = (id: number, monster: WebDirMonster, fields: Omit<MonsterRow, FromMonster>): MonsterRow => ({
    monster: id, name: monster.name, level: monster.level, rank: monster.rank,
    giant: monster.rank === RANK_BOSS, boss: BOSS_RANKS.has(monster.rank), maxItems: monster.maxItems,
    flying: monster.flying === true, noLevelCut: monster.noLevelCut === true,
    places: placeLines(directory, monster.spawns, texts), roams: monster.roams === true,
    summonedBy: (monster.summonedBy ?? []).flatMap((by) => {
      const name = directory.monsters[String(by)]?.name;
      return name === undefined ? [] : [name];
    }),
    ...fields,
  });
  for (const source of directory.items[String(itemId)] ?? []) {
    if (source.t !== 'drop' && source.t !== 'kind' && source.t !== 'questDrop') continue;
    const monster = directory.monsters[String(source.m)];
    if (monster === undefined) continue;
    if (source.t === 'drop') {
      rows.push(row(source.m, monster, {
        way: source.event === true ? 'event' : 'drop', live: source.p[1], base: source.p[0], raw: source.raw, count: source.count,
        ...(source.plus !== undefined ? { plus: source.plus } : {}),
      }));
    } else if (source.t === 'kind') {
      rows.push(row(source.m, monster, { way: 'kind', live: source.p[1], base: source.p[0], count: 1, pick: source.pick }));
    } else {
      rows.push(row(source.m, monster, {
        way: 'quest', live: source.p, base: source.p, raw: source.raw, count: source.count,
        quest: { id: source.quest, title: directory.quests[String(source.quest)] ?? `Quest ${source.quest}`, state: source.state },
      }));
    }
  }
  rows.push(...eventRows(directory, itemId, row));
  return rows.sort((a, b) => (b.live ?? -1) - (a.live ?? -1) || a.level - b.level || a.name.localeCompare(b.name));
}

/** The world-wide drops of the item, for each killable monster of each drop's level range that follows the reach rule. */
function eventRows(
  directory: WebItemDirectory, itemId: number,
  row: (id: number, monster: WebDirMonster, fields: Omit<MonsterRow, FromMonster>) => MonsterRow,
): MonsterRow[] {
  const mine = directory.events.map((e, i) => ({ e, i })).filter(({ e }) => e.item === itemId);
  if (mine.length === 0) return [];
  const factors = [itemChanceFactor(1), itemChanceFactor(directory.itemRate.value)] as const;
  const rolls = directory.events.map((e) => [dropRoll(e.raw, factors[0]), dropRoll(e.raw, factors[1])] as const);
  // 2026-12-09: a monster whose own list also has the item has its world-wide rows written out (an item drops once a kill)
  const written = new Set((directory.items[String(itemId)] ?? []).flatMap((s) => (s.t === 'drop' && s.event === true ? [s.m] : [])));
  const out: MonsterRow[] = [];
  for (const [key, monster] of Object.entries(directory.monsters)) {
    if (monster.killable !== true || monster.reach === undefined || written.has(Number(key))) continue;
    const level = monster.level >>> 0;
    const applies = (i: number): boolean => level >= (directory.events[i]!.minLevel >>> 0) && level <= (directory.events[i]!.maxLevel >>> 0);
    for (const { e, i } of mine) {
      if (!applies(i)) continue;
      const chance = [0, 1].map((f) => {
        const a = monster.reach!.a[f], b = monster.reach!.b[f];
        if (a === null || b === null) return null;
        let miss = 1;
        if (a !== 0) for (let j = 0; j < i; j++) if (applies(j)) miss *= 1 - rolls[j]![f]!;
        return rolls[i]![f]! * (a * miss + b);
      });
      if (chance[0] === 0 && chance[1] === 0) continue;
      out.push(row(Number(key), monster, { way: 'event', live: chance[1]!, base: chance[0]!, raw: e.raw, count: 1 }));
    }
  }
  return out;
}

/** The other ways to get the item, in the window's order: shops, quests, boxes and packages, exchanges, chests, the ground. */
export function otherSources(directory: WebItemDirectory, itemId: number): WebDirSource[] {
  const order: Record<WebDirSource['t'], number> = {
    shop: 0, reward: 1, exchange: 2, box: 3, pack: 4, chest: 5, ground: 6, drop: 9, kind: 9, questDrop: 9,
  };
  return (directory.items[String(itemId)] ?? [])
    .filter((s) => s.t !== 'drop' && s.t !== 'kind' && s.t !== 'questDrop')
    .sort((a, b) => order[a.t] - order[b.t]);
}

// ---- words ---------------------------------------------------------------------------------------------------------

/**
 * A chance as the window writes it: "Unknown", "100%", "76.72%", "0.5%" or "0.0287% (1 in 3,486)": two decimals from 1%
 * up, three figures under it, and the "1 in N" under 1%; a chance just short of 1 is never written as 100%.
 */
export function formatChance(p: number | null): string {
  if (p === null || !Number.isFinite(p)) return 'Unknown';
  if (p >= 1) return '100%';
  if (p <= 0) return '0%';
  const percent = p * 100;
  const digits = percent >= 1 ? 2 : Math.min(12, 2 - Math.floor(Math.log10(percent)));
  let text = `${trimZeros(percent.toFixed(digits))}%`;
  if (text === '100%') text = '99.99%';
  if (p >= 0.01) return text;
  const oneIn = Math.round(1 / p);
  return `${text} (1 in ${oneIn.toLocaleString('en-US')})`;
}

const trimZeros = (text: string): string => (text.includes('.') ? text.replace(/0+$/, '').replace(/\.$/, '') : text);

/** A raw roll as written: "61,600 / 3,000,000,000". */
export function formatRaw(raw: number): string {
  return `${raw.toLocaleString('en-US')} / 3,000,000,000`;
}

/** IK1/IK2/IK3 in words (Resource/defineItemkind.h), for the details' kind line. */
const IK2_NAMES: ReadonlyMap<number, string> = new Map([
  [0, 'Penya'], [1, 'Weapon'], [2, 'Weapon'], [3, 'Magic weapon'], [7, 'Armor'], [8, 'Armor'], [9, 'Fashion'], [10, 'Fashion'],
  [11, 'Refresher'], [12, 'Potion'], [13, 'Jewelry'], [14, 'Food'], [15, 'Magic item'], [16, 'Gem'], [17, 'Material'],
  [18, 'Tool'], [19, 'System item'], [20, 'Flying ride'], [21, 'Monster item'], [22, 'Blinkwing'], [23, 'Flying fuel'],
  [24, 'Charm'], [25, 'Ammunition'], [26, 'Document'], [28, 'General'], [29, 'Buff item'], [30, 'Teleport item'],
  [31, 'Skill item'], [32, 'Fashion (hat)'], [33, 'Buff item'], [34, 'Housing furniture'], [35, 'Housing wallpaper'],
  [37, 'Buff item'], [38, 'Guild house furniture'], [39, 'Guild house NPC'], [40, 'Guild house wallpaper'],
]);
const IK3_NAMES: ReadonlyMap<number, string> = new Map([
  [2, 'Sword'], [3, 'Axe'], [4, 'Stick'], [5, 'Knuckle'], [6, 'Wand'], [7, 'Staff'], [8, 'Two-handed sword'],
  [9, 'Two-handed axe'], [11, 'Yo-yo'], [12, 'Bow'], [13, 'Crossbow'], [16, 'Shield'], [17, 'Helmet'], [18, 'Suit'],
  [19, 'Gauntlet'], [20, 'Boots'], [21, 'Hat'], [22, 'Mask'], [23, 'Shoes'], [24, 'Cloak'], [57, 'Cloth'], [58, 'Gloves'],
  [27, 'Earring'], [28, 'Necklace'], [29, 'Ring'], [34, 'Gem'], [37, 'Element card'], [43, 'Quest item'],
  [45, 'Blinkwing'], [50, 'Scroll'], [62, 'Socket card'], [63, 'Socket card'], [100, 'Pet'], [102, 'Ultimate jewel'],
]);

/** "Weapon - Sword", "Potion", or '' for a kind the table has no word for. */
export function kindLine(prop: Pick<WebItemProp, 'kind2' | 'kind3'>): string {
  const two = IK2_NAMES.get(prop.kind2);
  const three = IK3_NAMES.get(prop.kind3);
  if (two === undefined) return three ?? '';
  return three === undefined || three === two ? two : `${two} - ${three}`;
}
