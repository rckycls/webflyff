// custom (owner 2026-12-26): the unranked lobbies' and the match history's words and rules in the client
// (world/arena/arenaLobbyModel.ts).
import { describe, expect, it } from 'vitest';
import type { ArenaHistory, ArenaHistoryRow, ArenaLobby, ArenaLobbyMember, ArenaLobbyRow } from '@flyffweb/protocol';
import {
  NO_HISTORY, canJoin, createProblem, durationText, historyEmptyText, historyFirst, historyLowest, historyNext, historyResultWord, historyRowModel,
  historyTake, historyTeams, inviteText, kdaText, lobbyGoneText, lobbyNameOf, lobbyRowModel, lobbyView, pinDigits, pinOk, whenText,
} from '../src/world/arena/arenaLobbyModel';

const ROW: ArenaLobbyRow = { lobbyId: 5, name: 'Fun', hostName: 'Webby', players: 7, locked: false, status: 'waiting' };
const member = (playerId: number, team: 0 | 1): ArenaLobbyMember => ({ playerId, name: `P${playerId}`, team, level: 100 + playerId, job: 7 });
const LOBBY: ArenaLobby = {
  lobbyId: 5, reason: 'none', name: 'Fun', locked: true, hostId: 1, status: 'waiting',
  members: [member(1, 0), member(2, 1), member(3, 0)],
};

describe('the lobby browser (custom, owner 2026-12-26)', () => {
  it('a line: the players of 12, Public or Private by the lock, Waiting or Playing', () => {
    expect(lobbyRowModel(ROW)).toEqual({ lobbyId: 5, locked: false, name: 'Fun', host: 'Webby', players: '7/12', access: 'Public', status: 'Waiting', joinable: true });
    expect(lobbyRowModel({ ...ROW, locked: true, status: 'playing', players: 12 })).toMatchObject({ players: '12/12', access: 'Private', status: 'Playing', joinable: false });
  });

  it('only a waiting lobby with a free place can be joined', () => {
    expect(canJoin(ROW)).toBe(true);
    expect(canJoin({ ...ROW, locked: true })).toBe(true); // the PIN is asked for, then the World decides
    expect(canJoin({ ...ROW, players: 11 })).toBe(true);
    expect(canJoin({ ...ROW, players: 12 })).toBe(false);
    expect(canJoin({ ...ROW, status: 'playing' })).toBe(false);
  });

  it('a PIN is 4 to 6 digits, and its field keeps digits only', () => {
    expect(['1234', '12345', '123456'].map(pinOk)).toEqual([true, true, true]);
    expect(['', '123', '1234567', '12a4', ' 1234'].map(pinOk)).toEqual([false, false, false, false, false]);
    expect(pinDigits('12ab 34-56789')).toBe('123456');
    expect(pinDigits('abc')).toBe('');
  });

  it('a new lobby needs a name; its PIN is none or a whole one', () => {
    expect(createProblem('', '')).toBe('Give the lobby a name.');
    expect(createProblem('   ', '1234')).toBe('Give the lobby a name.');
    expect(createProblem('Fun', '')).toBeNull(); // public
    expect(createProblem('Fun', '123')).toBe('A PIN has 4 to 6 digits.');
    expect(createProblem('Fun', '123456')).toBeNull();
    expect(lobbyNameOf('  Friday Night Fights 6v6!  and more ')).toBe('Friday Night Fights 6v6!');
    expect(lobbyNameOf('  Friday Night Fights 6v6!  and more ')).toHaveLength(24);
  });
});

