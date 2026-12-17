// custom (owner 2026-12-01): the daily dungeon (docs/superpowers). Not in V15: the outer repo's
// patches/2026-12-01-daily-dungeon.patch adds the packets and snapshots to the World.
//
//   packet    PACKETTYPE_DUNGEON_LIST 0x8FFF0150, web client -> World: empty, asks for the list
//   packet    PACKETTYPE_DUNGEON_READY_CHECK 0x8FFF0151: u32 world id; owner 2026-12-06 BYTE difficulty (index in the list row)
//   packet    PACKETTYPE_DUNGEON_READY_ANSWER 0x8FFF0152: BYTE 1 ready, 0 not
//   packet    PACKETTYPE_DUNGEON_ENTER 0x8FFF0153: u32 world id; owner 2026-12-06 BYTE difficulty (solo; a party: its check's)
//   packet    PACKETTYPE_DUNGEON_RETURN 0x8FFF0154: empty
//   packet    PACKETTYPE_DUNGEON_LEAVE 0x8FFF0155: empty
//   packet    PACKETTYPE_DUNGEON_CHEST_PICK 0x8FFF0156: BYTE slot 0-3
//   packet    PACKETTYPE_DUNGEON_RANK 0x8FFF015B (owner 2026-12-16, the Rankings tab): u32 world id, BYTE difficulty; the
//             World ignores one within 500 ms of the player's last
//   packet    PACKETTYPE_DUNGEON_CHEST_PEEK 0x8FFF015E: BYTE slot 0-3 (owner 2026-12-16, chest peek)
//   snapshot  SNAPSHOTTYPE_DUNGEON_LIST 0x9A05, World -> web client, under the player's own id: BYTE count, then per
//             dungeon u32 world id, name, BYTE kind (0 daily, 1 weekly), WORD min level, WORD max level, BYTE min players,
//             BYTE max players, BYTE clears per reset, BYTE my clears, DWORD seconds to reset, (owner 2026-12-06) BYTE
//             difficulties, per difficulty its name, WORD HP %, WORD damage %, WORD EXP %, BYTE boss drop rolls, (owner
//             2026-12-08) WORD min level, WORD boss HP %, WORD boss damage % (0: as the other monsters), (owner
//             2026-12-07) the description; then u32 the world id of a run to Return to (0 none). Since 2026-12-08 the
//             max level is 0 (no maximum: each difficulty has its own minimum)
//   snapshot  SNAPSHOTTYPE_DUNGEON_READY 0x9A06: BYTE open (0 closed, nothing more), u32 world id, u32 leader id, leader
//             name, BYTE seconds left, BYTE can enter, BYTE n, per member u32 id, name, BYTE state (0 waiting, 1 ready,
//             2 not ready, 3 cannot go), reason; (owner 2026-12-06) BYTE difficulty
//   snapshot  SNAPSHOTTYPE_DUNGEON_CHEST 0x9A07: BYTE phase; 0 offer: BYTE seconds left; 1 result: BYTE picked, 4 x BYTE
//             kind (0 bronze .. 3 platinum), u32 item id, WORD count, BYTE mailed, (owner 2026-12-08) BYTE upgrade (+N),
//             (owner 2026-12-08, VIP perks) BYTE peek, when 1 per chest 0-3 u32 item id (0 unknown), WORD count, BYTE upgrade
//   snapshot  SNAPSHOTTYPE_DUNGEON_RUN 0x9A08: BYTE inside, u32 world id, BYTE scrolls left (255 no limit), WORD seconds
//             until sent back (0 no countdown); (owner 2026-12-06) BYTE difficulty, its name
//   snapshot  SNAPSHOTTYPE_DUNGEON_GOAL 0x9A0B (owner 2026-12-02, docs/daily-dungeon goals-walls-timer spec; 0x9A0A is the
//             advance-assist branch's): BYTE inside (0: nothing follows), u32 world id, u32 seconds elapsed since the run
//             started (frozen at the clear), BYTE running, BYTE goal (1-based, 0 none), BYTE goals, the goal's title, BYTE
//             lines, per line u32 monster id, WORD killed, WORD total; BYTE walls, per wall f32 x1, z1, x2, z2 (server x/z);
//             (owner 2026-12-06) the dungeon's name, the difficulty's name (the header "Dark Ivillis · Hard · Goal 1 of 3")
//   snapshot  SNAPSHOTTYPE_DUNGEON_BOSS 0x9A0C (owner 2026-12-06, Dark Ivillis): u32 monster (MoverProp id), its name; to the
//             run's members inside when a boss appears (a system line and a big banner)
//   snapshot  SNAPSHOTTYPE_DUNGEON_LOOT 0x9A0E (owner 2026-12-08): u32 player id, name, BYTE chest kind, u32 item id, WORD
//             count, BYTE upgrade, (VIP perks) BYTE the picker's VIP level (0 none); what a member of the clear got from a
//             chest, to every member of it (a green chat line, a gold "[VIP]" one for a VIP's)
//   snapshot  SNAPSHOTTYPE_DUNGEON_GRADE 0x9A0F (owner 2026-12-15, the dungeon grade): BYTE grade (0 C, 1 B, 2 A, 3 S, 4 SS,
//             5 SSS), u32 seconds from the entry to the clear, WORD the player's own deaths, u32 world id, the dungeon's name,
//             BYTE difficulty, its name, BYTE n, per member of the clear u32 id, name, u32 job, WORD level; right before the
//             chest offer, only for a difficulty with SetGradeTimes
//   snapshot  SNAPSHOTTYPE_DUNGEON_RANK 0x9A23 (owner 2026-12-16), the answer to DUNGEON_RANK: u32 world id, BYTE difficulty,
//             BYTE has mine (0/1), [the own entry], BYTE n (0..10), n entries, fastest first; an entry: u32 rank (1-based),
//             u32 player id, name, BYTE job, WORD level, BYTE grade (0 C .. 5 SSS, 255 none), u32 seconds, WORD deaths

