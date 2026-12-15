// custom (owner 2026-11-30, "Make Guild Finder window for people to join"; docs/superpowers/specs/2026-11-30-guild-finder-
// design.md): the Guild Finder window, from Start → Community, made as the Party Finder (hud/party/partyFinderWindow.ts)
// from V15's controls. No window of Neuz's.
//
//   the list      the public guilds the World sends (GUILD_FINDER, at most 50, the highest level first) in a V15 list box
//                 under a group box's bar of column titles: the guild's name, its level, its members of its cap ("12/40")
//                 and its master
//   Refresh       V15's ButtGWRefresh.tga: the list again (also asked when the window opens)
//   Join          the Party Finder's picture button (FlyffWeb's own ButtJoin): the chosen guild (GUILD_FINDER_JOIN); a
//                 double click on a row joins it too. In a guild: "Leave your guild first." and nothing is sent. The World
//                 refuses with its line and a fresh list (which ends the pending join); the Core with V15's lines; a join
//                 that works closes the window (guildHud.ts, on the guild joined)
//
// The phone: the window fitted whole, its rows taller for a finger (style.css), as the Party Finder.

import type { GuildFinderEntry } from '@flyffweb/protocol';
import { guildTier } from '../../guild/guildTier';
import type { UiArt } from '../art';
import { ResWindow } from '../resWindow';
import type { ResLayout } from '../resWindow';

export const LEAVE_FIRST_LINE = 'Leave your guild first.';
export const EMPTY_LINE = 'No public guilds right now.';
/** FlyffWeb's own Join picture (ownIcons.ts), four states of 72 x 20 as V15's word buttons (the Party Finder's). */
const JOIN_PICTURE = 'ui/buttjoin.png';

/**
 * The columns: their key, their title, their left and width in the list (420 px across). The guild's name widest (about
 * 24 letters; up to 32 end in "...", the row's tooltip has it whole), a player's name in 120.
 */
const COLUMNS: ReadonlyArray<[string, string, number, number]> = [
  ['guild', 'Guild', 0, 190], ['level', 'Level', 190, 44], ['members', 'Members', 234, 66], ['master', 'Master', 300, 120],
];

function layout(mobile: boolean): ResLayout {
  return {
    title: 'Guild Finder',
    width: 448,
    height: 336,
    controls: [
      { kind: 'static', id: 'WIDC_STATIC1', rect: [8, 8, 428, 26], group: 'WndEditTile200.tga' },
      { kind: 'list', id: 'WIDC_LISTBOX1', rect: [8, 30, 428, 238], tile: 'WndEditTile00.tga' },
      { kind: 'static', id: 'WIDC_STATIC2', rect: [8, 244, 428, 262] },
      { kind: 'button', id: 'WIDC_REFRESH', rect: [92, 270, 164, 290], picture: 'ButtGWRefresh.tga', label: 'Refresh', quarter: 72 },
      { kind: 'button', id: 'WIDC_JOIN', rect: [272, 270, 344, 290], picture: JOIN_PICTURE, label: 'Join', quarter: 72 },
    ],
    frame: mobile ? { mobileScale: 1, fitWhole: true } : undefined,
  };
}

/** What the window asks of the guild's HUD. */
export interface GuildFinderHost {
  /** GUILD_FINDER: the list again. */
  ask(): void;
  /** GUILD_FINDER_JOIN. */
  join(guildId: number): void;
  /** The own player is in a guild. */
  inGuild(): boolean;
  /** A line of the window's own in the chat. */
  say(text: string): void;
}

export class GuildFinderWindow {
  readonly window: ResWindow;
  private guilds: GuildFinderEntry[] = [];
  private chosen: number | null = null;
  private pending = false;
  /** A press went down on the window since it opened: on a phone the opening tap would otherwise choose a row. */
  private pressed = false;

