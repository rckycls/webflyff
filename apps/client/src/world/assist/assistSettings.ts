// custom (owner 2026-12-02): Advance Assist (docs/superpowers/specs/2026-12-02-advance-assist-design.md, section 8). The
// control window's settings, one set per support character (an Assist and a Ringmaster keep their own), in localStorage
// under `flyffweb.assist.<supportPlayerId>`; skills by skill id (not slot), items by prop index. The support account's
// name is remembered per main character (`flyffweb.assist.account.<mainPlayerId>`); its password never is.
//
// custom (owner 2026-12-07): Advance Assist 2 (docs/2026-12-07-advance-assist-2.md). Version 2: the buffs each "on me"
// (the main) and "on the Assist", in order; the heals of the main and the Assist only (Heal, Gvur Tialla, and Circle
// Healing / Heal Rain off by default); the full rebuff every 15, 30 or 60 minutes; the follow distance; the three task bar
// skills; the Items tab's rows (HP, MP or FP below a percent, or when its effect ends; all off by default); and named
// presets of all of it. A version 1 set is carried over (its setup in use becomes the buffs, its potions the items).
// The remembered login (`flyffweb.assist.login.<mainPlayerId>`) keeps the account and the hash CERTIFY sends
// (`hashPassword`), never the password, and only while the player ticked Remember.

import { BELOW } from '../autoplay/settings';

/** One buff of the Buffs tab: kept on the main ("on me"), on the Assist, both or neither. The list's order is the priority. */
export interface AssistBuffRow {
  skill: number;
  onMain: boolean;
  onSelf: boolean;
}

/** An item's auto-use rule: the Assist's own HP, MP or FP below the row's percent, or its effect gone. */
export type AssistItemRule = 'hp' | 'mp' | 'fp' | 'effect';

export interface AssistItemRow {
  itemIndex: number;
  on: boolean;
  rule: AssistItemRule;
  below: number;
}

/** A heal cast when the main's HP is below `below` percent. */
export interface AssistHealAt {
  on: boolean;
  below: number;
}

export interface AssistHeal {
  /** Heal (SI_ASS_HEAL_HEALING) on the main below `mainBelow`, then on the Assist below `selfBelow`. */
  heal: boolean;
  mainBelow: number;
  selfBelow: number;
  /** Resurrection on the main, before anything else. */
  resurrect: boolean;
  /** Gvur Tialla on the main below its own percent. */
  gvur: AssistHealAt;
  /** Circle Healing and Heal Rain (party heals, which reach the party members near the Assist too), when the main is low. */
  circle: AssistHealAt;
  rain: AssistHealAt;
}

export const REBUFF_MINUTES = [15, 30, 60] as const;
export type AssistRebuffMinutes = (typeof REBUFF_MINUTES)[number];

/** Everything a preset keeps. */
export interface AssistSetup {
  heal: AssistHeal;
  buffs: AssistBuffRow[];
  rebuffMin: AssistRebuffMinutes;
  /** The Assist follows when farther than this from the main (m). */
  followDistance: number;
  items: AssistItemRow[];
  /** Assist Skill 1, 2 and 3 of the task bar, by skill id (0 none). */
  slots: [number, number, number];
}

export interface AssistPreset {
  name: string;
  setup: AssistSetup;
}

export interface AssistSettings extends AssistSetup {
  version: 2;
  presets: AssistPreset[];
}

export const MAX_ASSIST_BUFFS = 32;
export const MAX_ASSIST_ITEMS = 12;
export const MAX_ASSIST_PRESETS = 8;
export const MAX_PRESET_NAME = 20;
export const FOLLOW_DISTANCE = { min: 2, max: 15, step: 1, fallback: 4 } as const;
const STORE_KEY = 'flyffweb.assist.';
const ACCOUNT_KEY = 'flyffweb.assist.account.';
const LOGIN_KEY = 'flyffweb.assist.login.';
const ITEM_RULES: ReadonlySet<string> = new Set(['hp', 'mp', 'fp', 'effect']);

function defaultSetup(): AssistSetup {
  return {
    heal: {
      heal: true, mainBelow: 70, selfBelow: 50, resurrect: true,
      gvur: { on: true, below: 40 }, circle: { on: false, below: 50 }, rain: { on: false, below: 50 },
    },
    buffs: [],
    rebuffMin: 30,
    followDistance: FOLLOW_DISTANCE.fallback,
    items: [],
    slots: [0, 0, 0],
  };
}

export function defaultAssistSettings(): AssistSettings {
  return { version: 2, ...defaultSetup(), presets: [] };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isId = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0;
const flag = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);

function below(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(BELOW.max, Math.max(BELOW.min, Math.round(value / BELOW.step) * BELOW.step));
}

function healAt(raw: unknown, fallback: AssistHealAt): AssistHealAt {
  if (!isObject(raw)) return { ...fallback };
  return { on: flag(raw.on, fallback.on), below: below(raw.below, fallback.below) };
}