import type { ArReader } from '../ar/ArReader';
import { PacketType } from '../constants';
import { ProtocolError } from '../errors';
import { clientPacket } from './packet';

/** The snapshots' types (`MsgHdr.h`, after the Party Finder's 0x9A03 and the Guild Finder's 0x9A04). */
export const DungeonMessageType = {
  DUNGEON_LIST: 0x9a05, DUNGEON_READY: 0x9a06, DUNGEON_CHEST: 0x9a07, DUNGEON_RUN: 0x9a08,
  DUNGEON_GOAL: 0x9a0b, // owner 2026-12-02: the goal list, the elapsed time and the walls
  DUNGEON_BOSS: 0x9a0c, // owner 2026-12-06: a boss of the player's run appeared
  DUNGEON_LOOT: 0x9a0e, // owner 2026-12-08: what a member of the clear got from a chest
  DUNGEON_GRADE: 0x9a0f, // owner 2026-12-15: the run's grade, before the chests
  DUNGEON_RANK: 0x9a23, // owner 2026-12-16: a dungeon's and difficulty's best times
} as const;

/** A name's buffer as the World's strings are read elsewhere (`MAX_PLAYER`); reasons and dungeon names are shorter. */
const NAME_BUFFER = 64;
const REASON_BUFFER = 64;
/** A dungeon's name comes untruncated from the Lua table (RunDungeon.cpp), so its buffer is generous. */
const DUNGEON_NAME_BUFFER = 256;
/** owner 2026-12-07: the Lua's SetDescription (the World refuses one over 300 letters). */
const DESCRIPTION_BUFFER = 1024;

export type ChestKind = 'bronze' | 'silver' | 'gold' | 'platinum';
const CHEST_KINDS: readonly ChestKind[] = ['bronze', 'silver', 'gold', 'platinum'];
const LIST_KINDS: readonly DungeonEntry['kind'][] = ['daily', 'weekly'];
export type ReadyState = 'waiting' | 'ready' | 'notReady' | 'cannot';
const READY_STATES: readonly ReadyState[] = ['waiting', 'ready', 'notReady', 'cannot'];

