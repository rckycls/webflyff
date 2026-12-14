// custom (owner 2026-11-24): the `directory` stage, the Item Directory's catalog (`data/itemDirectory.json`, WebItemDirectory)
// from the server's own files: the Resource folder the World loads (`--resource`, else $FLYFF_RESOURCE, else the
// Resource folder next to the client folder), and two files beside it, `../Source/_Common/HighRateProfile.h` (the live item
// rate the World forces) and `../Program/WorldServer.ini` (the World's language). The client folder is not read: the
// server's drop tables are not in the client's packs. Everything is worked out with the World's own rules (see
// packages/formats/src/web/dropMath.ts and docs/2026-11-24-item-directory.md).
//
// 2026-12-02 (owner, "Hide items if it can only be found from GM bosses or GM events"): a monster is kept only when the
// World puts it into the game by itself: a .rgn spawn, a party or run dungeon's SetMonster (not an admin-only run dungeon),
// the Secret Room, randomeventmonster.inc (Rangda), a chest that lets it out, or a summon by such a monster. The others
// (GM Lysis and the other EventMonster.lua bosses, Clockworks, Big Muscle, Mushmoot, ... which only `/createmonster` or an
// Event.lua spawn brings) are left out with their drops; an item left with no source is `hidden` from the search.
//
// custom (owner 2026-12-10): the stage also writes `data/shopSold.json` (SHOP_SOLD_KEY), the ids of every item an NPC shop
// sells, for the inventory's rarity light (unsold weapons, armour and jewellery are Rare); 4.5 KB instead of the 1.7 MB directory.
//
// `--only directory` runs just this stage. Without a Resource folder the stage says so and writes nothing.

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import {
  BinaryReader, FormatError, OT, QUEST_FILES, STRING_FILES, chestChances, decodeScript, dropRoll, exchangePayChances,
  giftboxChance, itemChanceFactor, kindItemChance, listChances, luckRowOf, parseDefines, pickChance, questDropChance,
  readCharacterInc, readContinents, readDropEvents, readDungeonScript, readExcept, readExchanges, readExpDropLuck,
  readGiftboxes, readGuildQuestSpawns, readMoverSummons, readObjRecord, readPackItems, readPartyQuestSpawns, readPropItem,
  readPropMover, readPropMoverExDrops, readPropQuest, readRandomEventMonsters, readRespawns, readSecretRoomMonsters,
  readStringTable, readTextClient, readWorldInc, round6, ITEM_DIRECTORY_KEY, SHOP_SOLD_KEY,
} from '@flyffweb/formats';
import type {
  ChancePair, ItemProp, ListEntry, MoverProp, QuestDrop, RespawnRow, ScriptMonster, TitledRegion, WebDirMonster,
  WebDirSource, WebDirSpawn, WebItemDirectory,
} from '@flyffweb/formats';
import type { Stage, StageContext } from '../run';
import { matchesOnly } from '../util';
import { exFloorDrops } from '../ex/exFloorDrops'; // custom (owner 2026-12-12)

const KIND = 'directory';

/** What the builder reads: the Resource folder's files, and the two the World keeps beside it. */
export interface ResourceReader {
  /** A file of the Resource folder itself, or null. */
  file(name: string): Uint8Array | null;
  /** The names of the Resource folder's own files. */
  names(): string[];
  /** A file of `World/<folder>/`, the name in any case, or null. */
  worldFile(folder: string, name: string): Uint8Array | null;
  /** `Source/_Common/HighRateProfile.h`, or null. */
  highRate(): string | null;
  /** `Program/WorldServer.ini`, or null. */
  worldIni(): string | null;
}

/** A Resource folder on disk. */
export function resourceFolder(resource: string): ResourceReader {
  const read = (file: string): Uint8Array | null => (existsSync(file) ? new Uint8Array(readFileSync(file)) : null);
  const inFolder = (dir: string, name: string): string | null => {
    if (!existsSync(dir)) return null;
    const found = readdirSync(dir).find((entry) => entry.toLowerCase() === name.toLowerCase());
    return found === undefined ? null : path.join(dir, found);
  };
  const root = path.dirname(resource);
  return {
    file: (name) => {
      const file = inFolder(resource, name);
      return file === null ? null : read(file);
    },
    names: () => readdirSync(resource),
    worldFile: (folder, name) => {
      const dir = inFolder(path.join(resource, 'World'), folder);
      const file = dir === null ? null : inFolder(dir, name);
      return file === null ? null : read(file);
    },
    highRate: () => {
      const bytes = read(path.join(root, 'Source', '_Common', 'HighRateProfile.h'));
      return bytes === null ? null : new TextDecoder().decode(bytes);
    },
    worldIni: () => {
      const bytes = read(path.join(root, 'Program', 'WorldServer.ini'));
      return bytes === null ? null : new TextDecoder().decode(bytes);
    },
  };
}

/** RANK_* (Resource/defineAttribute.h:159-166). */
const RANK_SUPER = 7;
const RANK_MATERIAL = 6;
const RANK_GUARD = 8;
/** RANK_MIDBOSS (Resource/defineAttribute.h:163): Red Meteonyker, the Ivillis guardians, ... */
const RANK_MIDBOSS = 5;
/** MAX_UNIQUE_SIZE (Resource/defineItemkind.h:217), when the defines lack it. */
const MAX_UNIQUE = 400;
/**
 * HighRateProfile::RestrictedScroll: never sold by an NPC. 2026-12-01 (fashion shops, CUSTOM): the Scroll of Awakening
 * (26461) left the list (server patch 2026-12-01-awakening-in-shop), as Peach sells it for 20M.
 */