function buffRows(raw: unknown): AssistBuffRow[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  const rows: AssistBuffRow[] = [];
  for (const r of raw) {
    if (!isObject(r) || !isId(r.skill) || seen.has(r.skill)) continue;
    seen.add(r.skill);
    rows.push({ skill: r.skill, onMain: r.onMain === true, onSelf: r.onSelf === true });
    if (rows.length === MAX_ASSIST_BUFFS) break;
  }
  return rows;
}

function itemRows(raw: unknown): AssistItemRow[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  const rows: AssistItemRow[] = [];
  for (const r of raw) {
    if (!isObject(r) || !isId(r.itemIndex) || seen.has(r.itemIndex)) continue;
    seen.add(r.itemIndex);
    const rule = typeof r.rule === 'string' && ITEM_RULES.has(r.rule) ? r.rule as AssistItemRule : 'hp';
    rows.push({ itemIndex: r.itemIndex, on: r.on === true, rule, below: below(r.below, 50) });
    if (rows.length === MAX_ASSIST_ITEMS) break;
  }
  return rows;
}

/** A version 1 set (round 1): its heal percents and Resurrect, its setup in use as the buffs, its potions as items. */
function fromVersion1(raw: Record<string, unknown>): Record<string, unknown> {
  const heal = isObject(raw.heal) ? raw.heal : {};
  const setups = Array.isArray(raw.setups) ? raw.setups : [];
  const setup = setups[raw.setup === 1 || raw.setup === 2 ? raw.setup : 0];
  const buffs = (Array.isArray(setup) ? setup : []).filter(isObject).map((r) => ({
    skill: r.skill,
    onMain: r.on !== false && (r.target === 'main' || r.target === 'party' || r.target === undefined),
    onSelf: r.on !== false && r.target === 'self',
  }));
  const pots = isObject(raw.pots) ? raw.pots : {};
  const items = (['hp', 'mp'] as const).map((rule) => ({ rule, row: pots[rule] })).filter(({ row }) => isObject(row) && isId(row.itemIndex))
    .map(({ rule, row }) => { const r = row as Record<string, unknown>; return { itemIndex: r.itemIndex, on: r.on === true, rule, below: r.below }; });
  return { heal: { mainBelow: heal.mainBelow, selfBelow: heal.selfBelow, resurrect: heal.resurrect }, buffs, items };
}

function clampSetup(raw: Record<string, unknown>): AssistSetup {
  const d = defaultSetup();
  const heal = isObject(raw.heal) ? raw.heal : {};
  const slots = Array.isArray(raw.slots) ? raw.slots : [];
  const slot = (i: number): number => (isId(slots[i]) ? slots[i] as number : 0);
  const distance = typeof raw.followDistance === 'number' && Number.isFinite(raw.followDistance)
    ? Math.min(FOLLOW_DISTANCE.max, Math.max(FOLLOW_DISTANCE.min, Math.round(raw.followDistance))) : d.followDistance;
  return {
    heal: {
      heal: flag(heal.heal, d.heal.heal),
      mainBelow: below(heal.mainBelow, d.heal.mainBelow),
      selfBelow: below(heal.selfBelow, d.heal.selfBelow),
      resurrect: flag(heal.resurrect, d.heal.resurrect),
      gvur: healAt(heal.gvur, d.heal.gvur),
      circle: healAt(heal.circle, d.heal.circle),
      rain: healAt(heal.rain, d.heal.rain),
    },
    buffs: buffRows(raw.buffs),
    rebuffMin: (REBUFF_MINUTES as readonly unknown[]).includes(raw.rebuffMin) ? raw.rebuffMin as AssistRebuffMinutes : d.rebuffMin,
    followDistance: distance,
    items: itemRows(raw.items),
    slots: [slot(0), slot(1), slot(2)],
  };
}

/** Any stored value made safe: bad or missing fields take their defaults, percents their steps, lists their limits. */
export function clampAssistSettings(raw: unknown): AssistSettings {
  if (!isObject(raw)) return defaultAssistSettings();
  const source = raw.version === 2 ? raw : fromVersion1(raw);
  const presets: AssistPreset[] = [];
  for (const p of Array.isArray(raw.presets) ? raw.presets : []) {
    if (!isObject(p) || typeof p.name !== 'string' || !isObject(p.setup)) continue;
    const name = presetName(p.name);
    if (name === '' || presets.some((q) => q.name === name)) continue;
    presets.push({ name, setup: clampSetup(p.setup) });
    if (presets.length === MAX_ASSIST_PRESETS) break;
  }
  return { version: 2, ...clampSetup(source), presets };
}

/** A preset's name as kept: trimmed, at most 20 characters. */
export function presetName(name: string): string {
  return name.trim().slice(0, MAX_PRESET_NAME);
}

/** A copy of the settings' setup part (what a preset keeps). */
export function setupOf(s: AssistSetup): AssistSetup {
  return clampSetup(JSON.parse(JSON.stringify({
    heal: s.heal, buffs: s.buffs, rebuffMin: s.rebuffMin, followDistance: s.followDistance, items: s.items, slots: s.slots,
  })) as Record<string, unknown>);
}

