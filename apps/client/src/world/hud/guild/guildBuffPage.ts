// custom (owner 2026-12-15, guild-buffs): the guild window's Buffs tab, a feature of this server with no Neuz window
// (docs/superpowers/specs/2026-12-15-guild-buffs-design.md and docs/guild-buffs/guild-buffs-tab.png, outer repo). Any
// member buys one of three buffs for the whole guild with their own penya; the list says who bought what.
// 2026-12-16: a buff that is up can be bought again, each purchase adding to its end, up to 30 days in all.
// 2026-12-20: beside Buy, a dropdown for how long: 1hr, 1d, 1w, 2w or Max (all that still fits), priced by the hour. Above
// the two the price of what is chosen, under them the time left.
// The World decides every purchase (world/guildBuff.ts in @flyffweb/protocol); its answer to a tab shown and to every
// purchase is the whole state, from which the page counts the time down itself.

import type { GuildBuffEntry, GuildBuffMessage } from '@flyffweb/protocol';
import { GUILD_BANNERS } from '../../items/guildBanners';
import type { UiArt } from '../art';
import { textScrollBar } from '../resWindow';
import type { TextScrollBar } from '../resWindow';

/** The list's room inside its border, and a row (guild-buffs-tab.png). */
const LIST = { width: 384, height: 84 }; // four rows (owner 2026-12-20: shorter)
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

/** What a History row says after the banner when more than 1hr was bought: " +1d", " +2w", " +29d 18h". */
function boughtText(hours: number): string {
  if (hours <= 1) return '';
  if (hours === 168 || hours === 336) return ` +${hours / 168}w`;
  const days = Math.trunc(hours / 24), rest = hours % 24;
  return ` +${[days > 0 ? `${days}d` : '', rest > 0 ? `${rest}h` : ''].filter(Boolean).join(' ')}`;
}

/** The price line: "1M penya", "384M penya". */
const shortPenya = (penya: number): string => `${penya % 1_000_000 === 0 ? `${penya / 1_000_000}M` : penya.toLocaleString('en-US')} penya`;

/** The dropdown beside Buy: each choice's hours, 0 for Max. */
const CHOICES: ReadonlyArray<[label: string, hours: number]> = [['1hr', 1], ['1d', 24], ['1w', 168], ['2w', 336], ['Max', 0]];

/** The whole hours that still fit on a buff with this much left. */
const roomHours = (secondsLeft: number): number => Math.floor((MAX_BUFF_SECONDS - Math.max(0, secondsLeft)) / HOUR);

/** "1 hour", "7 days", "29 days 18 hours". */
function hoursText(hours: number): string {
  const days = Math.trunc(hours / 24), rest = hours % 24;
  const part = (n: number, word: string): string => (n === 0 ? '' : `${n} ${word}${n === 1 ? '' : 's'}`);
  return [part(days, 'day'), part(rest, 'hour')].filter(Boolean).join(' ');
}

/** What the page needs of the guild's windows (guild/guildHud.ts). */
export interface GuildBuffHost {
  /** GUILD_BUFF_ASK. */
  ask(): void;
  /** GUILD_BUFF_BUY. */
  buy(buff: number, hours: number): void;
  /** The message box with OK alone. */
  error(text: string): void;
  /** The message box with OK and Cancel. */
  confirm(text: string, yes: () => void): void;
  /** The own guild, its level and the own penya; null: not in a guild. */
  state(): { guildId: number; level: number; penya: number } | null;
}

