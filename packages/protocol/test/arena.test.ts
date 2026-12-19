// custom (owner 2026-12-17): Arena 6v6. The web client's arena packets as the World reads them (CDPSrvr::OnArena*,
// outer repo patches/2026-12-17-arena.patch), and the World's ARENA_* snapshots as CUser::AddArena* writes them.
import { describe, expect, it } from 'vitest';
import {
  encodeBundle, writeArenaChat, writeArenaLock, writeArenaMoving, writeArenaPrompt, writeArenaQueue, writeArenaResult,
  writeArenaState, writeArenaTeams, writeArenaVote,
} from '@flyffweb/testkit';
import type { ScriptMessage } from '@flyffweb/testkit';
import {
  ArenaMessageType, PacketType, WORLD_READERS, decodeWorldPacket, encodeArenaAccept, encodeArenaJoin, encodeArenaLeave,
  encodeArenaLoaded, encodeArenaVote, readBundle,
} from '../src';
import type { ArenaChat, ArenaMoving, ArenaPrompt, ArenaQueue, ArenaResult, ArenaState, ArenaTeams } from '../src';

const PLAYER = 9;

function read(messages: ScriptMessage[]) {
  const result = readBundle(encodeBundle(PacketType.SNAPSHOT, PLAYER, messages), WORLD_READERS);
  expect(result.skipped).toEqual([]);
  expect(result.mismatched).toEqual([]);
  return result.messages;
}

function one(message: ScriptMessage) {
  const [m] = read([message]);
  expect(m?.objectId).toBe(PLAYER);
  return m?.value;
}

