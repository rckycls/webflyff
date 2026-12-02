// custom (owner 2026-12-01): the daily dungeon (docs/superpowers). Not in V15: the outer repo's
// patches/2026-12-01-daily-dungeon.patch adds the packets and snapshots to the World.
//
//   packet    PACKETTYPE_DUNGEON_LIST 0x8FFF0150, web client -> World: empty, asks for the list
//   packet    PACKETTYPE_DUNGEON_READY_CHECK 0x8FFF0151: u32 world id
//   packet    PACKETTYPE_DUNGEON_READY_ANSWER 0x8FFF0152: BYTE 1 ready, 0 not
//   packet    PACKETTYPE_DUNGEON_ENTER 0x8FFF0153: u32 world id
//   packet    PACKETTYPE_DUNGEON_RETURN 0x8FFF0154: empty
//   packet    PACKETTYPE_DUNGEON_LEAVE 0x8FFF0155: empty
//   packet    PACKETTYPE_DUNGEON_CHEST_PICK 0x8FFF0156: BYTE slot 0-3
//   snapshot  SNAPSHOTTYPE_DUNGEON_LIST 0x9A05, World -> web client, under the player's own id: BYTE count, then per
//             dungeon u32 world id, name, BYTE kind (0 daily, 1 weekly), WORD min level, WORD max level, BYTE min players,
//             BYTE max players, BYTE clears per reset, BYTE my clears, DWORD seconds to reset; then u32 the world id of a run
//             to Return to (0 none)
//   snapshot  SNAPSHOTTYPE_DUNGEON_READY 0x9A06: BYTE open (0 closed, nothing more), u32 world id, u32 leader id, leader
//             name, BYTE seconds left, BYTE can enter, BYTE n, per member u32 id, name, BYTE state (0 waiting, 1 ready,
//             2 not ready, 3 cannot go), reason
//   snapshot  SNAPSHOTTYPE_DUNGEON_CHEST 0x9A07: BYTE phase; 0 offer: BYTE seconds left; 1 result: BYTE picked, 4 x BYTE
//             kind (0 bronze .. 3 platinum), u32 item id, WORD count, BYTE mailed
//   snapshot  SNAPSHOTTYPE_DUNGEON_RUN 0x9A08: BYTE inside, u32 world id, BYTE scrolls left (255 no limit), WORD seconds
//             until sent back (0 no countdown)
//   snapshot  SNAPSHOTTYPE_DUNGEON_GOAL 0x9A0B (owner 2026-12-02, docs/daily-dungeon goals-walls-timer spec; 0x9A0A is the
//             advance-assist branch's): BYTE inside (0: nothing follows), u32 world id, u32 seconds elapsed since the run
//             started (frozen at the clear), BYTE running, BYTE goal (1-based, 0 none), BYTE goals, the goal's title, BYTE
//             lines, per line u32 monster id, WORD killed, WORD total; BYTE walls, per wall f32 x1, z1, x2, z2 (server x/z)

import type { ArReader } from '../ar/ArReader';
import { PacketType } from '../constants';
import { ProtocolError } from '../errors';
import { clientPacket } from './packet';

/** The snapshots' types (`MsgHdr.h`, after the Party Finder's 0x9A03 and the Guild Finder's 0x9A04). */
export const DungeonMessageType = {
  DUNGEON_LIST: 0x9a05, DUNGEON_READY: 0x9a06, DUNGEON_CHEST: 0x9a07, DUNGEON_RUN: 0x9a08,
  DUNGEON_GOAL: 0x9a0b, // owner 2026-12-02: the goal list, the elapsed time and the walls
} as const;

/** A name's buffer as the World's strings are read elsewhere (`MAX_PLAYER`); reasons and dungeon names are shorter. */
const NAME_BUFFER = 64;
const REASON_BUFFER = 64;
/** A dungeon's name comes untruncated from the Lua table (RunDungeon.cpp), so its buffer is generous. */
const DUNGEON_NAME_BUFFER = 256;

export type ChestKind = 'bronze' | 'silver' | 'gold' | 'platinum';
const CHEST_KINDS: readonly ChestKind[] = ['bronze', 'silver', 'gold', 'platinum'];
const LIST_KINDS: readonly DungeonEntry['kind'][] = ['daily', 'weekly'];
export type ReadyState = 'waiting' | 'ready' | 'notReady' | 'cannot';
const READY_STATES: readonly ReadyState[] = ['waiting', 'ready', 'notReady', 'cannot'];

export interface DungeonEntry {
  worldId: number;
  name: string;
  kind: 'daily' | 'weekly';
  minLevel: number;
  maxLevel: number;
  minPlayers: number;
  maxPlayers: number;
  clearsPerReset: number;
  myClears: number;
  secondsToReset: number;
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
}

