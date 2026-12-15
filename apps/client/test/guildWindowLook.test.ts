// @vitest-environment jsdom
// 2026-11-30: the guild window in V15's look (docs/2026-11-30-guild-window.md): the tab control's edit tiles and strip
// (WndControl.cpp:4222-4436), the pages' place in it (CWndTabCtrl::InsertItem and the frame's client rect), the notice's
// scroll bar (WBS_VSCROLL), the member list's 14 rows and its scroll bar (WndGuildTabMember.cpp:666-673), the first row
// chosen on open, the Guild Duel buttons never greyed (WndGuildTabWar.cpp:149-179).

import { afterEach, describe, expect, it } from 'vitest';
import type { UiArt } from '../src/world/hud/art';
import { GuildWindow } from '../src/world/hud/guild/guildWindow';
import type { GuildView } from '../src/world/hud/guild/guildWindow';
import type { Guild } from '../src/world/guild/guildBook';
import { rankIcons } from '../src/world/guild/guildRules';
import type { MemberRow } from '../src/world/guild/guildRules';
import { fittedTabPieces } from '../src/world/hud/tiles';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };
const OWN = 500;

const rowOf = (playerId: number, i: number): MemberRow => ({
  playerId, rank: i === 0 ? 0 : 4, rankClass: 0, alias: '', name: `Member${i}`, job: 1, level: 20, online: i % 2 === 0,
  giveGold: 0, givePxp: 0, lose: 0,
});
const rows = Array.from({ length: 16 }, (_, i) => rowOf(OWN + i, i));
const guild = {
  guildId: 77, masterId: OWN, level: 6, logo: 0, name: 'Bakers', power: [0xff, 0, 0, 0, 0], penya: [0, 0, 0, 0, 0],
  members: new Map(rows.map((row) => [row.playerId, { playerId: row.playerId, rank: row.rank }])), notice: 'Hi',
  contributionPxp: 0, gold: 0, win: 0, lose: 0, surrender: 0, enemyGuildId: 0,
} as unknown as Guild;
const view: GuildView = {
  guild, ownPlayerId: OWN, masterName: 'Webby', rows, draft: guild.power, powerChanged: false, enemyName: '', enemyLogo: 0,
  warLeft: '', tipOf: () => '',
};

const made: GuildWindow[] = [];
afterEach(() => {
  made.splice(0);
  document.body.replaceChildren();
});

function open(): GuildWindow {
  const window = new GuildWindow(art, (_id, english) => english, () => '');
  document.body.append(window.frame.element);
  window.frame.open('center');
  window.update(view);
  made.push(window);
  return window;
}

const rect = (element: HTMLElement): string[] => [element.style.left, element.style.top, element.style.width, element.style.height];

