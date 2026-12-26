// custom (owner 2026-12-26): the unranked lobbies' and the match history's words and rules in the client (the protocol's
// world/arena.ts: ARENA_LOBBY, ARENA_LOBBIES, ARENA_INVITE, ARENA_HISTORY ...). The World decides everything: the PIN, a
// lobby's 12 places, 6 a team, what only the host may do. These only turn what it sends into what the window shows
// (arenaLobbies.ts, arenaHistory.ts), and say which buttons are worth a press: a press the World would refuse is grey.

import type {
  ArenaHistory, ArenaHistoryAsk, ArenaHistoryFilter, ArenaHistoryMatch, ArenaHistoryPlayer, ArenaHistoryRow, ArenaInvite, ArenaLobby,
  ArenaLobbyMember, ArenaLobbyRow,
} from '@flyffweb/protocol';

/** A lobby's places, and a team's (the server's own numbers). */
export const LOBBY_PLACES = 12;
export const TEAM_PLACES = 6;
/** The longest lobby name, and a PIN's digits. */
export const LOBBY_NAME_MAX = 24;
export const PIN_MIN = 4;
export const PIN_MAX = 6;
/** The browser asks for the list again this often while it is the tab shown. */
export const LOBBY_REFRESH_MS = 5_000;

/** What is typed in a PIN field: its digits, six at most. */
export function pinDigits(typed: string): string {
  return typed.replace(/\D/g, '').slice(0, PIN_MAX);
}

/** A PIN to send: 4 to 6 digits. */
export function pinOk(pin: string): boolean {
  return new RegExp(`^\\d{${PIN_MIN},${PIN_MAX}}$`).test(pin);
}

/** A new lobby's name as it is sent: no spaces at its ends, 24 characters at most. */
export function lobbyNameOf(typed: string): string {
  return typed.trim().slice(0, LOBBY_NAME_MAX).trim();
}

/** Why the Create form cannot be sent yet, or null when it can. An empty PIN makes a public lobby. */
export function createProblem(name: string, pin: string): string | null {
  if (lobbyNameOf(name) === '') return 'Give the lobby a name.';
  if (pin !== '' && !pinOk(pin)) return `A PIN has ${PIN_MIN} to ${PIN_MAX} digits.`;
  return null;
}

/** A waiting lobby with a free place: the only kind to join. */
export function canJoin(row: ArenaLobbyRow): boolean {
  return row.status === 'waiting' && row.players < LOBBY_PLACES;
}

/** A line of the browser, as words. */
export interface LobbyRowModel {
  lobbyId: number;
  locked: boolean;
  name: string;
  host: string;
  /** "7/12". */
  players: string;
  access: 'Public' | 'Private';
  status: 'Waiting' | 'Playing';
  joinable: boolean;
}

export function lobbyRowModel(row: ArenaLobbyRow): LobbyRowModel {
  return {
    lobbyId: row.lobbyId, locked: row.locked, name: row.name, host: row.hostName, players: `${row.players}/${LOBBY_PLACES}`,
    access: row.locked ? 'Private' : 'Public', status: row.status === 'playing' ? 'Playing' : 'Waiting', joinable: canJoin(row),
  };
}

/** A member in its team's column. */
export interface LobbyPlace {
  member: ArenaLobbyMember;
  host: boolean;
  own: boolean;
  /** The host may kick it: anyone but the host, while the lobby waits. */
  kick: boolean;
}

/** The own lobby as the window shows it, for the player `me`. */
export interface LobbyView {
  name: string;
  locked: boolean;
  /** "Waiting", "Starting..." (the ready check is open) or "Playing". */
  status: string;
  /** Team A's and Team B's members, in the World's order; the window fills each up to six places. */
  teams: [LobbyPlace[], LobbyPlace[]];
  host: boolean;
  /** The team Switch team goes to. */
  other: 0 | 1;
  /** Waiting: the lobby can be changed. While it starts or plays every action is grey. */
  open: boolean;
  canSwitch: boolean;
  /** The host's Start: waiting, and somebody on each team. */
  canStart: boolean;
}

const STATUS_WORDS: Readonly<Record<ArenaLobby['status'], string>> = { waiting: 'Waiting', starting: 'Starting...', playing: 'Playing' };

export function lobbyView(lobby: ArenaLobby, me: number): LobbyView {
  const host = lobby.hostId === me;
  const open = lobby.status === 'waiting';
  const place = (member: ArenaLobbyMember): LobbyPlace => ({
    member, host: member.playerId === lobby.hostId, own: member.playerId === me, kick: host && open && member.playerId !== me,
  });
  const teams: LobbyView['teams'] = [[], []];
  for (const member of lobby.members) teams[member.team].push(place(member));
  const mine = lobby.members.find((member) => member.playerId === me)?.team ?? 0;
  const other = mine === 0 ? 1 : 0;
  return {
    name: lobby.name, locked: lobby.locked, status: STATUS_WORDS[lobby.status], teams, host, other, open,
    canSwitch: open && teams[other].length < TEAM_PLACES,
    canStart: host && open && teams[0].length > 0 && teams[1].length > 0,
  };
}

/** What the tab says when the own lobby is gone ('': nothing, the player left by their own press). */
export function lobbyGoneText(reason: ArenaLobby['reason']): string {
  switch (reason) {
    case 'kicked': return 'You were removed from the lobby.';
    case 'ended': return 'The match ended: the lobby is closed.';
    case 'closed': return 'The lobby was closed.';
    default: return '';
  }
}