/** owner 2026-12-06: a way to run a dungeon (AddDifficulty in RunDungeon.lua); HP, damage and EXP in percent (200 = x2). */
export interface DungeonDifficulty {
  name: string;
  hp: number;
  damage: number;
  exp: number;
  /** A boss's drop rolls (2 = double drops). */
  bossDrops: number;
  /** owner 2026-12-08: the level to enter at this difficulty (there is no maximum). */
  minLevel: number;
  /** owner 2026-12-08: a boss's damage in percent (400 = x4); 0: as the other monsters. */
  bossDamage: number;
  /**
   * owner 2026-12-09 (SetBossHp): one HP bar of a mid-boss and of the final boss, in that many stacked bars (Dark Ivillis:
   * Easy 1, Medium 2, Hard 4); bossBars 0: the bosses' HP as the other monsters.
   */
  midBossHp: number;
  finalBossHp: number;
  bossBars: number;
}

export interface DungeonEntry {
  worldId: number;
  name: string;
  kind: 'daily' | 'weekly';
  minLevel: number;
  /** 0: no maximum (owner 2026-12-08: the World sends 0). */
  maxLevel: number;
  minPlayers: number;
  maxPlayers: number;
  clearsPerReset: number;
  myClears: number;
  secondsToReset: number;
  /** owner 2026-12-06: in order (Easy first); the World sends at least one. */
  difficulties: DungeonDifficulty[];
  /** owner 2026-12-07: one sentence about the dungeon (the Lua's SetDescription); '' for none. */
  description: string;
}

export interface DungeonReadyMember {
  playerId: number;
  name: string;
  state: ReadyState;
  reason: string;
}

export interface DungeonChestResult {
  picked: number;
  kinds: [ChestKind, ChestKind, ChestKind, ChestKind];
  itemId: number;
  count: number;
  mailed: boolean;
  /** owner 2026-12-08: the item's +N (0 none). */
  upgrade: number;
  /** owner 2026-12-08, VIP perks: what each of the 4 chests held (index = slot; the picked one is the real item), or [] when
   *  the player has no peek. An itemId of 0 is unknown. */
  peek: DungeonChestItem[];
}

/** owner 2026-12-08, VIP perks: one chest's item in the peek. */
export interface DungeonChestItem {
  itemId: number;
  count: number;
  upgrade: number;
}

/** owner 2026-12-16, chest peek: a closed chest the player looked into (slot 0-3): its tier only, not what it holds. */
export interface DungeonChestPeeked {
  slot: number;
  kind: ChestKind;
}

/** owner 2026-12-16, chest peek: the peeks left and every chest looked into so far (phase 2). */
export interface DungeonChestPeekState {
  left: number;
  chests: DungeonChestPeeked[];
}

/** owner 2026-12-08: DUNGEON_LOOT, what a member of the clear got from a chest. */
export interface DungeonLoot {
  playerId: number;
  name: string;
  kind: ChestKind;
  itemId: number;
  count: number;
  upgrade: number;
  /** owner 2026-12-08, VIP perks: the picker's VIP level (0 none, 1-4). */
  vip: number;
}

/** owner 2026-12-15: a run's grade, worst to best. */
export type DungeonGradeLetter = 'C' | 'B' | 'A' | 'S' | 'SS' | 'SSS';
const GRADE_LETTERS: readonly DungeonGradeLetter[] = ['C', 'B', 'A', 'S', 'SS', 'SSS'];

/** owner 2026-12-15: DUNGEON_GRADE, the own player's grade of a cleared run and who cleared it. */
export interface DungeonGrade {
  grade: DungeonGradeLetter;
  /** From the entry to the final kill. */
  seconds: number;
  /** The own player's deaths in the run. */
  deaths: number;
  worldId: number;
  dungeon: string;
  difficulty: number;
  difficultyName: string;
  /** Every member of the clear, the own player too. */
  members: DungeonGradeMember[];
}

export interface DungeonGradeMember {
  playerId: number;
  name: string;
  job: number;
  level: number;
}

/** owner 2026-12-16: a character's best run on a board. */
export interface DungeonRankEntry {
  /** 1-based. */
  rank: number;
  playerId: number;
  name: string;
  job: number;
  level: number;
  /** null: the run had none. */
  grade: DungeonGradeLetter | null;
  seconds: number;
  deaths: number;
}