/** Saves the setup in use as preset `name` (replacing one of that name); false when the name is empty or the list full. */
export function savePreset(s: AssistSettings, name: string): boolean {
  const kept = presetName(name);
  if (kept === '') return false;
  const at = s.presets.findIndex((p) => p.name === kept);
  if (at < 0 && s.presets.length >= MAX_ASSIST_PRESETS) return false;
  const preset = { name: kept, setup: setupOf(s) };
  if (at >= 0) s.presets[at] = preset;
  else s.presets.push(preset);
  return true;
}

/** Puts preset `name`'s setup in use; false when there is none of that name. */
export function loadPreset(s: AssistSettings, name: string): boolean {
  const preset = s.presets.find((p) => p.name === name);
  if (preset === undefined) return false;
  Object.assign(s, setupOf(preset.setup));
  return true;
}

/**
 * custom (owner 2026-12-08, "Remove unconsumable items from Items tab"): Advance Assist 3. The items the Assist can use from
 * the main's page: IK2_REFRESHER 11, IK2_POTION 12 and IK2_FOOD 14 (Resource/defineItemkind.h); never a wearable.
 */
export const ASSIST_ITEM_KIND2: ReadonlySet<number> = new Set([11, 12, 14]);

export function assistItemUsable(prop: { kind2: number; part: number } | undefined): boolean {
  return prop !== undefined && prop.part < 0 && ASSIST_ITEM_KIND2.has(prop.kind2);
}

/** custom (owner 2026-12-08): Advance Assist 3: drops the Items tab's rows of items the Assist cannot use; true when any went. */
export function pruneItemRows(s: Pick<AssistSettings, 'items'>, usable: (itemIndex: number) => boolean): boolean {
  const kept = s.items.filter((row) => usable(row.itemIndex));
  if (kept.length === s.items.length) return false;
  s.items = kept;
  return true;
}

export function deletePreset(s: AssistSettings, name: string): void {
  s.presets = s.presets.filter((p) => p.name !== name);
}

/** The support character's settings, or the defaults when the store is missing, blocked or unreadable. */
export function loadAssistSettings(store: Pick<Storage, 'getItem'> | null, supportPlayerId: number): AssistSettings {
  try {
    const text = store?.getItem(STORE_KEY + supportPlayerId);
    return text ? clampAssistSettings(JSON.parse(text)) : defaultAssistSettings();
  } catch {
    return defaultAssistSettings();
  }
}

export function saveAssistSettings(store: Pick<Storage, 'setItem'> | null, supportPlayerId: number, s: AssistSettings): void {
  try {
    store?.setItem(STORE_KEY + supportPlayerId, JSON.stringify(s));
  } catch {
    // private window, full or blocked storage: the settings last this visit only
  }
}

/** The support account's name last used with this main, or ''. Never a password. */
export function loadAssistAccount(store: Pick<Storage, 'getItem'> | null, mainPlayerId: number): string {
  try {
    return store?.getItem(ACCOUNT_KEY + mainPlayerId) ?? '';
  } catch {
    return '';
  }
}

export function saveAssistAccount(store: Pick<Storage, 'setItem'> | null, mainPlayerId: number, account: string): void {
  try {
    store?.setItem(ACCOUNT_KEY + mainPlayerId, account);
  } catch {
    // as saveAssistSettings
  }
}

/** A remembered login: the account (trimmed, lower-cased, as CERTIFY sends it) and the hash CERTIFY carries. */
export interface SavedAssistLogin {
  account: string;
  hash: string;
}

/** `hashPassword`'s output: 32 lowercase hex digits. */
const HASH = /^[0-9a-f]{32}$/;

/** The remembered login for this main, or null (none, or not one this client wrote). */
export function loadAssistLogin(store: Pick<Storage, 'getItem'> | null, mainPlayerId: number): SavedAssistLogin | null {
  try {
    const text = store?.getItem(LOGIN_KEY + mainPlayerId);
    if (!text) return null;
    const raw: unknown = JSON.parse(text);
    if (!isObject(raw) || typeof raw.account !== 'string' || typeof raw.hash !== 'string') return null;
    const account = raw.account.trim().toLowerCase();
    if (account === '' || account.length > 32 || !HASH.test(raw.hash)) return null;
    return { account, hash: raw.hash };
  } catch {
    return null;
  }
}

export function saveAssistLogin(store: Pick<Storage, 'setItem'> | null, mainPlayerId: number, login: SavedAssistLogin): void {
  if (!HASH.test(login.hash)) return; // never anything but a hash
  try {
    store?.setItem(LOGIN_KEY + mainPlayerId, JSON.stringify({ account: login.account.trim().toLowerCase(), hash: login.hash }));
  } catch {
    // as saveAssistSettings
  }
}

export function forgetAssistLogin(store: Pick<Storage, 'removeItem'> | null, mainPlayerId: number): void {
  try {
    store?.removeItem(LOGIN_KEY + mainPlayerId);
  } catch {
    // as saveAssistSettings
  }
}