const RESTRICTED_SCROLLS: ReadonlySet<number> = new Set([26462, 26563, 10464, 10465, 10488]);
/** MAX_VENDOR_INVENTORY: a shop tab's items. */
const VENDOR_TAB_MAX = 100;
/**
 * 2026-12-02: the party quests an NPC offers only on a WORMON server (WorldDialog NpcScript.cpp mafl_himadel_1,
 * mafl_gornus_1, mafl_kanane_1 check IsWormonServer first); QUEST_IBLBOSS (masa_daz_1) has no such check.
 */
const WORMON_PARTY_QUESTS: ReadonlySet<string> = new Set(['QUEST_BOSS_LV1', 'QUEST_BOSS_LV2', 'QUEST_BOSS_LV3']);
/** The movers whose drop roll the level gap does not cut (CMover::DropItem, Mover.cpp:7818-7823). */
const NO_LEVEL_CUT = ['MI_CLOCKWORK1', 'MI_DEMIAN5', 'MI_KEAKOON5', 'MI_MUFFRIN5'];
/**
 * custom (owner 2026-12-14): Azria's monsters (CMover::DropItem and Source/_Common/AzriaDrops.h, kept in step): no
 * level-gap cut, and no potions (the Refreshers too), food or lower cards (suit 4% and 6%, weapon D and C).
 */
const AZRIA_WORLD = 'WI_WORLD_KEBARAS';
const AZRIA_NO_KINDS = ['IK2_POTION', 'IK2_REFRESHER', 'IK2_FOOD'];
const AZRIA_NO_CARDS = [
  'CANDLE', 'RAIN', 'SPARK', 'SAND', 'BREEZE', 'VOLCANO3', 'OCEAN3', 'LIGHTING3', 'EARTHQUAKE3', 'VACCUM3',
  'CANDLED', 'RAINATKD', 'BREEZEATKD', 'SPARKATKD', 'SANDATKD', 'CANDLEC', 'RAINATKC', 'BREEZEATKC', 'SPARKATKC', 'SANDATKC',
].map((name) => `II_GEN_MAT_ELE_${name}`);
/** Custom items the directory never shows (owner 2026-12-15). */
const NEVER_LISTED = ['II_PET_MOCOMOCHI'];
/**
 * RANK_BOSS (Resource/defineAttribute.h:162): the giants. Since server patch 2026-11-24-giants-buffpang
 * (owner, "giants should drop their normal loot even when the player is overleveled") CMover::DropItem does not cut
 * their drop roll by the level gap either. Since server patch 2026-12-09-boss-drop-gap (owner, "remove the level gaps on
 * drops for bosses") the bosses (RANK_SUPER: the Wilds, Razgul, Kheldor, Rangda, ...) and mid-bosses (RANK_MIDBOSS) too.
 */
const RANK_BOSS = 4;
/** LANG_KOR (Resource/lang.h:6): the World halves the Buff Breaker's world-wide drop outside Korea. */
const LANG_KOR = 0;
/** WorldServer.rc's IDS_LANG and IDS_SUBLANG when WorldServer.ini gives none: LANG_ENG, sub-language 0. */
const DEFAULT_LANGUAGE = 1;
const SUB_LANGUAGE = 0;
const CHARACTER_FILES = ['character.inc', 'character-etc.inc', 'character-school.inc'];

/** The live item rate: HighRateProfile.h's MonsterItem (what OnBaseGameSetting forces), else Constant.inc's itemDropRate. */
export function readItemRate(highRate: string | null, constant: string | null): { value: number; source: string } | null {
  if (highRate !== null) {
    const text = highRate.replace(/\/\/[^\n]*/g, '');
    const floatOf = (name: string): string | undefined => new RegExp(`const\\s+float\\s+${name}\\s*=\\s*([A-Za-z_][\\w]*|[\\d.]+)f?\\s*;`).exec(text)?.[1];
    let value = floatOf('MonsterItem');
    for (let i = 0; i < 4 && value !== undefined && /^[A-Za-z_]/.test(value); i++) value = floatOf(value);
    if (value !== undefined && Number.isFinite(Number(value))) {
      return { value: Number(value), source: 'Source/_Common/HighRateProfile.h (HighRateProfile::MonsterItem)' };
    }
  }
  if (constant !== null) {
    const match = /^\s*itemDropRate\s*=\s*([\d.]+)/m.exec(constant.replace(/\/\/[^\n]*/g, ''));
    if (match !== null) return { value: Number(match[1]), source: 'Resource/Constant.inc (itemDropRate)' };
  }
  return null;
}

/** CContinent::Point_In_Poly (Continent.cpp:217-252), whole-number corners. */
export function pointInPoly(ring: ReadonlyArray<readonly [number, number]>, x: number, z: number): boolean {
  let counter = 0;
  let p1 = ring[0]!;
  for (let i = 1; i <= ring.length; i++) {
    const p2 = ring[i % ring.length]!;
    if (z > Math.min(p1[1], p2[1]) && z <= Math.max(p1[1], p2[1]) && x <= Math.max(p1[0], p2[0]) && p1[1] !== p2[1]) {
      const xinters = ((z - p1[1]) * (p2[0] - p1[0])) / (p2[1] - p1[1]) + p1[0];
      if (p1[0] === p2[0] || x <= xinters) counter++;
    }
    p1 = p2;
  }
  return counter % 2 === 1;
}

/** One kind array (`m_itemKindAry[ ik3 ]` after OnAfterLoadPropItem's sort) and its rare index (`m_minMaxIdxAry`). */
interface KindArray {
  items: ItemProp[];
  first: Map<number, number>;
  last: Map<number, number>;
}

