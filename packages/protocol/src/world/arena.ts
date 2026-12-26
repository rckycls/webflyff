// custom (owner 2026-12-17): Arena 6v6 (docs/superpowers/specs/2026-12-17-arena-5v5-design.md in the outer repo; the
// file name says 5v5, the content is 6v6). A solo queue across every channel; matches run on the PK channel's World.
// Not in V15: the outer repo's patches/2026-12-17-arena.patch adds it (WORLDSERVER/ArenaMng.h, CORESERVER/ArenaQueue.h).
//
//   packets   web client -> World (CDPSrvr::OnArena*): ARENA_JOIN 0x8FFF0208, ARENA_LEAVE 0x8FFF0209 (the queue or the
//             match), ARENA_LOADED 0x8FFF020B (the map is loaded: the ready wait), ARENA_RANK 0x8FFF020F (the window
//             opened: the World answers with an ARENA_QUEUE) carry nothing; ARENA_ACCEPT 0x8FFF020A BYTE accept;
//             ARENA_VOTE 0x8FFF020E BYTE forfeit; ARENA_VOICE 0x8FFF0215 WORD size, the sound (owner 2026-12-23: the open
//             mic, 60 ms of speech; the World passes it to the own team and drops what is over 512 bytes or 20 a second);
//             ARENA_SKILL 0x8FFF0216 BYTE skill (owner 2026-12-23: the Arena skills, ArenaRules.h ARENA_SKILL; 1 Scout);
//             ARENA_BUY 0x8FFF0217 DWORD item, int price as the window showed it (owner 2026-12-23: the ladder shop)
//             custom (owner 2026-12-26), the unranked lobbies and the match history:
//             ARENA_LOBBY 0x8FFF021A BYTE op, then by op: 1 create: string lobby name, string PIN ('' public, else 4 to 6
//             digits); 2 join: u32 lobby, string PIN ('' for a public lobby); 3 leave; 4 team: BYTE team; 5 kick: u32
//             player; 6 invite: string character name; 7 the answer to an invitation: u32 lobby, BYTE accept; 8 start;
//             9 list (the World answers with ARENA_LOBBIES, and with ARENA_LOBBY for the player's own lobby)
//             ARENA_HISTORY 0x8FFF021C BYTE what: 0 a page: BYTE filter (0 all, 1 ranked, 2 unranked), u32 before (0 the
//             newest, else the lowest match id already shown); 1 one match: u32 match
//   snapshots World -> web client (CUser::AddArena*), under the player's own id:
//             ARENA_MOVING 0x9A30  BYTE kind (0 to the arena, 1 home), u32 channel (multi id): log in again there now
//             ARENA_STATE  0x9A31  BYTE phase (0 loading, 1 prep, 2 live, 3 ended, 255 none), BYTE my team, i32 score A,
//                                  i32 score B, BYTE swapped, u32 ms since the phase began, u32 ms since live began
//             ARENA_VOTE   0x9A32  BYTE seconds (the forfeit vote popup)
//             ARENA_LOCK   0x9A33  BYTE locked (equipment, skills and pets)
//             ARENA_PROMPT 0x9A34  BYTE kind (0 accept, 1 return-or-leave, 255 close), BYTE seconds
//             ARENA_QUEUE  0x9A35  BYTE state (0 out, 1 searching, 2 barred), u32 seconds, i32 rank, i32 wins, i32 losses
//             ARENA_RESULT 0x9A36  BYTE end (0 this player left the match, 1 win, 2 draw, 3 forfeit, 4 cancel), char winner team (-1 none),
//                                  i32 rank change, i32 new rank, BYTE kind (owner 2026-12-26: 0 ranked, 1 a GM's test,
//                                  2 unranked; in 1 and 2 the two ranks are 0 and mean nothing)
//             ARENA_CHAT   0x9A37  BYTE all (/all), BYTE same team as me, string name, string text
//             ARENA_TEAMS  0x9A38  BYTE count, count x (u32 player id, BYTE team): with every state in a match, for the
//                                  name colours
//             ARENA_ROSTER 0x9A39  owner 2026-12-23, every second, the own team only: BYTE count, count x (u32 player id,
//                                  BYTE status (0 here, 1 dead, 2 away, 3 left), i32 hp, i32 max hp, WORD kills, WORD
//                                  deaths, string name): the team window
//             ARENA_VOICE  0x9A3A  owner 2026-12-23: u32 player id (the teammate who talks), WORD size, the sound
//             ARENA_SKILL  0x9A3B  owner 2026-12-23, with every state in a match and to the whole team at a use: BYTE skill,
//                                  u32 ms left of the team's cooldown, u32 the whole cooldown, string who used it now ('')
//             ARENA_PINGS  0x9A3C  owner 2026-12-23, Scout, to the own team at the use and every second it lasts: u32 ms
//                                  left, BYTE count, count x (u32 player id, f32 x, f32 z): where the enemies are
//             ARENA_LADDER 0x9A3D  owner 2026-12-23, after the window opens, a match and a purchase: BYTE news (0 none, 1 a match
//                                  paid, 2 bought, 3 this week's limit, 4 not enough points, 5 failed), i32 for the match,
//                                  i32 first win, i32 tier bonus, u32 the item bought or refused, BYTE open (0: no numbers,
//                                  the shop is closed), i32 points, i32 this week's points, i32 the week's most, i32 this
//                                  week's matches, i32 the match with the tier bonus, i32 that bonus (0: had it), i32 what a
//                                  first win now adds (0: had it), BYTE count, count x (u32 item, i32 how many, i32 price,
//                                  i32 a week, i32 bought this week)
//             custom (owner 2026-12-26), the unranked lobbies and the match history (from 0x9A50, not 0x9A3E):
//             ARENA_LOBBY  0x9A50  the player's own lobby: u32 lobby; 0: BYTE reason (0 none, 1 you left, 2 kicked, 3 the
//                                  match ended, 4 the lobby closed) and no more. Else string name, BYTE locked, u32 host,
//                                  BYTE status (0 waiting, 1 playing, 2 starting: the ready check is open), BYTE count,
//                                  count x (u32 player id, string name, BYTE team, WORD level, BYTE job)
//             ARENA_LOBBIES 0x9A51 every lobby, the waiting ones first: BYTE count, count x (u32 lobby, string name,
//                                  string host's name, BYTE players, BYTE locked, BYTE status (0 waiting, 1 playing))
//             ARENA_INVITE 0x9A52  u32 lobby (0: close the invitation), string lobby name, string who invites, BYTE seconds
//             ARENA_LOBBY_RESULT 0x9A53  an action refused, or with a word to say: BYTE op, BYTE result (0 ok), string
//                                  text (English, to show as it is; '' on ok)
//             ARENA_HISTORY 0x9A54 a page, the newest first: BYTE filter, u32 before (as asked), BYTE more (1: older
//                                  rows exist), BYTE count, count x (u32 match, BYTE kind (0 ranked, 2 unranked), BYTE end
//                                  (1 decided, 2 draw, 3 forfeit), BYTE result (0 loss, 1 win, 2 draw, 3 left the match),
//                                  WORD kills, WORD deaths, WORD assists, WORD own score, WORD enemy score, u32 seconds
//                                  it took, u32 when (Unix seconds, UTC), i32 rank change)
//             ARENA_HISTORY_MATCH 0x9A55  u32 match, BYTE count, count x (BYTE team, string name, BYTE job, WORD level,
//                                  WORD kills, WORD deaths, WORD assists, BYTE result (as above))
//
// The World decides everything (the queue, the lock, kills, bases, the clock, a lobby's PIN, its size and its host); the client shows it. The clock is the
// server's: the client counts from (when the state came) - sincePhaseMs.

