// custom (owner 2026-12-26): the bigger Arena 6v6 window with its Lobbies and History tabs, and the invitation popup beside
// the accept popup, at a desktop's size and on a phone on its side (down to 667 x 375). The World's side is played from a
// script; each step leaves a picture in test-results/arena-lobbies/, and nothing of the window may stick out or be cut.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { PacketType, ShortcutKind, decodeWorldPacket } from '@flyffweb/protocol';
import type { ArenaHistoryPlayer, ArenaHistoryRow, ArenaLobby, ArenaLobbyRow } from '@flyffweb/protocol';
import {
  createWorldScript, writeAddSelf, writeArenaHistory, writeArenaHistoryMatch, writeArenaInvite, writeArenaLobbies, writeArenaLobby,
  writeArenaLobbyResult, writeArenaPrompt, writeArenaQueue, writeTaskBar,
} from '@flyffweb/testkit';
import { MADRIGAL, ON_FRAMES, SELF_ID, SQUARE, enterFlaris, playGateway, self, sentOf } from './worldHarness';

test.setTimeout(150_000);

/** AppId.ARENA_6V6 (src/world/hud/applets.ts, which a test cannot load: its pictures). */
const ARENA_APPLET = 9026;
/** The own character's player id (worldHarness.ts SELF_PLAYER). */
const ME = 500;
const PICTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../test-results/arena-lobbies');

// the longest a lobby's name (24) and a character's name (16) can be
const LOBBIES: ArenaLobbyRow[] = [
  { lobbyId: 11, name: 'Friday Night Fights 6v6!', hostName: 'Xx_DarkSlayer_xX', players: 7, locked: true, status: 'waiting' },
  { lobbyId: 12, name: 'Casual 6v6', hostName: 'Ally', players: 3, locked: false, status: 'waiting' },
  { lobbyId: 13, name: 'WWWWWWWWWWWWWWWWWWWWWWWW', hostName: 'WWWWWWWWWWWWWWWW', players: 12, locked: false, status: 'waiting' },
  { lobbyId: 14, name: 'Guild practice (PIN)', hostName: 'GuildMasterMomo1', players: 11, locked: true, status: 'waiting' },
  { lobbyId: 15, name: 'New players welcome', hostName: 'Rocky', players: 1, locked: false, status: 'waiting' },
  { lobbyId: 16, name: 'Tournament semi-final #2', hostName: 'EventGM', players: 12, locked: true, status: 'playing' },
  { lobbyId: 17, name: 'Knights vs Mages', hostName: 'Billposter4Life1', players: 10, locked: false, status: 'playing' },
  { lobbyId: 18, name: 'Late night', hostName: 'Zed', players: 12, locked: false, status: 'playing' },
];
const member = (playerId: number, name: string, team: 0 | 1, level: number, job: number) => ({ playerId, name, team, level, job });
const MINE: ArenaLobby = {
  lobbyId: 21, reason: 'none', name: 'Friday Night Fights 6v6!', locked: true, hostId: ME, status: 'waiting',
  members: [
    member(ME, 'Webby', 0, 129, 6), member(601, 'Xx_DarkSlayer_xX', 0, 121, 7), member(602, 'WWWWWWWWWWWWWWWW', 0, 105, 8),
    member(603, 'Ally', 0, 60, 2), member(604, 'GuildMasterMomo1', 1, 129, 11), member(605, 'Zed', 1, 99, 9), member(606, 'Billposter4Life1', 1, 15, 0),
  ],
};
const HISTORY: ArenaHistoryRow[] = Array.from({ length: 10 }, (_, i): ArenaHistoryRow => {
  const ranked = i % 3 !== 1;
  const shape = ([
    { end: 'decided', result: 'win', rankChange: 25 }, { end: 'decided', result: 'loss', rankChange: -25 }, { end: 'forfeit', result: 'draw', rankChange: 0 },
    { end: 'decided', result: 'left', rankChange: -20 }, { end: 'draw', result: 'draw', rankChange: 0 },
  ] as const)[i % 5]!;
  return {
    matchId: 240 - i, kind: ranked ? 'ranked' : 'unranked', end: shape.end, result: shape.result,
    kills: i === 0 ? 99 : 12 - i, deaths: i === 0 ? 99 : 3 + i, assists: i === 0 ? 99 : 7 + i * 2,
    scoreOwn: shape.result === 'win' ? 30 : 30 - i * 2, scoreEnemy: shape.result === 'win' ? 22 + (i % 7) : 30,
    durationSec: i === 2 ? 61 : 900 - i * 37, time: Math.floor(Date.UTC(2026, 11, 26, 13, 5) / 1000) - i * 5_400, rankChange: ranked ? shape.rankChange : 0,
  };
});
const PLAYERS: ArenaHistoryPlayer[] = [
  ['Webby', 6, 129, 'win'], ['Xx_DarkSlayer_xX', 7, 121, 'win'], ['WWWWWWWWWWWWWWWW', 8, 105, 'win'], ['Ally', 9, 99, 'win'],
  ['GuildMasterMomo1', 10, 129, 'win'], ['Rocky', 11, 111, 'left'],
  ['Zed', 12, 120, 'loss'], ['Billposter4Life1', 11, 129, 'loss'], ['EventGM', 13, 129, 'loss'], ['Foe', 6, 90, 'left'],
  ['Mmmmmmmmmmmmmmmm', 7, 100, 'loss'], ['Last', 8, 75, 'loss'],
].map(([name, job, level, result], i): ArenaHistoryPlayer => ({
  team: i < 6 ? 0 : 1, name: name as string, job: job as number, level: level as number,
  kills: i === 2 ? 99 : 9 - (i % 6), deaths: i === 2 ? 99 : 2 + (i % 5), assists: i === 2 ? 99 : 4 + i, result: result as ArenaHistoryPlayer['result'],
}));