/** The invitation popup's question. */
export function inviteText(invite: ArenaInvite): string {
  return `${invite.fromName} invites you to the 6v6 lobby "${invite.lobbyName}".`;
}

// ---- the history ---------------------------------------------------------------------------------------------------------

export const HISTORY_FILTERS: ReadonlyArray<{ filter: ArenaHistoryFilter; word: string }> = [
  { filter: 'all', word: 'All' }, { filter: 'ranked', word: 'Ranked' }, { filter: 'unranked', word: 'Unranked' },
];

const two = (n: number): string => String(n).padStart(2, '0');

/** m:ss, as the queue's clock. */
export function durationText(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${two(s % 60)}`;
}

/** Unix seconds as the player's own clock has them: "2026-12-26 14:05". */
export function whenText(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** "5 / 3 / 7". */
export function kdaText(p: { kills: number; deaths: number; assists: number }): string {
  return `${p.kills} / ${p.deaths} / ${p.assists}`;
}

/** A past match in the list, as words. */
export interface HistoryRowModel {
  matchId: number;
  kind: 'Ranked' | 'Unranked';
  result: 'Win' | 'Loss' | 'Draw' | 'Forfeit' | 'Left';
  kda: string;
  /** "30 - 22", the own team first. */
  score: string;
  duration: string;
  when: string;
  /** A ranked match's rank change with its sign ("+20", "-12", "0"); '' for the others, which have none. */
  rank: string;
}

/**
 * A row's result word: "Left" for a player who left the match, whatever it came to after; "Forfeit" for a forfeited match;
 * else what the player's team did.
 */
export function historyResultWord(row: Pick<ArenaHistoryRow, 'end' | 'result'>): HistoryRowModel['result'] {
  if (row.result === 'left') return 'Left';
  if (row.end === 'forfeit') return 'Forfeit';
  return row.result === 'win' ? 'Win' : row.result === 'draw' ? 'Draw' : 'Loss';
}

export function historyRowModel(row: ArenaHistoryRow): HistoryRowModel {
  const ranked = row.kind === 'ranked';
  return {
    matchId: row.matchId, kind: ranked ? 'Ranked' : 'Unranked', result: historyResultWord(row), kda: kdaText(row),
    score: `${row.scoreOwn} - ${row.scoreEnemy}`, duration: durationText(row.durationSec), when: whenText(row.time),
    rank: !ranked ? '' : row.rankChange > 0 ? `+${row.rankChange}` : String(row.rankChange),
  };
}

/** The list's word when it has no rows. */
export function historyEmptyText(filter: ArenaHistoryFilter): string {
  return filter === 'all' ? 'No matches yet. Your 6v6 matches will be listed here.' : `No ${filter} matches yet.`;
}

/**
 * The history's pages as they come. `asked`: the page asked last and not answered yet; a page that is not its answer (another
 * filter's, or an older request's) is dropped. `loaded`: the filter's first page has come.
 */
export interface HistoryPages {
  filter: ArenaHistoryFilter;
  rows: ArenaHistoryRow[];
  more: boolean;
  loaded: boolean;
  asked: { filter: ArenaHistoryFilter; before: number } | null;
}

export const NO_HISTORY: HistoryPages = { filter: 'all', rows: [], more: false, loaded: false, asked: null };

/** The first page of `filter`, asked anew (the tab opened, the filter changed): the rows shown go. */
export function historyFirst(filter: ArenaHistoryFilter): { pages: HistoryPages; ask: ArenaHistoryAsk } {
  return { pages: { filter, rows: [], more: false, loaded: false, asked: { filter, before: 0 } }, ask: { what: 'page', filter, before: 0 } };
}

/** The lowest match id shown: what the next page comes before. 0 with no rows. */
export function historyLowest(rows: readonly ArenaHistoryRow[]): number {
  return rows.reduce((lowest, row) => (lowest === 0 || row.matchId < lowest ? row.matchId : lowest), 0);
}

/** "More": the page before the rows shown, or null when there is none to ask for or one is on its way. */
export function historyNext(pages: HistoryPages): { pages: HistoryPages; ask: ArenaHistoryAsk } | null {
  if (!pages.more || pages.asked !== null || pages.rows.length === 0) return null;
  const before = historyLowest(pages.rows);
  return { pages: { ...pages, asked: { filter: pages.filter, before } }, ask: { what: 'page', filter: pages.filter, before } };
}

/** A page come: the answer to the one asked last is put after the rows shown; any other leaves everything as it is. */
export function historyTake(pages: HistoryPages, page: ArenaHistory): HistoryPages {
  const asked = pages.asked;
  if (asked === null || page.filter !== asked.filter || page.before !== asked.before) return pages;
  const have = new Set(pages.rows.map((row) => row.matchId));
  const rows = [...pages.rows, ...page.rows.filter((row) => !have.has(row.matchId))];
  return { filter: pages.filter, rows, more: page.more, loaded: true, asked: null };
}

/** One match's players by team (Team A, Team B), in the World's order. */
export function historyTeams(match: ArenaHistoryMatch): [ArenaHistoryPlayer[], ArenaHistoryPlayer[]] {
  const teams: [ArenaHistoryPlayer[], ArenaHistoryPlayer[]] = [[], []];
  for (const player of match.players) teams[player.team].push(player);
  return teams;
}
