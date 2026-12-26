// @vitest-environment jsdom
// custom (owner 2026-12-26): the Arena 6v6 window's Lobbies and History tabs and the invitation popup, in the match's HUD
// (world/arena/arenaWindow.ts, arenaLobbies.ts, arenaHistory.ts, arenaInvite.ts, arena6v6Hud.ts): the World's ARENA_LOBBY,
// ARENA_LOBBIES, ARENA_INVITE, ARENA_LOBBY_RESULT, ARENA_HISTORY and ARENA_HISTORY_MATCH in, the player's presses out.

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ArenaHistoryRow, ArenaLobby, ArenaLobbyMember, ArenaLobbyRow, ArenaMessage } from '@flyffweb/protocol';
import type { UiArt } from '../src/world/hud/art';
import { Arena6v6Hud, isArena6v6Message } from '../src/world/arena/arena6v6Hud';
import type { ArenaHost } from '../src/world/arena/arena6v6Hud';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };
const ME = 1;

const huds: Arena6v6Hud[] = [];
function make() {
  const sent: unknown[] = [];
  const said: string[] = [];
  const other: string[] = [];
  let now = 1_000;
  const host: ArenaHost = {
    join: () => other.push('join'), leave: () => other.push('leave'), accept: (ok) => other.push(`accept ${ok}`), vote: () => {},
    chat: () => {}, system: (text) => said.push(text), move: () => {}, rank: () => {}, preload: () => {}, me: () => ME,
    voice: () => {}, skill: () => {}, carrying: () => false, buy: () => {}, item: () => undefined, showItem: () => {},
    lobby: (action) => sent.push(action), history: (ask) => sent.push(ask), jobName: (job) => `Job ${job}`,
    speaker: () => null, openMic: () => Promise.resolve({ stop: () => {} }),
  };
  const hud = new Arena6v6Hud(art, host, () => now);
  huds.push(hud);
  document.body.append(...hud.boardElements, ...hud.windowElements);
  const root = hud.window.window.element;
  return {
    hud, root, sent, said, other,
    send: (m: ArenaMessage) => hud.handle(m),
    tick: (ms: number) => { now += ms; hud.frame(); },
    /** The window open on a tab, and what that sent forgotten. */
    tab: (n: number) => { hud.window.open(); press(root, `.hud-tab-title[data-tab="${n}"]`); },
    $: <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!,
    all: (selector: string) => [...root.querySelectorAll<HTMLElement>(selector)],
    button: (name: string) => root.querySelector<HTMLButtonElement>(`[data-arena="${name}"]`)!,
    input: (name: string) => root.querySelector<HTMLInputElement>(`input[data-arena="${name}"]`)!,
  };
}
const text = (e: Element | null) => e?.textContent ?? '';
const press = (root: Element, selector: string) => root.querySelector<HTMLElement>(selector)!.click();
function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
/** Shown: neither it nor anything round it is hidden. */
const shown = (e: Element | null): boolean => e !== null && e.closest('[hidden]') === null;

const row = (lobbyId: number, more: Partial<ArenaLobbyRow> = {}): ArenaLobbyRow =>
  ({ lobbyId, name: `Lobby ${lobbyId}`, hostName: `Host${lobbyId}`, players: 3, locked: false, status: 'waiting', ...more });
const LIST: ArenaLobbyRow[] = [
  row(1), row(2, { locked: true, players: 7 }), row(3, { players: 12 }), row(4, { status: 'playing', players: 10 }),
];
const member = (playerId: number, team: 0 | 1, name = `P${playerId}`): ArenaLobbyMember => ({ playerId, name, team, level: 100 + playerId, job: 7 });
const LOBBY: ArenaLobby = {
  lobbyId: 9, reason: 'none', name: 'Friday fights', locked: true, hostId: ME, status: 'waiting',
  members: [member(ME, 0, 'Webby'), member(2, 1), member(3, 0)],
};
const NONE: ArenaLobby = { lobbyId: 0, reason: 'none', name: '', locked: false, hostId: 0, status: 'waiting', members: [] };
const lobbyMessage = (lobby: ArenaLobby): ArenaMessage => ({ type: 'arenaLobby', ...lobby });

afterEach(() => {
  vi.useRealTimers();
  for (const hud of huds.splice(0)) hud.dispose();
  document.body.replaceChildren();
});

describe('the bigger window and its tabs (custom, owner 2026-12-26)', () => {
  it('Ranked, Lobbies, History, Shop, one page at a time; Ranked has what the Match tab had', () => {
    const { hud, root, all, button } = make();
    hud.window.open();
    expect(all('.hud-tab-title').map(text)).toEqual(['Ranked', 'Lobbies', 'History', 'Shop']);
    const pages = () => all('.arena-page').map((page) => !page.hidden);
    expect(pages()).toEqual([true, false, false, false]);
    expect(text(root.querySelector('.arena-page[data-page="0"]'))).toContain('6v6 with random teams.');
    expect(text(root.querySelector('.arena-page[data-page="0"]'))).toContain('Queue: not in the queue');
    expect([button('join').textContent, button('leave').textContent]).toEqual(['Join Queue', 'Leave Queue']);
    press(root, '.hud-tab-title[data-tab="1"]');
    expect(pages()).toEqual([false, true, false, false]);
    expect(root.querySelector('.arena-page[data-page="1"] .arena-lobbies')).not.toBeNull();
    press(root, '.hud-tab-title[data-tab="2"]');
    expect(pages()).toEqual([false, false, true, false]);
    expect(root.querySelector('.arena-page[data-page="2"] .arena-history')).not.toBeNull();
    press(root, '.hud-tab-title[data-tab="3"]');
    expect(pages()).toEqual([false, false, false, true]);
    expect(root.querySelector('.arena-page[data-page="3"] .hud-arena-shop')).not.toBeNull();
    expect(hud.window.window.layout).toMatchObject({ width: 640, height: 400 });
  });

  it('the new messages are Arena 6v6\'s own', () => {
    for (const type of ['arenaLobby', 'arenaLobbies', 'arenaInvite', 'arenaLobbyResult', 'arenaHistory', 'arenaHistoryMatch'])
      expect(isArena6v6Message({ type })).toBe(true);
  });
});