describe('the own lobby (custom, owner 2026-12-26)', () => {
  it('the host: both teams in the World\'s order, the host and the own line marked, Kick for the others', () => {
    const view = lobbyView(LOBBY, 1);
    expect(view).toMatchObject({ name: 'Fun', locked: true, status: 'Waiting', host: true, other: 1, open: true, canSwitch: true, canStart: true });
    expect(view.teams.map((team) => team.map((p) => [p.member.playerId, p.host, p.own, p.kick]))).toEqual([
      [[1, true, true, false], [3, false, false, true]], [[2, false, false, true]],
    ]);
  });

  it('a member: no Kick, no Start; Switch team goes to the other team', () => {
    const view = lobbyView(LOBBY, 2);
    expect(view).toMatchObject({ host: false, other: 0, canSwitch: true, canStart: false });
    expect(view.teams.flat().some((p) => p.kick)).toBe(false);
    expect(view.teams[1][0]).toMatchObject({ own: true, host: false });
  });

  it('no Switch team into a team of six, and no Start with an empty team', () => {
    const six: ArenaLobby = { ...LOBBY, members: [member(1, 1), ...[2, 3, 4, 5, 6, 7].map((id) => member(id, 0))] };
    expect(lobbyView(six, 1)).toMatchObject({ other: 0, canSwitch: false, canStart: true });
    expect(lobbyView(six, 2)).toMatchObject({ other: 1, canSwitch: true });
    const oneSide: ArenaLobby = { ...LOBBY, members: [member(1, 0), member(3, 0)] };
    expect(lobbyView(oneSide, 1).canStart).toBe(false);
  });

  it('while it starts (the ready check) or plays, nothing is to be pressed', () => {
    for (const [status, word] of [['starting', 'Starting...'], ['playing', 'Playing']] as const) {
      const view = lobbyView({ ...LOBBY, status }, 1);
      expect(view).toMatchObject({ status: word, open: false, canSwitch: false, canStart: false });
      expect(view.teams.flat().some((p) => p.kick)).toBe(false);
    }
  });

  it('why a lobby went: nothing for the own Leave, a word for the rest', () => {
    expect((['none', 'left', 'kicked', 'ended', 'closed'] as const).map(lobbyGoneText)).toEqual([
      '', '', 'You were removed from the lobby.', 'The match ended: the lobby is closed.', 'The lobby was closed.',
    ]);
  });

  it('the invitation\'s question', () => {
    expect(inviteText({ lobbyId: 5, lobbyName: 'Fun', fromName: 'Ally', seconds: 20 })).toBe('Ally invites you to the 6v6 lobby "Fun".');
  });
});