/** owner 2026-12-16: DUNGEON_RANK, the best times of one dungeon at one difficulty. */
export interface DungeonRankBoard {
  worldId: number;
  difficulty: number;
  /** The own player's best run; null: no clear yet. */
  mine: DungeonRankEntry | null;
  /** At most 10, best first. */
  top: DungeonRankEntry[];
}

/** A line of the goal list: one monster kind of the current stage, its counted kills and how many the stage has. */
export interface DungeonGoalLine {
  monster: number;
  killed: number;
  total: number;
}

/** A wall players cannot walk through: a line on the floor, server (D3D) x/z. */
export type DungeonWall = [x1: number, z1: number, x2: number, z2: number];

/** DUNGEON_GOAL while inside a run (owner 2026-12-02). */
export interface DungeonGoal {
  worldId: number;
  /** Seconds since the run started, frozen at the clear. */
  elapsed: number;
  /** The timer ticks (false: cleared, stopped). */
  running: boolean;
  /** The current goal, 1-based; 0 when no goal covers the stage. */
  goal: number;
  goals: number;
  title: string;
  lines: DungeonGoalLine[];
  walls: DungeonWall[];
  /** owner 2026-12-06: the dungeon's and the difficulty's names, for the header. */
  dungeon: string;
  difficultyName: string;
}

export type DungeonMessage =
  | { type: 'dungeonList'; dungeons: DungeonEntry[]; returnWorldId: number }
  | { type: 'dungeonGoal'; inside: false }
  | ({ type: 'dungeonGoal'; inside: true } & DungeonGoal)
  | { type: 'dungeonReady'; open: false }
  | {
      type: 'dungeonReady'; open: true; worldId: number; leaderId: number; leaderName: string; secondsLeft: number;
      canEnter: boolean; members: DungeonReadyMember[]; difficulty: number;
    }
  | { type: 'dungeonChest'; phase: 'offer'; secondsLeft: number }
  | ({ type: 'dungeonChest'; phase: 'result' } & DungeonChestResult)
  | ({ type: 'dungeonChest'; phase: 'peek' } & DungeonChestPeekState)
  | {
      type: 'dungeonRun'; inside: boolean; worldId: number; scrollsLeft: number | null; secondsToLeave: number;
      difficulty: number; difficultyName: string;
    }
  | { type: 'dungeonBoss'; monster: number; name: string }
  | ({ type: 'dungeonLoot' } & DungeonLoot)
  | ({ type: 'dungeonGrade' } & DungeonGrade)
  | ({ type: 'dungeonRank' } & DungeonRankBoard);

/** The packets as the pretend servers read them (`decodeWorldPacket`). */
export type DungeonPacket =
  | { type: 'dungeonListAsk' }
  | { type: 'dungeonReadyCheck'; worldId: number; difficulty: number }
  | { type: 'dungeonReadyAnswer'; ready: boolean }
  | { type: 'dungeonEnter'; worldId: number; difficulty: number }
  | { type: 'dungeonReturn' }
  | { type: 'dungeonLeave' }
  | { type: 'dungeonChestPick'; slot: number }
  | { type: 'dungeonRankAsk'; worldId: number; difficulty: number }
  | { type: 'dungeonChestPeek'; slot: number };

function checkId(id: number): void {
  if (!Number.isInteger(id) || id < 0 || id > 0xffffffff) throw new RangeError('invalid id');
}

function checkDifficulty(difficulty: number): void {
  if (!Number.isInteger(difficulty) || difficulty < 0 || difficulty > 255) throw new RangeError('invalid difficulty');
}

export function encodeDungeonList(): Uint8Array {
  return clientPacket(PacketType.DUNGEON_LIST).toBytes();
}

/** owner 2026-12-06: `difficulty` is the index in the list row's difficulties; a new check at another one asks everyone again. */
export function encodeDungeonReadyCheck(worldId: number, difficulty = 0): Uint8Array {
  checkId(worldId);
  checkDifficulty(difficulty);
  return clientPacket(PacketType.DUNGEON_READY_CHECK).u32(worldId).u8(difficulty).toBytes();
}

export function encodeDungeonReadyAnswer(ready: boolean): Uint8Array {
  return clientPacket(PacketType.DUNGEON_READY_ANSWER).u8(ready ? 1 : 0).toBytes();
}

