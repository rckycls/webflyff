// custom (owner 2026-12-17): Arena 6v6's ARENA_* snapshots as the World's patch writes them (`CUser::AddArena*`, under
// the player's own id, outer repo patches/2026-12-17-arena.patch), in the order of the readers (`@flyffweb/protocol`
// world/arena.ts). The pretend servers read the client's packets with `decodeWorldPacket` (arenaJoin, arenaLeave,
// arenaAccept, arenaLoaded, arenaVote).

import { ArWriter, ArenaMessageType } from '@flyffweb/protocol';
import type {
  ArenaChat, ArenaHistory, ArenaHistoryMatch, ArenaInvite, ArenaLadder, ArenaLobbies, ArenaLobby, ArenaLobbyResult, ArenaLock, ArenaMoving, ArenaPings,
  ArenaPrompt, ArenaQueue, ArenaResult, ArenaRoster, ArenaSkill, ArenaState, ArenaTeams, ArenaVoice, ArenaVote,
} from '@flyffweb/protocol';
import type { ScriptMessage } from './world';

const PHASE = { loading: 0, prep: 1, live: 2, ended: 3, none: 255 } as const;
const PROMPT = { accept: 0, return: 1, close: 255 } as const;
const QUEUE = { out: 0, searching: 1, barred: 2 } as const;
const END = { none: 0, win: 1, draw: 2, forfeit: 3, cancel: 4 } as const;
/** custom (owner 2026-12-26): what a match counts for (the result's last byte, and a history row's). */
const KIND = { ranked: 0, test: 1, unranked: 2 } as const;

function message(type: number, w: ArWriter, objectId: number): ScriptMessage {
  return { objectId, type, fields: w.toBytes() };
}

export function writeArenaState(objectId: number, s: ArenaState): ScriptMessage {
  const w = new ArWriter().u8(PHASE[s.phase]).u8(s.myTeam).i32(s.score[0]).i32(s.score[1]).u8(s.swapped ? 1 : 0)
    .u32(s.sincePhaseMs).u32(s.sinceLiveMs);
  return message(ArenaMessageType.ARENA_STATE, w, objectId);
}

export function writeArenaVote(objectId: number, v: ArenaVote): ScriptMessage {
  return message(ArenaMessageType.ARENA_VOTE, new ArWriter().u8(v.seconds), objectId);
}

export function writeArenaLock(objectId: number, l: ArenaLock): ScriptMessage {
  return message(ArenaMessageType.ARENA_LOCK, new ArWriter().u8(l.locked ? 1 : 0), objectId);
}

export function writeArenaPrompt(objectId: number, p: ArenaPrompt): ScriptMessage {
  return message(ArenaMessageType.ARENA_PROMPT, new ArWriter().u8(PROMPT[p.kind]).u8(p.seconds), objectId);
}

export function writeArenaQueue(objectId: number, q: ArenaQueue): ScriptMessage {
  const w = new ArWriter().u8(QUEUE[q.state]).u32(q.seconds).i32(q.rank).i32(q.wins).i32(q.losses);
  return message(ArenaMessageType.ARENA_QUEUE, w, objectId);
}

export function writeArenaResult(objectId: number, r: ArenaResult): ScriptMessage {
  const w = new ArWriter().u8(END[r.end]).u8(r.winner & 0xff).i32(r.delta).i32(r.newRank).u8(KIND[r.kind]);
  return message(ArenaMessageType.ARENA_RESULT, w, objectId);
}

export function writeArenaMoving(objectId: number, m: ArenaMoving): ScriptMessage {
  return message(ArenaMessageType.ARENA_MOVING, new ArWriter().u8(m.kind === 'arena' ? 0 : 1).u32(m.channel), objectId);
}

export function writeArenaTeams(objectId: number, t: ArenaTeams): ScriptMessage {
  const w = new ArWriter().u8(t.teams.length);
  for (const { playerId, team } of t.teams) w.u32(playerId).u8(team);
  return message(ArenaMessageType.ARENA_TEAMS, w, objectId);
}

const STATUS = { here: 0, dead: 1, away: 2, left: 3 } as const;

/** custom (owner 2026-12-23): the team window's lines. */
export function writeArenaRoster(objectId: number, r: ArenaRoster): ScriptMessage {
  const w = new ArWriter().u8(r.members.length);
  for (const m of r.members) w.u32(m.playerId).u8(STATUS[m.status]).i32(m.hp).i32(m.hpMax).u16(m.kills).u16(m.deaths).string(m.name);
  return message(ArenaMessageType.ARENA_ROSTER, w, objectId);
}

/** custom (owner 2026-12-23): a teammate's open mic. */
export function writeArenaVoice(objectId: number, v: ArenaVoice): ScriptMessage {
  return message(ArenaMessageType.ARENA_VOICE, new ArWriter().u32(v.playerId).u16(v.sound.byteLength).bytes(v.sound), objectId);
}

/** custom (owner 2026-12-23): an Arena skill's cooldown, and who used it. */
export function writeArenaSkill(objectId: number, s: ArenaSkill): ScriptMessage {
  return message(ArenaMessageType.ARENA_SKILL, new ArWriter().u8(s.skill).u32(s.leftMs).u32(s.coolMs).string(s.by), objectId);
}

