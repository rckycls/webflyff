// @vitest-environment jsdom
// custom (owner 2026-11-30): the Guild Finder window (docs/superpowers/specs/2026-11-30-guild-finder-design.md): the public
// guilds in a V15 list, Refresh and Join.

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GuildFinderEntry } from '@flyffweb/protocol';
import type { UiArt } from '../src/world/hud/art';
import { GuildFinderWindow } from '../src/world/hud/guild/guildFinderWindow';
import type { GuildFinderHost } from '../src/world/hud/guild/guildFinderWindow';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };

const HUNTERS: GuildFinderEntry = { guildId: 12, name: 'Hunters', level: 5, members: 12, cap: 40, masterName: 'Kingpin' };
const BAKERS: GuildFinderEntry = { guildId: 77, name: 'Bakers', level: 1, members: 3, cap: 30, masterName: 'Webby' };

function host(inGuild = false): GuildFinderHost & { calls: unknown[] } {
  const calls: unknown[] = [];
  return {
    calls,
    ask: vi.fn(() => { calls.push(['ask']); }),
    join: vi.fn((guildId: number) => { calls.push(['join', guildId]); }),
    inGuild: () => inGuild,
    say: vi.fn((text: string) => { calls.push(['say', text]); }),
  };
}

function open(h: GuildFinderHost): GuildFinderWindow {
  const finder = new GuildFinderWindow(art, h);
  document.body.append(finder.window.element);
  finder.toggle();
  return finder;
}

const rows = (finder: GuildFinderWindow) => [...finder.window.element.querySelectorAll<HTMLElement>('[data-guild]')];
const cells = (row: HTMLElement) => [...row.querySelectorAll<HTMLElement>('[data-cell]')].map((cell) => cell.textContent);
const button = (finder: GuildFinderWindow, id: string) => finder.window.element.querySelector<HTMLButtonElement>(`[data-control="${id}"]`)!;
const press = (finder: GuildFinderWindow) => finder.window.frame.element.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));

afterEach(() => {
  document.body.replaceChildren();
});

describe('GuildFinderWindow (custom, owner 2026-11-30)', () => {
  it('opening asks for the list once; the title is "Guild Finder"', () => {
    const h = host();
    const finder = open(h);
    expect(finder.window.isOpen).toBe(true);
    expect(h.calls).toEqual([['ask']]);
    expect(finder.window.element.querySelector('.hud-window-title')?.textContent).toBe('Guild Finder');
  });

  it('the rows: name, level, members of the cap, master; the column titles above', () => {
    const finder = open(host());
    finder.setList([HUNTERS, BAKERS]);
    expect(rows(finder).map(cells)).toEqual([['Hunters', '5', '12/40', 'Kingpin'], ['Bakers', '1', '3/30', 'Webby']]);
    const head = [...finder.window.element.querySelectorAll<HTMLElement>('.hud-guild-finder-head [data-cell]')].map((cell) => cell.textContent);
    expect(head).toEqual(['Guild', 'Level', 'Members', 'Master']);
    expect(finder.window.element.querySelector('[data-control="WIDC_STATIC2"]')?.textContent).toBe('2 public guilds');
  });

  it('custom (owner 2026-12-15, guild-buffs): a small square of the tier\'s colour before the level, none below level 10', () => {
    const finder = open(host());
    finder.setList([{ ...HUNTERS, level: 40 }, BAKERS]);
    const [ruby, none] = rows(finder).map((row) => row.querySelector<HTMLElement>('[data-cell="level"]')!);
    expect(ruby!.textContent).toBe('40');
    const square = ruby!.querySelector<HTMLElement>('.hud-guild-tier')!;
    expect(ruby!.firstChild).toBe(square);
    expect(square.title).toBe('Ruby');
    expect(square.style.backgroundColor).toBe('rgb(200, 29, 43)');
    expect(none!.querySelector('.hud-guild-tier')).toBeNull();
  });

  it('an empty list says so', () => {
    const finder = open(host());
    finder.setList([]);
    expect(rows(finder)).toHaveLength(0);
    expect(finder.window.element.querySelector('[data-control="WIDC_STATIC2"]')?.textContent).toBe('No public guilds right now.');
  });

  it('a click chooses, Join joins; a double click joins', () => {
    const h = host();
    const finder = open(h);
    finder.setList([HUNTERS, BAKERS]);
    press(finder);
    rows(finder)[1]!.click();
    expect(rows(finder)[1]!.getAttribute('aria-selected')).toBe('true');
    button(finder, 'WIDC_JOIN').click();
    expect(h.calls).toEqual([['ask'], ['join', 77]]);
    expect(finder.joinPending).toBe(true);
    rows(finder)[0]!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(h.calls.at(-1)).toEqual(['join', 12]);
  });

  it('in a guild: "Leave your guild first." and no join', () => {
    const h = host(true);
    const finder = open(h);
    finder.setList([HUNTERS]);
    press(finder);
    rows(finder)[0]!.click();
    button(finder, 'WIDC_JOIN').click();
    expect(h.calls).toEqual([['ask'], ['say', 'Leave your guild first.']]);
    expect(finder.joinPending).toBe(false);
  });

  it('a new list ends a pending join (the World refused it) and keeps the chosen guild chosen', () => {
    const finder = open(host());
    finder.setList([HUNTERS, BAKERS]);
    press(finder);
    rows(finder)[1]!.click();
    button(finder, 'WIDC_JOIN').click();
    finder.setList([BAKERS]);
    expect(finder.joinPending).toBe(false);
    expect(rows(finder)[0]!.getAttribute('aria-selected')).toBe('true');
  });

  it('Refresh asks again; Join and Refresh are V15 picture buttons of 72 x 20, Join the Party Finder\'s picture', () => {
    const h = host();
    const finder = open(h);
    button(finder, 'WIDC_REFRESH').click();
    expect(h.calls).toEqual([['ask'], ['ask']]);
    const [refresh, join] = [button(finder, 'WIDC_REFRESH'), button(finder, 'WIDC_JOIN')];
    expect([refresh.className, join.className]).toEqual(['hud-picture-button', 'hud-picture-button']);
    expect([join.style.width, join.style.height]).toEqual(['72px', '20px']);
    expect([refresh.style.width, refresh.style.height]).toEqual(['72px', '20px']);
    expect(join.style.backgroundImage).toContain('ui/buttjoin.png');
    expect(join.getAttribute('aria-label')).toBe('Join');
  });
});