  constructor(art: UiArt, private readonly host: GuildFinderHost, private readonly doc: Document = document) {
    const mobile = doc.defaultView?.matchMedia?.('(max-width: 1600px) and (pointer: coarse)').matches === true;
    const window = new ResWindow(layout(mobile), art, doc);
    window.frame.element.classList.add('hud-guild-finder');
    window.frame.element.toggleAttribute('data-phone', mobile);
    window.frame.overBag = true;
    window.frame.rememberAs = 'APP_GUILD_FINDER';
    window.frame.element.addEventListener('pointerdown', () => { this.pressed = true; }, true);
    const header = doc.createElement('span');
    header.className = 'hud-guild-finder-head';
    for (const [key, title, left, width] of COLUMNS) header.append(this.cell(key, title, left, width));
    window.setContent('WIDC_STATIC1', header);
    window.button('WIDC_REFRESH').addEventListener('click', () => this.host.ask());
    const join = window.button('WIDC_JOIN');
    join.title = 'Join the chosen guild.';
    join.addEventListener('click', () => this.join());
    this.window = window;
    this.setList([]);
  }

  get isOpen(): boolean {
    return this.window.isOpen;
  }

  /** A Guild Finder join is on its way (the window closes when the own guild is joined). */
  get joinPending(): boolean {
    return this.pending;
  }

  toggle(): void {
    if (this.window.isOpen) this.close();
    else this.open();
  }

  open(): void {
    this.pressed = false;
    this.pending = false;
    this.window.open();
    this.host.ask();
  }

  close(): void {
    this.pending = false;
    this.window.close();
  }

  /**
   * The World's list. It also answers a join the World refused, so a pending join ends here. The chosen guild stays
   * chosen while it is in the list.
   */
  setList(guilds: readonly GuildFinderEntry[]): void {
    this.pending = false;
    const chosenId = this.chosen === null ? null : this.guilds[this.chosen]?.guildId ?? null;
    this.guilds = [...guilds];
    const found = chosenId === null ? -1 : this.guilds.findIndex((g) => g.guildId === chosenId);
    this.chosen = found >= 0 ? found : null;
    this.window.setContent('WIDC_LISTBOX1', ...this.guilds.map((guild, index) => this.row(guild, index)));
    const count = this.guilds.length;
    this.window.setText('WIDC_STATIC2', count === 0 ? EMPTY_LINE : `${count} public ${count === 1 ? 'guild' : 'guilds'}`);
  }

  private row(guild: GuildFinderEntry, index: number): HTMLElement {
    const row = this.doc.createElement('div');
    row.setAttribute('role', 'option');
    row.dataset.guild = String(guild.guildId);
    row.setAttribute('aria-selected', String(index === this.chosen));
    const values: Readonly<Record<string, string>> = {
      guild: guild.name, level: String(guild.level), members: `${guild.members}/${guild.cap}`, master: guild.masterName,
    };
    for (const [key, , left, width] of COLUMNS) row.append(this.cell(key, values[key] ?? '', left, width));
    // custom (owner 2026-12-15, guild-buffs): the tier's colour before the level
    const tier = guildTier(guild.level);
    if (tier !== null) {
      const square = this.doc.createElement('i');
      square.className = 'hud-guild-tier';
      square.title = tier.name;
      square.style.backgroundColor = `#${(tier.color & 0xffffff).toString(16).padStart(6, '0')}`;
      row.querySelector('[data-cell="level"]')!.prepend(square);
    }
    row.title = `${guild.name}: ${guild.masterName}`;
    row.addEventListener('click', () => {
      if (!this.pressed) return;
      this.choose(index);
    });
    row.addEventListener('dblclick', () => {
      this.choose(index);
      this.join();
    });
    return row;
  }

  private cell(key: string, text: string, left: number, width: number): HTMLElement {
    const cell = this.doc.createElement('span');
    cell.className = 'hud-guild-finder-cell';
    cell.dataset.cell = key;
    cell.textContent = text;
    cell.style.left = `${left}px`;
    cell.style.width = `${width}px`;
    return cell;
  }

  private choose(index: number): void {
    this.chosen = index;
    this.window.control('WIDC_LISTBOX1').querySelectorAll('[role="option"]').forEach((row, i) => {
      row.setAttribute('aria-selected', String(i === index));
    });
  }

  private join(): void {
    const guild = this.chosen === null ? undefined : this.guilds[this.chosen];
    if (guild === undefined) return;
    if (this.host.inGuild()) {
      this.host.say(LEAVE_FIRST_LINE);
      return;
    }
    this.pending = true;
    this.host.join(guild.guildId);
  }
}
