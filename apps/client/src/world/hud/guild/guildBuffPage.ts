// custom (owner 2026-12-15, guild-buffs): the guild window's Buffs tab, a feature of this server with no Neuz window
// (docs/superpowers/specs/2026-12-15-guild-buffs-design.md and docs/guild-buffs/guild-buffs-tab.png, outer repo). Any
// member buys one of three buffs for the whole guild with their own penya, an hour each; the list says who bought what.
// The World decides every purchase (world/guildBuff.ts in @flyffweb/protocol); its answer to a tab shown and to every
// purchase is the whole state, from which the page counts the time down itself.

import type { GuildBuffEntry, GuildBuffMessage } from '@flyffweb/protocol';
import { GUILD_BANNERS } from '../../items/guildBanners';
import type { UiArt } from '../art';
import { textScrollBar } from '../resWindow';
import type { TextScrollBar } from '../resWindow';

/** The list's room inside its border, and a row (guild-buffs-tab.png). */
const LIST = { width: 384, height: 132 };
const ROW = 21;

/** What the page needs of the guild's windows (guild/guildHud.ts). */
export interface GuildBuffHost {
  /** GUILD_BUFF_ASK. */
  ask(): void;
  /** GUILD_BUFF_BUY. */
  buy(buff: number): void;
  /** The message box with OK and Cancel. */
  confirm(text: string, yes: () => void): void;
  /** The own guild, its level and the own penya; null: not in a guild. */
  state(): { guildId: number; level: number; penya: number } | null;
}

interface Card {
  element: HTMLElement;
  status: HTMLElement;
  /** What the status shows now, so a frame writes only what changed. */
  shown: string;
}

const two = (n: number): string => String(n).padStart(2, '0');

/** `12/15 20:41`, by the player's own clock. */
function when(unixSeconds: number): string {
  const at = new Date(unixSeconds * 1000);
  return `${two(at.getMonth() + 1)}/${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}`;
}

export class GuildBuffPage {
  readonly element: HTMLElement;
  private readonly cards: Card[];
  private readonly rows: HTMLElement;
  private readonly scroll: TextScrollBar;
  /** The World's buffs with the moment each ends (ms, this machine's clock), or null before its answer. */
  private buffs: Array<GuildBuffEntry & { endsAt: number }> | null = null;
  /** A purchase on its way: nothing more is bought until the next state, which the World sends for a refusal too. */
  private pending = false;

  constructor(art: UiArt, private readonly host: GuildBuffHost, private readonly doc: Document = document) {
    this.element = doc.createElement('div');
    this.element.className = 'hud-guild-page hud-guild-buffs';
    this.element.dataset.page = 'buffs';
    this.cards = GUILD_BANNERS.map((banner) => {
      const element = this.make('div', 'hud-guild-buff');
      const icon = doc.createElement('img');
      icon.src = art.url(banner.icon);
      icon.alt = '';
      icon.draggable = false;
      const status = this.make('div', 'hud-guild-buff-status');
      element.append(icon, this.make('div', 'hud-guild-buff-name', banner.name),
        ...banner.effect.map((line) => this.make('div', 'hud-guild-buff-effect', line)), status);
      return { element, status, shown: '' };
    });
    const list = this.make('div', 'hud-guild-buff-list');
    this.rows = this.make('div', 'hud-guild-buff-rows');
    this.rows.setAttribute('role', 'list');
    this.scroll = textScrollBar(doc, art, this.rows, { left: 0, top: 0, ...LIST }, ROW);
    list.append(this.rows, this.scroll.element);
    this.element.append(...this.cards.map((card) => card.element), this.make('div', 'hud-guild-buff-heading', 'History'), list);
  }

  /** The tab chosen, or the window opened on it: the World is asked for the state. */
  shown(): void {
    this.pending = false;
    if (this.host.state() !== null) this.host.ask();
    this.update();
    this.scroll.draw();
  }