export type DungeonMessage =
  | { type: 'dungeonList'; dungeons: DungeonEntry[]; returnWorldId: number }
  | { type: 'dungeonGoal'; inside: false }
  | ({ type: 'dungeonGoal'; inside: true } & DungeonGoal)
  | { type: 'dungeonReady'; open: false }
  | {
      type: 'dungeonReady'; open: true; worldId: number; leaderId: number; leaderName: string; secondsLeft: number;
      canEnter: boolean; members: DungeonReadyMember[];
    }
  | { type: 'dungeonChest'; phase: 'offer'; secondsLeft: number }
  | ({ type: 'dungeonChest'; phase: 'result' } & DungeonChestResult)
  | { type: 'dungeonRun'; inside: boolean; worldId: number; scrollsLeft: number | null; secondsToLeave: number };

/** The packets as the pretend servers read them (`decodeWorldPacket`). */
export type DungeonPacket =
  | { type: 'dungeonListAsk' }
  | { type: 'dungeonReadyCheck'; worldId: number }
  | { type: 'dungeonReadyAnswer'; ready: boolean }
  | { type: 'dungeonEnter'; worldId: number }
  | { type: 'dungeonReturn' }
  | { type: 'dungeonLeave' }
  | { type: 'dungeonChestPick'; slot: number };

function checkId(id: number): void {
  if (!Number.isInteger(id) || id < 0 || id > 0xffffffff) throw new RangeError('invalid id');
}

export function encodeDungeonList(): Uint8Array {
  return clientPacket(PacketType.DUNGEON_LIST).toBytes();
}

export function encodeDungeonReadyCheck(worldId: number): Uint8Array {
  checkId(worldId);
  return clientPacket(PacketType.DUNGEON_READY_CHECK).u32(worldId).toBytes();
}

export function encodeDungeonReadyAnswer(ready: boolean): Uint8Array {
  return clientPacket(PacketType.DUNGEON_READY_ANSWER).u8(ready ? 1 : 0).toBytes();
}

export function encodeDungeonEnter(worldId: number): Uint8Array {
  checkId(worldId);
  return clientPacket(PacketType.DUNGEON_ENTER).u32(worldId).toBytes();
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

/** The seven packets' bodies, after the type (`decodeWorldPacket`). */
export function readDungeonPacket(packetType: number, r: ArReader): DungeonPacket {
  switch (packetType) {
    case PacketType.DUNGEON_LIST: r.expectEnd(); return { type: 'dungeonListAsk' };
    case PacketType.DUNGEON_READY_CHECK: { const worldId = r.u32(); r.expectEnd(); return { type: 'dungeonReadyCheck', worldId }; }
    case PacketType.DUNGEON_READY_ANSWER: { const ready = r.u8() !== 0; r.expectEnd(); return { type: 'dungeonReadyAnswer', ready }; }
    case PacketType.DUNGEON_ENTER: { const worldId = r.u32(); r.expectEnd(); return { type: 'dungeonEnter', worldId }; }
    case PacketType.DUNGEON_RETURN: r.expectEnd(); return { type: 'dungeonReturn' };
    case PacketType.DUNGEON_LEAVE: r.expectEnd(); return { type: 'dungeonLeave' };
    case PacketType.DUNGEON_CHEST_PICK: { const slot = r.u8(); r.expectEnd(); return { type: 'dungeonChestPick', slot }; }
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
    dungeons.push({ worldId, name, kind, minLevel, maxLevel, minPlayers, maxPlayers, clearsPerReset, myClears, secondsToReset });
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
  return { type: 'dungeonReady', open: true, worldId, leaderId, leaderName, secondsLeft, canEnter, members };
}

function readDungeonChest(r: ArReader): DungeonMessage {
  if (r.u8() === 0) return { type: 'dungeonChest', phase: 'offer', secondsLeft: r.u8() };
  const picked = r.u8();
  const kinds = [0, 1, 2, 3].map(() => pick(r, CHEST_KINDS, 'chest kind')) as [ChestKind, ChestKind, ChestKind, ChestKind];
  const itemId = r.u32(), count = r.u16();
  const mailed = r.u8() !== 0;
  return { type: 'dungeonChest', phase: 'result', picked, kinds, itemId, count, mailed };
}

function readDungeonRun(r: ArReader): DungeonMessage {
  const inside = r.u8() !== 0;
  const worldId = r.u32();
  const scrolls = r.u8();
  const secondsToLeave = r.u16();
  return { type: 'dungeonRun', inside, worldId, scrollsLeft: scrolls === 255 ? null : scrolls, secondsToLeave };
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
  return { type: 'dungeonGoal', inside: true, worldId, elapsed, running, goal, goals, title, lines, walls };
}

export const DUNGEON_READERS: ReadonlyArray<[number, (r: ArReader) => DungeonMessage]> = [
  [DungeonMessageType.DUNGEON_LIST, readDungeonList],
  [DungeonMessageType.DUNGEON_READY, readDungeonReady],
  [DungeonMessageType.DUNGEON_CHEST, readDungeonChest],
  [DungeonMessageType.DUNGEON_RUN, readDungeonRun],
  [DungeonMessageType.DUNGEON_GOAL, readDungeonGoal],
];