/** OnAfterLoadPropItem (Project.cpp:4616-4675): each kind's items in id order, exchange-sorted by dwItemRare (DWORD). */
export function kindArrays(items: Iterable<ItemProp>): Map<number, KindArray> {
  const byKind = new Map<number, ItemProp[]>();
  for (const prop of [...items].sort((a, b) => a.id - b.id)) {
    if (prop.kind3 === -1) continue;
    let list = byKind.get(prop.kind3);
    if (list === undefined) byKind.set(prop.kind3, (list = []));
    list.push(prop);
  }
  const out = new Map<number, KindArray>();
  for (const [kind, list] of byKind) {
    const rare = (prop: ItemProp): number => prop.itemRare >>> 0;
    for (let j = 0; j < list.length - 1; j++) {
      for (let k = j + 1; k < list.length; k++) {
        if (rare(list[k]!) < rare(list[j]!)) [list[j], list[k]] = [list[k]!, list[j]!];
      }
    }
    const first = new Map<number, number>();
    const last = new Map<number, number>();
    list.forEach((prop, j) => {
      const r = rare(prop);
      if (r === 0xffffffff) return;
      if (!first.has(r)) first.set(r, j);
      last.set(r, j);
    });
    out.set(kind, { items: list, first, last });
  }
  return out;
}

/** GetMinIdx / GetMaxIdx over a unique range (DropKind and GenerateVendorItem): the slice of the kind array, or null. */
export function kindRange(array: KindArray | undefined, minUniq: number, maxUniq: number, maxUnique = MAX_UNIQUE): ItemProp[] | null {
  if (array === undefined) return null;
  let lo = -1;
  for (let j = minUniq; j <= maxUniq; j++) {
    if (j >= 0 && j < maxUnique && array.first.has(j)) { lo = array.first.get(j)!; break; }
  }
  let hi = -1;
  for (let j = maxUniq; j >= minUniq; j--) {
    if (j >= 0 && j < maxUnique && array.last.has(j)) { hi = array.last.get(j)!; break; }
  }
  if (lo < 0 || hi < 0) return null;
  return array.items.slice(lo, hi + 1);
}

/** custom (owner 2026-12-10): the ids of the items any NPC shop sells (a chip shop too), ascending: `data/shopSold.json`.
 *  Only a vendor some world places counts: KePe_Rocbin and KePe_Ciel are in character.inc but in no .dyo (review 2026-12-10). */
export function shopSoldIds(items: Readonly<Record<string, readonly WebDirSource[]>>): number[] {
  return Object.entries(items)
    .filter(([, sources]) => sources.some((source) => source.t === 'shop' && (source.at?.length ?? 0) > 0))
    .map(([id]) => Number(id))
    .sort((a, b) => a - b);
}

/** short( dwLevel - n ), at least 1 (LoadPropMoverEx's DropKind range). */
const uniq = (level: number, minus: number): number => Math.max(1, (((level - minus) << 16) >> 16));