import type { ArReader } from '../ar/ArReader';
import { PacketType } from '../constants';
import { clientPacket } from './packet';

export const ArenaMessageType = {
  ARENA_MOVING: 0x9a30, ARENA_STATE: 0x9a31, ARENA_VOTE: 0x9a32, ARENA_LOCK: 0x9a33,
  ARENA_PROMPT: 0x9a34, ARENA_QUEUE: 0x9a35, ARENA_RESULT: 0x9a36, ARENA_CHAT: 0x9a37, ARENA_TEAMS: 0x9a38,
  ARENA_ROSTER: 0x9a39, ARENA_VOICE: 0x9a3a, ARENA_SKILL: 0x9a3b, ARENA_PINGS: 0x9a3c, ARENA_LADDER: 0x9a3d,
  // custom (owner 2026-12-26): the unranked lobbies and the match history
  ARENA_LOBBY: 0x9a50, ARENA_LOBBIES: 0x9a51, ARENA_INVITE: 0x9a52, ARENA_LOBBY_RESULT: 0x9a53,
  ARENA_HISTORY: 0x9a54, ARENA_HISTORY_MATCH: 0x9a55,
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
/** custom (owner 2026-12-26): what a match counts for: the ranked queue's, a GM's test, or an unranked lobby's. */
export type ArenaMatchKind = 'ranked' | 'test' | 'unranked';
/**
 * `end` 'none': this player left, and the match goes on without them. `kind` (owner 2026-12-26): only a ranked match has
 * a rank change and a new rank; in the others both are 0 and mean nothing.
 */
export interface ArenaResult {
  end: 'none' | 'win' | 'draw' | 'forfeit' | 'cancel'; winner: -1 | 0 | 1; delta: number; newRank: number; kind: ArenaMatchKind;
}
/** Log in again on this channel now (the kept login): kind arena at the start, home at the end. */
export interface ArenaMoving { kind: 'arena' | 'home'; channel: number }
export interface ArenaChat { all: boolean; sameTeam: boolean; name: string; text: string }
/** Every member's team (0 Team A, 1 Team B), by player id. */
export interface ArenaTeams { teams: Array<{ playerId: number; team: 0 | 1 }> }

/** custom (owner 2026-12-23): a line of the team window. hp and hpMax are 0 while `away` (logged out) or `left`. */
export interface ArenaMember {
  playerId: number;
  status: 'here' | 'dead' | 'away' | 'left';
  hp: number;
  hpMax: number;
  kills: number;
  deaths: number;
  name: string;
}
/** The own team, the own player too. */
export interface ArenaRoster { members: ArenaMember[] }
/** A teammate's 60 ms of speech (the client's arena/voiceCodec.ts). */
export interface ArenaVoice { playerId: number; sound: Uint8Array }
/** custom (owner 2026-12-23): an Arena skill's cooldown, the whole team's; `by`: who used it just now, '' for nobody. */
export interface ArenaSkill { skill: number; leftMs: number; coolMs: number; by: string }
/** custom (owner 2026-12-23): Scout: every enemy's place, to show for `leftMs`. */
export interface ArenaPings { leftMs: number; enemies: Array<{ playerId: number; x: number; z: number }> }

/** custom (owner 2026-12-23): the ladder shop: `limit` purchases an account may make in a week, `bought` it has made. */
export interface ArenaOffer { item: number; num: number; price: number; limit: number; bought: number }
/** The account's Arena Points and the shop. `open` false: the World has no numbers, and the rest is empty. */
export interface ArenaLadder {
  news: 'now' | 'paid' | 'bought' | 'limit' | 'short' | 'failed';
  /** What the match just paid. */
  gain: { match: number; firstWin: number; tier: number };
  /** The item just bought or refused. */
  item: number;
  open: boolean;
  points: number;
  weekPoints: number;
  weekCap: number;
  weekMatches: number;
  bonusMatches: number;
  /** What the week's bonus match will add; 0 once it has. */
  tierBonus: number;
  /** What a win now adds as the day's first; 0 once it has. */
  firstWin: number;
  offers: ArenaOffer[];
}

/** custom (owner 2026-12-26): a member of an unranked lobby, waiting on Team A (0) or Team B (1). */
export interface ArenaLobbyMember { playerId: number; name: string; team: 0 | 1; level: number; job: number }
/**
 * custom (owner 2026-12-26): the player's own lobby. `lobbyId` 0: in none, and `reason` says why the last one went (the
 * rest is empty). 'starting': the ready check is open. The PIN never comes, only `locked`.
 */
export interface ArenaLobby {
  lobbyId: number;
  reason: 'none' | 'left' | 'kicked' | 'ended' | 'closed';
  name: string;
  locked: boolean;
  hostId: number;
  status: 'waiting' | 'playing' | 'starting';
  members: ArenaLobbyMember[];
}
/** custom (owner 2026-12-26): a lobby in the browser's list. */
export interface ArenaLobbyRow { lobbyId: number; name: string; hostName: string; players: number; locked: boolean; status: 'waiting' | 'playing' }
/** Every lobby, as the World sorted them: the waiting ones first. */
export interface ArenaLobbies { lobbies: ArenaLobbyRow[] }
/** custom (owner 2026-12-26): an invitation to a lobby, `seconds` to answer; `lobbyId` 0 takes the open one away. */
export interface ArenaInvite { lobbyId: number; lobbyName: string; fromName: string; seconds: number }
/** custom (owner 2026-12-26): the World's word on a lobby action (`op`, as ARENA_LOBBY_OPS): `result` 0 is ok, with no text. */
export interface ArenaLobbyResult { op: number; result: number; text: string }

/** custom (owner 2026-12-26): which matches a page of the history has. */
export type ArenaHistoryFilter = 'all' | 'ranked' | 'unranked';
/** How a player came out of a match: 'left' is one who left it before its end. */
export type ArenaHistoryResult = 'loss' | 'win' | 'draw' | 'left';
/** custom (owner 2026-12-26): one of the player's own past matches. `time`: Unix seconds, UTC. `rankChange` is 0 out of ranked. */
export interface ArenaHistoryRow {
  matchId: number;
  kind: ArenaMatchKind;
  end: 'decided' | 'draw' | 'forfeit';
  result: ArenaHistoryResult;
  kills: number;
  deaths: number;
  assists: number;
  scoreOwn: number;
  scoreEnemy: number;
  durationSec: number;
  time: number;
  rankChange: number;
}
/** A page, the newest first; `filter` and `before` are the request's, `more`: older rows exist. */
export interface ArenaHistory { filter: ArenaHistoryFilter; before: number; more: boolean; rows: ArenaHistoryRow[] }
export interface ArenaHistoryPlayer {
  team: 0 | 1; name: string; job: number; level: number; kills: number; deaths: number; assists: number; result: ArenaHistoryResult;
}
/** custom (owner 2026-12-26): everyone who played one match. */
export interface ArenaHistoryMatch { matchId: number; players: ArenaHistoryPlayer[] }

export type ArenaMessage =
  | ({ type: 'arenaState' } & ArenaState)
  | ({ type: 'arenaVote' } & ArenaVote)
  | ({ type: 'arenaLock' } & ArenaLock)
  | ({ type: 'arenaPrompt' } & ArenaPrompt)
  | ({ type: 'arenaQueue' } & ArenaQueue)
  | ({ type: 'arenaResult' } & ArenaResult)
  | ({ type: 'arenaMoving' } & ArenaMoving)
  | ({ type: 'arenaChat' } & ArenaChat)
  | ({ type: 'arenaTeams' } & ArenaTeams)
  | ({ type: 'arenaRoster' } & ArenaRoster)
  | ({ type: 'arenaVoice' } & ArenaVoice)
  | ({ type: 'arenaSkill' } & ArenaSkill)
  | ({ type: 'arenaPings' } & ArenaPings)
  | ({ type: 'arenaLadder' } & ArenaLadder)
  // custom (owner 2026-12-26): the unranked lobbies and the match history
  | ({ type: 'arenaLobby' } & ArenaLobby)
  | ({ type: 'arenaLobbies' } & ArenaLobbies)
  | ({ type: 'arenaInvite' } & ArenaInvite)
  | ({ type: 'arenaLobbyResult' } & ArenaLobbyResult)
  | ({ type: 'arenaHistory' } & ArenaHistory)
  | ({ type: 'arenaHistoryMatch' } & ArenaHistoryMatch);

/**
 * custom (owner 2026-12-26): what a player does with the unranked lobbies (ARENA_LOBBY's ops). `pin`: '' for a public
 * lobby, or when the player was not asked for one. The World checks every one of them again.
 */
export type ArenaLobbyAction =
  | { op: 'create'; name: string; pin: string }
  | { op: 'join'; lobbyId: number; pin: string }
  | { op: 'leave' }
  | { op: 'team'; team: 0 | 1 }
  | { op: 'kick'; playerId: number }
  | { op: 'invite'; name: string }
  | { op: 'inviteAnswer'; lobbyId: number; accept: boolean }
  | { op: 'start' }
  | { op: 'list' };
/** ARENA_LOBBY's op numbers, as ARENA_LOBBY_RESULT names them too. */
export const ARENA_LOBBY_OPS = { create: 1, join: 2, leave: 3, team: 4, kick: 5, invite: 6, inviteAnswer: 7, start: 8, list: 9 } as const;

/** custom (owner 2026-12-26): a page of the own history (`before` 0: the newest; else the lowest match id shown), or one match. */
export type ArenaHistoryAsk =
  | { what: 'page'; filter: ArenaHistoryFilter; before: number }
  | { what: 'match'; matchId: number };

/** The packets as the pretend servers read them (`decodeWorldPacket`). */
export type ArenaPacket =
  | { type: 'arenaJoin' } | { type: 'arenaLeave' } | { type: 'arenaLoaded' } | { type: 'arenaRank' }
  | { type: 'arenaAccept'; ok: boolean } | { type: 'arenaVote'; forfeit: boolean } | { type: 'arenaVoice'; sound: Uint8Array }
  | { type: 'arenaSkill'; skill: number } | { type: 'arenaBuy'; item: number; price: number }
  | ({ type: 'arenaLobby' } & ArenaLobbyAction) | ({ type: 'arenaHistory' } & ArenaHistoryAsk);

export function encodeArenaJoin(): Uint8Array {
  return clientPacket(PacketType.ARENA_JOIN).toBytes();
}

export function encodeArenaLeave(): Uint8Array {
  return clientPacket(PacketType.ARENA_LEAVE).toBytes();
}

export function encodeArenaLoaded(): Uint8Array {
  return clientPacket(PacketType.ARENA_LOADED).toBytes();
}

/** The Arena window opened: the rank and record, please (an ARENA_QUEUE comes back). */
export function encodeArenaRank(): Uint8Array {
  return clientPacket(PacketType.ARENA_RANK).toBytes();
}

export function encodeArenaAccept(ok: boolean): Uint8Array {
  return clientPacket(PacketType.ARENA_ACCEPT).u8(ok ? 1 : 0).toBytes();
}

export function encodeArenaVote(forfeit: boolean): Uint8Array {
  return clientPacket(PacketType.ARENA_VOTE).u8(forfeit ? 1 : 0).toBytes();
}

/** custom (owner 2026-12-23): the open mic's sound for the own team. */
export function encodeArenaVoice(sound: Uint8Array): Uint8Array {
  return clientPacket(PacketType.ARENA_VOICE).u16(sound.byteLength).bytes(sound).toBytes();
}

/** custom (owner 2026-12-23): uses an Arena skill for the whole team. */
export function encodeArenaSkill(skill: number): Uint8Array {
  return clientPacket(PacketType.ARENA_SKILL).u8(skill).toBytes();
}

/** custom (owner 2026-12-23): one purchase in the ladder shop; the World refuses it when the price has changed. */
export function encodeArenaBuy(item: number, price: number): Uint8Array {
  return clientPacket(PacketType.ARENA_BUY).u32(item).i32(price).toBytes();
}

/** custom (owner 2026-12-26): one action with the unranked lobbies: the op, then what it needs. */
export function encodeArenaLobby(action: ArenaLobbyAction): Uint8Array {
  const w = clientPacket(PacketType.ARENA_LOBBY).u8(ARENA_LOBBY_OPS[action.op]);
  switch (action.op) {
    case 'create': w.string(action.name).string(action.pin); break;
    case 'join': w.u32(action.lobbyId).string(action.pin); break;
    case 'team': w.u8(action.team); break;
    case 'kick': w.u32(action.playerId); break;
    case 'invite': w.string(action.name); break;
    case 'inviteAnswer': w.u32(action.lobbyId).u8(action.accept ? 1 : 0); break;
    default: break; // leave, start and list carry nothing
  }
  return w.toBytes();
}

const FILTERS: ReadonlyArray<ArenaHistoryFilter> = ['all', 'ranked', 'unranked'];

/** custom (owner 2026-12-26): asks for a page of the own match history, or for one match's players. */
export function encodeArenaHistory(ask: ArenaHistoryAsk): Uint8Array {
  const w = clientPacket(PacketType.ARENA_HISTORY);
  if (ask.what === 'page') w.u8(0).u8(FILTERS.indexOf(ask.filter)).u32(ask.before);
  else w.u8(1).u32(ask.matchId);
  return w.toBytes();
}

/** A lobby action as the pretend servers read it; an op the World does not know is a list. */
function readLobbyAction(r: ArReader): ArenaLobbyAction {
  switch (r.u8()) {
    case ARENA_LOBBY_OPS.create: return { op: 'create', name: r.string(64), pin: r.string(64) };
    case ARENA_LOBBY_OPS.join: return { op: 'join', lobbyId: r.u32(), pin: r.string(64) };
    case ARENA_LOBBY_OPS.leave: return { op: 'leave' };
    case ARENA_LOBBY_OPS.team: return { op: 'team', team: r.u8() === 1 ? 1 : 0 };
    case ARENA_LOBBY_OPS.kick: return { op: 'kick', playerId: r.u32() };
    case ARENA_LOBBY_OPS.invite: return { op: 'invite', name: r.string(64) };
    case ARENA_LOBBY_OPS.inviteAnswer: return { op: 'inviteAnswer', lobbyId: r.u32(), accept: r.u8() !== 0 };
    case ARENA_LOBBY_OPS.start: return { op: 'start' };
    default: return { op: 'list' };
  }
}

function readHistoryAsk(r: ArReader): ArenaHistoryAsk {
  if (r.u8() === 0) return { what: 'page', filter: FILTERS[r.u8()] ?? 'all', before: r.u32() };
  return { what: 'match', matchId: r.u32() };
}

/** The packet's body, after the type (`decodeWorldPacket`). */
export function readArenaPacket(packetType: number, r: ArReader): ArenaPacket {
  let p: ArenaPacket;
  switch (packetType) {
    case PacketType.ARENA_JOIN: p = { type: 'arenaJoin' }; break;
    case PacketType.ARENA_LEAVE: p = { type: 'arenaLeave' }; break;
    case PacketType.ARENA_LOADED: p = { type: 'arenaLoaded' }; break;
    case PacketType.ARENA_RANK: p = { type: 'arenaRank' }; break;
    case PacketType.ARENA_VOICE: p = { type: 'arenaVoice', sound: r.bytes(r.u16()) }; break;
    case PacketType.ARENA_SKILL: p = { type: 'arenaSkill', skill: r.u8() }; break;
    case PacketType.ARENA_BUY: p = { type: 'arenaBuy', item: r.u32(), price: r.i32() }; break;
    case PacketType.ARENA_ACCEPT: p = { type: 'arenaAccept', ok: r.u8() !== 0 }; break;
    case PacketType.ARENA_LOBBY: p = { type: 'arenaLobby', ...readLobbyAction(r) }; break; // custom (owner 2026-12-26)
    case PacketType.ARENA_HISTORY: p = { type: 'arenaHistory', ...readHistoryAsk(r) }; break;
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

const STATUS: ReadonlyArray<ArenaMember['status']> = ['here', 'dead', 'away', 'left'];

function readRoster(r: ArReader): ArenaMessage {
  const members: ArenaMember[] = [];
  for (let n = r.u8(); n > 0; n--) {
    members.push({
      playerId: r.u32(), status: STATUS[r.u8()] ?? 'away', hp: r.i32(), hpMax: r.i32(), kills: r.u16(), deaths: r.u16(), name: r.string(64),
    });
  }
  return { type: 'arenaRoster', members };
}

function readPings(r: ArReader): ArenaMessage {
  const leftMs = r.u32();
  const enemies: ArenaPings['enemies'] = [];
  for (let n = r.u8(); n > 0; n--) enemies.push({ playerId: r.u32(), x: r.f32(), z: r.f32() });
  return { type: 'arenaPings', leftMs, enemies };
}

const NEWS: ReadonlyArray<ArenaLadder['news']> = ['now', 'paid', 'bought', 'limit', 'short', 'failed'];

function readLadder(r: ArReader): ArenaMessage {
  const news = NEWS[r.u8()] ?? 'now';
  const gain = { match: r.i32(), firstWin: r.i32(), tier: r.i32() };
  const item = r.u32(), open = r.u8() !== 0;
  const points = r.i32(), weekPoints = r.i32(), weekCap = r.i32(), weekMatches = r.i32(), bonusMatches = r.i32();
  const tierBonus = r.i32(), firstWin = r.i32();
  const offers: ArenaOffer[] = [];
  for (let n = r.u8(); n > 0; n--) offers.push({ item: r.u32(), num: r.i32(), price: r.i32(), limit: r.i32(), bought: r.i32() });
  return { type: 'arenaLadder', news, gain, item, open, points, weekPoints, weekCap, weekMatches, bonusMatches, tierBonus, firstWin, offers };
}

function readResult(r: ArReader): ArenaMessage {
  const end = ENDS[r.u8()] ?? 'none';
  const w = r.u8();
  const winner = w === 0 ? 0 : w === 1 ? 1 : -1;
  return { type: 'arenaResult', end, winner, delta: r.i32(), newRank: r.i32(), kind: KINDS[r.u8()] ?? 'ranked' };
}

const KINDS: ReadonlyArray<ArenaMatchKind> = ['ranked', 'test', 'unranked'];
const REASONS: ReadonlyArray<ArenaLobby['reason']> = ['none', 'left', 'kicked', 'ended', 'closed'];
const LOBBY_STATUS: ReadonlyArray<ArenaLobby['status']> = ['waiting', 'playing', 'starting'];
const HISTORY_ENDS: Record<number, ArenaHistoryRow['end']> = { 2: 'draw', 3: 'forfeit' };
const HISTORY_RESULTS: ReadonlyArray<ArenaHistoryResult> = ['loss', 'win', 'draw', 'left'];

/** custom (owner 2026-12-26): the own lobby, or none with the reason and nothing after it. */
function readLobby(r: ArReader): ArenaMessage {
  const lobbyId = r.u32();
  if (lobbyId === 0) {
    return { type: 'arenaLobby', lobbyId, reason: REASONS[r.u8()] ?? 'none', name: '', locked: false, hostId: 0, status: 'waiting', members: [] };
  }
  const name = r.string(64), locked = r.u8() !== 0, hostId = r.u32(), status = LOBBY_STATUS[r.u8()] ?? 'waiting';
  const members: ArenaLobbyMember[] = [];
  for (let n = r.u8(); n > 0; n--) {
    members.push({ playerId: r.u32(), name: r.string(64), team: r.u8() === 1 ? 1 : 0, level: r.u16(), job: r.u8() });
  }
  return { type: 'arenaLobby', lobbyId, reason: 'none', name, locked, hostId, status, members };
}

function readLobbies(r: ArReader): ArenaMessage {
  const lobbies: ArenaLobbyRow[] = [];
  for (let n = r.u8(); n > 0; n--) {
    lobbies.push({
      lobbyId: r.u32(), name: r.string(64), hostName: r.string(64), players: r.u8(), locked: r.u8() !== 0,
      status: r.u8() === 1 ? 'playing' : 'waiting',
    });
  }
  return { type: 'arenaLobbies', lobbies };
}

function readHistory(r: ArReader): ArenaMessage {
  const filter = FILTERS[r.u8()] ?? 'all', before = r.u32(), more = r.u8() !== 0;
  const rows: ArenaHistoryRow[] = [];
  for (let n = r.u8(); n > 0; n--) {
    rows.push({
      matchId: r.u32(), kind: KINDS[r.u8()] ?? 'ranked', end: HISTORY_ENDS[r.u8()] ?? 'decided', result: HISTORY_RESULTS[r.u8()] ?? 'loss',
      kills: r.u16(), deaths: r.u16(), assists: r.u16(), scoreOwn: r.u16(), scoreEnemy: r.u16(), durationSec: r.u32(), time: r.u32(),
      rankChange: r.i32(),
    });
  }
  return { type: 'arenaHistory', filter, before, more, rows };
}

function readHistoryMatch(r: ArReader): ArenaMessage {
  const matchId = r.u32();
  const players: ArenaHistoryPlayer[] = [];
  for (let n = r.u8(); n > 0; n--) {
    players.push({
      team: r.u8() === 1 ? 1 : 0, name: r.string(64), job: r.u8(), level: r.u16(), kills: r.u16(), deaths: r.u16(), assists: r.u16(),
      result: HISTORY_RESULTS[r.u8()] ?? 'loss',
    });
  }
  return { type: 'arenaHistoryMatch', matchId, players };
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
  [ArenaMessageType.ARENA_ROSTER, readRoster],
  [ArenaMessageType.ARENA_VOICE, (r) => ({ type: 'arenaVoice', playerId: r.u32(), sound: r.bytes(r.u16()) })],
  [ArenaMessageType.ARENA_SKILL, (r) => ({ type: 'arenaSkill', skill: r.u8(), leftMs: r.u32(), coolMs: r.u32(), by: r.string(64) })],
  [ArenaMessageType.ARENA_PINGS, readPings],
  [ArenaMessageType.ARENA_LADDER, readLadder],
  [ArenaMessageType.ARENA_CHAT, (r) => ({ type: 'arenaChat', all: r.u8() !== 0, sameTeam: r.u8() !== 0, name: r.string(64), text: r.string(1024) })],
  // custom (owner 2026-12-26): the unranked lobbies and the match history
  [ArenaMessageType.ARENA_LOBBY, readLobby],
  [ArenaMessageType.ARENA_LOBBIES, readLobbies],
  [ArenaMessageType.ARENA_INVITE, (r) => ({ type: 'arenaInvite', lobbyId: r.u32(), lobbyName: r.string(64), fromName: r.string(64), seconds: r.u8() })],
  [ArenaMessageType.ARENA_LOBBY_RESULT, (r) => ({ type: 'arenaLobbyResult', op: r.u8(), result: r.u8(), text: r.string(1024) })],
  [ArenaMessageType.ARENA_HISTORY, readHistory],
  [ArenaMessageType.ARENA_HISTORY_MATCH, readHistoryMatch],
];
