// custom (owner 2026-12-23, "GM Panel"): what the panel offers and the chat lines it sends. Nothing here touches the DOM
// (test/gmPanelRules.test.ts). The World checks each line again: /gmedit and /gmstat are its own commands
// (WORLDSERVER/GmEdit.cpp, GmEditRules.h, outer repo patches/2026-12-23-gm-panel.patch); the rest are Neuz's.
//
//   /gmedit <item> <upgrade> <element> <element level> <sockets> <a card a socket> <jewels> <the jewels>
//           -1 for the upgrade, the element, the sockets or the jewels leaves that part as it is
//   /gmstat <item> [<stat> <amount>] x 0 to 3
//   /gmmake <item>   (owner 2026-12-26) a level 120+ set piece made Extreme Armor, a weapon made its Ultimate form

import type { WebItemProp, WebMover, WebUltimate } from '@flyffweb/formats';
import { awakeningOption, awakeningOptionCount } from '@flyffweb/protocol';
import type { InventoryItem } from '@flyffweb/protocol';
import { commandAllowed, isEventGm, isGameMaster } from '../authorization';
import { CHAT_COMMANDS } from '../hud/chatCommandTable';
import { DIAMOND, EX_MAX_OPTION, EX_PLAIN_MAX, isExArmor, isExPiece } from '../items/exArmorRules';
import { isUltimate } from '../items/ultimateRules';
import { IK3_WINGCARD, MAX_PIERCING_WING_CAPE, isWingCapeId } from '../items/wingCards';

// ---- who sees what -------------------------------------------------------------------------------------------------

/** The Start menu's line and the window: game masters and Event GMs. */
export const seesGmPanel = (authorization: number): boolean => isGameMaster(authorization) || isEventGm(authorization);

/** Whether the account may use a command, by its long name. */
export function mayUse(authorization: number, name: string): boolean {
  const command = CHAT_COMMANDS.find((each) => each.names[0] === name);
  return command !== undefined && commandAllowed(authorization, command);
}

export type GmTab = 'create' | 'edit' | 'monsters' | 'tools' | 'drops';
/** AUTH_ADMINISTRATOR, the one letter the website takes for the VIP Drops (vipdrops/siteDrops.ts). */
const ADMINISTRATOR = 'P'.charCodeAt(0);

/** The tabs an account has: those with something in them. */
export function gmTabs(authorization: number): GmTab[] {
  const tabs: GmTab[] = [];
  if (mayUse(authorization, 'createitem')) tabs.push('create');
  if (mayUse(authorization, 'gmedit') || mayUse(authorization, 'gmstat')) tabs.push('edit');
  if (mayUse(authorization, 'createnpc')) tabs.push('monsters');
  if (seesGmPanel(authorization)) tabs.push('tools');
  if (authorization === ADMINISTRATOR) tabs.push('drops');
  return tabs;
}

// ---- numbers -------------------------------------------------------------------------------------------------------

/** A typed amount held to `min`..`max`; `min` for no number. */
export function clampAmount(text: string, min: number, max: number): number {
  const n = Math.trunc(Number(text.replace(/[,\s]/g, '')));
  return text.trim() === '' || !Number.isFinite(n) ? min : Math.max(min, Math.min(max, n));
}

// ---- Create --------------------------------------------------------------------------------------------------------

/** IK3_VIRTUAL, IK3_EGG, II_PET_EGG: /createitem makes no virtual item, and of the eggs only the pet egg. */
const IK3_VIRTUAL = 10, IK3_EGG = 120, II_PET_EGG = 21029;
export const canCreate = (prop: WebItemProp): boolean =>
  prop.kind3 !== IK3_VIRTUAL && (prop.kind3 !== IK3_EGG || prop.id === II_PET_EGG);

/** The most of one item a press makes (the World keeps the count in a short). */
export const MAX_CREATE = 9999;
export const createLine = (itemId: number, count: number): string => `/createitem ${itemId} ${Math.max(1, Math.min(MAX_CREATE, count))}`;