/** custom (owner 2026-12-23): Scout's enemies. */
export function writeArenaPings(objectId: number, p: ArenaPings): ScriptMessage {
  const w = new ArWriter().u32(p.leftMs).u8(p.enemies.length);
  for (const { playerId, x, z } of p.enemies) w.u32(playerId).f32(x).f32(z);
  return message(ArenaMessageType.ARENA_PINGS, w, objectId);
}

const NEWS = { now: 0, paid: 1, bought: 2, limit: 3, short: 4, failed: 5 } as const;

/** custom (owner 2026-12-23): Arena Points and the ladder shop. */
export function writeArenaLadder(objectId: number, l: ArenaLadder): ScriptMessage {
  const w = new ArWriter().u8(NEWS[l.news]).i32(l.gain.match).i32(l.gain.firstWin).i32(l.gain.tier).u32(l.item).u8(l.open ? 1 : 0);
  w.i32(l.points).i32(l.weekPoints).i32(l.weekCap).i32(l.weekMatches).i32(l.bonusMatches).i32(l.tierBonus).i32(l.firstWin);
  w.u8(l.offers.length);
  for (const o of l.offers) w.u32(o.item).i32(o.num).i32(o.price).i32(o.limit).i32(o.bought);
  return message(ArenaMessageType.ARENA_LADDER, w, objectId);
}

export function writeArenaChat(objectId: number, c: ArenaChat): ScriptMessage {
  const w = new ArWriter().u8(c.all ? 1 : 0).u8(c.sameTeam ? 1 : 0).string(c.name).string(c.text);
  return message(ArenaMessageType.ARENA_CHAT, w, objectId);
}

const REASON = { none: 0, left: 1, kicked: 2, ended: 3, closed: 4 } as const;
const LOBBY_STATUS = { waiting: 0, playing: 1, starting: 2 } as const;
const FILTER = { all: 0, ranked: 1, unranked: 2 } as const;
const HISTORY_END = { decided: 1, draw: 2, forfeit: 3 } as const;
const HISTORY_RESULT = { loss: 0, win: 1, draw: 2, left: 3 } as const;

/** custom (owner 2026-12-26): the player's own lobby; with id 0 only the reason follows. */
export function writeArenaLobby(objectId: number, l: ArenaLobby): ScriptMessage {
  const w = new ArWriter().u32(l.lobbyId);
  if (l.lobbyId === 0) return message(ArenaMessageType.ARENA_LOBBY, w.u8(REASON[l.reason]), objectId);
  w.string(l.name).u8(l.locked ? 1 : 0).u32(l.hostId).u8(LOBBY_STATUS[l.status]).u8(l.members.length);
  for (const m of l.members) w.u32(m.playerId).string(m.name).u8(m.team).u16(m.level).u8(m.job);
  return message(ArenaMessageType.ARENA_LOBBY, w, objectId);
}

/** custom (owner 2026-12-26): the lobby browser's list. */
export function writeArenaLobbies(objectId: number, l: ArenaLobbies): ScriptMessage {
  const w = new ArWriter().u8(l.lobbies.length);
  for (const row of l.lobbies) w.u32(row.lobbyId).string(row.name).string(row.hostName).u8(row.players).u8(row.locked ? 1 : 0).u8(LOBBY_STATUS[row.status]);
  return message(ArenaMessageType.ARENA_LOBBIES, w, objectId);
}

/** custom (owner 2026-12-26): an invitation to a lobby (id 0 closes the open one). */
export function writeArenaInvite(objectId: number, i: ArenaInvite): ScriptMessage {
  return message(ArenaMessageType.ARENA_INVITE, new ArWriter().u32(i.lobbyId).string(i.lobbyName).string(i.fromName).u8(i.seconds), objectId);
}

/** custom (owner 2026-12-26): the World's word on a lobby action. */
export function writeArenaLobbyResult(objectId: number, r: ArenaLobbyResult): ScriptMessage {
  return message(ArenaMessageType.ARENA_LOBBY_RESULT, new ArWriter().u8(r.op).u8(r.result).string(r.text), objectId);
}

/** custom (owner 2026-12-26): a page of the own match history. */
export function writeArenaHistory(objectId: number, h: ArenaHistory): ScriptMessage {
  const w = new ArWriter().u8(FILTER[h.filter]).u32(h.before).u8(h.more ? 1 : 0).u8(h.rows.length);
  for (const row of h.rows) {
    w.u32(row.matchId).u8(KIND[row.kind]).u8(HISTORY_END[row.end]).u8(HISTORY_RESULT[row.result]).u16(row.kills).u16(row.deaths).u16(row.assists)
      .u16(row.scoreOwn).u16(row.scoreEnemy).u32(row.durationSec).u32(row.time).i32(row.rankChange);
  }
  return message(ArenaMessageType.ARENA_HISTORY, w, objectId);
}

/** custom (owner 2026-12-26): one past match's players. */
export function writeArenaHistoryMatch(objectId: number, m: ArenaHistoryMatch): ScriptMessage {
  const w = new ArWriter().u32(m.matchId).u8(m.players.length);
  for (const p of m.players) w.u8(p.team).string(p.name).u8(p.job).u16(p.level).u16(p.kills).u16(p.deaths).u16(p.assists).u8(HISTORY_RESULT[p.result]);
  return message(ArenaMessageType.ARENA_HISTORY_MATCH, w, objectId);
}