/**
 * What of the window (or a popup) sticks out of the screen or of its window, is cut, or lies over a neighbour ([]: all in
 * order). The all-W names are wider than any real name: those lines alone may end in dots.
 */
const untidy = (page: Page, root: string): Promise<string[]> => page.evaluate((selector) => {
  const win = document.querySelector(selector)!;
  const w = win.getBoundingClientRect(), wrong: string[] = [];
  if (w.x < 0 || w.y < 0 || w.right > innerWidth + 0.5 || w.bottom > innerHeight + 0.5) wrong.push(`off the screen: ${w.x},${w.y} ${w.right},${w.bottom}`);
  const words = ':is(.hud-res-text-body, .hud-res-static-text, .hud-word-button, .arena-ranked-hint, .arena-lobby-columns > *, .arena-history-columns > *, '
    + '.arena-lobby-title > *, .arena-lobby-team-title > *, .arena-lobby-place > *, .arena-lobby-note, .arena-lobby-form label > *, .arena-lobby-form > p, '
    + '.arena-lobby-invite > *, .arena-history-filter > *, .arena-history-summary, .arena-history-player > *, .arena-history-team-title > *, .arena-lobby-empty, '
    + '.arena-history-empty, .hud-tab-title)';
  const seen = [...win.querySelectorAll<HTMLElement>(words)].filter((e) => e.offsetWidth > 0 && e.closest('[hidden]') === null);
  for (const e of seen) {
    const q = e.getBoundingClientRect();
    const said = e.textContent ?? '';
    const name = `${e.className} "${said.slice(0, 28)}"`;
    const cut = e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 || e.scrollHeight > e.clientHeight + 1 && e.clientHeight > 0;
    if (cut && !/W{16}/.test(said)) wrong.push(`cut: ${name}`);
    if (q.right > w.right + 0.5 || q.bottom > w.bottom + 0.5 || q.x < w.x - 0.5) wrong.push(`out of the window: ${name}`);
  }
  // neighbours on a line do not lie over each other
  for (const line of win.querySelectorAll<HTMLElement>('.arena-lobby-row, .arena-history-row, .arena-lobby-place, .arena-history-player, .arena-lobby-bar, .arena-history-top, .arena-history-filter')) {
    if (line.closest('[hidden]') !== null) continue;
    const parts = [...line.children].filter((e) => (e as HTMLElement).offsetWidth > 0).map((e) => e.getBoundingClientRect());
    parts.forEach((a, i) => parts.slice(i + 1).forEach((b) => {
      if (Math.min(a.right, b.right) - Math.max(a.x, b.x) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y) > 1)
        wrong.push(`over each other in: ${line.className} "${(line.textContent ?? '').slice(0, 28)}"`);
    }));
  }
  return wrong;
}, root);

const SIZES = [
  { name: 'desktop', phone: false, size: { width: 1440, height: 900 } },
  { name: 'phone', phone: true, size: null },
  { name: 'small-phone', phone: true, size: { width: 667, height: 375 } },
];