describe('the Lobbies tab: the browser (custom, owner 2026-12-26)', () => {
  it('asks for the list when the tab opens, every 5 s while it is the tab shown, and not otherwise', () => {
    const { hud, root, sent, tick } = make();
    hud.window.open();
    tick(20_000);
    expect(sent).toEqual([]); // the Ranked tab
    press(root, '.hud-tab-title[data-tab="1"]');
    expect(sent).toEqual([{ op: 'list' }]);
    tick(4_999);
    expect(sent).toHaveLength(1);
    tick(1);
    expect(sent).toHaveLength(2);
    tick(5_000);
    expect(sent).toHaveLength(3);
    press(root, '.hud-tab-title[data-tab="0"]');
    tick(20_000);
    expect(sent).toHaveLength(3);
    press(root, '.hud-tab-title[data-tab="1"]');
    expect(sent).toHaveLength(4); // at once again
    hud.window.close();
    tick(20_000);
    expect(sent).toHaveLength(4); // the window is closed
    hud.window.open();
    expect(sent).toHaveLength(5); // opened on the tab: at once
    expect(sent.every((s) => JSON.stringify(s) === '{"op":"list"}')).toBe(true);
  });

  it('Refresh asks now, and the next automatic one is 5 s after it', () => {
    const { sent, tab, tick, button } = make();
    tab(1);
    tick(3_000);
    button('lobby-refresh').click();
    expect(sent).toHaveLength(2);
    tick(4_999);
    expect(sent).toHaveLength(2);
    tick(1);
    expect(sent).toHaveLength(3);
  });

  it('a line a lobby: the padlock on a private one, name, host, players, Public or Private, Waiting or Playing', () => {
    const { tab, send, all, $ } = make();
    tab(1);
    expect(text($('.arena-lobby-empty'))).toBe('Loading…');
    send({ type: 'arenaLobbies', lobbies: LIST });
    const lines = all('.arena-lobby-row');
    expect(lines.map((line) => [...line.children].map(text))).toEqual([
      ['', 'Lobby 1', 'Host1', '3/12', 'Public', 'Waiting'],
      ['', 'Lobby 2', 'Host2', '7/12', 'Private', 'Waiting'],
      ['', 'Lobby 3', 'Host3', '12/12', 'Public', 'Waiting'],
      ['', 'Lobby 4', 'Host4', '10/12', 'Public', 'Playing'],
    ]);
    expect(lines.map((line) => line.querySelector('.arena-lobby-lock svg') !== null)).toEqual([false, true, false, false]);
    expect(lines.map((line) => line.hasAttribute('data-joinable'))).toEqual([true, true, false, false]);
    expect(text($('.arena-lobby-head'))).toBe('LobbyHostPlayersAccessStatus');
  });

  it('an empty list says so', () => {
    const { tab, send, $, all } = make();
    tab(1);
    send({ type: 'arenaLobbies', lobbies: [] });
    expect(all('.arena-lobby-row')).toEqual([]);
    expect(text($('.arena-lobby-empty'))).toBe('No lobbies right now. Create one to start a match.');
  });

  it('Join is for the picked line, and only a waiting lobby with a free place; a public one is joined at once', () => {
    const { tab, send, sent, button, $ } = make();
    tab(1);
    send({ type: 'arenaLobbies', lobbies: LIST });
    sent.length = 0;
    expect(button('lobby-join').disabled).toBe(true); // nothing picked
    $('[data-lobby="3"]').click(); // full
    expect([$('[data-lobby="3"]').getAttribute('aria-selected'), button('lobby-join').disabled]).toEqual(['true', true]);
    $('[data-lobby="4"]').click(); // playing
    expect(button('lobby-join').disabled).toBe(true);
    button('lobby-join').click();
    expect(sent).toEqual([]);
    $('[data-lobby="1"]').click();
    expect([$('[data-lobby="1"]').getAttribute('aria-selected'), $('[data-lobby="4"]').getAttribute('aria-selected')]).toEqual(['true', 'false']);
    expect(button('lobby-join').disabled).toBe(false);
    button('lobby-join').click();
    expect(sent).toEqual([{ op: 'join', lobbyId: 1, pin: '' }]);
  });

  it('a private lobby asks for its PIN first: digits only, 4 to 6, then Join sends it', () => {
    const { tab, send, sent, button, input, $ } = make();
    tab(1);
    send({ type: 'arenaLobbies', lobbies: LIST });
    sent.length = 0;
    $('[data-lobby="2"]').click();
    button('lobby-join').click();
    expect(sent).toEqual([]);
    const form = $('[data-form="pin"]');
    expect(shown(form)).toBe(true);
    expect(shown($('.arena-lobby-rows'))).toBe(false);
    expect(text(form)).toContain('"Lobby 2" is a private lobby. Type its PIN to join.');
    const pin = input('lobby-join-pin');
    expect([pin.inputMode, pin.maxLength]).toEqual(['numeric', 6]);
    type(pin, '12a');
    expect([pin.value, button('lobby-pin-ok').disabled]).toEqual(['12', true]);
    type(pin, '4821 99x7');
    expect([pin.value, button('lobby-pin-ok').disabled]).toEqual(['482199', false]);
    button('lobby-pin-ok').click();
    expect(sent).toEqual([{ op: 'join', lobbyId: 2, pin: '482199' }]);
    // refused: the World's word under it and in the chat, and the PIN is typed again
    send({ type: 'arenaLobbyResult', op: 2, result: 3, text: 'Wrong PIN.' });
    expect([text($('.arena-lobby-note')), pin.value, shown(form)]).toEqual(['Wrong PIN.', '', true]);
    button('lobby-pin-cancel').click();
    expect([shown(form), shown($('.arena-lobby-rows'))]).toEqual([false, true]);
  });

  it('Create: a name (24 at most) and an optional PIN; Cancel puts the form away', () => {
    const { tab, send, sent, button, input, $ } = make();
    tab(1);
    send({ type: 'arenaLobbies', lobbies: LIST });
    sent.length = 0;
    button('lobby-create').click();
    const form = $('[data-form="create"]');
    expect(shown(form)).toBe(true);
    expect(text(form)).toContain('4 to 6 digits; leave empty for a public lobby');
    expect(input('lobby-name').maxLength).toBe(24);
    expect(button('lobby-create-ok').disabled).toBe(true); // no name yet
    type(input('lobby-name'), '  Friday fights ');
    expect(button('lobby-create-ok').disabled).toBe(false);
    type(input('lobby-pin'), '12x3');
    expect([input('lobby-pin').value, button('lobby-create-ok').disabled, text($('.arena-lobby-problem'))]).toEqual(['123', true, 'A PIN has 4 to 6 digits.']);
    button('lobby-create-ok').click();
    expect(sent).toEqual([]);
    type(input('lobby-pin'), '1234');
    button('lobby-create-ok').click();
    expect(sent).toEqual([{ op: 'create', name: 'Friday fights', pin: '1234' }]);
    type(input('lobby-pin'), '');
    button('lobby-create-ok').click();
    expect(sent[1]).toEqual({ op: 'create', name: 'Friday fights', pin: '' }); // public
    button('lobby-create-cancel').click();
    expect([shown(form), shown($('.arena-lobby-rows'))]).toEqual([false, true]);
  });

  it('a list that comes while the player types takes nothing away', () => {
    const { tab, send, button, input } = make();
    tab(1);
    button('lobby-create').click();
    const name = input('lobby-name');
    type(name, 'Fri');
    send({ type: 'arenaLobbies', lobbies: LIST });
    send({ type: 'arenaLobbies', lobbies: [] });
    expect(input('lobby-name')).toBe(name);
    expect(name.value).toBe('Fri');
  });

  it('a lobby gone from the next list is gone from the screen at once: its line, the pick, its PIN form', () => {
    const { tab, send, button, all, $ } = make();
    tab(1);
    send({ type: 'arenaLobbies', lobbies: LIST });
    $('[data-lobby="2"]').click();
    button('lobby-join').click();
    expect(shown($('[data-form="pin"]'))).toBe(true);
    send({ type: 'arenaLobbies', lobbies: [row(1), row(3, { players: 12 })] });
    expect(all('.arena-lobby-row').map((line) => line.dataset.lobby)).toEqual(['1', '3']);
    expect(shown($('[data-form="pin"]'))).toBe(false);
    expect(text($('.arena-lobby-note'))).toBe('That lobby can no longer be joined.');
    expect(all('[aria-selected="true"]')).toEqual([]);
    expect(button('lobby-join').disabled).toBe(true);
  });

  it('the picked lobby started meanwhile: Join is grey again', () => {
    const { tab, send, button, $ } = make();
    tab(1);
    send({ type: 'arenaLobbies', lobbies: LIST });
    $('[data-lobby="1"]').click();
    send({ type: 'arenaLobbies', lobbies: [row(1, { status: 'playing' })] });
    expect($('[data-lobby="1"]').getAttribute('aria-selected')).toBe('true');
    expect(button('lobby-join').disabled).toBe(true);
  });

  it('the World\'s word on an action stands under the list and is said in the chat, a refusal and plain news alike', () => {
    const { tab, send, said, $ } = make();
    tab(1);
    send({ type: 'arenaLobbyResult', op: 2, result: 4, text: 'That lobby is full.' });
    expect(text($('.arena-lobby-note'))).toBe('That lobby is full.');
    send({ type: 'arenaLobbyResult', op: 6, result: 9, text: 'Invitation sent.' });
    expect(text($('.arena-lobby-note'))).toBe('Invitation sent.');
    expect(said).toEqual(['That lobby is full.', 'Invitation sent.']);
    send({ type: 'arenaLobbyResult', op: 1, result: 0, text: '' }); // ok: nothing to say, and the old word goes
    expect(text($('.arena-lobby-note'))).toBe('');
    expect(said).toHaveLength(2);
  });
});