// ---- Edit item -----------------------------------------------------------------------------------------------------

const IK2_WEAPON_DIRECT = 2, IK2_WEAPON_MAGIC = 3, IK2_ARMOR = 7, IK2_ARMORETC = 8;
const IK3_SHIELD = 16, IK3_SUIT = 18, IK3_SOCKETCARD = 62, IK3_SOCKETCARD2 = 63, IK3_PET = 100;
const COLLECTOR = 26452;
/** `GetRandomOptionKind`: the parts with an awakening or a blessing. */
const STAT_PARTS: ReadonlySet<number> = new Set([2, 10, 11, 4, 5, 6, 27, 8, 26, 28, 29]);

/** What can be set on an item. */
export interface EditRules {
  /** The upgrade, from `minOption` to `maxOption`; `maxOption` -1: none. */
  minOption: number;
  maxOption: number;
  element: boolean;
  /** 0: none. */
  maxSockets: number;
  /** The `kind3` of the cards its sockets take. */
  cardKind: number;
  /** How many jewels it holds at an upgrade; 0 for none. */
  jewelSlots(option: number): number;
  /** An EX piece takes the Diamond's jewels only. */
  diamondOnly: boolean;
  stats: boolean;
}

/** `accessory`: the item is in the accessory table (`itemEtc.accessories`). */
export function editRules(prop: WebItemProp, item: InventoryItem, accessory: boolean): EditRules {
  const weapon = prop.kind2 === IK2_WEAPON_DIRECT || prop.kind2 === IK2_WEAPON_MAGIC;
  const ex = isExArmor(item, prop);
  const suit = prop.kind3 === IK3_SUIT;
  const cape = isWingCapeId(prop.id);
  const maxOption = prop.id === COLLECTOR ? 5 : accessory ? 20 : ex ? EX_MAX_OPTION
    : weapon || prop.kind2 === IK2_ARMOR || prop.kind2 === IK2_ARMORETC ? EX_PLAIN_MAX : -1;
  const jewelSlots = (option: number): number => {
    if (ex) return option >= EX_MAX_OPTION ? 2 : 1;
    return isUltimate(prop) ? Math.max(0, Math.min(5, option - 5)) : 0;
  };
  return {
    minOption: ex ? EX_PLAIN_MAX : 0, maxOption, element: suit || weapon,
    maxSockets: suit ? 4 : cape ? MAX_PIERCING_WING_CAPE : weapon || prop.kind3 === IK3_SHIELD ? 10 : 0,
    cardKind: suit ? IK3_SOCKETCARD : cape ? IK3_WINGCARD : IK3_SOCKETCARD2,
    jewelSlots, diamondOnly: ex,
    stats: STAT_PARTS.has(prop.part) || prop.kind3 === IK3_PET,
  };
}

/**
 * Custom (owner 2026-12-26, "Admin Panel ingame should be able to make ex armors and ultimate weapons"): what /gmmake turns an
 * item into, or null for nothing. A set piece of level 120+ not yet Extreme becomes Extreme Armor (the World puts it at +10 if
 * it is under it and opens its jewel slot, so the upgrade then goes on to +15). A general or unique weapon becomes its
 * Ultimate form: the item `dwReferTarget1` names, at most two steps on (general, unique, Ultimate; the World's `CGmEdit::Make`).
 */
export type GmMake = { kind: 'extreme' } | { kind: 'ultimate'; itemId: number };
const IK1_WEAPON = 1, MAKE_STEPS = 2;

