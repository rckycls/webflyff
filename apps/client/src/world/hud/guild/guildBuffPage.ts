// custom (owner 2026-12-15, guild-buffs): the guild window's Buffs tab, a feature of this server with no Neuz window
// (docs/superpowers/specs/2026-12-15-guild-buffs-design.md and docs/guild-buffs/guild-buffs-tab.png, outer repo). Any
// member buys one of three buffs for the whole guild with their own penya, an hour each; the list says who bought what.
// 2026-12-16: a buff that is up can be bought again, each purchase adding an hour to its end, up to 30 days in all.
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

/** The longest a buff may run (720 hours) and an hour, in seconds: the World refuses a purchase that would pass the first. */
export const MAX_BUFF_SECONDS = 720 * 3600;
const HOUR = 3600;

/**
 * What a buff that is up shows: m:ss for the last hour (the way the tab always counted), days, hours and minutes after it
 * ("2 d 5 h 10 m left", a leading zero part left out).
 */
export function timeLeftText(seconds: number): string {
  if (seconds <= HOUR) return `${Math.trunc(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} left`;
  const days = Math.trunc(seconds / 86_400), hours = Math.trunc((seconds % 86_400) / HOUR), minutes = Math.trunc((seconds % HOUR) / 60);
  return `${days > 0 ? `${days} d ` : ''}${hours} h ${minutes} m left`;
}

/** Whether the time left is at or over 30 days minus an hour: the World refuses a purchase that would pass 30 days, and the button goes grey there. */
export const atMaximum = (secondsLeft: number): boolean => secondsLeft >= MAX_BUFF_SECONDS - HOUR;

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
  /** The time left of a buff that is up, above its button. */
  time: HTMLElement;
  /** The one Buy button, kept so that a press under way is not lost when its label changes. */
  button: HTMLButtonElement | null;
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
      return { element, status, time: this.make('div', 'hud-guild-buff-left'), button: null, shown: '' };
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

  /**
   * Every frame the tab is open: the times, and the buttons as the level and the penya change. A buff that is up shows its
   * time and a button that adds an hour ("Buy +1 hour"); at 30 days less an hour the button says "Max 30 days" and is grey.
   */
  update(): void {
    const own = this.host.state();
    this.cards.forEach((card, i) => {
      const buff = own === null ? undefined : this.buffs?.[i];
      const locked = own !== null && buff !== undefined && own.level < buff.guildLevel;
      const left = buff === undefined ? 0 : Math.ceil((buff.endsAt - Date.now()) / 1000);
      const up = buff !== undefined && left > 0;
      const kind = buff === undefined ? 'none' : up ? 'time' : locked ? 'locked' : 'buy';
      const hasButton = kind === 'time' || kind === 'buy';
      const maxed = up && atMaximum(left);
      const label = !hasButton ? '' : maxed ? 'Max 30 days' : up ? 'Buy +1 hour' : `Buy ${buff!.price.toLocaleString('en-US')}`;
      const timeText = up ? timeLeftText(left) : '';
      const lone = kind === 'locked' ? `Guild level ${buff!.guildLevel}` : '';
      const off = hasButton && (this.pending || maxed || locked || own!.penya < buff!.price);
      const key = `${kind}|${timeText}|${label}|${lone}|${off}`;
      if (key === card.shown) return;
      const before = card.shown.split('|')[0];
      card.shown = key;
      card.element.toggleAttribute('data-locked', kind === 'locked');
      card.status.dataset.kind = kind;
      if (!hasButton) { card.status.textContent = lone; return; }
      // the same button as long as it stays one, so a press under way is not lost
      if (card.button === null) {
        const button = this.doc.createElement('button');
        button.type = 'button';
        button.addEventListener('click', () => this.press(i));
        card.button = button;
      }
      card.time.textContent = timeText;
      if (before !== kind) card.status.replaceChildren(...(kind === 'time' ? [card.time, card.button] : [card.button]));
      card.button.textContent = label;
      card.button.disabled = off;
    });
  }

  /** Whether buff `i` can be bought now, for the guild `guildId`: not at 30 days less an hour, nor too low a guild, nor too little penya. */
  private canBuy(i: number, guildId: number): boolean {
    const own = this.host.state(), buff = this.buffs?.[i];
    if (own === null || buff === undefined || own.guildId !== guildId || this.pending) return false;
    const left = Math.ceil((buff.endsAt - Date.now()) / 1000);
    return own.level >= buff.guildLevel && own.penya >= buff.price && !(left > 0 && atMaximum(left));
  }

  private press(i: number): void {
    const guildId = this.host.state()?.guildId ?? 0;
    if (!this.canBuy(i, guildId)) return;
    const buff = this.buffs![i]!, price = buff.price.toLocaleString('en-US'), up = buff.endsAt > Date.now();
    const text = up ? `Add an hour to the ${GUILD_BANNERS[i]!.name} of your whole guild for ${price} penya?`
      : `Buy the ${GUILD_BANNERS[i]!.name} for your whole guild for ${price} penya?`;
    this.host.confirm(text, () => {
      // looked at again: the buff may have reached its 30 days, or the penya gone, while the question was open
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