describe('the Lobbies tab: my lobby (custom, owner 2026-12-26)', () => {
  it('the name with its padlock and status, Team A and Team B with six places each', () => {
    const { tab, send, $, all } = make();
    tab(1);
    send(lobbyMessage(LOBBY));
    expect([shown($('.arena-lobby-browser')), shown($('.arena-lobby-mine'))]).toEqual([false, true]);
    const title = $('.arena-lobby-title');
    expect([text(title.querySelector('.arena-lobby-name')), text(title.querySelector('.arena-lobby-status')), title.querySelector('svg') !== null])
      .toEqual(['Friday fights', 'Waiting', true]);
    const teams = all('.arena-lobby-team');
    expect(teams.map((team) => text(team.querySelector('.arena-lobby-team-title')))).toEqual(['Team A2/6', 'Team B1/6']);
    expect(teams.map((team) => team.querySelectorAll('.arena-lobby-place').length)).toEqual([6, 6]);
    expect(teams.map((team) => team.querySelectorAll('.arena-lobby-place.is-empty').length)).toEqual([4, 5]);
    const places = all('.arena-lobby-place[data-player]');
    expect(places.map((p) => [p.dataset.player, text(p.querySelector('.arena-lobby-level')), text(p.querySelector('.arena-lobby-member'))])).toEqual([
      ['1', 'Lv 101', 'Webby'], ['3', 'Lv 103', 'P3'], ['2', 'Lv 102', 'P2'],
    ]);
    // the class as the Messenger shows it: the game's icon, with the job's name for a tooltip
    const job = places[0]!.querySelector<HTMLElement>('.arena-job')!;
    expect([job.getAttribute('aria-label'), job.querySelectorAll('i').length > 0]).toEqual(['Job 7', true]);
    expect(job.querySelector<HTMLElement>('i')!.style.backgroundImage.toLowerCase()).toContain('icon_playerdata');
    send(lobbyMessage({ ...LOBBY, locked: false }));
    expect($('.arena-lobby-title').querySelector('svg')).toBeNull();
  });

  it('the host and the own line are marked', () => {
    const { tab, send, all } = make();
    tab(1);
    send(lobbyMessage({ ...LOBBY, hostId: 3 }));
    const marks = all('.arena-lobby-place[data-player]').map((p) => [p.dataset.player, p.hasAttribute('data-own'), p.hasAttribute('data-host'), text(p.querySelector('.arena-lobby-mark'))]);
    expect(marks).toEqual([['1', true, false, ''], ['3', false, true, 'Host'], ['2', false, false, '']]);
  });

  it('the host: Kick by every other member, Invite by name, Start with somebody on each team', () => {
    const { tab, send, sent, button, input, all, $ } = make();
    tab(1);
    send(lobbyMessage(LOBBY));
    sent.length = 0;
    expect(all('[data-arena="lobby-kick"]').map((b) => b.dataset.player)).toEqual(['3', '2']);
    all('[data-arena="lobby-kick"]')[1]!.click();
    expect(shown($('.arena-lobby-invite'))).toBe(true);
    expect(button('lobby-invite').disabled).toBe(true); // no name typed
    type(input('lobby-invite-name'), ' Ally ');
    button('lobby-invite').click();
    expect(input('lobby-invite-name').value).toBe('');
    expect([shown(button('lobby-start')), button('lobby-start').disabled]).toEqual([true, false]);
    button('lobby-start').click();
    expect(sent).toEqual([{ op: 'kick', playerId: 2 }, { op: 'invite', name: 'Ally' }, { op: 'start' }]);
    // nobody on Team B: no Start
    send(lobbyMessage({ ...LOBBY, members: [member(ME, 0, 'Webby'), member(3, 0)] }));
    expect(button('lobby-start').disabled).toBe(true);
  });

  it('a member has no Kick, no Invite and no Start', () => {
    const { tab, send, button, all, $ } = make();
    tab(1);
    send(lobbyMessage({ ...LOBBY, hostId: 2 }));
    expect(all('[data-arena="lobby-kick"]')).toEqual([]);
    expect([shown($('.arena-lobby-invite')), shown(button('lobby-start'))]).toEqual([false, false]);
    expect([button('lobby-switch').disabled, button('lobby-leave').disabled]).toEqual([false, false]);
  });

  it('Switch team goes to the other team, and is grey when that has six; Leave leaves', () => {
    const { tab, send, sent, button } = make();
    tab(1);
    send(lobbyMessage(LOBBY));
    sent.length = 0;
    button('lobby-switch').click();
    expect(sent).toEqual([{ op: 'team', team: 1 }]);
    send(lobbyMessage({ ...LOBBY, members: [member(ME, 1, 'Webby'), member(2, 1), member(3, 0)] }));
    button('lobby-switch').click();
    expect(sent[1]).toEqual({ op: 'team', team: 0 });
    send(lobbyMessage({ ...LOBBY, members: [member(ME, 0, 'Webby'), ...[2, 3, 4, 5, 6, 7].map((id) => member(id, 1))] }));
    expect(button('lobby-switch').disabled).toBe(true);
    button('lobby-switch').click();
    expect(sent).toHaveLength(2);
    button('lobby-leave').click();
    expect(sent[2]).toEqual({ op: 'leave' });
  });

  it('Starting... while the ready check is open and Playing in the match: every action is grey', () => {
    const { tab, send, button, input, all, $ } = make();
    tab(1);
    for (const [status, word] of [['starting', 'Starting...'], ['playing', 'Playing']] as const) {
      send(lobbyMessage({ ...LOBBY, status }));
      expect(text($('.arena-lobby-title .arena-lobby-status'))).toBe(word);
      expect(['lobby-switch', 'lobby-leave', 'lobby-start', 'lobby-invite'].map((name) => button(name).disabled)).toEqual([true, true, true, true]);
      expect(input('lobby-invite-name').disabled).toBe(true);
      expect(all('[data-arena="lobby-kick"]')).toEqual([]);
    }
    // someone declined: the lobby is back as it was
    send(lobbyMessage(LOBBY));
    expect(text($('.arena-lobby-title .arena-lobby-status'))).toBe('Waiting');
    expect(['lobby-switch', 'lobby-leave', 'lobby-start'].map((name) => button(name).disabled)).toEqual([false, false, false]);
    expect(all('[data-arena="lobby-kick"]')).toHaveLength(2);
  });

  it('an update while the host types an invitation keeps the field and its words', () => {
    const { tab, send, input } = make();
    tab(1);
    send(lobbyMessage(LOBBY));
    const field = input('lobby-invite-name');
    type(field, 'Al');
    send(lobbyMessage({ ...LOBBY, members: [...LOBBY.members, member(4, 1)] }));
    expect([input('lobby-invite-name') === field, field.value]).toEqual([true, 'Al']);
  });

  it.each([
    ['left', ''], ['kicked', 'You were removed from the lobby.'], ['ended', 'The match ended: the lobby is closed.'], ['closed', 'The lobby was closed.'],
  ] as const)('the lobby gone (%s): back in the browser, with the reason under it, and the list asked for anew', (reason, line) => {
    const { tab, send, sent, tick, said, $ } = make();
    tab(1);
    send({ type: 'arenaLobbyResult', op: 6, result: 9, text: 'Invitation sent.' });
    send(lobbyMessage(LOBBY));
    sent.length = 0;
    send(lobbyMessage({ ...NONE, reason }));
    expect([shown($('.arena-lobby-browser')), shown($('.arena-lobby-mine'))]).toEqual([true, false]);
    expect(text($('.arena-lobby-note'))).toBe(line);
    tick(0);
    expect(sent).toEqual([{ op: 'list' }]);
    expect(said).toEqual(['Invitation sent.']); // the reason is the tab's, not the chat's
  });

  it('getting into a lobby puts the forms away and clears the old word', () => {
    const { tab, send, button, input, $ } = make();
    tab(1);
    button('lobby-create').click();
    type(input('lobby-name'), 'Fun');
    send({ type: 'arenaLobbyResult', op: 1, result: 2, text: 'Try again.' });
    send(lobbyMessage(LOBBY));
    expect([shown($('.arena-lobby-mine')), text($('.arena-lobby-note'))]).toEqual([true, '']);
    send(lobbyMessage({ ...NONE, reason: 'left' }));
    expect([shown($('[data-form="create"]')), input('lobby-name').value]).toEqual([false, '']);
  });

  it('a "no lobby" with no reason (the answer to a list) leaves the word under the list', () => {
    const { tab, send, $ } = make();
    tab(1);
    send({ type: 'arenaLobbyResult', op: 2, result: 4, text: 'That lobby is full.' });
    send(lobbyMessage(NONE));
    expect(text($('.arena-lobby-note'))).toBe('That lobby is full.');
  });
});