export function makeOf(prop: WebItemProp, item: InventoryItem, inSet: boolean, props: ReadonlyMap<number, WebItemProp>): GmMake | null {
  if (isExPiece(prop, inSet)) return isExArmor(item, prop) ? null : { kind: 'extreme' };
  let form: WebItemProp | undefined = prop;
  for (let i = 0; i < MAKE_STEPS && form !== undefined && form.kind1 === IK1_WEAPON && !isUltimate(form); i++) {
    const next: number = form.referTarget1 ?? 0;
    // no next item named: NULL_ID, which the data keeps as -1, 0xffffffff or nothing
    if (next <= 0 || next === 0xffffffff) return null;
    form = props.get(next);
  }
  return form !== undefined && form !== prop && form.kind1 === IK1_WEAPON && isUltimate(form) ? { kind: 'ultimate', itemId: form.id } : null;
}

export const makeLine = (objectId: number): string => `/gmmake ${objectId}`;

/** Whether the account can set anything on the item. */
export function editable(rules: EditRules, canEdit: boolean, canStat: boolean): boolean {
  return (canEdit && (rules.maxOption >= 0 || rules.element || rules.maxSockets > 0)) || (canStat && rules.stats);
}

/** `SAI79::ePropType`, and the level's top (`GetMaxAttributeEnchantSize`). */
export const ELEMENTS: ReadonlyArray<{ id: number; name: string }> = [
  { id: 0, name: 'None' }, { id: 1, name: 'Fire' }, { id: 2, name: 'Water' }, { id: 3, name: 'Electricity' }, { id: 4, name: 'Wind' },
  { id: 5, name: 'Earth' },
];
export const MAX_ELEMENT = 20;

/** The stats /sro takes, in the order they are listed, with short names. */
export const GM_STATS: ReadonlyArray<{ dst: number; name: string }> = [
  { dst: 1, name: 'STR' }, { dst: 4, name: 'STA' }, { dst: 2, name: 'DEX' }, { dst: 3, name: 'INT' },
  { dst: 83, name: 'Attack' }, { dst: 26, name: 'DEF' }, { dst: 9, name: 'Critical chance' }, { dst: 77, name: 'Critical damage' },
  { dst: 24, name: 'Attack speed' }, { dst: 75, name: 'Casting speed' }, { dst: 11, name: 'Speed' },
  { dst: 35, name: 'Max HP' }, { dst: 36, name: 'Max MP' }, { dst: 37, name: 'Max FP' },
];
export const MAX_STATS = 3;
/** What an item keeps of an amount: 9 bits and a sign. */
export const MAX_STAT = 511;

export interface GmStat { dst: number; adj: number }

/** An item as the panel sets it. The cards and jewels are the filled ones, first to last. */
export interface ItemEdit {
  option: number;
  element: number;
  elementLevel: number;
  sockets: number;
  cards: number[];
  jewels: number[];
  stats: GmStat[];
}

/** The item as it is. */
export function editOf(item: InventoryItem): ItemEdit {
  const raw = item.randomOption ?? 0n;
  const stats: GmStat[] = [];
  for (let i = 0; i < awakeningOptionCount(raw); i++) {
    const option = awakeningOption(raw, i);
    if (option !== null) stats.push(option);
  }
  return {
    option: item.abilityOption ?? 0, element: item.resist ?? 0, elementLevel: item.resistOption ?? 0,
    sockets: item.piercing?.length ?? 0, cards: (item.piercing ?? []).filter((id) => id !== 0),
    jewels: (item.ultimate ?? []).filter((id) => id !== 0), stats,
  };
}

/** `edit` held to what the item takes: each number in its range, no more cards or jewels than there is room for. */
export function heldEdit(edit: ItemEdit, rules: EditRules): ItemEdit {
  const option = rules.maxOption < 0 ? edit.option : Math.max(rules.minOption, Math.min(rules.maxOption, edit.option));
  const sockets = Math.max(0, Math.min(rules.maxSockets, edit.sockets));
  const element = rules.element ? edit.element : 0;
  return {
    option, sockets, element,
    elementLevel: element === 0 ? 0 : Math.max(1, Math.min(MAX_ELEMENT, edit.elementLevel)),
    cards: edit.cards.slice(0, sockets), jewels: edit.jewels.slice(0, rules.jewelSlots(option)),
    stats: edit.stats.filter((stat) => stat.adj !== 0).slice(0, MAX_STATS)
      .map(({ dst, adj }) => ({ dst, adj: Math.max(-MAX_STAT, Math.min(MAX_STAT, adj)) })),
  };
}