export function buildItemDirectory(res: ResourceReader, warn: (source: string, message: string) => void): WebItemDirectory {
  const text = (name: string): string | null => {
    const bytes = res.file(name);
    return bytes === null ? null : decodeScript(bytes);
  };
  const need = (name: string): string => {
    const value = text(name);
    if (value === null) throw new Error(`Resource/${name} not found`);
    return value;
  };

  // ---- the World's tables ----------------------------------------------------------------------------------------
  const defines = new Map<string, number>();
  for (const name of res.names()) {
    if (/^(define.*|lang|resdata|wndstyle)\.h$/i.test(name)) parseDefines(decodeScript(res.file(name)!), defines, name);
  }
  const strings = new Map<string, string>();
  for (const name of STRING_FILES) {
    const value = text(name);
    if (value === null) continue;
    for (const [key, entry] of readStringTable(value, name)) if (!strings.has(key)) strings.set(key, entry);
  }
  const items = new Map<number, ItemProp>();
  for (const prop of readPropItem(need('propItem.txt'), defines, strings, 'propItem.txt')) items.set(prop.id, prop);
  const movers = new Map<number, MoverProp>();
  for (const prop of readPropMover(need('propMover.txt'), defines, strings, 'propMover.txt')) movers.set(prop.index, prop);

  const ini = res.worldIni();
  const language = ini === null ? DEFAULT_LANGUAGE : Number(/^\s*LANG\s+(\d+)/m.exec(ini)?.[1] ?? DEFAULT_LANGUAGE);
  const exceptText = text('except.txt');
  const except = exceptText === null
    ? { noWorldDrop: new Set<number>(), shopAble: new Map<number, number>() }
    : readExcept(exceptText, defines, language, SUB_LANGUAGE);
  const shopAble = (prop: ItemProp): number => except.shopAble.get(prop.id) ?? prop.shopAble;

  const rate = readItemRate(res.highRate(), text('Constant.inc'));
  if (rate === null) throw new Error('no live item rate: neither Source/_Common/HighRateProfile.h nor Resource/Constant.inc gives one');
  const live = itemChanceFactor(rate.value);
  const base = itemChanceFactor(1);

  const expText = text('expTable.inc') ?? text('ExpTable.inc');
  const luck = expText === null ? null : readExpDropLuck(expText);
  if (luck === null) warn('expTable.inc', 'no expDropLuck block: every DropKind chance is unknown');
  const kinds = kindArrays(items.values());
  const maxUnique = defines.get('MAX_UNIQUE_SIZE') ?? MAX_UNIQUE;

  // ---- worlds, regions, spawns -----------------------------------------------------------------------------------
  const worldIncText = need('World.inc');
  const worldDefs = new Map<number, string>();
  for (const world of readWorldInc(worldIncText, defines, 'World.inc')) worldDefs.set(world.id, world.fileName);
  const worldNames: Record<string, string> = {};
  for (const match of worldIncText.matchAll(/(WI_\w+)\s+SetTitle\s*\(\s*(IDS_\w+)\s*\)/g)) {
    const id = defines.get(match[1]!);
    const title = strings.get(match[2]!);
    if (id !== undefined && title !== undefined && title.trim() !== '') worldNames[String(id)] = title.trim();
  }
  const madrigal = defines.get('WI_WORLD_MADRIGAL') ?? 1;
  const cnt = res.worldFile('WdMadrigal', 'WdMadrigal.wld.cnt');
  const continents = cnt === null ? [] : readContinents(decodeScript(cnt), 'WdMadrigal.wld.cnt')
    .filter((c) => !c.town).sort((a, b) => a.id - b.id);

  const areas: string[] = [];
  const areaIndex = new Map<string, number>();
  const regionsByWorld = new Map<number, TitledRegion[]>();
  const spawnAt = (world: number, x: number, z: number, n: number): WebDirSpawn => {
    const spawn: WebDirSpawn = { w: world, x: Math.round(x), z: Math.round(z), n };
    let best: TitledRegion | undefined;
    let bestSize = Infinity;
    for (const region of regionsByWorld.get(world) ?? []) {
      const [l, t, r, b] = region.rect;
      if (x < Math.min(l, r) || x > Math.max(l, r) || z < Math.min(t, b) || z > Math.max(t, b)) continue;
      const size = Math.abs((r - l) * (b - t));
      if (size < bestSize) { best = region; bestSize = size; }
    }
    if (best !== undefined) {
      const title = best.title.replace(/\\n|\n/g, ' - ').replace(/\s+/g, ' ').trim();
      let index = areaIndex.get(title);
      if (index === undefined) { index = areas.length; areas.push(title); areaIndex.set(title, index); }
      spawn.a = index;
    }
    if (world === madrigal) {
      const continent = continents.find((c) => pointInPoly(c.ring, Math.trunc(x), Math.trunc(z)));
      if (continent !== undefined) spawn.c = continent.id;
    }
    return spawn;
  };

  // each world folder once, under the first id that names it
  const folders = new Map<string, number>();
  for (const [id, fileName] of [...worldDefs].sort((a, b) => a[0] - b[0])) {
    if (fileName !== '' && !folders.has(fileName.toLowerCase())) folders.set(fileName.toLowerCase(), id);
  }
  const rows: Array<{ world: number; row: RespawnRow }> = [];
  let rgnFailed = false;
  const npcPlaces = new Map<string, WebDirSpawn[]>();
  for (const world of folders.values()) {
    const fileName = worldDefs.get(world)!;
    const rgn = res.worldFile(fileName, `${fileName}.rgn`);
    const worldStringsBytes = res.worldFile(fileName, `${fileName}.txt.txt`);
    const worldStrings = worldStringsBytes === null ? new Map<string, string>() : readStringTable(decodeScript(worldStringsBytes), `${fileName}.txt.txt`);
    if (rgn !== null) {
      try {
        const read = readRespawns(decodeScript(rgn), worldStrings, `World/${fileName}/${fileName}.rgn`);
        regionsByWorld.set(world, read.regions);
        for (const row of read.respawns) rows.push({ world, row });
      } catch (error) {
        rgnFailed = true;
        warn(`World/${fileName}/${fileName}.rgn`, `not read, so that world has no spawns: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    // the NPCs the world places (CWorld::LoadObject of the .dyo; CMover::Read after CObj::Read's 64 bytes: m_szName[64],
    // szDialogFile[32], m_szCharacterKey[32], so the key is at +160)
    const dyo = res.worldFile(fileName, `${fileName}.dyo`);
    if (dyo !== null) {
      try {
        const r = new BinaryReader(dyo, { file: `${fileName}.dyo`, reader: 'directory', cppRef: 'WorldFile.cpp:297' });
        while (r.remaining() >= 4) {
          const start = r.offset;
          if (r.u32() === 0xffffffff) break;
          r.offset = start;
          const record = readObjRecord(r);
          if (record === null) break;
          if (record.objType !== OT.MOVER) continue;
          const keyBytes = dyo.subarray(start + 160, start + 192);
          const end = keyBytes.indexOf(0);
          const key = new TextDecoder('euc-kr').decode(keyBytes.subarray(0, end < 0 ? keyBytes.length : end)).trim().toLowerCase();
          if (key === '') continue;
          const list = npcPlaces.get(key) ?? [];
          list.push(spawnAt(world, record.position[0], record.position[2], 1));
          npcPlaces.set(key, list);
        }
      } catch (error) {
        warn(`World/${fileName}/${fileName}.dyo`, `not read, so its NPCs have no place: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  // ---- monsters ----------------------------------------------------------------------------------------------------
  const exWarn = (message: string): void => warn('propMoverEx.inc', message);
  const moverExText = need('propMoverEx.inc');
  const drops = readPropMoverExDrops(moverExText, defines, 'propMoverEx.inc', exWarn);
  const eventText = text('propDropEvent.inc');
  const buffBreaker = defines.get('II_GEN_SKILL_BUFFBREAKER');
  const events = (eventText === null ? [] : readDropEvents(eventText, defines, 'propDropEvent.inc', (m) => warn('propDropEvent.inc', m)))
    .filter((line) => !except.noWorldDrop.has(line.item))
    .map((line) => (language !== LANG_KOR && line.item === buffBreaker ? { ...line, probability: Math.trunc(line.probability * 0.5) >>> 0 } : line));

  const monsters: Record<string, WebDirMonster> = {};
  const sources = new Map<number, WebDirSource[]>();
  const add = (item: number, source: WebDirSource): void => {
    if (!items.has(item)) return;
    let list = sources.get(item);
    if (list === undefined) sources.set(item, (list = []));
    list.push(source);
  };
  const idsOf = (names: readonly string[]): Set<number> => new Set(names.flatMap((name) => (defines.has(name) ? [defines.get(name)!] : [])));
  const noCut = idsOf(NO_LEVEL_CUT);
  const azriaWorld = defines.get(AZRIA_WORLD);
  const azriaKinds = idsOf(AZRIA_NO_KINDS);
  const azriaCards = idsOf(AZRIA_NO_CARDS);
  const notInAzria = (item: number): boolean => azriaCards.has(item) || azriaKinds.has(items.get(item)?.kind2 ?? -1);
  const monsterOf = (id: number): WebDirMonster | null => {
    const existing = monsters[String(id)];
    if (existing !== undefined) return existing;
    const prop = movers.get(id);
    if (prop === undefined) return null;
    const own = drops.get(id);
    const monster: WebDirMonster = {
      name: prop.name, level: prop.level, rank: prop.rank, maxItems: own?.maxItems ?? 0, spawns: [],
      ...(prop.flying ? { flying: true as const } : {}),
      ...(prop.killable === 1 ? { killable: true as const } : {}),
      ...(noCut.has(id) || prop.rank === RANK_BOSS || prop.rank === RANK_SUPER || prop.rank === RANK_MIDBOSS
        ? { noLevelCut: true as const } : {}),
    };
    monsters[String(id)] = monster;
    return monster;
  };

  // the spawns (ReadRespawn: guards are skipped while PK is off, material monsters always)
  const pkOn = ini !== null && /^\s*PK\s*$/m.test(ini);
  const chestRows: Array<{ world: number; row: RespawnRow }> = [];
  for (const { world, row } of rows) {
    if (row.type === OT.MOVER) {
      const prop = movers.get(row.index);
      if (prop === undefined) continue;
      if (prop.rank === RANK_MATERIAL || (prop.rank === RANK_GUARD && !pkOn && language !== LANG_KOR)) continue;
      monsterOf(row.index)?.spawns.push(spawnAt(world, (row.rect[0] + row.rect[2]) / 2, (row.rect[1] + row.rect[3]) / 2, row.count));
    } else if (row.type === OT.ITEM) {
      add(row.index, { t: 'ground', at: spawnAt(world, (row.rect[0] + row.rect[2]) / 2, (row.rect[1] + row.rect[3]) / 2, row.count) });
    } else if (row.type === OT.CTRL && row.ctrl !== undefined) {
      chestRows.push({ world, row });
      // 2026-12-02: the monsters opening it lets out (CCommonCtrl::DropNPC stops at the first slot whose mover is unknown)
      const mobKinds = row.ctrl.mobKinds ?? [];
      for (let i = 0; i < mobKinds.length; i++) {
        if (!movers.has(mobKinds[i]!)) break;
        const count = row.ctrl.mobCounts?.[i] ?? 0;
        if (count > 0) monsterOf(mobKinds[i]!)?.spawns.push(spawnAt(world, (row.rect[0] + row.rect[2]) / 2, (row.rect[1] + row.rect[3]) / 2, count));
      }
    }
  }

  // 2026-12-02: the scripts' spawns: the party and run dungeons (an admin-only run dungeon is a GM's), the Secret Room,
  // the random event monsters; then whatever such a monster summons in battle
  const placeScript = (world: number | undefined, list: readonly ScriptMonster[]): void => {
    if (world === undefined || !worldDefs.has(world)) return;
    for (const m of list) {
      const id = defines.get(m.mover);
      if (id !== undefined && movers.has(id)) monsterOf(id)?.spawns.push(spawnAt(world, m.x, m.z, m.count));
    }
  };
  for (const name of ['PartyDungeon.lua', 'RunDungeon.lua']) {
    const value = text(name);
    if (value === null) continue;
    for (const dungeon of readDungeonScript(value)) if (!dungeon.adminOnly) placeScript(defines.get(dungeon.world), dungeon.monsters);
  }
  const iniOn = (token: string): boolean => ini !== null && new RegExp(`^[ \\t]*${token}[ \\t]*\\r?$`, 'm').test(ini);
  const worldOf = (name: string): number | undefined => (/^\d+$/.test(name) ? Number(name) : defines.get(name));
  const secretText = text('SecretRoom.lua');
  if (secretText !== null && iniOn('SECRETROOM')) placeScript(defines.get('WI_DUNGEON_SECRET_1'), readSecretRoomMonsters(secretText));
  // the party quests' bosses, and on a WORMON server the guild quests' (WorldServer.ini's WORMON is commented out today)
  const wormon = iniOn('WORMON');
  const partyText = text('propPartyQuest.inc');
  if (partyText !== null) {
    for (const quest of readPartyQuestSpawns(partyText)) if (wormon || !WORMON_PARTY_QUESTS.has(quest.quest)) placeScript(worldOf(quest.world), quest.monsters);
  }
  const guildText = text('propGuildQuest.inc');
  if (guildText !== null && wormon) for (const quest of readGuildQuestSpawns(guildText)) placeScript(worldOf(quest.world), quest.monsters);
  const roamText = text('randomeventmonster.inc');
  if (roamText !== null) {
    for (const [id, spots] of readRandomEventMonsters(roamText, defines, 'randomeventmonster.inc', (m) => warn('randomeventmonster.inc', m))) {
      const monster = spots.length === 0 ? null : monsterOf(id);
      if (monster === null) continue;
      for (const spot of spots) monster.spawns.push(spawnAt(spot.world, spot.x, spot.z, 1));
      monster.roams = true;
    }
  }
  const met = new Set(Object.keys(monsters).map(Number));
  const summons = readMoverSummons(moverExText, defines, 'propMoverEx.inc', exWarn);
  for (let grew = true; grew;) {
    grew = false;
    for (const [by, id] of summons) {
      if (!met.has(by) || !movers.has(id)) continue;
      const monster = monsterOf(id)!;
      if (!(monster.summonedBy ?? []).includes(by)) monster.summonedBy = [...(monster.summonedBy ?? []), by].sort((a, b) => a - b);
      if (!met.has(id)) { met.add(id); grew = true; }
    }
  }
  if (rgnFailed || !rows.some(({ row }) => row.type === OT.MOVER)) {
    // without every world's spawns which monster only a GM brings is not known: none is left out
    warn('World', 'a .rgn was not read (or none places a monster), so no monster is left out as a GM\'s and no item is hidden');
    for (const id of movers.keys()) met.add(id);
  }
  /** The items a GM-only monster gives (its drops, its random-kind drops, its quest drops). */
  const gmItems = new Set<number>();

  // every mover with a drop list or a spawn: its own drops, the world-wide ones, its DropKinds
  const candidates = new Set<number>([...drops.keys(), ...Object.keys(monsters).map(Number)]);
  const rolls = (raw: number): [number, number] => [dropRoll(raw, base), dropRoll(raw, live)];
  const eventRolls = events.map((line) => rolls(line.probability));
  let explicitEvents = 0;
  const exFloor = exFloorDrops(defines); // custom (owner 2026-12-12): the EX floor's monsters drop valuables only
  for (const id of [...candidates].sort((a, b) => a - b)) {
    const prop = movers.get(id);
    if (prop === undefined) continue;
    const own = drops.get(id);
    const hasOwn = own !== undefined && (own.entries.some((e) => e.kind === 'item') || own.kinds.length > 0);
    const spawned = monsters[String(id)] !== undefined;
    if (!hasOwn && !spawned) continue;
    if (!met.has(id)) {
      // 2026-12-02: only a GM brings it: its drops are not sources, they only mark the items
      for (const entry of own?.entries ?? []) if (entry.kind === 'item') gmItems.add(entry.item);
      for (const ik3 of own?.kinds ?? []) {
        for (const item of kindRange(kinds.get(ik3), uniq(prop.level, 5), uniq(prop.level, 2), maxUnique) ?? []) gmItems.add(item.id);
      }
      continue;
    }
    const monster = monsterOf(id)!;
    // custom (owner 2026-12-14): a monster met only in Azria drops as the World has it there
    const azria = monster.spawns.length > 0 && monster.spawns.every((spawn) => spawn.w === azriaWorld);
    if (azria) monster.noLevelCut = true;
    const dropsHere = (item: number): boolean => !(azria && notInAzria(item));
    const maxItems = own?.maxItems ?? 0;
    const flying = prop.flying;
    const ownEntries = (own?.entries ?? []).filter((e) => e.kind !== 'item' || dropsHere(e.item));
    const level = prop.level >>> 0;
    const applying = events.map((line, i) => ({ line, i }))
      .filter(({ line }) => level >= (line.minLevel >>> 0) && level <= (line.maxLevel >>> 0) && dropsHere(line.item))
      .filter(({ line }) => !(exFloor.isMonster(id) && exFloor.removed(line.item, items.get(line.item)?.kind2)));
    const list = (factor: 0 | 1): ListEntry[] => [
      ...ownEntries.map((e): ListEntry => (e.kind === 'gold'
        ? { item: false, counted: false, p: 1 }
        : { item: true, counted: e.number !== -1, p: rolls(e.probability)[factor], id: e.item })),
      ...applying.map(({ line, i }): ListEntry => ({ item: true, counted: line.number !== -1, p: eventRolls[i]![factor], id: line.item })),
    ];
    const full = [listChances(list(0), maxItems, flying), listChances(list(1), maxItems, flying)] as const;
    // 2026-12-09: an item written on several lines drops at most once a kill (server patch rates-x100), so its lines'
    // chances add up: one row per item, count and plus, at its first line (with that line's raw)
    const rows = new Map<string, { item: number; raw: number; count: number; plus: number; p: [number, number] }>();
    ownEntries.forEach((entry, k) => {
      if (entry.kind !== 'item') return;
      const count = entry.number === -1 ? 1 : Math.max(1, entry.number);
      const key = `${entry.item}:${count}:${entry.level}`;
      const row = rows.get(key) ?? { item: entry.item, raw: entry.probability, count, plus: entry.level, p: [0, 0] };
      row.p[0] += full[0].chances[k]!;
      row.p[1] += full[1].chances[k]!;
      rows.set(key, row);
    });
    for (const row of rows.values()) {
      const p: ChancePair = [round6(Math.min(1, row.p[0])), round6(Math.min(1, row.p[1]))];
      if (p[0] === 0 && p[1] === 0) continue;
      add(row.item, {
        t: 'drop', m: id, raw: row.raw, p, count: row.count,
        ...(row.plus > 0 ? { plus: row.plus } : {}),
      });
    }
    // the world-wide drops: the reach rule when it holds (checked against the full list), else written out
    if (monster.killable === true && applying.length > 0) {
      const reach = [0, 1].map((factor) => {
        // on the ground with no Maxitem, a world-wide drop ends the loop while nothing counted has dropped (ownOnly.zero)
        const ownOnly = listChances(list(factor as 0 | 1).slice(0, ownEntries.length), maxItems, flying);
        const firstEnds = maxItems === 0;
        const a = firstEnds ? (flying ? ownOnly.end : ownOnly.zero) : 0;
        const b = firstEnds ? (flying ? 0 : ownOnly.end - ownOnly.zero) : ownOnly.end;
        return { a, b };
      });
      // the lines the rule misses (checked at x1 and at the live rate)
      const misses = new Set<number>();
      for (const factor of [0, 1]) {
        let miss = 1;
        applying.forEach(({ i }, j) => {
          const p = eventRolls[i]![factor]!;
          const expect = p * (reach[factor]!.a * miss + reach[factor]!.b);
          miss *= 1 - p;
          const got = full[factor].chances[ownEntries.length + j]!;
          if (Math.abs(got - expect) > 1e-12 + 1e-9 * got) misses.add(j);
        });
      }
      // 2026-12-09: an item drops once a kill, so a world-wide line of an item the monster's own list also has (the
      // craft-drop bosses: Craft Stone and the two scrolls) rolls less. When those are the only misses the rule is kept
      // and that item's world-wide lines are written out: the window takes the written rows for that item instead.
      const ownItems = new Set(ownEntries.flatMap((e) => (e.kind === 'item' ? [e.item] : [])));
      const minusOne = applying.every(({ line }) => line.number === -1);
      const missed = new Set([...misses].map((j) => applying[j]!.line.item));
      // the window gives every monster with `reach` every line of its level, so the EX floor's lines are written out
      if (!azria && !exFloor.isMonster(id) && minusOne && [...missed].every((item) => ownItems.has(item))) {
        monster.reach = { a: [round6(reach[0]!.a), round6(reach[1]!.a)], b: [round6(reach[0]!.b), round6(reach[1]!.b)] };
        applying.forEach(({ line }, j) => {
          if (!missed.has(line.item)) return;
          const p: ChancePair = [round6(full[0].chances[ownEntries.length + j]!), round6(full[1].chances[ownEntries.length + j]!)];
          add(line.item, { t: 'drop', m: id, raw: line.probability, p, count: 1, event: true });
        });
      } else {
        if (!exFloor.isMonster(id)) explicitEvents++;
        applying.forEach(({ line }, j) => {
          const p: ChancePair = [round6(full[0].chances[ownEntries.length + j]!), round6(full[1].chances[ownEntries.length + j]!)];
          if (p[0] === 0 && p[1] === 0) return;
          add(line.item, { t: 'drop', m: id, raw: line.probability, p, count: 1, event: true });
        });
      }
    }
    // DropKind: a random item of the kind, of the monster's level - 5 to - 2; RANK_SUPER on the ground stops after one
    if (own !== undefined && own.kinds.length > 0) {
      const superStop = prop.rank === RANK_SUPER && !flying;
      const correction = prop.correctionValue ?? 0;
      const reachKind: Array<number | null> = [1, 1];
      for (const ik3 of own.kinds) {
        const range = kindRange(kinds.get(ik3), uniq(prop.level, 5), uniq(prop.level, 2), maxUnique);
        if (range === null) continue;
        const dropped: Array<number | null> = [0, 0];
        range.forEach((item, j) => {
          const pick = pickChance(range.length, j);
          const row = luck === null ? null : luckRowOf(item.itemLevel);
          const p = [base, live].map((factor, f): number | null => {
            if (row === null || luck === null || reachKind[f] === null) return null;
            const c = pick * kindItemChance(luck[row]!, correction, factor);
            if (dropped[f] !== null) dropped[f] = dropped[f]! + c;
            return reachKind[f]! * c;
          });
          if (row === null) { dropped[0] = null; dropped[1] = null; }
          const pair: ChancePair = [p[0] === null ? null : round6(p[0]!), p[1] === null ? null : round6(p[1]!)];
          if (pair[0] === 0 && pair[1] === 0) return;
          add(item.id, { t: 'kind', m: id, p: pair, pick: range.length });
        });
        if (superStop) {
          for (let f = 0; f < 2; f++) reachKind[f] = reachKind[f] === null || dropped[f] === null ? null : reachKind[f]! * (1 - dropped[f]!);
        }
      }
    }
  }
  if (explicitEvents > 0) warn('propDropEvent.inc', `${explicitEvents} monsters' world-wide drops are written out one by one`);

  // ---- quests: their drops and rewards ------------------------------------------------------------------------------
  const quests: Record<string, string> = {};
  const questDrops: QuestDrop[] = [];
  for (const file of QUEST_FILES) {
    const value = text(file);
    if (value === null) continue;
    try {
      const read = readPropQuest(value, defines, strings, file, (error) => warn(file, `quest left out: ${error.message}`), (d) => questDrops.push(d));
      for (const quest of read) {
        if (quest.title !== '') quests[String(quest.id)] = quest.title;
        for (const reward of quest.rewards?.items ?? []) {
          if (reward.item <= 0) continue;
          add(reward.item, {
            t: 'reward', quest: quest.id, count: Math.max(1, reward.count),
            ...(reward.sex !== -1 ? { sex: reward.sex } : {}),
            ...(reward.type === 0 && reward.jobOrItem !== -1 ? { job: reward.jobOrItem } : {}),
          });
        }
      }
    } catch (error) {
      warn(file, `not read: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  for (const drop of questDrops) {
    if (!met.has(drop.mover)) {
      if (movers.has(drop.mover)) gmItems.add(drop.item);
      continue;
    }
    if (monsterOf(drop.mover) === null) continue;
    add(drop.item, {
      t: 'questDrop', m: drop.mover, quest: drop.quest, state: drop.state, raw: drop.probability,
      p: round6(questDropChance(drop.probability)), count: Math.max(1, drop.number),
    });
  }

  // ---- NPC shops and exchanges ---------------------------------------------------------------------------------------
  const characters = new Map<string, ReturnType<typeof readCharacterInc>[number]>();
  for (const file of CHARACTER_FILES) {
    const value = text(file);
    if (value === null) continue;
    for (const character of readCharacterInc(value, defines, strings, file, { language, subLanguage: SUB_LANGUAGE })) {
      characters.set(character.key.toLowerCase(), character);
    }
  }
  for (const [key, character] of characters) {
    const at = npcPlaces.get(key);
    const name = character.name.trim() === '' ? character.key : character.name.trim();
    const chip = character.vendorType === 1;
    for (let tab = 0; tab < 4; tab++) {
      const tabName = character.vendorTabs?.[tab] ?? '';
      const sold: ItemProp[] = [];
      if (chip) {
        for (const v of character.vendorItems2 ?? []) {
          if (v.slot !== tab) continue;
          const prop = items.get(v.item);
          if (prop === undefined || RESTRICTED_SCROLLS.has(prop.id) || prop.referValue1 < 1) continue;
          sold.push(prop);
        }
      } else {
        for (const v of character.vendorItems ?? []) {
          if (v.slot !== tab || sold.length >= VENDOR_TAB_MAX) continue;
          const range = kindRange(kinds.get(v.kind3), v.min, v.max, maxUnique);
          for (const prop of range ?? []) {
            if (RESTRICTED_SCROLLS.has(prop.id) || shopAble(prop) === -1 || (v.job !== -1 && prop.itemJob !== v.job)) continue;
            if (sold.length >= VENDOR_TAB_MAX) break;
            sold.push(prop);
          }
        }
      }
      for (const prop of new Set(sold)) {
        add(prop.id, { t: 'shop', npc: name, tab: tabName, ...(chip ? { chip: true as const } : {}), ...(at !== undefined ? { at } : {}) });
      }
    }
  }

  const exchangeText = text('Exchange_Script.txt');
  if (exchangeText !== null) {
    const textIds = new Map<number, string>();
    const tc = text('textClient.inc');
    if (tc !== null) {
      for (const [tid, entry] of readTextClient(tc, strings, 'textClient.inc')) {
        const id = defines.get(tid);
        if (id !== undefined) textIds.set(id, entry.text);
      }
    }
    const gold = defines.get('II_GOLD_SEED1') ?? -2;
    for (const [menu, sets] of readExchanges(exchangeText, defines)) {
      const npcs = [...characters.values()].filter((c) => (c.menus ?? []).includes(menu)).map((c) => (c.name.trim() || c.key));
      if (npcs.length === 0) continue;
      for (const set of sets) {
        const chances = exchangePayChances(set.pay.map((p) => p.probability), set.payNum);
        set.pay.forEach((pay, i) => {
          const p = chances === null ? null : round6(chances[i]!);
          if (p === 0) return;
          add(pay.item, {
            t: 'exchange', npcs: [...new Set(npcs)], set: (textIds.get(set.titleId) ?? '').trim(),
            needs: set.needs.map((need) => [need.item === -2 ? gold : need.item, need.count]), p, count: Math.max(1, pay.count),
          });
        });
      }
    }
  }

  // ---- gift boxes, packages, chests --------------------------------------------------------------------------------
  const giftText = text('propGiftbox.inc');
  if (giftText !== null) {
    for (const [box, entries] of readGiftboxes(giftText, defines)) {
      const cumulative = entries.map((e) => e.cumulative);
      entries.forEach((entry, j) => {
        const p = round6(giftboxChance(cumulative, j));
        if (p > 0) add(entry.item, { t: 'box', box, p, count: Math.max(1, entry.count) });
      });
    }
  }
  const packText = text('propPackItem.inc');
  if (packText !== null) {
    for (const [box, list] of readPackItems(packText, defines)) {
      for (const entry of list) add(entry.item, { t: 'pack', box, count: Math.max(1, entry.count) });
    }
  }
  for (const { world, row } of chestRows) {
    const ctrl = row.ctrl!;
    const chances = chestChances(ctrl, (item) => items.has(item));
    const at = spawnAt(world, (row.rect[0] + row.rect[2]) / 2, (row.rect[1] + row.rect[3]) / 2, row.count);
    ctrl.items.forEach((item, i) => {
      if (!items.has(item)) return;
      const p = chances === null ? null : round6(chances[i] ?? 0);
      if (p === 0) return;
      add(item, { t: 'chest', ctrl: row.index, at, p });
    });
  }

  // 2026-12-02: an item a GM-only monster gives and nothing else gives is hidden; so is one whose last sources were a box,
  // a package or an exchange that a hidden item is needed for, and so on
  const hidden = new Set<number>();
  for (const item of gmItems) if (items.has(item) && (sources.get(item)?.length ?? 0) === 0) hidden.add(item);
  for (const name of NEVER_LISTED) {
    const item = defines.get(name);
    if (item !== undefined && items.has(item)) hidden.add(item);
  }
  for (let grew = hidden.size > 0; grew;) {
    grew = false;
    for (const [item, list] of sources) {
      const kept = list.filter((s) => !((s.t === 'box' || s.t === 'pack') && hidden.has(s.box))
        && !(s.t === 'exchange' && s.needs.some(([need]) => hidden.has(need))));
      if (kept.length === list.length) continue;
      if (kept.length > 0) { sources.set(item, kept); continue; }
      sources.delete(item);
      hidden.add(item);
      grew = true;
    }
  }

  const out: Record<string, WebDirSource[]> = {};
  for (const [item, list] of [...sources].sort((a, b) => a[0] - b[0])) out[String(item)] = list;
  return {
    version: 1,
    itemRate: rate,
    worlds: worldNames,
    areas,
    monsters,
    quests,
    items: out,
    events: events.map((line) => ({ item: line.item, raw: line.probability, minLevel: line.minLevel, maxLevel: line.maxLevel })),
    hidden: [...hidden].sort((a, b) => a - b),
  };
}

export const directoryStage: Stage = {
  name: KIND,
  async run(ctx: StageContext) {
    if (!matchesOnly(KIND, ctx.only)) return;
    const resource = ctx.resource;
    if (resource === undefined || !existsSync(path.join(resource, 'propMoverEx.inc'))) {
      ctx.report.warn(KIND, resource ?? 'Resource', 'no server Resource folder (--resource or FLYFF_RESOURCE), so there is no item directory');
      return;
    }
    try {
      const catalog = buildItemDirectory(resourceFolder(resource), (source, message) => ctx.report.warn(KIND, source, message));
      const bytes = new TextEncoder().encode(JSON.stringify(catalog));
      await ctx.writer.write(ITEM_DIRECTORY_KEY, bytes, 'Resource/propMoverEx.inc');
      ctx.report.ok(KIND, 'Resource/propMoverEx.inc', 0, bytes.length);
      const sold = new TextEncoder().encode(JSON.stringify(shopSoldIds(catalog.items)));
      await ctx.writer.write(SHOP_SOLD_KEY, sold, 'Resource/character.inc');
      ctx.report.ok(KIND, 'Resource/character.inc', 0, sold.length);
    } catch (error) {
      ctx.report.fail(KIND, error instanceof FormatError ? error.file : 'Resource', error);
    }
  },
};
