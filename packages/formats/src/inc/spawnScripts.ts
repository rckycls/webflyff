// custom (owner 2026-12-02, the Item Directory): the World's other ways of putting a monster into the game, besides the
// .rgn respawn rows (world/respawns.ts). The directory leaves out a monster none of them reaches: one only a GM or a GM event
// brings (`/createmonster`, EventMonster.lua's event bosses, an Event.lua spawn).
//
//   propMoverEx.inc        the AI block's `Summon (%) (num) (MoverID)`    ProjectLux.cpp:195 (AICMD_SUMMON)
//   randomeventmonster.inc CRangdaController::LoadScript                  Source/WORLDSERVER/rangda.cpp
//   PartyDungeon.lua       AddDungeon( world ) ... SetMonster( type, mover, red, x, y, z )   the party instance dungeons
//   RunDungeon.lua         AddRunDungeon( world ) ... SetAdminOnly ... SetMonster( ... )    custom, the run dungeons
//   SecretRoom.lua         AddMonster( type, mover, num, red, x1, z1, x2, z2, ... )         the Secret Room's monsters
//
// The .lua files are Lua, not CScript: they are read line by line here, with `--` comments and `--[[ ]]` blocks left out.

import { ScriptReader } from '../script/cscript';
import { skipToClose, walkAiBlock } from './dropScripts';
import type { ScriptWarn } from './dropScripts';
import { FormatError } from '../errors';