describe('a lobby or the ranked queue, never both (custom, owner 2026-12-26)', () => {
  it('Join Queue is grey in a lobby, with why; out of it the queue is as before', () => {
    const { hud, send, button, other, $ } = make();
    hud.window.open();
    expect([button('join').disabled, $('.arena-ranked-hint').hidden]).toEqual([false, true]);
    send(lobbyMessage(LOBBY));
    expect(button('join').disabled).toBe(true);
    expect([$('.arena-ranked-hint').hidden, text($('.arena-ranked-hint'))]).toEqual([false, 'You are in a lobby. Leave it (Lobbies tab) to join the ranked queue.']);
    button('join').click();
    expect(other).toEqual([]);
    send(lobbyMessage({ ...NONE, reason: 'left' }));
    expect([button('join').disabled, $('.arena-ranked-hint').hidden]).toEqual([false, true]);
    button('join').click();
    expect(other).toEqual(['join']);
  });

  it('Create and Join are grey while the queue searches, with why, and an open form is put away', () => {
    const { tab, send, sent, button, $ } = make();
    tab(1);
    send({ type: 'arenaLobbies', lobbies: LIST });
    $('[data-lobby="1"]').click();
    button('lobby-create').click();
    expect(shown($('[data-form="create"]'))).toBe(true);
    send({ type: 'arenaQueue', state: 'searching', seconds: 0, rank: 0, wins: 0, losses: 0 });
    expect(shown($('[data-form="create"]'))).toBe(false);
    expect([button('lobby-create').disabled, button('lobby-join').disabled, button('lobby-refresh').disabled]).toEqual([true, true, false]);
    expect(text($('.arena-lobby-note'))).toBe('Leave the ranked queue to create or join a lobby.');
    sent.length = 0;
    button('lobby-join').click();
    button('lobby-create').click();
    expect(sent).toEqual([]);
    send({ type: 'arenaQueue', state: 'out', seconds: 0, rank: 0, wins: 0, losses: 0 });
    expect([button('lobby-create').disabled, button('lobby-join').disabled, text($('.arena-lobby-note'))]).toEqual([false, false, '']);
  });

  it('nor in a match', () => {
    const { hud, tab, send, button, $ } = make();
    send({ type: 'arenaState', phase: 'live', myTeam: 0, score: [0, 0], swapped: false, sincePhaseMs: 0, sinceLiveMs: 0 });
    tab(1);
    send({ type: 'arenaLobbies', lobbies: LIST });
    $('[data-lobby="1"]').click();
    expect([button('lobby-create').disabled, button('lobby-join').disabled]).toEqual([true, true]);
    expect(text($('.arena-lobby-note'))).toBe('You cannot create or join a lobby during a match.');
    send({ type: 'arenaState', phase: 'none', myTeam: 0, score: [0, 0], swapped: false, sincePhaseMs: 0, sinceLiveMs: 0 });
    hud.frame();
    expect([button('lobby-create').disabled, button('lobby-join').disabled]).toEqual([false, false]);
  });

  it('a lobby\'s ready check leaves the window open; a ranked match found closes it as before', () => {
    const { hud, send } = make();
    hud.window.open();
    send(lobbyMessage(LOBBY));
    send({ type: 'arenaPrompt', kind: 'accept', seconds: 15 });
    expect([hud.window.isOpen, hud.prompt.kind]).toEqual([true, 'accept']);
    send({ type: 'arenaPrompt', kind: 'close', seconds: 0 });
    send(lobbyMessage({ ...NONE, reason: 'left' }));
    send({ type: 'arenaPrompt', kind: 'accept', seconds: 15 });
    expect(hud.window.isOpen).toBe(false);
  });

  it('a new session forgets the lobby, the list and an open invitation', () => {
    const { hud, tab, send, sent, button, all, $ } = make();
    tab(1);
    send({ type: 'arenaLobbies', lobbies: LIST });
    send(lobbyMessage(LOBBY));
    send({ type: 'arenaInvite', lobbyId: 4, lobbyName: 'Other', fromName: 'Ally', seconds: 20 });
    sent.length = 0;
    hud.sessionEnded();
    expect(hud.invite.isOpen).toBe(false);
    // closed by the game: no answer to the invitation (the list is asked for anew, for the next login)
    expect(sent.filter((s) => (s as { op: string }).op !== 'list')).toEqual([]);
    expect([shown($('.arena-lobby-browser')), shown($('.arena-lobby-mine'))]).toEqual([true, false]);
    expect(all('.arena-lobby-row')).toEqual([]);
    expect(text($('.arena-lobby-empty'))).toBe('Loading…');
    press(hud.window.window.element, '.hud-tab-title[data-tab="0"]');
    expect(button('join').disabled).toBe(false);
  });
});