interface Card {
  element: HTMLElement;
  status: HTMLElement;
  /** What the chosen time costs, above the button. */
  cost: HTMLElement;
  /** The time left of a buff that is up, under the button. */
  time: HTMLElement;
  /** The one Buy button, kept so that a press under way is not lost when its label changes. */
  button: HTMLButtonElement | null;
  /** How long to buy, beside the button; made with it. */
  choice: HTMLSelectElement | null;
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
      return { element, status, cost: this.make('div', 'hud-guild-buff-cost'), time: this.make('div', 'hud-guild-buff-left'), button: null, choice: null, shown: '' };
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
    for (const card of this.cards) if (card.choice !== null) card.choice.value = '1';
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
    this.rows.replaceChildren(...state.history.map(({ name, buff, boughtAt, hours }) => {
      const row = this.make('div', 'hud-guild-buff-row');
      row.setAttribute('role', 'listitem');
      row.append(this.make('span', '', when(boughtAt)), this.make('span', '', name === '' ? '(deleted)' : name),
        this.make('span', '', (GUILD_BANNERS[buff]?.name ?? '') + boughtText(hours)));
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
   * Every frame the tab is open: the prices, the buttons and the times. A buff that is up shows its time under Buy and the
   * dropdown; at 30 days less an hour the button says "Max 30 days", is grey and has no dropdown and no price.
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
      const label = !hasButton ? '' : maxed ? 'Max 30 days' : 'Buy';
      const timeText = up ? timeLeftText(left) : '';
      const lone = kind === 'locked' ? `Guild level ${buff!.guildLevel}` : '';
      const off = hasButton && (this.pending || maxed || locked);
      // Max grows by an hour as the time runs, so the price is looked at every frame
      const chosen = Number(card.choice?.value ?? '1') || roomHours(left);
      const costText = hasButton && !maxed ? shortPenya(chosen * buff!.price) : '';
      const key = `${kind}|${timeText}|${label}|${lone}|${off}|${costText}`;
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
        card.choice = this.dropdown();
      }
      card.cost.textContent = costText;
      card.time.textContent = timeText;
      if (before !== kind) {
        const row = this.make('div', 'hud-guild-buff-buy');
        row.append(card.button, card.choice!);
        card.status.replaceChildren(...(kind === 'time' ? [card.cost, row, card.time] : [card.cost, row]));
      }
      card.choice!.hidden = maxed;
      card.choice!.disabled = off;
      card.button.textContent = label;
      card.button.disabled = off;
    });
  }

  private dropdown(): HTMLSelectElement {
    const select = this.doc.createElement('select');
    select.setAttribute('aria-label', 'How long');
    for (const [label, hours] of CHOICES) {
      const option = this.doc.createElement('option');
      option.value = String(hours);
      option.textContent = label;
      select.append(option);
    }
    // the keyboard goes back to the game: a focused dropdown would change with the number keys
    select.addEventListener('change', () => { select.blur(); this.update(); });
    return select;
  }

  private secondsLeft(i: number): number {
    return Math.ceil((this.buffs![i]!.endsAt - Date.now()) / 1000);
  }

  /** Whether buff `i` can be bought at all now, for the guild `guildId`: not at 30 days less an hour, nor too low a guild. */
  private canBuy(i: number, guildId: number): boolean {
    const own = this.host.state(), buff = this.buffs?.[i];
    if (own === null || buff === undefined || own.guildId !== guildId || this.pending) return false;
    const left = this.secondsLeft(i);
    return own.level >= buff.guildLevel && !(left > 0 && atMaximum(left));
  }

  /** Why `hours` of buff `i` cannot be bought (nothing is then), or null. */
  private refusal(i: number, hours: number): string | null {
    const name = GUILD_BANNERS[i]!.name, room = roomHours(this.secondsLeft(i)), cost = hours * this.buffs![i]!.price;
    if (hours > room) return `Only ${hoursText(room)} more fits on the ${name} (30 days at most). Nothing was bought.`;
    if (this.host.state()!.penya < cost) {
      return `You need ${cost.toLocaleString('en-US')} penya for ${hoursText(hours)} of the ${name}. Nothing was bought.`;
    }
    return null;
  }

  private press(i: number): void {
    const guildId = this.host.state()?.guildId ?? 0;
    if (!this.canBuy(i, guildId)) return;
    const buff = this.buffs![i]!, name = GUILD_BANNERS[i]!.name, up = buff.endsAt > Date.now();
    // Max is counted now: what the question says is what is bought
    const hours = Number(this.cards[i]!.choice!.value) || roomHours(this.secondsLeft(i));
    const refused = this.refusal(i, hours);
    if (refused !== null) { this.host.error(refused); return; }
    const price = (hours * buff.price).toLocaleString('en-US');
    const text = up ? `Add ${hoursText(hours)} to the ${name} of your whole guild for ${price} penya?`
      : `Buy ${hoursText(hours)} of the ${name} for your whole guild for ${price} penya?`;
    this.host.confirm(text, () => {
      // looked at again: the buff may have filled up, or the penya gone, while the question was open
      if (!this.canBuy(i, guildId)) return;
      const late = this.refusal(i, hours);
      if (late !== null) { this.host.error(late); return; }
      this.pending = true;
      this.host.buy(i, hours);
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