function lenient(r: ScriptReader, what: string, warn?: ScriptWarn): number {
  try {
    return r.number(what);
  } catch (error) {
    if (!(error instanceof FormatError) || !/is not a #define/.test(error.message)) throw error;
    warn?.(error.message);
    return 0;
  }
}

/**
 * propMoverEx.inc: what each mover summons in battle (`m_nSummID`; one per mover, the last `Summon` read wins), by mover id.
 * Only the AI blocks' `#battle` sections are looked into (walkAiBlock, as the World reads them); the rest is read past.
 */
export function readMoverSummons(
  text: string, defines: ReadonlyMap<string, number>, file = 'propMoverEx.inc', warn?: ScriptWarn,
): Map<number, number> {
  const r = new ScriptReader(text, defines, new Map(), {
    file, reader: 'readMoverSummons', cppRef: 'Source/_Common/ProjectLux.cpp:195 AICMD_SUMMON',
  });
  const summons = new Map<number, number>();
  for (let id = r.done() ? undefined : lenient(r, 'a mover id', warn); id !== undefined;
    id = r.done() ? undefined : lenient(r, 'a mover id', warn)) {
    r.token("'{'");
    for (let tok = r.token('a statement'); !(tok.kind === 'symbol' && tok.text === '}'); tok = r.token('a statement')) {
      if (tok.text.toLowerCase() === 'ai') {
        walkAiBlock(r, (section, word) => {
          if (section.toLowerCase() !== '#battle' || word.text.toLowerCase() !== 'summon') return;
          lenient(r, 'the summon chance', warn);
          lenient(r, 'the summon count', warn);
          const mover = lenient(r, 'the summoned mover', warn);
          if (mover > 0) summons.set(id, mover);
        });
      } else if (tok.text === 'randomItem') {
        r.token("'{'");
        skipToClose(r);
      }
    }
  }
  return summons;
}

/** One place a random event monster (Rangda) may stand; it stands at one of them at a time and moves on. */
export interface RoamSpot {
  world: number;
  x: number;
  z: number;
}

/** randomeventmonster.inc: each monster's spots (`vRangda { world x y z ... }`), by mover id. */
export function readRandomEventMonsters(
  text: string, defines: ReadonlyMap<string, number>, file = 'randomeventmonster.inc', warn?: ScriptWarn,
): Map<number, RoamSpot[]> {
  const r = new ScriptReader(text, defines, new Map(), {
    file, reader: 'readRandomEventMonsters', cppRef: 'Source/WORLDSERVER/rangda.cpp CRangdaController::LoadScript',
  });
  const out = new Map<number, RoamSpot[]>();
  for (let id = r.done() ? undefined : lenient(r, 'a mover id', warn); id !== undefined;
    id = r.done() ? undefined : lenient(r, 'a mover id', warn)) {
    const spots = out.get(id) ?? [];
    out.set(id, spots);
    r.token("'{'");
    for (let tok = r.token('a subject'); !(tok.kind === 'symbol' && tok.text === '}'); tok = r.token('a subject')) {
      if (tok.text === 'vRangda') {
        r.token("'{'");
        for (;;) {
          const next = r.token('a world or }');
          if (next.kind === 'symbol' && next.text === '}') break;
          r.unread();
          const world = lenient(r, 'the world', warn);
          const x = r.float('x');
          r.float('y');
          const z = r.float('z');
          spots.push({ world, x, z });
        }
      } else {
        r.number(`${tok.text}'s value`);
      }
    }
  }
  return out;
}

/** A Lua file without its comments. */
function luaLines(text: string): string[] {
  return text.replace(/--\[(=*)\[[\s\S]*?\]\1\]/g, '').split(/\r?\n/).map((line) => line.replace(/--.*$/, ''));
}

/** A monster a dungeon script places: the mover's `MI_*` name and where. */
export interface ScriptMonster {
  mover: string;
  x: number;
  z: number;
  /** How many at a time (SecretRoom.lua's count; 1 for a dungeon's SetMonster line). */
  count: number;
}

/** A dungeon of PartyDungeon.lua or RunDungeon.lua: its world's `WI_*` name, its monsters, and whether only GMs enter. */
export interface ScriptDungeon {
  world: string;
  adminOnly: boolean;
  monsters: ScriptMonster[];
}

const NUM = '(-?[\\d.]+)';

/**
 * PartyDungeon.lua (`AddDungeon`) and RunDungeon.lua (`AddRunDungeon`, `SetAdminOnly( true )`): each dungeon's monsters
 * (`SetMonster( type, "MI_*", red, x, y, z )`). A line whose mover is not a quoted name (the files' own templates) is left out.
 */
export function readDungeonScript(text: string): ScriptDungeon[] {
  const dungeons: ScriptDungeon[] = [];
  let current: ScriptDungeon | null = null;
  const add = new RegExp(`^\\s*Add(?:Run)?Dungeon\\s*\\(\\s*"(\\w+)"\\s*\\)`);
  const admin = /^\s*SetAdminOnly\s*\(\s*(true|false)\s*\)/;
  const monster = new RegExp(`^\\s*SetMonster\\s*\\(\\s*\\w+\\s*,\\s*"(MI_\\w+)"\\s*,\\s*\\w+\\s*,\\s*${NUM}\\s*,\\s*${NUM}\\s*,\\s*${NUM}\\s*\\)`);
  for (const line of luaLines(text)) {
    let m = add.exec(line);
    if (m !== null) {
      current = { world: m[1]!, adminOnly: false, monsters: [] };
      dungeons.push(current);
      continue;
    }
    if (current === null) continue;
    m = admin.exec(line);
    if (m !== null) {
      current.adminOnly = m[1] === 'true';
      continue;
    }
    m = monster.exec(line);
    if (m !== null) current.monsters.push({ mover: m[1]!, x: Number(m[2]), z: Number(m[4]), count: 1 });
  }
  return dungeons;
}

/** SecretRoom.lua: its monsters (`AddMonster( type, "MI_*", num, red, x1, z1, x2, z2, ... )`), at the middle of their box. */
export function readSecretRoomMonsters(text: string): ScriptMonster[] {
  const out: ScriptMonster[] = [];
  const monster = new RegExp(`^\\s*AddMonster\\s*\\(\\s*\\w+\\s*,\\s*"(MI_\\w+)"\\s*,\\s*${NUM}\\s*,\\s*\\w+\\s*,\\s*${NUM}\\s*,\\s*${NUM}\\s*,\\s*${NUM}\\s*,\\s*${NUM}`);
  for (const line of luaLines(text)) {
    const m = monster.exec(line);
    if (m === null) continue;
    const [x1, z1, x2, z2] = [Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])];
    out.push({ mover: m[1]!, count: Number(m[2]), x: (x1 + x2) / 2, z: (z1 + z2) / 2 });
  }
  return out;
}