describe('the invitation to a lobby (custom, owner 2026-12-26)', () => {
  const INVITE: ArenaMessage = { type: 'arenaInvite', lobbyId: 9, lobbyName: 'Friday fights', fromName: 'Ally', seconds: 20 };
  const box = (hud: Arena6v6Hud) => hud.invite.window.element;

  it('who invites and to which lobby, the seconds counting down; Accept answers yes', () => {
    vi.useFakeTimers();
    const { hud, send, sent } = make();
    expect(hud.windowElements).toContain(box(hud));
    send(INVITE);
    expect(hud.invite.isOpen).toBe(true);
    expect(text(box(hud))).toContain('Ally invites you to the 6v6 lobby "Friday fights".');
    expect(text(box(hud))).toContain('20 s');
    vi.advanceTimersByTime(3_000);
    expect(text(box(hud))).toContain('17 s');
    press(box(hud), '[data-arena="invite-yes"]');
    expect(sent).toEqual([{ op: 'inviteAnswer', lobbyId: 9, accept: true }]);
    expect(hud.invite.isOpen).toBe(false);
  });

  it('Decline and the close box answer no, once', () => {
    let m = make();
    m.send(INVITE);
    press(box(m.hud), '[data-arena="invite-no"]');
    expect(m.sent).toEqual([{ op: 'inviteAnswer', lobbyId: 9, accept: false }]);
    m = make();
    m.send(INVITE);
    m.hud.invite.window.close();
    expect(m.sent).toEqual([{ op: 'inviteAnswer', lobbyId: 9, accept: false }]);
  });

  it('the time running out, and the World (lobby 0), close it without an answer', () => {
    vi.useFakeTimers();
    const { hud, send, sent } = make();
    send(INVITE);
    vi.advanceTimersByTime(20_000);
    expect([hud.invite.isOpen, sent]).toEqual([false, []]);
    send(INVITE);
    send({ type: 'arenaInvite', lobbyId: 0, lobbyName: '', fromName: '', seconds: 0 });
    expect([hud.invite.isOpen, sent]).toEqual([false, []]);
    press(box(hud), '[data-arena="invite-yes"]'); // a late press on a closed box
    expect(sent).toEqual([]);
  });

  it('is its own popup: an open accept popup stays, with its own answer, and neither closes the other', () => {
    const { hud, send, sent, other } = make();
    send({ type: 'arenaPrompt', kind: 'accept', seconds: 15 });
    send(INVITE);
    expect([hud.prompt.isOpen, hud.prompt.kind, hud.invite.isOpen]).toEqual([true, 'accept', true]);
    expect(box(hud)).not.toBe(hud.prompt.window.element);
    expect(text(hud.prompt.window.element)).toContain('An Arena 6v6 match is ready.');
    // the accept popup lies over the invitation where they meet
    expect(Number(hud.prompt.window.frame.element.style.zIndex)).toBeGreaterThan(Number(hud.invite.window.frame.element.style.zIndex));
    send({ type: 'arenaInvite', lobbyId: 0, lobbyName: '', fromName: '', seconds: 0 });
    expect([hud.prompt.isOpen, hud.invite.isOpen]).toEqual([true, false]);
    send(INVITE);
    press(hud.prompt.window.element, '[data-arena="yes"]');
    expect(other).toEqual(['accept true']);
    expect(hud.invite.isOpen).toBe(true);
    press(box(hud), '[data-arena="invite-no"]');
    expect(sent).toEqual([{ op: 'inviteAnswer', lobbyId: 9, accept: false }]);
  });

  it('an invitation open first stays when the accept popup comes, and when the World closes that', () => {
    const { hud, send, sent, other } = make();
    send(INVITE);
    send({ type: 'arenaPrompt', kind: 'accept', seconds: 15 });
    expect([hud.prompt.kind, hud.invite.isOpen]).toEqual(['accept', true]);
    send({ type: 'arenaPrompt', kind: 'close', seconds: 0 });
    expect([hud.prompt.isOpen, hud.invite.isOpen]).toEqual([false, true]);
    expect([sent, other]).toEqual([[], []]);
  });

  it('a newer invitation takes the place of the open one, which is not answered', () => {
    const { hud, send, sent } = make();
    send(INVITE);
    send({ type: 'arenaInvite', lobbyId: 12, lobbyName: 'Other', fromName: 'Foe', seconds: 20 });
    expect(text(box(hud))).toContain('Foe invites you to the 6v6 lobby "Other".');
    expect(sent).toEqual([]);
    press(box(hud), '[data-arena="invite-yes"]');
    expect(sent).toEqual([{ op: 'inviteAnswer', lobbyId: 12, accept: true }]);
  });
});