describe('the Arena 6v6 packets (custom, owner 2026-12-17)', () => {
  it('the ids (MsgHdr.h)', () => {
    expect(PacketType.ARENA_JOIN).toBe(0x8fff0208);
    expect(PacketType.ARENA_LEAVE).toBe(0x8fff0209);
    expect(PacketType.ARENA_ACCEPT).toBe(0x8fff020a);
    expect(PacketType.ARENA_LOADED).toBe(0x8fff020b);
    expect(PacketType.ARENA_VOTE).toBe(0x8fff020e);
    expect(ArenaMessageType).toEqual({
      ARENA_MOVING: 0x9a30, ARENA_STATE: 0x9a31, ARENA_VOTE: 0x9a32, ARENA_LOCK: 0x9a33,
      ARENA_PROMPT: 0x9a34, ARENA_QUEUE: 0x9a35, ARENA_RESULT: 0x9a36, ARENA_CHAT: 0x9a37,
      ARENA_TEAMS: 0x9a38,
    });
  });

  it('join, leave and loaded are bare; accept and vote carry one byte', () => {
    const join = encodeArenaJoin();
    expect(join.length).toBe(4 + 4);
    expect([...join.slice(4, 8)]).toEqual([0x08, 0x02, 0xff, 0x8f]);
    expect(decodeWorldPacket(join)).toEqual({ type: 'arenaJoin' });
    expect(decodeWorldPacket(encodeArenaLeave())).toEqual({ type: 'arenaLeave' });
    expect(decodeWorldPacket(encodeArenaLoaded())).toEqual({ type: 'arenaLoaded' });

    const accept = encodeArenaAccept(true);
    expect([...accept.slice(8)]).toEqual([1]);
    expect(decodeWorldPacket(accept)).toEqual({ type: 'arenaAccept', ok: true });
    expect(decodeWorldPacket(encodeArenaAccept(false))).toEqual({ type: 'arenaAccept', ok: false });

    const vote = encodeArenaVote(true);
    expect([...vote.slice(8)]).toEqual([1]);
    expect(decodeWorldPacket(vote)).toEqual({ type: 'arenaVote', forfeit: true });
    expect(decodeWorldPacket(encodeArenaVote(false))).toEqual({ type: 'arenaVote', forfeit: false });
  });

  it('state: BYTE phase, BYTE team, int score x2, BYTE swapped, u32 ms since the phase, u32 ms since live', () => {
    const s: ArenaState = { phase: 'live', myTeam: 1, score: [12, 15], swapped: true, sincePhaseMs: 301_250, sinceLiveMs: 301_250 };
    const msg = writeArenaState(PLAYER, s);
    expect(msg.fields.length).toBe(1 + 1 + 4 + 4 + 1 + 4 + 4);
    expect([...msg.fields.slice(0, 2)]).toEqual([2, 1]);
    expect(one(msg)).toEqual({ type: 'arenaState', ...s });
    for (const phase of ['loading', 'prep', 'ended', 'none'] as const) {
      const t: ArenaState = { phase, myTeam: 0, score: [0, 30], swapped: false, sincePhaseMs: 0, sinceLiveMs: 0 };
      expect(one(writeArenaState(PLAYER, t))).toEqual({ type: 'arenaState', ...t });
    }
    expect([...writeArenaState(PLAYER, { phase: 'none', myTeam: 0, score: [0, 0], swapped: false, sincePhaseMs: 0, sinceLiveMs: 0 }).fields.slice(0, 1)]).toEqual([255]);
  });

  it('vote, lock and prompt', () => {
    expect(one(writeArenaVote(PLAYER, { seconds: 15 }))).toEqual({ type: 'arenaVote', seconds: 15 });
    expect(one(writeArenaLock(PLAYER, { locked: true }))).toEqual({ type: 'arenaLock', locked: true });
    expect(one(writeArenaLock(PLAYER, { locked: false }))).toEqual({ type: 'arenaLock', locked: false });
    const prompts: ArenaPrompt[] = [{ kind: 'accept', seconds: 15 }, { kind: 'return', seconds: 0 }, { kind: 'close', seconds: 0 }];
    for (const p of prompts) expect(one(writeArenaPrompt(PLAYER, p))).toEqual({ type: 'arenaPrompt', ...p });
    expect([...writeArenaPrompt(PLAYER, { kind: 'close', seconds: 0 }).fields]).toEqual([255, 0]);
  });

  it('queue and result (the winner is a signed char, -1 none)', () => {
    const q: ArenaQueue = { state: 'barred', seconds: 287, rank: 415, wins: 9, losses: 4 };
    expect(writeArenaQueue(PLAYER, q).fields.length).toBe(1 + 4 + 4 + 4 + 4);
    expect(one(writeArenaQueue(PLAYER, q))).toEqual({ type: 'arenaQueue', ...q });
    expect(one(writeArenaQueue(PLAYER, { ...q, state: 'searching' }))).toEqual({ type: 'arenaQueue', ...q, state: 'searching' });
    const lost: ArenaResult = { end: 'win', winner: 0, delta: -18, newRank: 0 };
    expect(one(writeArenaResult(PLAYER, lost))).toEqual({ type: 'arenaResult', ...lost });
    const draw: ArenaResult = { end: 'draw', winner: -1, delta: 0, newRank: 120 };
    expect([...writeArenaResult(PLAYER, draw).fields.slice(0, 2)]).toEqual([2, 0xff]);
    expect(one(writeArenaResult(PLAYER, draw))).toEqual({ type: 'arenaResult', ...draw });
    for (const end of ['forfeit', 'cancel'] as const)
      expect(one(writeArenaResult(PLAYER, { ...draw, end }))).toEqual({ type: 'arenaResult', ...draw, end });
  });

  it('moving: BYTE kind (0 arena, 1 home), u32 channel', () => {
    const m: ArenaMoving = { kind: 'arena', channel: 2 };
    expect([...writeArenaMoving(PLAYER, m).fields]).toEqual([0, 2, 0, 0, 0]);
    expect(one(writeArenaMoving(PLAYER, m))).toEqual({ type: 'arenaMoving', ...m });
    expect(one(writeArenaMoving(PLAYER, { kind: 'home', channel: 1 }))).toEqual({ type: 'arenaMoving', kind: 'home', channel: 1 });
  });

  it('chat: BYTE all, BYTE same team, the name, the text', () => {
    const c: ArenaChat = { all: true, sameTeam: false, name: 'Blouflash', text: 'gg wp' };
    expect(one(writeArenaChat(PLAYER, c))).toEqual({ type: 'arenaChat', ...c });
    const team: ArenaChat = { all: false, sameTeam: true, name: 'Ally', text: 'push mid' };
    expect(one(writeArenaChat(PLAYER, team))).toEqual({ type: 'arenaChat', ...team });
  });

  it('teams (Task 12, 0x9A38): BYTE count, then u32 player id and BYTE team each', () => {
    expect(ArenaMessageType.ARENA_TEAMS).toBe(0x9a38);
    const t: ArenaTeams = { teams: [{ playerId: 70001, team: 0 }, { playerId: 70002, team: 1 }] };
    const fields = writeArenaTeams(PLAYER, t).fields;
    expect(fields.length).toBe(1 + 2 * 5);
    expect([...fields.slice(0, 6)]).toEqual([2, 0x71, 0x11, 0x01, 0x00, 0]);
    expect(one(writeArenaTeams(PLAYER, t))).toEqual({ type: 'arenaTeams', ...t });
    expect(one(writeArenaTeams(PLAYER, { teams: [] }))).toEqual({ type: 'arenaTeams', teams: [] });
  });
});
