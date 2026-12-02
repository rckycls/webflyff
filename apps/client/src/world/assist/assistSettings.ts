// custom (owner 2026-12-02): Advance Assist (docs/superpowers/specs/2026-12-02-advance-assist-design.md, section 8). The
// control window's settings, one set per support character (an Assist and a Ringmaster keep their own), in localStorage
// under `flyffweb.assist.<supportPlayerId>`; skills by skill id (not slot), items by prop index. The support account's
// name is remembered per main character (`flyffweb.assist.account.<mainPlayerId>`); its password never is.

import { BELOW } from '../autoplay/settings';
import type { PotionRow } from '../autoplay/settings';

export type AssistTarget = 'main' | 'party' | 'self';

/** One skill of a setup: on or off, cast on whom. The list's order is the priority. */
export interface AssistSkillRow {
  skill: number;
  on: boolean;
  target: AssistTarget;
}

export interface AssistSettings {
  version: 1;
  heal: {
    /** Heal the main below this percent of its HP; the party and the Assist itself below theirs. */
    mainBelow: number;
    partyBelow: number;
    selfBelow: number;
    /** Heal skill ids, at most 2: the first castable is used. */
    skills: number[];
    resurrect: boolean;
    resurrectParty: boolean;
  };
  /** Setup 1 / 2 / 3: the skill lists ("per-role configs", say Farm, Party, Boss). */
  setups: [AssistSkillRow[], AssistSkillRow[], AssistSkillRow[]];
  setup: 0 | 1 | 2;
  pots: { hp: PotionRow; mp: PotionRow };
}

export const MAX_ASSIST_HEALS = 2;
export const MAX_ASSIST_SKILLS = 16;
const STORE_KEY = 'flyffweb.assist.';
const ACCOUNT_KEY = 'flyffweb.assist.account.';

export function defaultAssistSettings(): AssistSettings {
  return {
    version: 1,
    heal: { mainBelow: 70, partyBelow: 50, selfBelow: 50, skills: [], resurrect: true, resurrectParty: false },
    setups: [[], [], []],
    setup: 0,
    pots: { hp: { itemIndex: 0, below: 50, on: true }, mp: { itemIndex: 0, below: 30, on: true } },
  };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isId = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0;
const TARGETS: ReadonlySet<string> = new Set(['main', 'party', 'self']);

function below(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(BELOW.max, Math.max(BELOW.min, Math.round(value / BELOW.step) * BELOW.step));
}

function potion(raw: unknown, fallback: PotionRow): PotionRow {
  if (!isObject(raw)) return { ...fallback };
  return {
    itemIndex: raw.itemIndex === 0 || isId(raw.itemIndex) ? raw.itemIndex : fallback.itemIndex,
    below: below(raw.below, fallback.below),
    on: typeof raw.on === 'boolean' ? raw.on : fallback.on,
  };
}

function skillRows(raw: unknown): AssistSkillRow[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  const rows: AssistSkillRow[] = [];
  for (const r of raw) {
    if (!isObject(r) || !isId(r.skill) || seen.has(r.skill)) continue;
    seen.add(r.skill);
    rows.push({ skill: r.skill, on: r.on !== false, target: typeof r.target === 'string' && TARGETS.has(r.target) ? r.target as AssistTarget : 'main' });
    if (rows.length === MAX_ASSIST_SKILLS) break;
  }
  return rows;
}

/** Any stored value made safe: bad or missing fields take their defaults, percents their steps, lists their limits. */
export function clampAssistSettings(raw: unknown): AssistSettings {
  const d = defaultAssistSettings();
  if (!isObject(raw)) return d;
  const heal = isObject(raw.heal) ? raw.heal : {};
  const setups = Array.isArray(raw.setups) ? raw.setups : [];
  const heals = Array.isArray(heal.skills) ? [...new Set(heal.skills.filter(isId))].slice(0, MAX_ASSIST_HEALS) : [];
  const pots = isObject(raw.pots) ? raw.pots : {};
  return {
    version: 1,
    heal: {
      mainBelow: below(heal.mainBelow, d.heal.mainBelow),
      partyBelow: below(heal.partyBelow, d.heal.partyBelow),
      selfBelow: below(heal.selfBelow, d.heal.selfBelow),
      skills: heals,
      resurrect: typeof heal.resurrect === 'boolean' ? heal.resurrect : d.heal.resurrect,
      resurrectParty: typeof heal.resurrectParty === 'boolean' ? heal.resurrectParty : d.heal.resurrectParty,
    },
    setups: [skillRows(setups[0]), skillRows(setups[1]), skillRows(setups[2])],
    setup: raw.setup === 1 || raw.setup === 2 ? raw.setup : 0,
    pots: { hp: potion(pots.hp, d.pots.hp), mp: potion(pots.mp, d.pots.mp) },
  };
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

/** The skill rows of the setup in use. */
export function activeSkills(s: AssistSettings): AssistSkillRow[] {
  return s.setups[s.setup];
}