describe('the History tab (custom, owner 2026-12-26)', () => {
  const at = (h: number, mi: number) => Math.floor(new Date(2026, 11, 26, h, mi).getTime() / 1000);
  const match = (matchId: number, more: Partial<ArenaHistoryRow> = {}): ArenaHistoryRow => ({
    matchId, kind: 'ranked', end: 'decided', result: 'win', kills: 5, deaths: 3, assists: 7, scoreOwn: 30, scoreEnemy: 22, durationSec: 754,
    time: at(14, 5), rankChange: 20, ...more,
  });
  const page = (filter: 'all' | 'ranked' | 'unranked', before: number, rows: ArenaHistoryRow[], more = false): ArenaMessage =>
    ({ type: 'arenaHistory', filter, before, more, rows });
  const lines = (all: (selector: string) => HTMLElement[]) => all('.arena-history-row').map((line) => [...line.children].map(text));

  it('opening the tab asks for the first page; the rows come the newest first, each with its words', () => {
    const { tab, send, sent, all, $ } = make();
    tab(2);
    expect(sent).toEqual([{ what: 'page', filter: 'all', before: 0 }]);
    expect(text($('.arena-history-empty'))).toBe('Loading…');
    send(page('all', 0, [
      match(31), match(30, { kind: 'unranked', result: 'loss', rankChange: 0, kills: 99, deaths: 99, assists: 99 }),
      match(29, { end: 'forfeit', result: 'draw', rankChange: 0 }), match(28, { end: 'draw', result: 'draw', rankChange: 0, kind: 'unranked' }),
      match(27, { result: 'left', rankChange: -25, scoreOwn: 4, scoreEnemy: 30, durationSec: 61, time: at(9, 7) }),
    ]));
    expect(lines(all)).toEqual([
      ['Ranked', 'Win', '5 / 3 / 7', '30 - 22', '12:34', '2026-12-26 14:05', '+20'],
      ['Unranked', 'Loss', '99 / 99 / 99', '30 - 22', '12:34', '2026-12-26 14:05', ''],
      ['Ranked', 'Forfeit', '5 / 3 / 7', '30 - 22', '12:34', '2026-12-26 14:05', '0'],
      ['Unranked', 'Draw', '5 / 3 / 7', '30 - 22', '12:34', '2026-12-26 14:05', ''],
      ['Ranked', 'Left', '5 / 3 / 7', '4 - 30', '1:01', '2026-12-26 09:07', '-25'],
    ]);
    expect(text($('.arena-history-head'))).toBe('MatchResultK / D / AScoreTimePlayedRank');
    expect($('[data-arena="history-more"]')).toBeNull(); // no older rows
  });

  it('an empty history says so, by its filter', () => {
    const { tab, send, button, $ } = make();
    tab(2);
    send(page('all', 0, []));
    expect(text($('.arena-history-empty'))).toBe('No matches yet. Your 6v6 matches will be listed here.');
    button('history-unranked').click();
    send(page('unranked', 0, []));
    expect(text($('.arena-history-empty'))).toBe('No unranked matches yet.');
  });

  it('the filter: All, Ranked, Unranked; changing it asks for its first page and drops the rows shown', () => {
    const { tab, send, sent, button, all } = make();
    tab(2);
    send(page('all', 0, [match(31), match(30, { kind: 'unranked' })]));
    const checked = () => ['all', 'ranked', 'unranked'].map((f) => button(`history-${f}`).getAttribute('aria-checked'));
    expect(checked()).toEqual(['true', 'false', 'false']);
    button('history-ranked').click();
    expect(checked()).toEqual(['false', 'true', 'false']);
    expect(sent[1]).toEqual({ what: 'page', filter: 'ranked', before: 0 });
    expect(all('.arena-history-row')).toEqual([]);
    send(page('ranked', 0, [match(31)]));
    expect(all('.arena-history-row').map((line) => line.dataset.match)).toEqual(['31']);
    button('history-unranked').click();
    expect(sent[2]).toEqual({ what: 'page', filter: 'unranked', before: 0 });
  });

  it('More asks for the page before the lowest match shown while there are older rows, and adds it at the end', () => {
    const { tab, send, sent, button, all, $ } = make();
    tab(2);
    send(page('all', 0, [match(31), match(30), match(29)], true));
    button('history-more').click();
    expect(sent[1]).toEqual({ what: 'page', filter: 'all', before: 29 });
    expect(button('history-more').disabled).toBe(true); // one on its way
    button('history-more').click();
    expect(sent).toHaveLength(2);
    send(page('all', 29, [match(28), match(27)], true));
    expect(all('.arena-history-row').map((line) => line.dataset.match)).toEqual(['31', '30', '29', '28', '27']);
    button('history-more').click();
    expect(sent[2]).toEqual({ what: 'page', filter: 'all', before: 27 });
    send(page('all', 27, [match(26)]));
    expect(all('.arena-history-row')).toHaveLength(6);
    expect($('[data-arena="history-more"]')).toBeNull();
  });

  it('a page that is not the one asked last is dropped: an older filter\'s, an older before\'s', () => {
    const { tab, send, button, all } = make();
    tab(2);
    button('history-ranked').click();
    send(page('all', 0, [match(31), match(30, { kind: 'unranked' })])); // the first request's answer, late
    expect(all('.arena-history-row')).toEqual([]);
    send(page('ranked', 0, [match(31), match(29)], true));
    expect(all('.arena-history-row').map((line) => line.dataset.match)).toEqual(['31', '29']);
    send(page('ranked', 0, [match(31), match(29)], true)); // twice
    send(page('ranked', 29, [match(28)])); // never asked for
    expect(all('.arena-history-row').map((line) => line.dataset.match)).toEqual(['31', '29']);
    button('history-more').click();
    button('history-all').click(); // the filter changed while More was on its way
    send(page('ranked', 29, [match(28)]));
    expect(all('.arena-history-row')).toEqual([]);
    send(page('all', 0, [match(31)]));
    expect(all('.arena-history-row').map((line) => line.dataset.match)).toEqual(['31']);
  });

  it('a press on a line asks for the match and shows both teams: class, level, name, K / D / A, Left; Back returns', () => {
    const { tab, send, sent, button, all, $ } = make();
    tab(2);
    send(page('all', 0, [match(31), match(30)]));
    $('[data-match="30"]').click();
    expect(sent[1]).toEqual({ what: 'match', matchId: 30 });
    expect([shown($('.arena-history-list')), shown($('.arena-history-detail'))]).toEqual([false, true]);
    expect(text($('.arena-history-summary'))).toBe('Ranked · Win · 30 - 22 · 12:34 · 2026-12-26 14:05 · Rank +20');
    expect(text($('.arena-history-detail .arena-history-empty'))).toBe('Loading…');
    const player = (team: 0 | 1, name: string, result: 'win' | 'loss' | 'left' = 'win') =>
      ({ team, name, job: 7, level: 120, kills: 5, deaths: 3, assists: 7, result });
    send({ type: 'arenaHistoryMatch', matchId: 31, players: [player(0, 'Wrong')] }); // another match's: not shown
    expect(all('.arena-history-player')).toEqual([]);
    send({ type: 'arenaHistoryMatch', matchId: 30, players: [
      player(0, 'Webby'), player(1, 'Foe', 'loss'), player(0, 'Ally'), player(1, 'Gone', 'left'),
      ...[3, 4, 5, 6].map((n) => player(0, `A${n}`)), ...[3, 4, 5, 6].map((n) => player(1, `B${n}`, 'loss')),
    ] });
    const teams = all('.arena-history-team');
    expect(teams.map((team) => text(team.querySelector('.arena-history-team-title b')))).toEqual(['Team A', 'Team B']);
    expect(teams.map((team) => team.querySelectorAll('.arena-history-player').length)).toEqual([6, 6]);
    const words = (line: Element) => ['.arena-history-name', '.arena-history-level', '.arena-history-kda', '.arena-history-left'].map((part) => text(line.querySelector(part)));
    expect([...teams[0]!.querySelectorAll('.arena-history-player')].slice(0, 2).map(words)).toEqual([
      ['Webby', 'Lv 120 · Job 7', '5 / 3 / 7', ''], ['Ally', 'Lv 120 · Job 7', '5 / 3 / 7', ''],
    ]);
    expect([...teams[1]!.querySelectorAll('.arena-history-player')].slice(0, 2).map(words)).toEqual([
      ['Foe', 'Lv 120 · Job 7', '5 / 3 / 7', ''], ['Gone', 'Lv 120 · Job 7', '5 / 3 / 7', 'Left'],
    ]);
    expect(teams[0]!.querySelector('.arena-job')!.getAttribute('aria-label')).toBe('Job 7');
    button('history-back').click();
    expect([shown($('.arena-history-list')), shown($('.arena-history-detail'))]).toEqual([true, false]);
    expect(all('.arena-history-row')).toHaveLength(2);
    expect(sent).toHaveLength(2); // Back asks for nothing
  });

  it('an unranked match\'s details say nothing of a rank', () => {
    const { tab, send, $ } = make();
    tab(2);
    send(page('all', 0, [match(30, { kind: 'unranked', rankChange: 0 })]));
    $('[data-match="30"]').click();
    expect(text($('.arena-history-summary'))).toBe('Unranked · Win · 30 - 22 · 12:34 · 2026-12-26 14:05');
  });

  it('opening the tab again asks anew, from the list', () => {
    const { hud, root, tab, send, sent, $ } = make();
    tab(2);
    send(page('all', 0, [match(31)]));
    $('[data-match="31"]').click();
    press(root, '.hud-tab-title[data-tab="0"]');
    press(root, '.hud-tab-title[data-tab="2"]');
    expect(sent[sent.length - 1]).toEqual({ what: 'page', filter: 'all', before: 0 });
    expect(shown($('.arena-history-list'))).toBe(true);
    hud.window.close();
    hud.window.open();
    expect(sent.filter((s) => JSON.stringify(s) === '{"what":"page","filter":"all","before":0}')).toHaveLength(3);
  });
});

