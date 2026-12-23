// custom (owner 2026-12-17): Arena 6v6. The web client's arena packets as the World reads them (CDPSrvr::OnArena*,
// outer repo patches/2026-12-17-arena.patch), and the World's ARENA_* snapshots as CUser::AddArena* writes them.
import { describe, expect, it } from 'vitest';
import {
  encodeBundle, writeArenaLadder, writeArenaPings, writeArenaRoster, writeArenaSkill, writeArenaVoice, writeArenaChat, writeArenaLock, writeArenaMoving, writeArenaPrompt, writeArenaQueue, writeArenaResult,
  writeArenaState, writeArenaTeams, writeArenaVote,
} from '@flyffweb/testkit';
import type { ScriptMessage } from '@flyffweb/testkit';
import {
  ArenaMessageType, PacketType, WORLD_READERS, decodeWorldPacket, encodeArenaAccept, encodeArenaJoin, encodeArenaLeave,
  encodeArenaBuy, encodeArenaLoaded, encodeArenaRank, encodeArenaSkill, encodeArenaVoice, encodeArenaVote, readBundle,
} from '../src';
import type { ArenaChat, ArenaLadder, ArenaMoving, ArenaPings, ArenaPrompt, ArenaQueue, ArenaResult, ArenaRoster, ArenaSkill, ArenaState, ArenaTeams } from '../src';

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
    expect(PacketType.ARENA_RANK).toBe(0x8fff020f);
    expect(PacketType.ARENA_VOICE).toBe(0x8fff0215);
    expect(PacketType.ARENA_SKILL).toBe(0x8fff0216);
    expect(PacketType.ARENA_BUY).toBe(0x8fff0217);
    expect(ArenaMessageType).toEqual({
      ARENA_MOVING: 0x9a30, ARENA_STATE: 0x9a31, ARENA_VOTE: 0x9a32, ARENA_LOCK: 0x9a33,
      ARENA_PROMPT: 0x9a34, ARENA_QUEUE: 0x9a35, ARENA_RESULT: 0x9a36, ARENA_CHAT: 0x9a37,
      ARENA_TEAMS: 0x9a38, ARENA_ROSTER: 0x9a39, ARENA_VOICE: 0x9a3a, ARENA_SKILL: 0x9a3b, ARENA_PINGS: 0x9a3c, ARENA_LADDER: 0x9a3d,
    });
  });

  it('join, leave, loaded and rank are bare; accept and vote carry one byte', () => {
    const join = encodeArenaJoin();
    expect(join.length).toBe(4 + 4);
    expect([...join.slice(4, 8)]).toEqual([0x08, 0x02, 0xff, 0x8f]);
    expect(decodeWorldPacket(join)).toEqual({ type: 'arenaJoin' });
    expect(decodeWorldPacket(encodeArenaLeave())).toEqual({ type: 'arenaLeave' });
    expect(decodeWorldPacket(encodeArenaLoaded())).toEqual({ type: 'arenaLoaded' });
    expect(encodeArenaRank().length).toBe(4 + 4);
    expect(decodeWorldPacket(encodeArenaRank())).toEqual({ type: 'arenaRank' });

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

  it('roster (owner 2026-12-23): BYTE count, then u32 player, BYTE status, int hp, int max, WORD kills, WORD deaths, the name', () => {
    const roster: ArenaRoster = { members: [
      { playerId: 70001, status: 'here', hp: 8123, hpMax: 90_000, kills: 4, deaths: 300, name: 'Blouflash' },
      { playerId: 70002, status: 'dead', hp: 0, hpMax: 12_000, kills: 0, deaths: 1, name: 'Ally' },
      { playerId: 70003, status: 'away', hp: 0, hpMax: 0, kills: 0, deaths: 0, name: 'Far' },
      { playerId: 70004, status: 'left', hp: 0, hpMax: 0, kills: 0, deaths: 0, name: 'Gone' },
    ] };
    const fields = writeArenaRoster(PLAYER, { members: [roster.members[0]!] }).fields;
    expect([...fields.slice(0, 18)]).toEqual([1, 0x71, 0x11, 1, 0, 0, 0xbb, 0x1f, 0, 0, 0x90, 0x5f, 1, 0, 4, 0, 0x2c, 1]);
    expect(one(writeArenaRoster(PLAYER, roster))).toEqual({ type: 'arenaRoster', ...roster });
  });

  it('voice (owner 2026-12-23): WORD size and the sound up; the teammate, WORD size and the sound down', () => {
    const sound = Uint8Array.from([1, 2, 250]);
    const packet = encodeArenaVoice(sound);
    expect([...packet.slice(4)]).toEqual([0x15, 0x02, 0xff, 0x8f, 3, 0, 1, 2, 250]);
    expect(decodeWorldPacket(packet)).toEqual({ type: 'arenaVoice', sound });
    const down = writeArenaVoice(PLAYER, { playerId: 70002, sound });
    expect([...down.fields]).toEqual([0x72, 0x11, 1, 0, 3, 0, 1, 2, 250]);
    expect(one(down)).toEqual({ type: 'arenaVoice', playerId: 70002, sound });
  });

  it('skills (owner 2026-12-23): BYTE skill up; its cooldown and its user, and the enemies on the map, down', () => {
    const packet = encodeArenaSkill(1);
    expect([...packet.slice(4)]).toEqual([0x16, 0x02, 0xff, 0x8f, 1]);
    expect(decodeWorldPacket(packet)).toEqual({ type: 'arenaSkill', skill: 1 });
    expect([ArenaMessageType.ARENA_SKILL, ArenaMessageType.ARENA_PINGS]).toEqual([0x9a3b, 0x9a3c]);
    const used: ArenaSkill = { skill: 1, leftMs: 180_000, coolMs: 180_000, by: 'Ally' };
    expect([...writeArenaSkill(PLAYER, used).fields.slice(0, 9)]).toEqual([1, 0x20, 0xbf, 2, 0, 0x20, 0xbf, 2, 0]);
    expect(one(writeArenaSkill(PLAYER, used))).toEqual({ type: 'arenaSkill', ...used });
    const pings: ArenaPings = { leftMs: 3_000, enemies: [{ playerId: 70002, x: 566.5, z: 1040.25 }, { playerId: 70003, x: -1, z: 0 }] };
    const fields = writeArenaPings(PLAYER, pings).fields;
    expect(fields.length).toBe(4 + 1 + 2 * 12);
    expect([...fields.slice(0, 9)]).toEqual([0xb8, 0x0b, 0, 0, 2, 0x72, 0x11, 1, 0]);
    expect(one(writeArenaPings(PLAYER, pings))).toEqual({ type: 'arenaPings', ...pings });
    expect(one(writeArenaPings(PLAYER, { leftMs: 1, enemies: [] }))).toEqual({ type: 'arenaPings', leftMs: 1, enemies: [] });
  });

  it('ladder (owner 2026-12-23): DWORD item and int price up; the points, the week and the offers down', () => {
    const packet = encodeArenaBuy(26970, 150);
    expect([...packet.slice(4)]).toEqual([0x17, 0x02, 0xff, 0x8f, 0x5a, 0x69, 0, 0, 150, 0, 0, 0]);
    expect(decodeWorldPacket(packet)).toEqual({ type: 'arenaBuy', item: 26970, price: 150 });
    const ladder: ArenaLadder = {
      news: 'paid', gain: { match: 30, firstWin: 80, tier: 60 }, item: 0, open: true, points: 470, weekPoints: 480, weekCap: 1500,
      weekMatches: 10, bonusMatches: 10, tierBonus: 0, firstWin: 0,
      offers: [{ item: 26970, num: 1, price: 150, limit: 1, bought: 1 }, { item: 2029, num: 3, price: 100, limit: 1, bought: 0 }],
    };
    const fields = writeArenaLadder(PLAYER, ladder).fields;
    expect(fields.length).toBe(1 + 3 * 4 + 4 + 1 + 7 * 4 + 1 + 2 * 20);
    expect([...fields.slice(0, 13)]).toEqual([1, 30, 0, 0, 0, 80, 0, 0, 0, 60, 0, 0, 0]);
    expect([...fields.slice(17, 22)]).toEqual([1, 0xd6, 1, 0, 0]);
    expect(one(writeArenaLadder(PLAYER, ladder))).toEqual({ type: 'arenaLadder', ...ladder });
    const closed: ArenaLadder = { ...ladder, news: 'failed', item: 2029, open: false, offers: [] };
    expect(one(writeArenaLadder(PLAYER, closed))).toEqual({ type: 'arenaLadder', ...closed });
    for (const news of ['now', 'bought', 'limit', 'short'] as const)
      expect(one(writeArenaLadder(PLAYER, { ...ladder, news }))).toEqual({ type: 'arenaLadder', ...ladder, news });
  });
});