  /** The World's state; one that comes after the guild was left is of no use. */
  setState(state: GuildBuffMessage): void {
    if (this.host.state() === null) return;
    const now = Date.now();
    this.buffs = state.buffs.map((buff) => ({ ...buff, endsAt: now + buff.secondsLeft * 1000 }));
    this.pending = false;
    this.rows.replaceChildren(...state.history.map(({ name, buff, boughtAt }) => {
      const row = this.make('div', 'hud-guild-buff-row');
      row.setAttribute('role', 'listitem');
      row.append(this.make('span', '', when(boughtAt)), this.make('span', '', name === '' ? '(deleted)' : name),
        this.make('span', '', GUILD_BANNERS[buff]?.name ?? ''));
      return row;
    }));
    if (state.history.length === 0) this.rows.append(this.make('div', 'hud-guild-buff-none', 'Nobody has bought a buff yet.'));
    this.update();
    this.scroll.draw();
  }

  /** The player joined, left or changed the guild: the old one's buffs and history go. */
  guildChanged(): void {
    this.buffs = null;
    this.rows.replaceChildren();
    if (this.element.hidden) this.update();
    else this.shown();
  }

  /** Every frame the tab is open: the times, and the buttons as the level and the penya change. */
  update(): void {
    const own = this.host.state();
    this.cards.forEach((card, i) => {
      const buff = own === null ? undefined : this.buffs?.[i];
      const locked = own !== null && buff !== undefined && own.level < buff.guildLevel;
      const left = buff === undefined ? 0 : Math.ceil((buff.endsAt - Date.now()) / 1000);
      const kind = buff === undefined ? 'none' : left > 0 ? 'time' : locked ? 'locked' : 'buy';
      const text = kind === 'time' ? `${Math.trunc(left / 60)}:${two(left % 60)} left`
        : kind === 'locked' ? `Guild level ${buff!.guildLevel}`
          : kind === 'buy' ? `Buy ${buff!.price.toLocaleString('en-US')}` : '';
      const off = kind === 'buy' && (this.pending || own!.penya < buff!.price);
      const key = `${kind}|${text}|${off}`;
      if (key === card.shown) return;
      const before = card.shown.split('|')[0];
      card.shown = key;
      card.element.toggleAttribute('data-locked', kind === 'locked');
      card.status.dataset.kind = kind;
      if (kind !== 'buy') { card.status.textContent = text; return; }
      // the same button as long as it stays one, so a press under way is not lost
      let button = before === 'buy' ? card.status.querySelector('button') : null;
      if (button === null) {
        button = this.doc.createElement('button');
        button.type = 'button';
        button.addEventListener('click', () => this.press(i));
        card.status.replaceChildren(button);
      }
      button.textContent = text;
      button.disabled = off;
    });
  }

  /** Whether buff `i` can be bought now, for the guild `guildId`. */
  private canBuy(i: number, guildId: number): boolean {
    const own = this.host.state(), buff = this.buffs?.[i];
    return own !== null && buff !== undefined && own.guildId === guildId && !this.pending && buff.endsAt <= Date.now()
      && own.level >= buff.guildLevel && own.penya >= buff.price;
  }

  private press(i: number): void {
    const guildId = this.host.state()?.guildId ?? 0;
    if (!this.canBuy(i, guildId)) return;
    const price = this.buffs![i]!.price.toLocaleString('en-US');
    this.host.confirm(`Buy the ${GUILD_BANNERS[i]!.name} for your whole guild for ${price} penya?`, () => {
      // looked at again: another member may have bought it while the question was open
      if (!this.canBuy(i, guildId)) return;
      this.pending = true;
      this.host.buy(i);
      this.update();
    });
  }

  private make(tag: string, className: string, text = ''): HTMLElement {
    const element = this.doc.createElement(tag);
    if (className !== '') element.className = className;
    element.textContent = text;
    return element;
  }
}