describe('the result of a match that is not ranked (custom, owner 2026-12-26)', () => {
  it.each(['test', 'unranked'] as const)('a %s match: the result line and the chat line say nothing of a rank', (kind) => {
    const { hud, send, said } = make();
    send({ type: 'arenaState', phase: 'live', myTeam: 0, score: [30, 22], swapped: false, sincePhaseMs: 0, sinceLiveMs: 0 });
    send({ type: 'arenaResult', end: 'win', winner: 0, delta: 0, newRank: 0, kind });
    expect(said).toEqual(['Victory!']);
    expect([hud.result.hidden, text(hud.result)]).toEqual([false, 'Victory!']);
    send({ type: 'arenaResult', end: 'win', winner: 1, delta: 0, newRank: 0, kind });
    send({ type: 'arenaResult', end: 'draw', winner: -1, delta: 0, newRank: 0, kind });
    send({ type: 'arenaResult', end: 'none', winner: -1, delta: 0, newRank: 0, kind });
    expect(said.slice(1)).toEqual(['Defeat.', 'Draw.', 'You left the match.']);
    expect(said.join(' ')).not.toMatch(/rank/i);
  });

  it('a ranked one is as before', () => {
    const { send, said } = make();
    send({ type: 'arenaState', phase: 'live', myTeam: 0, score: [30, 22], swapped: false, sincePhaseMs: 0, sinceLiveMs: 0 });
    send({ type: 'arenaResult', end: 'win', winner: 0, delta: 18, newRank: 138, kind: 'ranked' });
    expect(said).toEqual(['Victory! Rank +18 (now 138, Bronze)']);
  });
});