/** owner 2026-12-06: `difficulty` counts for a solo player; a party enters at its ready check's. */
export function encodeDungeonEnter(worldId: number, difficulty = 0): Uint8Array {
  checkId(worldId);
  checkDifficulty(difficulty);
  return clientPacket(PacketType.DUNGEON_ENTER).u32(worldId).u8(difficulty).toBytes();
}

export function encodeDungeonReturn(): Uint8Array {
  return clientPacket(PacketType.DUNGEON_RETURN).toBytes();
}

export function encodeDungeonLeave(): Uint8Array {
  return clientPacket(PacketType.DUNGEON_LEAVE).toBytes();
}

export function encodeDungeonChestPick(slot: number): Uint8Array {
  if (!Number.isInteger(slot) || slot < 0 || slot > 3) throw new RangeError('invalid slot');
  return clientPacket(PacketType.DUNGEON_CHEST_PICK).u8(slot).toBytes();
}

/** owner 2026-12-16: asks for the board of the dungeon `worldId` at `difficulty` (its index in the list row). */
export function encodeDungeonRank(worldId: number, difficulty: number): Uint8Array {
  checkId(worldId);
  checkDifficulty(difficulty);
  return clientPacket(PacketType.DUNGEON_RANK).u32(worldId).u8(difficulty).toBytes();
}

export function encodeDungeonChestPeek(slot: number): Uint8Array {
  if (!Number.isInteger(slot) || slot < 0 || slot > 3) throw new RangeError('invalid slot');
  return clientPacket(PacketType.DUNGEON_CHEST_PEEK).u8(slot).toBytes();
}

/** The packets' bodies, after the type (`decodeWorldPacket`). */
export function readDungeonPacket(packetType: number, r: ArReader): DungeonPacket {
  switch (packetType) {
    case PacketType.DUNGEON_LIST: r.expectEnd(); return { type: 'dungeonListAsk' };
    case PacketType.DUNGEON_READY_CHECK: {
      const worldId = r.u32(), difficulty = r.u8(); r.expectEnd(); return { type: 'dungeonReadyCheck', worldId, difficulty };
    }
    case PacketType.DUNGEON_READY_ANSWER: { const ready = r.u8() !== 0; r.expectEnd(); return { type: 'dungeonReadyAnswer', ready }; }
    case PacketType.DUNGEON_ENTER: {
      const worldId = r.u32(), difficulty = r.u8(); r.expectEnd(); return { type: 'dungeonEnter', worldId, difficulty };
    }
    case PacketType.DUNGEON_RETURN: r.expectEnd(); return { type: 'dungeonReturn' };
    case PacketType.DUNGEON_LEAVE: r.expectEnd(); return { type: 'dungeonLeave' };
    case PacketType.DUNGEON_CHEST_PICK: { const slot = r.u8(); r.expectEnd(); return { type: 'dungeonChestPick', slot }; }
    case PacketType.DUNGEON_RANK: {
      const worldId = r.u32(), difficulty = r.u8(); r.expectEnd(); return { type: 'dungeonRankAsk', worldId, difficulty };
    }
    case PacketType.DUNGEON_CHEST_PEEK: { const slot = r.u8(); r.expectEnd(); return { type: 'dungeonChestPeek', slot }; }
    default: throw new ProtocolError(`not a dungeon packet ${packetType}`);
  }
}

function pick<T>(r: ArReader, table: readonly T[], what: string): T {
  const at = r.position();
  const index = r.u8();
  const value = table[index];
  if (value === undefined) throw new ProtocolError(`invalid ${what} ${index}`, at);
  return value;
}

