// custom (owner 2026-12-17): Arena 6v6's ARENA_* snapshots as the World's patch writes them (`CUser::AddArena*`, under
// the player's own id, outer repo patches/2026-12-17-arena.patch), in the order of the readers (`@flyffweb/protocol`
// world/arena.ts). The pretend servers read the client's packets with `decodeWorldPacket` (arenaJoin, arenaLeave,
// arenaAccept, arenaLoaded, arenaVote).

import { ArWriter, ArenaMessageType } from '@flyffweb/protocol';
import type { ArenaChat, ArenaLadder, ArenaLock, ArenaMoving, ArenaPings, ArenaPrompt, ArenaQueue, ArenaResult, ArenaRoster, ArenaSkill, ArenaState, ArenaTeams, ArenaVoice, ArenaVote } from '@flyffweb/protocol';
import type { ScriptMessage } from './world';

const PHASE = { loading: 0, prep: 1, live: 2, ended: 3, none: 255 } as const;
const PROMPT = { accept: 0, return: 1, close: 255 } as const;
const QUEUE = { out: 0, searching: 1, barred: 2 } as const;
const END = { none: 0, win: 1, draw: 2, forfeit: 3, cancel: 4 } as const;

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
  const w = new ArWriter().u8(END[r.end]).u8(r.winner & 0xff).i32(r.delta).i32(r.newRank);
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