for (const { name, phone, size } of SIZES) {
  test(`the Arena window's lobbies and history, ${name}`, async ({ page }, info) => {
    test.skip((info.project.use.hasTouch === true) !== phone, 'the other device');
    if (size !== null) await page.setViewportSize(size);
    const press = (target: Locator) => (phone ? target.tap() : target.click());
    const script = createWorldScript({
      playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, self),
      others: [writeTaskBar(SELF_ID, {
        applets: [], queue: [], actionPoint: 0,
        items: [{ bar: 0, slot: 0, shortcut: { kind: ShortcutKind.APPLET, id: ARENA_APPLET, type: 0, index: 0, userId: 0, data: 0, text: '' } }],
      })],
    });
    const gateway = await playGateway(page, script);
    await enterFlaris(page);
    const push = (...messages: Parameters<typeof script.later>[0]) => gateway.pushCache(script.later(messages));
    const shot = (step: string) => page.screenshot({ path: path.join(PICTURES, `${name}-${step}.png`) });
    const win = page.locator('.hud-arena-window');
    const sent = (type: number) => sentOf(gateway, type).map(({ body }) => decodeWorldPacket(new Uint8Array(body)));
    const tidy = async (root = '.hud-arena-window') => expect.soft(await untidy(page, root)).toEqual([]);

    // the Ranked tab, as the Match tab was
    await page.keyboard.press('F1');
    await expect(win).toBeVisible(ON_FRAMES);
    push(writeArenaQueue(SELF_ID, { state: 'out', seconds: 0, rank: 420, wins: 31, losses: 24 }));
    await expect(win).toContainText('Silver · rank 420 (280 to Gold)', ON_FRAMES);
    await expect(win.locator('.hud-tab-title')).toHaveText(['Ranked', 'Lobbies', 'History', 'Shop']);
    await shot('1-ranked');
    await tidy();

    // the Lobbies tab asks for the list; eight lobbies, private ones with the padlock
    await press(win.locator('.hud-tab-title[data-tab="1"]'));
    await expect.poll(() => sent(PacketType.ARENA_LOBBY)[0], ON_FRAMES).toEqual({ type: 'arenaLobby', op: 'list' });
    push(writeArenaLobbies(SELF_ID, { lobbies: LOBBIES }));
    await expect(win.locator('.arena-lobby-row')).toHaveCount(8, ON_FRAMES);
    await expect(win.locator('.arena-lobby-row[data-locked] .arena-lobby-padlock')).toHaveCount(3);
    await press(win.locator('.arena-lobby-row[data-lobby="12"]'));
    await expect(win.locator('[data-arena="lobby-join"]')).toBeEnabled();
    await shot('2-lobbies');
    await tidy();

    // a full lobby and one that plays cannot be joined
    await press(win.locator('.arena-lobby-row[data-lobby="13"]'));
    await expect(win.locator('[data-arena="lobby-join"]')).toBeDisabled();

    // a private lobby asks for its PIN; a wrong one comes back with the World's word
    await press(win.locator('.arena-lobby-row[data-lobby="11"]'));
    await press(win.locator('[data-arena="lobby-join"]'));
    const pin = win.locator('input[data-arena="lobby-join-pin"]');
    await expect(pin).toBeVisible();
    await pin.fill('482199');
    await press(win.locator('[data-arena="lobby-pin-ok"]'));
    await expect.poll(() => sent(PacketType.ARENA_LOBBY).at(-1), ON_FRAMES).toEqual({ type: 'arenaLobby', op: 'join', lobbyId: 11, pin: '482199' });
    push(writeArenaLobbyResult(SELF_ID, { op: 2, result: 3, text: 'Wrong PIN. Check it with the host and try again.' }));
    await expect(win.locator('.arena-lobby-note')).toHaveText('Wrong PIN. Check it with the host and try again.', ON_FRAMES);
    await pin.fill('1234');
    await shot('3-pin');
    await tidy();
    await press(win.locator('[data-arena="lobby-pin-cancel"]'));

    // Create: a name and an optional PIN
    await press(win.locator('[data-arena="lobby-create"]'));
    await win.locator('input[data-arena="lobby-name"]').fill('Friday Night Fights 6v6!');
    await win.locator('input[data-arena="lobby-pin"]').fill('123');
    await expect(win.locator('.arena-lobby-problem')).toHaveText('A PIN has 4 to 6 digits.');
    await shot('4-create');
    await tidy();
    await win.locator('input[data-arena="lobby-pin"]').fill('123456');
    await press(win.locator('[data-arena="lobby-create-ok"]'));
    await expect.poll(() => sent(PacketType.ARENA_LOBBY).at(-1), ON_FRAMES)
      .toEqual({ type: 'arenaLobby', op: 'create', name: 'Friday Night Fights 6v6!', pin: '123456' });

    // my lobby, as its host, with seven players
    push(writeArenaLobby(SELF_ID, MINE), writeArenaLobbyResult(SELF_ID, { op: 6, result: 1, text: 'Invitation sent.' }));
    await expect(win.locator('.arena-lobby-place[data-player]')).toHaveCount(7, ON_FRAMES);
    await expect(win.locator('[data-arena="lobby-kick"]')).toHaveCount(6);
    await expect(win.locator('[data-arena="lobby-start"]')).toBeEnabled();
    await expect.poll(() => win.locator('.arena-job > i').evaluateAll((all) => all.length > 0 && all.every((i) => getComputedStyle(i).backgroundImage !== 'none')), ON_FRAMES).toBe(true);
    await win.locator('input[data-arena="lobby-invite-name"]').fill('GuildMasterMomo1');
    await shot('5-my-lobby');
    await tidy();

    // in a lobby the ranked queue cannot be joined
    await press(win.locator('.hud-tab-title[data-tab="0"]'));
    await expect(win.locator('[data-arena="join"]')).toBeDisabled();
    await expect(win.locator('.arena-ranked-hint')).toBeVisible();
    await shot('6-ranked-in-lobby');
    await tidy();

    // Start: the ready check over the window, the lobby "Starting..."; an invitation to another lobby is its own popup
    await press(win.locator('.hud-tab-title[data-tab="1"]'));
    push(writeArenaLobby(SELF_ID, { ...MINE, status: 'starting' }), writeArenaPrompt(SELF_ID, { kind: 'accept', seconds: 15 }),
      writeArenaInvite(SELF_ID, { lobbyId: 12, lobbyName: 'Tournament semi-final #2', fromName: 'Xx_DarkSlayer_xX', seconds: 20 }));
    const invite = page.locator('.hud-arena-invite');
    const accept = page.locator('.hud-arena-prompt');
    await expect(invite).toBeVisible(ON_FRAMES);
    await expect(accept).toBeVisible();
    await expect(win.locator('[data-arena="lobby-start"]')).toBeDisabled();
    await expect(invite).toContainText('Xx_DarkSlayer_xX invites you to the 6v6 lobby "Tournament semi-final #2".');
    await shot('7-invite-and-accept');
    await tidy('.hud-arena-invite');
    // neither popup lies over the other
    const [a, b] = [await accept.boundingBox(), await invite.boundingBox()];
    expect.soft(Math.min(a!.x + a!.width, b!.x + b!.width) - Math.max(a!.x, b!.x) <= 1 || Math.min(a!.y + a!.height, b!.y + b!.height) - Math.max(a!.y, b!.y) <= 1,
      `popups apart: ${JSON.stringify([a, b])}`).toBe(true);
    await press(invite.locator('[data-arena="invite-no"]'));
    await expect(invite).toBeHidden();
    await expect(accept).toBeVisible();
    await expect.poll(() => sent(PacketType.ARENA_LOBBY).at(-1), ON_FRAMES).toEqual({ type: 'arenaLobby', op: 'inviteAnswer', lobbyId: 12, accept: false });
    push(writeArenaPrompt(SELF_ID, { kind: 'close', seconds: 0 }), writeArenaLobby(SELF_ID, { ...MINE, lobbyId: 0, reason: 'closed' }));
    await expect(win.locator('.arena-lobby-note')).toHaveText('The lobby was closed.', ON_FRAMES);
    await expect(accept).toBeHidden();

    // the History tab asks for the first page; ten matches and More
    await press(win.locator('.hud-tab-title[data-tab="2"]'));
    await expect.poll(() => sent(PacketType.ARENA_HISTORY)[0], ON_FRAMES).toEqual({ type: 'arenaHistory', what: 'page', filter: 'all', before: 0 });
    push(writeArenaHistory(SELF_ID, { filter: 'all', before: 0, more: true, rows: HISTORY }));
    await expect(win.locator('.arena-history-row')).toHaveCount(10, ON_FRAMES);
    await shot('8-history');
    await tidy();
    await win.locator('[data-arena="history-more"]').scrollIntoViewIfNeeded();
    await press(win.locator('[data-arena="history-more"]'));
    await expect.poll(() => sent(PacketType.ARENA_HISTORY).at(-1), ON_FRAMES).toEqual({ type: 'arenaHistory', what: 'page', filter: 'all', before: 231 });
    await shot('9-history-more');

    // one match: both teams side by side
    await press(win.locator('.arena-history-row[data-match="240"]'));
    await expect.poll(() => sent(PacketType.ARENA_HISTORY).at(-1), ON_FRAMES).toEqual({ type: 'arenaHistory', what: 'match', matchId: 240 });
    push(writeArenaHistoryMatch(SELF_ID, { matchId: 240, players: PLAYERS }));
    await expect(win.locator('.arena-history-player')).toHaveCount(12, ON_FRAMES);
    await expect(win.locator('.arena-history-player[data-left]')).toHaveCount(2);
    await shot('10-match');
    await tidy();
    await press(win.locator('[data-arena="history-back"]'));
    await expect(win.locator('.arena-history-row')).toHaveCount(10);
  });
}