function readDungeonList(r: ArReader): DungeonMessage {
  const count = r.u8();
  const dungeons: DungeonEntry[] = [];
  for (let i = 0; i < count; i++) {
    const worldId = r.u32();
    const name = r.string(DUNGEON_NAME_BUFFER);
    const kind = pick(r, LIST_KINDS, 'dungeon kind');
    const minLevel = r.u16(), maxLevel = r.u16();
    const minPlayers = r.u8(), maxPlayers = r.u8();
    const clearsPerReset = r.u8(), myClears = r.u8();
    const secondsToReset = r.u32();
    const difficultyCount = r.u8();
    const difficulties: DungeonDifficulty[] = [];
    for (let k = 0; k < difficultyCount; k++) {
      const difficultyName = r.string(NAME_BUFFER);
      const hp = r.u16(), damage = r.u16(), exp = r.u16();
      const bossDrops = r.u8();
      const difficultyMinLevel = r.u16(), bossDamage = r.u16(); // owner 2026-12-08
      const midBossHp = r.u32(), finalBossHp = r.u32(), bossBars = r.u8(); // owner 2026-12-09
      difficulties.push({
        name: difficultyName, hp, damage, exp, bossDrops, minLevel: difficultyMinLevel, bossDamage, midBossHp, finalBossHp, bossBars,
      });
    }
    const description = r.string(DESCRIPTION_BUFFER);
    dungeons.push({
      worldId, name, kind, minLevel, maxLevel, minPlayers, maxPlayers, clearsPerReset, myClears, secondsToReset, difficulties,
      description,
    });
  }
  const returnWorldId = r.u32();
  return { type: 'dungeonList', dungeons, returnWorldId };
}

function readDungeonReady(r: ArReader): DungeonMessage {
  if (r.u8() === 0) return { type: 'dungeonReady', open: false };
  const worldId = r.u32(), leaderId = r.u32();
  const leaderName = r.string(NAME_BUFFER);
  const secondsLeft = r.u8();
  const canEnter = r.u8() !== 0;
  const count = r.u8();
  const members: DungeonReadyMember[] = [];
  for (let i = 0; i < count; i++) {
    const playerId = r.u32();
    const name = r.string(NAME_BUFFER);
    const state = pick(r, READY_STATES, 'ready state');
    const reason = r.string(REASON_BUFFER);
    members.push({ playerId, name, state, reason });
  }
  const difficulty = r.u8();
  return { type: 'dungeonReady', open: true, worldId, leaderId, leaderName, secondsLeft, canEnter, members, difficulty };
}

function readDungeonChest(r: ArReader): DungeonMessage {
  const phase = r.u8();
  if (phase === 0) return { type: 'dungeonChest', phase: 'offer', secondsLeft: r.u8() };
  if (phase === 2) {
    const left = r.u8(), n = r.u8();
    const chests: DungeonChestPeeked[] = [];
    for (let i = 0; i < n; i++) {
      chests.push({ slot: r.u8(), kind: pick(r, CHEST_KINDS, 'chest kind') });
    }
    return { type: 'dungeonChest', phase: 'peek', left, chests };
  }
  const picked = r.u8();
  const kinds = [0, 1, 2, 3].map(() => pick(r, CHEST_KINDS, 'chest kind')) as [ChestKind, ChestKind, ChestKind, ChestKind];
  const itemId = r.u32(), count = r.u16();
  const mailed = r.u8() !== 0;
  const upgrade = r.u8(); // owner 2026-12-08
  const peek: DungeonChestItem[] = []; // owner 2026-12-08, VIP perks
  if (r.u8() !== 0) for (let i = 0; i < 4; i++) peek.push({ itemId: r.u32(), count: r.u16(), upgrade: r.u8() });
  return { type: 'dungeonChest', phase: 'result', picked, kinds, itemId, count, mailed, upgrade, peek };
}

function readDungeonRun(r: ArReader): DungeonMessage {
  const inside = r.u8() !== 0;
  const worldId = r.u32();
  const scrolls = r.u8();
  const secondsToLeave = r.u16();
  const difficulty = r.u8();
  const difficultyName = r.string(NAME_BUFFER);
  return {
    type: 'dungeonRun', inside, worldId, scrollsLeft: scrolls === 255 ? null : scrolls, secondsToLeave, difficulty, difficultyName,
  };
}

