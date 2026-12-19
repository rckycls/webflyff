// custom (owner 2026-12-17): Arena 6v6 (docs/superpowers/specs/2026-12-17-arena-5v5-design.md in the outer repo; the
// file name says 5v5, the content is 6v6). A solo queue across every channel; matches run on the PK channel's World.
// Not in V15: the outer repo's patches/2026-12-17-arena.patch adds it (WORLDSERVER/ArenaMng.h, CORESERVER/ArenaQueue.h).
//
//   packets   web client -> World (CDPSrvr::OnArena*): ARENA_JOIN 0x8FFF0208, ARENA_LEAVE 0x8FFF0209 (the queue or the
//             match), ARENA_LOADED 0x8FFF020B (the map is loaded: the ready wait) carry nothing; ARENA_ACCEPT 0x8FFF020A
//             BYTE accept; ARENA_VOTE 0x8FFF020E BYTE forfeit
//   snapshots World -> web client (CUser::AddArena*), under the player's own id:
//             ARENA_MOVING 0x9A30  BYTE kind (0 to the arena, 1 home), u32 channel (multi id): log in again there now
//             ARENA_STATE  0x9A31  BYTE phase (0 loading, 1 prep, 2 live, 3 ended, 255 none), BYTE my team, i32 score A,
//                                  i32 score B, BYTE swapped, u32 ms since the phase began, u32 ms since live began
//             ARENA_VOTE   0x9A32  BYTE seconds (the forfeit vote popup)
//             ARENA_LOCK   0x9A33  BYTE locked (equipment, skills and pets)
//             ARENA_PROMPT 0x9A34  BYTE kind (0 accept, 1 return-or-leave, 255 close), BYTE seconds
//             ARENA_QUEUE  0x9A35  BYTE state (0 out, 1 searching, 2 barred), u32 seconds, i32 rank, i32 wins, i32 losses
//             ARENA_RESULT 0x9A36  BYTE end (1 win, 2 draw, 3 forfeit, 4 cancel), char winner team (-1 none),
//                                  i32 rank change, i32 new rank
//             ARENA_CHAT   0x9A37  BYTE all (/all), BYTE same team as me, string name, string text
//             ARENA_TEAMS  0x9A38  BYTE count, count x (u32 player id, BYTE team): with every state in a match, for the
//                                  name colours
//
// The World decides everything (the queue, the lock, kills, bases, the clock); the client shows it. The clock is the
// server's: the client counts from (when the state came) - sincePhaseMs.

import type { ArReader } from '../ar/ArReader';
import { PacketType } from '../constants';
import { clientPacket } from './packet';

export const ArenaMessageType = {
  ARENA_MOVING: 0x9a30, ARENA_STATE: 0x9a31, ARENA_VOTE: 0x9a32, ARENA_LOCK: 0x9a33,
  ARENA_PROMPT: 0x9a34, ARENA_QUEUE: 0x9a35, ARENA_RESULT: 0x9a36, ARENA_CHAT: 0x9a37, ARENA_TEAMS: 0x9a38,
} as const;

/** 'none': not in a match (the state that ends the scoreboard). */
export type ArenaPhase = 'loading' | 'prep' | 'live' | 'ended' | 'none';

export interface ArenaState {
  phase: ArenaPhase;
  myTeam: 0 | 1;
  /** Team A's kills, team B's kills. */
  score: [number, number];
  /** The bases swapped (either team reached 15 first). */
  swapped: boolean;
  /** Server ms since this phase began (prep: the 30 s countdown). */
  sincePhaseMs: number;
  /** Server ms since the live phase began (the count-up clock); 0 before it. */
  sinceLiveMs: number;
}

export interface ArenaVote { seconds: number }
export interface ArenaLock { locked: boolean }
/** accept: the 15 s accept popup; return: back in the base after a reconnect (Return / Leave); close: shut any popup. */
export interface ArenaPrompt { kind: 'accept' | 'return' | 'close'; seconds: number }
export interface ArenaQueue { state: 'out' | 'searching' | 'barred'; seconds: number; rank: number; wins: number; losses: number }
export interface ArenaResult { end: 'none' | 'win' | 'draw' | 'forfeit' | 'cancel'; winner: -1 | 0 | 1; delta: number; newRank: number }
/** Log in again on this channel now (the kept login): kind arena at the start, home at the end. */
export interface ArenaMoving { kind: 'arena' | 'home'; channel: number }
export interface ArenaChat { all: boolean; sameTeam: boolean; name: string; text: string }
/** Every member's team (0 Team A, 1 Team B), by player id. */
export interface ArenaTeams { teams: Array<{ playerId: number; team: 0 | 1 }> }

export type ArenaMessage =
  | ({ type: 'arenaState' } & ArenaState)
  | ({ type: 'arenaVote' } & ArenaVote)
  | ({ type: 'arenaLock' } & ArenaLock)
  | ({ type: 'arenaPrompt' } & ArenaPrompt)
  | ({ type: 'arenaQueue' } & ArenaQueue)
  | ({ type: 'arenaResult' } & ArenaResult)
  | ({ type: 'arenaMoving' } & ArenaMoving)
  | ({ type: 'arenaChat' } & ArenaChat)
  | ({ type: 'arenaTeams' } & ArenaTeams);