describe('the match history (custom, owner 2026-12-26)', () => {
  const at = (y: number, mo: number, d: number, h: number, mi: number) => Math.floor(new Date(y, mo - 1, d, h, mi).getTime() / 1000);
  const row = (matchId: number, more: Partial<ArenaHistoryRow> = {}): ArenaHistoryRow => ({
    matchId, kind: 'ranked', end: 'decided', result: 'win', kills: 5, deaths: 3, assists: 7, scoreOwn: 30, scoreEnemy: 22, durationSec: 754,
    time: at(2026, 12, 26, 14, 5), rankChange: 20, ...more,
  });
  const page = (filter: ArenaHistory['filter'], before: number, ids: number[], more = false): ArenaHistory =>
    ({ filter, before, more, rows: ids.map((id) => row(id)) });

  it('a ranked line: the kind, the result, K / D / A, the score own first, m:ss, the own clock\'s date, the rank change with its sign', () => {
    expect(historyRowModel(row(9))).toEqual({
      matchId: 9, kind: 'Ranked', result: 'Win', kda: '5 / 3 / 7', score: '30 - 22', duration: '12:34', when: '2026-12-26 14:05', rank: '+20',
    });
    expect(historyRowModel(row(9, { result: 'loss', rankChange: -12 }))).toMatchObject({ result: 'Loss', rank: '-12' });
    expect(historyRowModel(row(9, { end: 'draw', result: 'draw', rankChange: 0 }))).toMatchObject({ result: 'Draw', rank: '0' });
  });

  it('an unranked line has no rank change, whatever number came', () => {
    expect(historyRowModel(row(9, { kind: 'unranked', rankChange: 0 }))).toMatchObject({ kind: 'Unranked', rank: '' });
    expect(historyRowModel(row(9, { kind: 'unranked', rankChange: 15 })).rank).toBe('');
    expect(historyRowModel(row(9, { kind: 'test', rankChange: 0 }))).toMatchObject({ kind: 'Unranked', rank: '' });
  });

  it('the result word: Forfeit for a forfeited match (its players come as a draw), Left for one who left', () => {
    expect(historyResultWord({ end: 'forfeit', result: 'draw' })).toBe('Forfeit');
    expect(historyResultWord({ end: 'forfeit', result: 'loss' })).toBe('Forfeit');
    expect(historyResultWord({ end: 'decided', result: 'left' })).toBe('Left');
    expect(historyResultWord({ end: 'forfeit', result: 'left' })).toBe('Left');
    expect(historyResultWord({ end: 'draw', result: 'draw' })).toBe('Draw');
    expect(historyResultWord({ end: 'decided', result: 'win' })).toBe('Win');
    expect(historyResultWord({ end: 'decided', result: 'loss' })).toBe('Loss');
  });

  it('the small words', () => {
    expect([0, 59, 60, 754, 900, 3725].map(durationText)).toEqual(['0:00', '0:59', '1:00', '12:34', '15:00', '62:05']);
    expect(kdaText({ kills: 99, deaths: 99, assists: 99 })).toBe('99 / 99 / 99');
    expect(whenText(at(2027, 1, 3, 9, 7))).toBe('2027-01-03 09:07');
    expect(historyEmptyText('all')).toBe('No matches yet. Your 6v6 matches will be listed here.');
    expect([historyEmptyText('ranked'), historyEmptyText('unranked')]).toEqual(['No ranked matches yet.', 'No unranked matches yet.']);
  });

  it('the first page is asked with before 0, and its rows shown when it comes', () => {
    const first = historyFirst('all');
    expect(first.ask).toEqual({ what: 'page', filter: 'all', before: 0 });
    expect(first.pages).toMatchObject({ filter: 'all', rows: [], loaded: false, asked: { filter: 'all', before: 0 } });
    const got = historyTake(first.pages, page('all', 0, [30, 29, 28], true));
    expect(got).toMatchObject({ loaded: true, more: true, asked: null });
    expect(got.rows.map((r) => r.matchId)).toEqual([30, 29, 28]);
  });

  it('More asks for the page before the lowest match shown, and puts it after the rows', () => {
    let pages = historyTake(historyFirst('ranked').pages, page('ranked', 0, [30, 29, 28], true));
    const next = historyNext(pages)!;
    expect(next.ask).toEqual({ what: 'page', filter: 'ranked', before: 28 });
    expect(historyNext(next.pages)).toBeNull(); // one on its way already
    pages = historyTake(next.pages, page('ranked', 28, [27, 26]));
    expect(pages.rows.map((r) => r.matchId)).toEqual([30, 29, 28, 27, 26]);
    expect(pages.more).toBe(false);
    expect(historyNext(pages)).toBeNull(); // no older rows
    expect(historyLowest(pages.rows)).toBe(26);
    expect(historyLowest([])).toBe(0);
  });

  it('a page that does not answer the last request is dropped: another filter\'s, another before\'s, one not asked for', () => {
    const asked = historyFirst('unranked').pages;
    expect(historyTake(asked, page('all', 0, [30]))).toBe(asked);
    expect(historyTake(asked, page('unranked', 28, [27]))).toBe(asked);
    const shown = historyTake(asked, page('unranked', 0, [30, 29], true));
    expect(historyTake(shown, page('unranked', 0, [30, 29], true))).toBe(shown); // twice: nothing asked any more
    const more = historyNext(shown)!.pages;
    expect(historyTake(more, page('unranked', 0, [30, 29], true))).toBe(more); // the first page again while the second is asked
    // the filter changed before the old filter's page came
    const changed = historyFirst('ranked').pages;
    expect(historyTake(changed, page('unranked', 29, [28]))).toBe(changed);
    expect(historyTake(NO_HISTORY, page('all', 0, [1]))).toBe(NO_HISTORY);
  });

  it('a row that came before is not listed twice', () => {
    const shown = historyTake(historyFirst('all').pages, page('all', 0, [30, 29], true));
    const pages = historyTake(historyNext(shown)!.pages, page('all', 29, [29, 28]));
    expect(pages.rows.map((r) => r.matchId)).toEqual([30, 29, 28]);
  });

  it('one match\'s players by team', () => {
    const player = (name: string, team: 0 | 1) => ({ team, name, job: 7, level: 99, kills: 1, deaths: 2, assists: 3, result: 'win' as const });
    const teams = historyTeams({ matchId: 9, players: [player('A1', 0), player('B1', 1), player('A2', 0)] });
    expect(teams.map((team) => team.map((p) => p.name))).toEqual([['A1', 'A2'], ['B1']]);
  });
});