describe('the guild window in V15\'s look', () => {
  it('the tab control\'s edit tiles, 15 px short of its right, under the pages', () => {
    const tiles = open().frame.element.querySelector<HTMLElement>('.hud-guild-tab-tiles')!;
    expect(tiles).not.toBeNull();
    expect(rect(tiles)).toEqual(['18px', '6px', '400px', '324px']);
    const firstPage = tiles.parentElement!.querySelector('.hud-guild-page')!;
    expect(tiles.compareDocumentPosition(firstPage) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  // custom (owner 2026-12-15, guild-buffs): the tier's name after the level
  it('the Information tab reads the level with its tier, in a place wide enough', () => {
    const window = open();
    const level = window.frame.element.querySelector<HTMLElement>('[data-control="WIDC_GUILDLEVEL"]')!;
    expect(level.textContent).toBe('6');
    window.update({ ...view, guild: { ...guild, level: 20 } });
    expect(level.textContent).toBe('20 Sapphire');
    expect(level.style.width).toBe('96px');
  });

  // custom (owner 2026-12-15, guild-buffs): the sixth tab, Buffs, so the strip is fitted: 401 px shared, no cut title
  it('the shared tab strip: 401 px at the control\'s bottom, six titles over all of it', () => {
    const window = open();
    const strip = window.frame.element.querySelector<HTMLElement>('.hud-guild-tabs.hud-tab-strip')!;
    expect(strip).not.toBeNull();
    expect([strip.style.left, strip.style.top, strip.style.width]).toEqual(['18px', '310px', '401px']);
    const titles = [...strip.querySelectorAll<HTMLElement>('.hud-tab-title.hud-guild-tab')];
    expect(titles.map((title) => [title.dataset.tab, title.style.left, title.style.width])).toEqual(
      [[0, 67], [67, 67], [134, 67], [201, 66], [267, 67], [334, 67]].map(([left, width], i) => [String(i), `${left}px`, `${width}px`]));
    expect(titles.map((title) => title.textContent)).toEqual(['Information', 'Member', 'Title', 'Guild Duel', 'Permissions', 'Buffs']);
    expect(strip.querySelector('canvas')!.dataset.tiles).toBe(fittedTabPieces(401, 6, 0).map(({ index }) => index).join(' '));
    titles[2]!.click();
    expect(window.currentTab).toBe(2);
    expect(window.frame.element.querySelector('.hud-guild-tab[data-tab="2"]')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('the pages at the tab control\'s client rect: 4 px in, 404 x 292', () => {
    const pages = [...open().frame.element.querySelectorAll<HTMLElement>('.hud-guild-page')];
    expect(pages).toHaveLength(6);
    expect(pages[5]!.dataset.page).toBe('buffs');
    for (const page of pages) expect(rect(page)).toEqual(['22px', '10px', '404px', '292px']);
  });

  it('the notice has its scroll bar', () => {
    const notice = open().frame.element.querySelector<HTMLElement>('.hud-guild-page[data-page="info"] [data-control="WIDC_TEXT1"]')!;
    expect(notice.querySelector('.hud-res-scroll')).not.toBeNull();
  });

  it('the member list: 14 rows of 18 px, its scroll bar beside them from y 36, the text 4 px down', () => {
    const page = open().frame.element.querySelector<HTMLElement>('.hud-guild-page[data-page="member"]')!;
    expect(page.querySelector<HTMLElement>('.hud-guild-members')!.style.height).toBe('252px');
    const bar = page.querySelector<HTMLElement>(':scope > .hud-res-scroll')!;
    expect([bar.style.left, bar.style.top, bar.style.height]).toEqual(['372px', '36px', '256px']);
    expect(page.querySelector<HTMLElement>('.hud-guild-member-text')!.style.top).toBe('4px');
  });

  it('the first row is chosen on open (m_nSelect 0)', () => {
    const window = open();
    expect(window.selected).toBe(OWN);
    const first = window.frame.element.querySelector<HTMLElement>('.hud-guild-member')!;
    expect(first.hasAttribute('data-selected')).toBe(true);
  });

  it('the Guild Duel buttons are not greyed', () => {
    const war = open().frame.element.querySelector<HTMLElement>('.hud-guild-page[data-page="war"]')!;
    for (const id of ['WIDC_BUTTON1', 'WIDC_BUTTON2', 'WIDC_BUTTON3']) {
      expect(war.querySelector<HTMLButtonElement>(`[data-control="${id}"]`)!.disabled).toBe(false);
    }
  });

  it('the Master\'s icon moves left with its class too', () => {
    expect(rankIcons(0, 0)).toEqual([{ frame: 44, left: 22 }]);
    expect(rankIcons(0, 2)).toEqual([{ frame: 44, left: 12 }]);
  });

  it('the Public guild check box sits between the buttons and the tabs', () => {
    const check = open().frame.element.querySelector<HTMLElement>('[data-check="public-guild"]')!;
    expect(rect(check)).toEqual(['12px', '283px', '130px', '16px']);
  });
});