/** The packets as the pretend servers read them (`decodeWorldPacket`). */
export type ArenaPacket =
  | { type: 'arenaJoin' } | { type: 'arenaLeave' } | { type: 'arenaLoaded' }
  | { type: 'arenaAccept'; ok: boolean } | { type: 'arenaVote'; forfeit: boolean };

export function encodeArenaJoin(): Uint8Array {
  return clientPacket(PacketType.ARENA_JOIN).toBytes();
}

export function encodeArenaLeave(): Uint8Array {
  return clientPacket(PacketType.ARENA_LEAVE).toBytes();
}

export function encodeArenaLoaded(): Uint8Array {
  return clientPacket(PacketType.ARENA_LOADED).toBytes();
}

export function encodeArenaAccept(ok: boolean): Uint8Array {
  return clientPacket(PacketType.ARENA_ACCEPT).u8(ok ? 1 : 0).toBytes();
}

export function encodeArenaVote(forfeit: boolean): Uint8Array {
  return clientPacket(PacketType.ARENA_VOTE).u8(forfeit ? 1 : 0).toBytes();
}

/** The packet's body, after the type (`decodeWorldPacket`). */
export function readArenaPacket(packetType: number, r: ArReader): ArenaPacket {
  let p: ArenaPacket;
  switch (packetType) {
    case PacketType.ARENA_JOIN: p = { type: 'arenaJoin' }; break;
    case PacketType.ARENA_LEAVE: p = { type: 'arenaLeave' }; break;
    case PacketType.ARENA_LOADED: p = { type: 'arenaLoaded' }; break;
    case PacketType.ARENA_ACCEPT: p = { type: 'arenaAccept', ok: r.u8() !== 0 }; break;
    default: p = { type: 'arenaVote', forfeit: r.u8() !== 0 }; break;
  }
  r.expectEnd();
  return p;
}

const PHASES: Record<number, ArenaPhase> = { 0: 'loading', 1: 'prep', 2: 'live', 3: 'ended' };
const PROMPTS: Record<number, ArenaPrompt['kind']> = { 0: 'accept', 1: 'return' };
const QUEUES: Record<number, ArenaQueue['state']> = { 1: 'searching', 2: 'barred' };
const ENDS: Record<number, ArenaResult['end']> = { 1: 'win', 2: 'draw', 3: 'forfeit', 4: 'cancel' };

function readState(r: ArReader): ArenaMessage {
  const phase = PHASES[r.u8()] ?? 'none';
  const myTeam = r.u8() === 1 ? 1 : 0;
  const score: [number, number] = [r.i32(), r.i32()];
  const swapped = r.u8() !== 0;
  const sincePhaseMs = r.u32(), sinceLiveMs = r.u32();
  return { type: 'arenaState', phase, myTeam, score, swapped, sincePhaseMs, sinceLiveMs };
}

function readTeams(r: ArReader): ArenaMessage {
  const teams: ArenaTeams['teams'] = [];
  for (let n = r.u8(); n > 0; n--) {
    const playerId = r.u32();
    teams.push({ playerId, team: r.u8() === 1 ? 1 : 0 });
  }
  return { type: 'arenaTeams', teams };
}

function readResult(r: ArReader): ArenaMessage {
  const end = ENDS[r.u8()] ?? 'none';
  const w = r.u8();
  const winner = w === 0 ? 0 : w === 1 ? 1 : -1;
  return { type: 'arenaResult', end, winner, delta: r.i32(), newRank: r.i32() };
}

export const ARENA_READERS: ReadonlyArray<[number, (r: ArReader) => ArenaMessage]> = [
  [ArenaMessageType.ARENA_MOVING, (r) => ({ type: 'arenaMoving', kind: r.u8() === 0 ? 'arena' : 'home', channel: r.u32() })],
  [ArenaMessageType.ARENA_STATE, readState],
  [ArenaMessageType.ARENA_VOTE, (r) => ({ type: 'arenaVote', seconds: r.u8() })],
  [ArenaMessageType.ARENA_LOCK, (r) => ({ type: 'arenaLock', locked: r.u8() !== 0 })],
  [ArenaMessageType.ARENA_PROMPT, (r) => ({ type: 'arenaPrompt', kind: PROMPTS[r.u8()] ?? 'close', seconds: r.u8() })],
  [ArenaMessageType.ARENA_QUEUE, (r) => ({
    type: 'arenaQueue', state: QUEUES[r.u8()] ?? 'out', seconds: r.u32(), rank: r.i32(), wins: r.i32(), losses: r.i32(),
  })],
  [ArenaMessageType.ARENA_RESULT, readResult],
  [ArenaMessageType.ARENA_TEAMS, readTeams],
  [ArenaMessageType.ARENA_CHAT, (r) => ({ type: 'arenaChat', all: r.u8() !== 0, sameTeam: r.u8() !== 0, name: r.string(64), text: r.string(1024) })],
];
