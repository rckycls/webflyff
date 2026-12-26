// custom (owner 2026-12-17): Arena 6v6. The web client's arena packets as the World reads them (CDPSrvr::OnArena*,
// outer repo patches/2026-12-17-arena.patch), and the World's ARENA_* snapshots as CUser::AddArena* writes them.
import { describe, expect, it } from 'vitest';
import {
  encodeBundle, writeArenaLadder, writeArenaPings, writeArenaRoster, writeArenaSkill, writeArenaVoice, writeArenaChat, writeArenaLock, writeArenaMoving, writeArenaPrompt, writeArenaQueue, writeArenaResult,
  writeArenaState, writeArenaTeams, writeArenaVote,
  writeArenaHistory, writeArenaHistoryMatch, writeArenaInvite, writeArenaLobbies, writeArenaLobby, writeArenaLobbyResult,
} from '@flyffweb/testkit';
import type { ScriptMessage } from '@flyffweb/testkit';
import {
  ArenaMessageType, PacketType, WORLD_READERS, decodeWorldPacket, encodeArenaAccept, encodeArenaJoin, encodeArenaLeave,
  encodeArenaBuy, encodeArenaHistory, encodeArenaLoaded, encodeArenaLobby, encodeArenaRank, encodeArenaSkill, encodeArenaVoice, encodeArenaVote, readBundle,
} from '../src';
import type {
  ArenaChat, ArenaHistory, ArenaHistoryMatch, ArenaInvite, ArenaLadder, ArenaLobbies, ArenaLobby, ArenaLobbyResult, ArenaMoving, ArenaPings, ArenaPrompt,
  ArenaQueue, ArenaResult, ArenaRoster, ArenaSkill, ArenaState, ArenaTeams,
} from '../src';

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
      // owner 2026-12-26: the lobbies and the history, from 0x9A50
      ARENA_LOBBY: 0x9a50, ARENA_LOBBIES: 0x9a51, ARENA_INVITE: 0x9a52, ARENA_LOBBY_RESULT: 0x9a53, ARENA_HISTORY: 0x9a54, ARENA_HISTORY_MATCH: 0x9a55,
    });
    expect([PacketType.ARENA_LOBBY, PacketType.ARENA_HISTORY]).toEqual([0x8fff021a, 0x8fff021c]);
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
    const lost: ArenaResult = { end: 'win', winner: 0, delta: -18, newRank: 0, kind: 'ranked' };
    expect(one(writeArenaResult(PLAYER, lost))).toEqual({ type: 'arenaResult', ...lost });
    const draw: ArenaResult = { end: 'draw', winner: -1, delta: 0, newRank: 120, kind: 'ranked' };
    expect([...writeArenaResult(PLAYER, draw).fields.slice(0, 2)]).toEqual([2, 0xff]);
    expect(one(writeArenaResult(PLAYER, draw))).toEqual({ type: 'arenaResult', ...draw });
    for (const end of ['forfeit', 'cancel'] as const)
      expect(one(writeArenaResult(PLAYER, { ...draw, end }))).toEqual({ type: 'arenaResult', ...draw, end });
  });

  it('result (owner 2026-12-26): one more byte at the end, the kind: 0 ranked, 1 a GM\'s test, 2 unranked', () => {
    const won: ArenaResult = { end: 'win', winner: 1, delta: 18, newRank: 138, kind: 'ranked' };
    expect([...writeArenaResult(PLAYER, won).fields]).toEqual([1, 1, 18, 0, 0, 0, 138, 0, 0, 0, 0]);
    const unranked: ArenaResult = { end: 'win', winner: 1, delta: 0, newRank: 0, kind: 'unranked' };
    expect([...writeArenaResult(PLAYER, unranked).fields]).toEqual([1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 2]);
    expect(one(writeArenaResult(PLAYER, unranked))).toEqual({ type: 'arenaResult', ...unranked });
    const test: ArenaResult = { ...unranked, end: 'none', winner: -1, kind: 'test' };
    expect([...writeArenaResult(PLAYER, test).fields.slice(-1)]).toEqual([1]);
    expect(one(writeArenaResult(PLAYER, test))).toEqual({ type: 'arenaResult', ...test });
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

describe('the unranked lobbies and the match history (custom, owner 2026-12-26)', () => {
  const ID = [0x1a, 0x02, 0xff, 0x8f], HISTORY = [0x1c, 0x02, 0xff, 0x8f];
  const FUN = [3, 0, 0, 0, 70, 117, 110], WEBBY = [5, 0, 0, 0, 87, 101, 98, 98, 121], ALLY = [4, 0, 0, 0, 65, 108, 108, 121];
  /** A packet's bytes after the sender, and what the pretend servers read of it. */
  const sent = (packet: Uint8Array) => ({ bytes: [...packet.slice(4)], read: decodeWorldPacket(packet) });

  it('a lobby action: BYTE op, then what the op needs', () => {
    const create = sent(encodeArenaLobby({ op: 'create', name: 'Fun', pin: '1234' }));
    expect(create.bytes).toEqual([...ID, 1, ...FUN, 4, 0, 0, 0, 49, 50, 51, 52]);
    expect(create.read).toEqual({ type: 'arenaLobby', op: 'create', name: 'Fun', pin: '1234' });
    const open = sent(encodeArenaLobby({ op: 'create', name: 'Fun', pin: '' }));
    expect(open.bytes).toEqual([...ID, 1, ...FUN, 0, 0, 0, 0]);
    expect(open.read).toEqual({ type: 'arenaLobby', op: 'create', name: 'Fun', pin: '' });
    const join = sent(encodeArenaLobby({ op: 'join', lobbyId: 70001, pin: '' }));
    expect(join.bytes).toEqual([...ID, 2, 0x71, 0x11, 1, 0, 0, 0, 0, 0]);
    expect(join.read).toEqual({ type: 'arenaLobby', op: 'join', lobbyId: 70001, pin: '' });
    const locked = sent(encodeArenaLobby({ op: 'join', lobbyId: 5, pin: '987654' }));
    expect(locked.bytes).toEqual([...ID, 2, 5, 0, 0, 0, 6, 0, 0, 0, 57, 56, 55, 54, 53, 52]);
    expect(locked.read).toEqual({ type: 'arenaLobby', op: 'join', lobbyId: 5, pin: '987654' });
    const team = sent(encodeArenaLobby({ op: 'team', team: 1 }));
    expect(team.bytes).toEqual([...ID, 4, 1]);
    expect(team.read).toEqual({ type: 'arenaLobby', op: 'team', team: 1 });
    const kick = sent(encodeArenaLobby({ op: 'kick', playerId: 70002 }));
    expect(kick.bytes).toEqual([...ID, 5, 0x72, 0x11, 1, 0]);
    expect(kick.read).toEqual({ type: 'arenaLobby', op: 'kick', playerId: 70002 });
    const invite = sent(encodeArenaLobby({ op: 'invite', name: 'Ally' }));
    expect(invite.bytes).toEqual([...ID, 6, ...ALLY]);
    expect(invite.read).toEqual({ type: 'arenaLobby', op: 'invite', name: 'Ally' });
    const yes = sent(encodeArenaLobby({ op: 'inviteAnswer', lobbyId: 70001, accept: true }));
    expect(yes.bytes).toEqual([...ID, 7, 0x71, 0x11, 1, 0, 1]);
    expect(yes.read).toEqual({ type: 'arenaLobby', op: 'inviteAnswer', lobbyId: 70001, accept: true });
    expect(sent(encodeArenaLobby({ op: 'inviteAnswer', lobbyId: 70001, accept: false })).bytes).toEqual([...ID, 7, 0x71, 0x11, 1, 0, 0]);
  });

  it('leave, start and list carry only their op', () => {
    for (const [op, n] of [['leave', 3], ['start', 8], ['list', 9]] as const) {
      const packet = sent(encodeArenaLobby({ op }));
      expect(packet.bytes).toEqual([...ID, n]);
      expect(packet.read).toEqual({ type: 'arenaLobby', op });
    }
  });

  it('asking for the history: a page by BYTE filter and u32 before, or one match by its id', () => {
    const page = sent(encodeArenaHistory({ what: 'page', filter: 'unranked', before: 1234 }));
    expect(page.bytes).toEqual([...HISTORY, 0, 2, 0xd2, 4, 0, 0]);
    expect(page.read).toEqual({ type: 'arenaHistory', what: 'page', filter: 'unranked', before: 1234 });
    expect(sent(encodeArenaHistory({ what: 'page', filter: 'all', before: 0 })).bytes).toEqual([...HISTORY, 0, 0, 0, 0, 0, 0]);
    expect(sent(encodeArenaHistory({ what: 'page', filter: 'ranked', before: 0 })).bytes).toEqual([...HISTORY, 0, 1, 0, 0, 0, 0]);
    const match = sent(encodeArenaHistory({ what: 'match', matchId: 77 }));
    expect(match.bytes).toEqual([...HISTORY, 1, 77, 0, 0, 0]);
    expect(match.read).toEqual({ type: 'arenaHistory', what: 'match', matchId: 77 });
  });

  it('the own lobby: its name, the lock, the host, the status and every member', () => {
    const lobby: ArenaLobby = {
      lobbyId: 5, reason: 'none', name: 'Fun', locked: true, hostId: 70001, status: 'starting',
      members: [{ playerId: 70001, name: 'Webby', team: 1, level: 121, job: 24 }],
    };
    expect([...writeArenaLobby(PLAYER, lobby).fields]).toEqual([
      5, 0, 0, 0, ...FUN, 1, 0x71, 0x11, 1, 0, 2, 1,
      0x71, 0x11, 1, 0, ...WEBBY, 1, 121, 0, 24,
    ]);
    expect(one(writeArenaLobby(PLAYER, lobby))).toEqual({ type: 'arenaLobby', ...lobby });
    const full: ArenaLobby = {
      ...lobby, locked: false, status: 'waiting',
      members: Array.from({ length: 12 }, (_, i) => ({ playerId: 70001 + i, name: `Player${i}`, team: i < 6 ? 0 : 1, level: 60 + i, job: i })),
    };
    expect(one(writeArenaLobby(PLAYER, full))).toEqual({ type: 'arenaLobby', ...full });
    expect(one(writeArenaLobby(PLAYER, { ...lobby, status: 'playing' }))).toEqual({ type: 'arenaLobby', ...lobby, status: 'playing' });
  });

  it('no lobby: id 0, the reason, and nothing after it', () => {
    const none: ArenaLobby = { lobbyId: 0, reason: 'kicked', name: '', locked: false, hostId: 0, status: 'waiting', members: [] };
    expect([...writeArenaLobby(PLAYER, none).fields]).toEqual([0, 0, 0, 0, 2]);
    for (const reason of ['none', 'left', 'kicked', 'ended', 'closed'] as const)
      expect(one(writeArenaLobby(PLAYER, { ...none, reason }))).toEqual({ type: 'arenaLobby', ...none, reason });
    // a second message after it is read as its own: the reader took 5 bytes and no more
    const two = read([writeArenaLobby(PLAYER, none), writeArenaVote(PLAYER, { seconds: 9 })]);
    expect(two.map((m) => m.value)).toEqual([{ type: 'arenaLobby', ...none }, { type: 'arenaVote', seconds: 9 }]);
  });

  it('the browser\'s list: BYTE count, then each lobby with its lock and status, never a PIN', () => {
    const list: ArenaLobbies = { lobbies: [
      { lobbyId: 5, name: 'Fun', hostName: 'Webby', players: 7, locked: true, status: 'playing' },
      { lobbyId: 6, name: 'Open house', hostName: 'Ally', players: 12, locked: false, status: 'waiting' },
    ] };
    expect([...writeArenaLobbies(PLAYER, { lobbies: [list.lobbies[0]!] }).fields]).toEqual([1, 5, 0, 0, 0, ...FUN, ...WEBBY, 7, 1, 1]);
    expect(one(writeArenaLobbies(PLAYER, list))).toEqual({ type: 'arenaLobbies', ...list });
    expect([...writeArenaLobbies(PLAYER, { lobbies: [] }).fields]).toEqual([0]);
    expect(one(writeArenaLobbies(PLAYER, { lobbies: [] }))).toEqual({ type: 'arenaLobbies', lobbies: [] });
  });

  it('an invitation: the lobby, its name, who invites, the seconds; lobby 0 closes it', () => {
    const invite: ArenaInvite = { lobbyId: 5, lobbyName: 'Fun', fromName: 'Ally', seconds: 20 };
    expect([...writeArenaInvite(PLAYER, invite).fields]).toEqual([5, 0, 0, 0, ...FUN, ...ALLY, 20]);
    expect(one(writeArenaInvite(PLAYER, invite))).toEqual({ type: 'arenaInvite', ...invite });
    const close: ArenaInvite = { lobbyId: 0, lobbyName: '', fromName: '', seconds: 0 };
    expect([...writeArenaInvite(PLAYER, close).fields]).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(one(writeArenaInvite(PLAYER, close))).toEqual({ type: 'arenaInvite', ...close });
  });

  it('the word on an action: BYTE op, BYTE result, the text', () => {
    const wrong: ArenaLobbyResult = { op: 2, result: 3, text: 'Wrong PIN.' };
    expect([...writeArenaLobbyResult(PLAYER, wrong).fields]).toEqual([2, 3, 10, 0, 0, 0, 87, 114, 111, 110, 103, 32, 80, 73, 78, 46]);
    expect(one(writeArenaLobbyResult(PLAYER, wrong))).toEqual({ type: 'arenaLobbyResult', ...wrong });
    expect([...writeArenaLobbyResult(PLAYER, { op: 1, result: 0, text: '' }).fields]).toEqual([1, 0, 0, 0, 0, 0]);
    expect(one(writeArenaLobbyResult(PLAYER, { op: 1, result: 0, text: '' }))).toEqual({ type: 'arenaLobbyResult', op: 1, result: 0, text: '' });
  });

  it('a page of the history: the request back, more, and each row', () => {
    const history: ArenaHistory = { filter: 'ranked', before: 1234, more: true, rows: [
      { matchId: 1233, kind: 'ranked', end: 'decided', result: 'win', kills: 5, deaths: 3, assists: 7, scoreOwn: 30, scoreEnemy: 22, durationSec: 754, time: 1_798_300_000, rankChange: -12 },
    ] };
    expect([...writeArenaHistory(PLAYER, history).fields]).toEqual([
      1, 0xd2, 4, 0, 0, 1, 1,
      0xd1, 4, 0, 0, 0, 1, 1, 5, 0, 3, 0, 7, 0, 30, 0, 22, 0, 0xf2, 2, 0, 0, 0x60, 0xe1, 0x2f, 0x6b, 0xf4, 0xff, 0xff, 0xff,
    ]);
    expect(one(writeArenaHistory(PLAYER, history))).toEqual({ type: 'arenaHistory', ...history });
    const rows: ArenaHistory['rows'] = [
      { ...history.rows[0]!, matchId: 9, kind: 'unranked', end: 'forfeit', result: 'draw', rankChange: 0 },
      { ...history.rows[0]!, matchId: 8, kind: 'unranked', end: 'draw', result: 'draw', rankChange: 0 },
      { ...history.rows[0]!, matchId: 7, end: 'decided', result: 'left', rankChange: -20 },
      { ...history.rows[0]!, matchId: 6, end: 'decided', result: 'loss', rankChange: 25 },
    ];
    const page: ArenaHistory = { filter: 'all', before: 0, more: false, rows };
    expect([...writeArenaHistory(PLAYER, page).fields.slice(0, 7)]).toEqual([0, 0, 0, 0, 0, 0, 4]);
    expect([...writeArenaHistory(PLAYER, page).fields.slice(11, 14)]).toEqual([2, 3, 2]); // the first row: unranked, forfeit, draw
    expect(one(writeArenaHistory(PLAYER, page))).toEqual({ type: 'arenaHistory', ...page });
    const empty: ArenaHistory = { filter: 'unranked', before: 0, more: false, rows: [] };
    expect([...writeArenaHistory(PLAYER, empty).fields]).toEqual([2, 0, 0, 0, 0, 0, 0]);
    expect(one(writeArenaHistory(PLAYER, empty))).toEqual({ type: 'arenaHistory', ...empty });
  });

  it('one match: its id, then every player with team, name, job, level, K/D/A and result', () => {
    const match: ArenaHistoryMatch = { matchId: 1233, players: [
      { team: 1, name: 'Ally', job: 7, level: 99, kills: 2, deaths: 4, assists: 6, result: 'left' },
      { team: 0, name: 'Webby', job: 24, level: 121, kills: 300, deaths: 0, assists: 1, result: 'win' },
    ] };
    expect([...writeArenaHistoryMatch(PLAYER, { ...match, players: [match.players[0]!] }).fields]).toEqual([
      0xd1, 4, 0, 0, 1, 1, ...ALLY, 7, 99, 0, 2, 0, 4, 0, 6, 0, 3,
    ]);
    expect(one(writeArenaHistoryMatch(PLAYER, match))).toEqual({ type: 'arenaHistoryMatch', ...match });
    expect(one(writeArenaHistoryMatch(PLAYER, { matchId: 4, players: [] }))).toEqual({ type: 'arenaHistoryMatch', matchId: 4, players: [] });
  });
});