/** A quest's monsters and the world they stand in (its `WI_*` name or number, as written). */
export interface QuestSpawn {
  quest: string;
  world: string;
  monsters: ScriptMonster[];
}

/** A C-style script without its comments (line comments and block comments). */
function cLines(text: string): string[] {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').split(/\r?\n/).map((line) => line.replace(/\/\/.*$/, ''));
}

/**
 * propPartyQuest.inc (CProject::LoadPropPartyQuest, Source/_Common/Project.cpp:1298): each party quest's `World = ...` and
 * its `Wormon { MI_*, x, y, z ... }` monsters, which the World puts in that world when a party starts the quest.
 */
export function readPartyQuestSpawns(text: string): QuestSpawn[] {
  const out: QuestSpawn[] = [];
  let current: QuestSpawn | null = null;
  let inWormon = false;
  const monster = new RegExp(`^\\s*(MI_\\w+)\\s*,\\s*${NUM}\\s*,\\s*${NUM}\\s*,\\s*${NUM}`);
  for (const line of cLines(text)) {
    const quest = /^\s*(QUEST_\w+)\s*$/.exec(line);
    if (quest !== null) {
      current = { quest: quest[1]!, world: '', monsters: [] };
      out.push(current);
      inWormon = false;
      continue;
    }
    if (current === null) continue;
    const world = /^\s*World\s*=\s*(\w+)/.exec(line);
    if (world !== null) current.world = world[1]!;
    else if (/^\s*Wormon\s*$/.test(line)) inWormon = true;
    else if (inWormon) {
      const m = monster.exec(line);
      if (m !== null) current.monsters.push({ mover: m[1]!, x: Number(m[2]), z: Number(m[4]), count: 1 });
      if (line.includes('}')) inWormon = false;
    }
  }
  return out;
}

/**
 * propGuildQuest.inc (CGuildQuestProcessor, Source/_Common/guildquest.cpp): each guild quest's boss (`Wormon = MI_*`) at its
 * `Position = x, y, z` in its `World`. The World runs guild quests only with WORMON in WorldServer.ini.
 */
export function readGuildQuestSpawns(text: string): QuestSpawn[] {
  const out: QuestSpawn[] = [];
  let current: (QuestSpawn & { boss?: string; at?: [number, number] }) | null = null;
  const flush = (): void => {
    if (current?.boss !== undefined && current.at !== undefined) current.monsters.push({ mover: current.boss, x: current.at[0], z: current.at[1], count: 1 });
    if (current !== null) out.push({ quest: current.quest, world: current.world, monsters: current.monsters });
  };
  const position = new RegExp(`^\\s*Position\\s*=\\s*${NUM}\\s*,\\s*${NUM}\\s*,\\s*${NUM}`);
  for (const line of cLines(text)) {
    const quest = /^\s*(QUEST_\w+)\s*$/.exec(line);
    if (quest !== null) {
      flush();
      current = { quest: quest[1]!, world: '', monsters: [] };
      continue;
    }
    if (current === null) continue;
    const world = /^\s*World\s*=\s*(\w+)/.exec(line);
    const boss = /^\s*Wormon\s*=\s*(MI_\w+)/.exec(line);
    const at = position.exec(line);
    if (world !== null) current.world = world[1]!;
    if (boss !== null) current.boss = boss[1]!;
    if (at !== null) current.at = [Number(at[1]), Number(at[3])];
  }
  flush();
  return out;
}