const same = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((n, i) => n === b[i]);
const flat = (stats: readonly GmStat[]): number[] => stats.flatMap(({ dst, adj }) => [dst, adj]);

/** The lines that turn the item into `edit`: none when it already is so, else one for its make and one for its stats. */
export function editLines(item: InventoryItem, rules: EditRules, edit: ItemEdit, canEdit: boolean, canStat: boolean): string[] {
  const before = editOf(item);
  const after = heldEdit(edit, rules);
  const lines: string[] = [];
  if (canEdit) {
    const option = rules.maxOption >= 0 && after.option !== before.option;
    const element = rules.element && (after.element !== before.element || after.elementLevel !== before.elementLevel);
    const sockets = rules.maxSockets > 0 && (after.sockets !== before.sockets || !same(after.cards, before.cards));
    const jewels = !same(after.jewels, before.jewels);
    if (option || element || sockets || jewels) {
      const words = [
        option ? after.option : -1,
        ...(element ? [after.element, after.elementLevel] : [-1, 0]),
        ...(sockets ? [after.sockets, ...padded(after.cards, after.sockets)] : [-1]),
        ...(jewels ? [after.jewels.length, ...after.jewels] : [-1]),
      ];
      lines.push(`/gmedit ${item.objectId} ${words.join(' ')}`);
    }
  }
  if (canStat && rules.stats && !same(flat(after.stats), flat(before.stats))) {
    lines.push(['/gmstat', item.objectId, ...flat(after.stats)].join(' '));
  }
  return lines;
}

const padded = (ids: readonly number[], length: number): number[] => Array.from({ length }, (_, i) => ids[i] ?? 0);

/** The cards of a kind, by name. */
export function cardsOf(itemProps: ReadonlyMap<number, WebItemProp>, kind: number): WebItemProp[] {
  return [...itemProps.values()].filter((prop) => prop.kind3 === kind && prop.name.trim() !== '')
    .sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
}

/** A jewel that can be set: its item, its gem, its stat and what one of it gives. */
export interface GmJewel { ability: number; gem: number; dst: number; value: number }

/** The gems the jewels are of, the best first (owner 2026-12-26: the chooser shows one gem's jewels, a cell a stat). */
export const gemsOf = (jewels: readonly GmJewel[]): number[] => [...new Set(jewels.map(({ gem }) => gem))].sort((a, b) => a - b);

/** The jewels, the best gem first in each stat. */
export function jewelsOf(ultimate: WebUltimate | undefined, diamondOnly: boolean): GmJewel[] {
  return (ultimate?.abilities ?? []).flatMap(({ dst, jewels }) => jewels
    .map(({ jewel, ability, values }) => ({ ability, gem: jewel, dst, value: values[0] ?? 0 }))
    .filter(({ gem }) => !diamondOnly || gem === DIAMOND)
    .sort((a, b) => a.gem - b.gem));
}

// ---- Monsters ------------------------------------------------------------------------------------------------------

/** The `AII_*` kinds /createnpc makes: MONSTER, CLOCKWORKS, BIGMUSCLE, KRRR, BEAR, METEONYKER. */
const SPAWN_AI: ReadonlySet<number> = new Set([2, 4, 6, 7, 8, 10]);
export const MAX_SPAWN = 100;
/** Whether a mover's `AII_*` kind is a monster's, the ones /rmvnpc removes (GmMonsterAi): not a shop's NPC, not a pet. */
export const isMonsterAi = (ai: number | undefined): boolean => ai !== undefined && (SPAWN_AI.has(ai) || ai >= 100);