function readDungeonGoal(r: ArReader): DungeonMessage {
  if (r.u8() === 0) return { type: 'dungeonGoal', inside: false };
  const worldId = r.u32();
  const elapsed = r.u32();
  const running = r.u8() !== 0;
  const goal = r.u8(), goals = r.u8();
  const title = r.string(DUNGEON_NAME_BUFFER); // from the Lua table, as the dungeons' names
  const lineCount = r.u8();
  const lines: DungeonGoalLine[] = [];
  for (let i = 0; i < lineCount; i++) {
    const monster = r.u32();
    const killed = r.u16(), total = r.u16();
    lines.push({ monster, killed, total });
  }
  const wallCount = r.u8();
  const walls: DungeonWall[] = [];
  for (let i = 0; i < wallCount; i++) walls.push([r.f32(), r.f32(), r.f32(), r.f32()]);
  const dungeon = r.string(DUNGEON_NAME_BUFFER);
  const difficultyName = r.string(NAME_BUFFER);
  return { type: 'dungeonGoal', inside: true, worldId, elapsed, running, goal, goals, title, lines, walls, dungeon, difficultyName };
}

function readDungeonBoss(r: ArReader): DungeonMessage {
  const monster = r.u32();
  const name = r.string(NAME_BUFFER);
  return { type: 'dungeonBoss', monster, name };
}

function readDungeonLoot(r: ArReader): DungeonMessage {
  const playerId = r.u32();
  const name = r.string(NAME_BUFFER);
  const kind = pick(r, CHEST_KINDS, 'chest kind');
  const itemId = r.u32(), count = r.u16();
  const upgrade = r.u8();
  const vip = r.u8(); // owner 2026-12-08, VIP perks
  return { type: 'dungeonLoot', playerId, name, kind, itemId, count, upgrade, vip };
}

function readDungeonGrade(r: ArReader): DungeonMessage {
  const grade = pick(r, GRADE_LETTERS, 'grade');
  const seconds = r.u32(), deaths = r.u16(), worldId = r.u32();
  const dungeon = r.string(DUNGEON_NAME_BUFFER);
  const difficulty = r.u8();
  const difficultyName = r.string(NAME_BUFFER);
  const count = r.u8();
  const members: DungeonGradeMember[] = [];
  for (let i = 0; i < count; i++) {
    const playerId = r.u32();
    const name = r.string(NAME_BUFFER);
    const job = r.u32(), level = r.u16();
    members.push({ playerId, name, job, level });
  }
  return { type: 'dungeonGrade', grade, seconds, deaths, worldId, dungeon, difficulty, difficultyName, members };
}

/** A board's "no grade". */
const NO_GRADE = 255;

function readRankEntry(r: ArReader): DungeonRankEntry {
  const rank = r.u32(), playerId = r.u32();
  const name = r.string(NAME_BUFFER);
  const job = r.u8(), level = r.u16();
  const at = r.position();
  const gradeByte = r.u8();
  const grade = gradeByte === NO_GRADE ? null : GRADE_LETTERS[gradeByte];
  if (grade === undefined) throw new ProtocolError(`invalid grade ${gradeByte}`, at);
  const seconds = r.u32(), deaths = r.u16();
  return { rank, playerId, name, job, level, grade, seconds, deaths };
}

function readDungeonRank(r: ArReader): DungeonMessage {
  const worldId = r.u32();
  const difficulty = r.u8();
  const mine = r.u8() !== 0 ? readRankEntry(r) : null;
  const count = r.u8();
  const top: DungeonRankEntry[] = [];
  for (let i = 0; i < count; i++) top.push(readRankEntry(r));
  return { type: 'dungeonRank', worldId, difficulty, mine, top };
}

export const DUNGEON_READERS: ReadonlyArray<[number, (r: ArReader) => DungeonMessage]> = [
  [DungeonMessageType.DUNGEON_LIST, readDungeonList],
  [DungeonMessageType.DUNGEON_READY, readDungeonReady],
  [DungeonMessageType.DUNGEON_CHEST, readDungeonChest],
  [DungeonMessageType.DUNGEON_RUN, readDungeonRun],
  [DungeonMessageType.DUNGEON_GOAL, readDungeonGoal],
  [DungeonMessageType.DUNGEON_BOSS, readDungeonBoss],
  [DungeonMessageType.DUNGEON_LOOT, readDungeonLoot],
  [DungeonMessageType.DUNGEON_GRADE, readDungeonGrade],
  [DungeonMessageType.DUNGEON_RANK, readDungeonRank],
];