export interface MonsterEntry { id: number; name: string; level: number; rank: number; lower: string }

/** The monsters that can be made, by level then name. */
export function monsterIndex(movers: ReadonlyMap<number, WebMover>): MonsterEntry[] {
  return [...movers.values()]
    .filter((mover) => SPAWN_AI.has(mover.ai) && mover.index !== 0 && !/^[\s0=*-]*$/.test(mover.name))
    .map(({ index, name, level, rank }) => ({ id: index, name: name.trim(), level, rank, lower: name.trim().toLowerCase() }))
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name) || a.id - b.id);
}

/** Those whose name holds the words, or whose id or level is the number typed; all of them for no words. */
export function searchMonsters(index: readonly MonsterEntry[], query: string): MonsterEntry[] {
  const q = query.trim().toLowerCase();
  if (q === '') return [...index];
  if (/^\d+$/.test(q)) return index.filter((entry) => entry.id === Number(q) || entry.level === Number(q));
  return index.filter((entry) => entry.lower.includes(q));
}

export const spawnLine = (id: number, count: number, aggressive: boolean): string =>
  `/createnpc ${id} ${Math.max(1, Math.min(MAX_SPAWN, count))} ${aggressive ? 1 : 0}`;
export const removeLine = (objectId: number): string => `/rmvnpc ${objectId}`;

// ---- GM tools ------------------------------------------------------------------------------------------------------

/** A job /level sets, with the levels the World takes for it (defineJob.h: 1-15, 16-60, 61-120, Master 60-120, Hero 121-129). */
export interface GmJob { job: number; name: string; min: number; max: number; line(level: number): string }

/** JOB_KNIGHT, JOB_KNIGHT_MASTER, JOB_KNIGHT_HERO, 8 jobs from each, of the same names: /level tells them apart by a 1 or 2 at its end. */
const PROFESSIONAL = 6, MASTER = 16, HERO = 24, JOBS = 8;

/** Every job, in order. */
export function gmJobs(jobs: ReadonlyArray<{ title?: string }>): GmJob[] {
  const of = (job: number, name: string, min: number, max: number, legend: string): GmJob => ({
    job, name, min, max, line: (level) => `/level ${jobs[job]?.title ?? ''} ${Math.max(min, Math.min(max, level))}${legend}`,
  });
  const title = (job: number): string => jobs[job]?.title ?? '';
  const each = (first: number, prefix: string, min: number, max: number, legend: string): GmJob[] =>
    Array.from({ length: JOBS }, (_, i) => of(first + i, `${prefix}${title(first + i)}`, min, max, legend));
  return [
    of(0, title(0), 1, 15, ''),
    ...[1, 2, 3, 4].map((job) => of(job, title(job), 16, 60, '')),
    ...each(PROFESSIONAL, '', 61, 120, ''), ...each(MASTER, 'Master ', 60, 120, ' 1'), ...each(HERO, 'Hero ', 121, 129, ' 2'),
  ].filter(({ job }) => title(job) !== '');
}

/** Penya in one press: what a character can hold (an int). */
export const MAX_PENYA = 2_100_000_000;
export const penyaLine = (amount: number): string => `/getgold ${Math.max(1, Math.min(MAX_PENYA, amount))}`;

/** A player's name as typed, or null when it is none (letters and digits only, so it can't add words to the line). */
export function playerName(text: string): string | null {
  const name = text.trim();
  return /^[^\s"/\\]{1,32}$/.test(name) ? name : null;
}
export const teleportLine = (name: string): string => `/teleport ${name}`;
export const summonLine = (name: string): string => `/summon ${name}`;

/** An announcement's one line, or null for none. */
export function announceLine(text: string): string | null {
  const words = text.replace(/\s+/g, ' ').trim();
  return words === '' ? null : `/system ${words}`;
}
