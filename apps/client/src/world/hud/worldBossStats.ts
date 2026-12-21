// custom (owner 2026-12-21): the World Boss. The World sends its damage stats as plain text lines to the players who hit the boss
// or stand within 100 m of it (WorldBossRules.h StatsLines, every 2 s). A text is at most 259 characters, so one update is a
// "!WBS|" line (the header and the first rows) and, when the rows did not fit, "!WBT|" lines with the rest:
//   !WBS|boss|hpNow|hpMax|secLeft|barsLeft|myRank|myDamage|myDps|n|name,damage,dps;name,damage,dps;...
//   !WBT|name,damage,dps;...
// The same way come the player's gifts and prizes ("!WBG|tier|item id|count|upgrade|reason") and, to everyone as a system
// notice, the Mythical and Legendary wins ("!WBD|tier|player|item id|count|upgrade"). None of them is a chat line: the window
// and the chat draw them in their own design.

import { themeUrl } from './art';
import type { UiArt } from './art';
import { WindowFrame } from './frame';
import { Gauge } from './gauge';
import { PHONE_QUERY } from './phoneWindows';
import { editTiles } from './tiles';

export const BOSS_STATS_PREFIX = '!WBS|';
export const BOSS_ROWS_PREFIX = '!WBT|';
export const BOSS_GIFT_PREFIX = '!WBG|';
export const BOSS_NOTICE_PREFIX = '!WBD|';
/** The boss has used a skill: `!WBK|<object id>` (the client glows and shakes it). */
export const BOSS_CUE_PREFIX = '!WBK|';

/** The object id a skill cue line names, or null. */
export function parseBossCue(text: string): number | null {
  if (!text.startsWith(BOSS_CUE_PREFIX)) return null;
  const id = text.slice(BOSS_CUE_PREFIX.length);
  return /^\d{1,10}$/.test(id) ? Number(id) : null;
}

export interface BossStatRow { name: string; damage: number; dps: number }

export interface BossStats {
  boss: string;
  hpNow: number;
  hpMax: number;
  secondsLeft: number;
  barsLeft: number;
  /** 0: the player has not hit the boss. */
  myRank: number;
  myDamage: number;
  myDps: number;
  rows: BossStatRow[];
}

/** The first line of an update: the header, the number of rows in all the lines, and the rows that came with it. */
export interface BossHead extends BossStats { count: number }

/** A line of the World Boss's data: never put in the chat. */
export function isBossDataLine(text: string): boolean {
  return text.startsWith(BOSS_STATS_PREFIX) || text.startsWith(BOSS_ROWS_PREFIX) || text.startsWith(BOSS_GIFT_PREFIX) || text.startsWith(BOSS_CUE_PREFIX);
}

function whole(text: string | undefined): number | null {
  if (text === undefined || !/^\d{1,15}$/.test(text)) return null;
  return Number(text);
}

/** "name,damage,dps;..." -> rows, or null for a bad one. */
function parseRows(text: string): BossStatRow[] | null {
  const rows: BossStatRow[] = [];
  for (const part of text.split(';')) {
    if (part === '') continue;
    const fields = part.split(',');
    if (fields.length !== 3 || fields[0] === '') return null;
    const damage = whole(fields[1]), dps = whole(fields[2]);
    if (damage === null || dps === null) return null;
    rows.push({ name: fields[0]!, damage, dps });
  }
  return rows;
}

/** The "!WBS|" line, or null for any other text or a bad line. */
export function parseBossHead(text: string): BossHead | null {
  if (!text.startsWith(BOSS_STATS_PREFIX)) return null;
  const f = text.slice(BOSS_STATS_PREFIX.length).split('|');
  if (f.length !== 10 || f[0] === '') return null;
  const [hpNow, hpMax, secondsLeft, barsLeft, myRank, myDamage, myDps, count] =
    [whole(f[1]), whole(f[2]), whole(f[3]), whole(f[4]), whole(f[5]), whole(f[6]), whole(f[7]), whole(f[8])];
  if (hpNow === null || hpMax === null || secondsLeft === null || barsLeft === null || myRank === null || myDamage === null
    || myDps === null || count === null || count > 10 || hpMax === 0) return null;
  const rows = parseRows(f[9]!);
  if (rows === null || rows.length > count) return null;
  return { boss: f[0]!, hpNow, hpMax, secondsLeft, barsLeft, myRank, myDamage, myDps, rows, count };
}

/** The rows of a "!WBT|" line, or null for any other text or a bad line. */
export function parseBossRows(text: string): BossStatRow[] | null {
  return text.startsWith(BOSS_ROWS_PREFIX) ? parseRows(text.slice(BOSS_ROWS_PREFIX.length)) : null;
}

/** One whole update in one "!WBS|" line (null when rows are still to come in "!WBT|" lines, or for any other text). */
export function parseBossStats(text: string): BossStats | null {
  const head = parseBossHead(text);
  if (head === null || head.rows.length !== head.count) return null;
  const { count: _count, ...stats } = head;
  return stats;
}

/** Puts the lines of one update together: push each line as it comes; a whole update comes back when its last row is in. */
export class BossStatsFeed {
  private head: BossHead | null = null;

  push(text: string): BossStats | null {
    const head = parseBossHead(text);
    if (head !== null) {
      this.head = head;
    } else {
      const rows = parseBossRows(text);
      if (rows === null || this.head === null || this.head.rows.length + rows.length > this.head.count) return null;
      this.head.rows.push(...rows);
    }
    if (this.head === null || this.head.rows.length !== this.head.count) return null;
    const { count: _count, ...stats } = this.head;
    this.head = null;
    return stats;
  }
}

/** 999, 215.3k, 33.84M, 1.25B (the C++ FormatDamage: at most one decimal for k, two above; no trailing zeros). */
export function formatDamage(value: number): string {
  const n = Math.max(0, Math.floor(value));
  if (n < 1000) return String(n);
  const units: Array<[string, number]> = [['k', 1e3], ['M', 1e6], ['B', 1e9]];
  let u = n >= 1e9 ? 2 : n >= 1e6 ? 1 : 0;
  for (;;) {
    const text = (n / units[u]![1]).toFixed(u === 0 ? 1 : 2);
    if (Number(text) >= 1000 && u < 2) { u += 1; continue; }
    return (text.includes('.') ? text.replace(/0+$/, '').replace(/\.$/, '') : text) + units[u]![0];
  }
}

/** "8%" from 10% up, "0.4%" under (the C++ FormatPct). */
export function formatPercent(part: number, whole_: number): string {
  if (whole_ <= 0 || part <= 0) return '0%';
  const tenths = Math.floor((part * 1000) / whole_);
  return tenths < 100 ? `${Math.floor(tenths / 10)}.${tenths % 10}%` : `${Math.floor((tenths + 5) / 10)}%`;
}

/** "1:23:45" above an hour, else "23:45". */
export function timeLeftText(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const two = (n: number): string => String(n).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}

// ---- gifts and prizes of the player
export const BOSS_TIERS = ['common', 'uncommon', 'rare', 'mythical', 'legendary'] as const;
export type BossTier = (typeof BOSS_TIERS)[number];
export type BossGiftReason = 'gift' | 'lasthit' | 'top5' | 'top10' | 'everyone';
const REASONS: readonly string[] = ['gift', 'lasthit', 'top5', 'top10', 'everyone'];

export interface BossGift { tier: BossTier; itemId: number; count: number; upgrade: number; reason: BossGiftReason }

/** The "!WBG|" line, or null for any other text or a bad line. */
export function parseBossGift(text: string): BossGift | null {
  if (!text.startsWith(BOSS_GIFT_PREFIX)) return null;
  const f = text.slice(BOSS_GIFT_PREFIX.length).split('|');
  if (f.length !== 5) return null;
  const [tier, itemId, count, upgrade] = [whole(f[0]), whole(f[1]), whole(f[2]), whole(f[3])];
  if (tier === null || tier > 4 || itemId === null || count === null || count < 1 || upgrade === null || !REASONS.includes(f[4]!)) return null;
  return { tier: BOSS_TIERS[tier]!, itemId, count, upgrade, reason: f[4] as BossGiftReason };
}

/** The colour of a tier in the chat (0xAARRGGBB). */
export const BOSS_TIER_COLORS: Record<BossTier, number> = {
  common: 0xffffffff, uncommon: 0xff4cd964, rare: 0xff4aa8ff, mythical: 0xfff08cff, legendary: 0xffffc83d,
};

function itemWords(name: string, count: number, upgrade: number): string {
  return `${name}${upgrade > 0 ? ` +${upgrade}` : ''}${count > 1 ? ` x${count}` : ''}`;
}

const REASON_WORDS: Record<Exclude<BossGiftReason, 'gift'>, string> = {
  lasthit: 'Last Hit', top5: 'Top 5', top10: 'Top 10', everyone: 'Participation',
};

/** "You received Black Sword from World Boss!" or "World Boss reward (Last Hit): Black Sword - sent by mail" */
export function bossGiftText(gift: BossGift, itemName: string): string {
  const words = itemWords(itemName, gift.count, gift.upgrade);
  return gift.reason === 'gift' ? `You received ${words} from World Boss!` : `World Boss reward (${REASON_WORDS[gift.reason]}): ${words} - sent by mail`;
}

export interface BossNotice { tier: 'mythical' | 'legendary'; player: string; itemId: number; count: number; upgrade: number }

/** The "!WBD|" system notice (a Mythical or Legendary gift or prize), or null. */
export function parseBossNotice(text: string): BossNotice | null {
  if (!text.startsWith(BOSS_NOTICE_PREFIX)) return null;
  const f = text.slice(BOSS_NOTICE_PREFIX.length).split('|');
  if (f.length !== 5) return null;
  const [tier, itemId, count, upgrade] = [whole(f[0]), whole(f[2]), whole(f[3]), whole(f[4])];
  if ((tier !== 3 && tier !== 4) || f[1] === '' || itemId === null || count === null || upgrade === null) return null;
  return { tier: tier === 4 ? 'legendary' : 'mythical', player: f[1]!, itemId, count, upgrade };
}

/** "★ LEGENDARY ★ Ann received Black Sword from the World Boss!" (Mythical: ◆) */
export function bossNoticeText(notice: BossNotice, itemName: string): string {
  const mark = notice.tier === 'legendary' ? '\u2605' : '\u25C6';
  return `${mark} ${notice.tier.toUpperCase()} ${mark} ${notice.player} received ${itemWords(itemName, notice.count, notice.upgrade)} from the World Boss!`;
}

// ---- the window
/** How long the window stays after the last update (ms). */
export const BOSS_STATS_HIDE_MS = 10_000;

/**
 * V15's sizes: a tiled window in whole 16 px tiles, one tile taller with the own line under the list. The client area is
 * 12 px narrower than the window (4 left, 8 right).
 */
const WIDTH = 272;
const HEIGHT = 256;
const HEIGHT_MINE = 272;
/** Collapsed: the title bar, the boss's line and its HP gauge. */
const HEIGHT_COLLAPSED = 64;
const INNER = WIDTH - 12;
/** Where it opens: at the right edge, under the Navigator (a phone's, under the top buttons). */
const TOP = 150;
const PHONE_TOP = 70;
/** The HP gauge, as the status window and the target bar draw theirs: the white empty gauge and a red fill over it. */
const GAUGE_WIDTH = INNER - 8;
const HP_EMPTY = 0xffffffff;
const HP_FILL = 0x64ff0000;
/** The list's box: its edit tiles, in 8 px tiles. */
const LIST_TILES = { columns: (INNER - 8) / 8, rows: 20 };

/**
 * The Damage Stats window in Neuz's own frame (owner 2026-12-22: "follow the v15 flyff design guidelines"): the tiled
 * window with its title bar, the boss's name, bars left and time left, its HP gauge, and the top ten in a
 * list box (damage, damage a second, share of the boss's HP, a band behind each as long as its damage compared with the
 * leader's), with the player's own line under it when the player is not in the ten. It opens on the first update and closes
 * 10 s after the last. It has no close button (owner 2026-12-22: "Dont close it just make it collapseble when world boss is
 * active"): the title bar's V15 minimize button folds it to the boss's line and HP gauge. It can be dragged.
 */
export class WorldBossStatsWindow {
  readonly frame: WindowFrame;
  private readonly name: HTMLElement;
  private readonly time: HTMLElement;
  private readonly hpText: HTMLElement;
  private readonly hpFill: Gauge;
  private readonly rows: HTMLElement;
  private readonly mine: HTMLElement;
  private timer: number | undefined;
  private readonly fold: HTMLButtonElement;
  /** Folded by hand; kept for the next updates and fights. */
  private collapsed = false;
  private ownLine = false;

  constructor(art: UiArt, private readonly myName: () => string = () => '', private readonly doc: Document = document) {
    this.frame = new WindowFrame('Damage Stats', art, { width: WIDTH, height: HEIGHT, phone: 'hud', mobileScale: 0.65, closeButton: false }, doc);
    this.frame.element.classList.add('hud-wb-stats');
    this.frame.element.setAttribute('role', 'status');
    this.frame.escapeCloses = false;
    this.frame.rememberAs = 'BB_WORLD_BOSS_STATS';

    // where the close button of another window is (CWndTitleBar), its size and states
    const fold = doc.createElement('button');
    fold.type = 'button';
    fold.className = 'hud-window-close hud-wb-fold';
    Object.assign(fold.style, { left: `${WIDTH - 23}px`, top: '5px', width: '15px', height: '14px' });
    fold.addEventListener('pointerdown', (event) => event.stopPropagation());
    fold.addEventListener('click', () => { this.collapsed = !this.collapsed; this.drawFold(art); });
    this.fold = fold;

    const head = this.make('div', 'hud-wb-head');
    this.name = this.make('span', 'hud-wb-title');
    this.time = this.make('span', 'hud-wb-time');
    head.append(this.name, this.time);

    const gauge = this.make('div', 'hud-wb-gauge');
    const empty = new Gauge(art, 'GauEmptyNormal.bmp', HP_EMPTY, 'world-boss-empty', doc);
    empty.set(GAUGE_WIDTH);
    this.hpFill = new Gauge(art, 'GauEmptyNormal.bmp', HP_FILL, 'world-boss-hp', doc);
    this.hpText = this.make('span', 'hud-wb-gauge-text');
    gauge.append(empty.element, this.hpFill.element, this.hpText);

    const columns = this.make('div', 'hud-wb-cols');
    for (const [className, text] of [['hud-wb-rank', '#'], ['hud-wb-name', 'Name'], ['hud-wb-dmg', 'Damage'], ['hud-wb-dps', 'DPS'], ['hud-wb-pct', '%']]) {
      columns.append(this.make('span', className!, text));
    }

    const list = this.make('div', 'hud-wb-list');
    this.rows = this.make('div', 'hud-wb-rows');
    list.append(editTiles(doc, art, LIST_TILES.columns, LIST_TILES.rows), this.rows);

    this.mine = this.make('div', 'hud-wb-mine');
    this.mine.remove();
    this.frame.body.append(head, gauge, columns, list);
    this.frame.element.append(fold);
    this.drawFold(art);
  }

  /** The list shown or folded away, the button's picture and name, and the window's height for it. */
  private drawFold(art: UiArt): void {
    this.fold.style.backgroundImage = themeUrl(art, this.collapsed ? 'ButtWndMax.tga' : 'ButtWndMin.tga');
    this.fold.setAttribute('aria-label', this.collapsed ? 'Expand' : 'Collapse');
    this.fold.setAttribute('aria-expanded', String(!this.collapsed));
    this.frame.element.toggleAttribute('data-collapsed', this.collapsed);
    this.frame.setSize(WIDTH, this.collapsed ? HEIGHT_COLLAPSED : this.ownLine ? HEIGHT_MINE : HEIGHT);
  }

  get element(): HTMLElement {
    return this.frame.element;
  }

  get isShown(): boolean {
    return this.frame.isOpen;
  }

  private make(tag: string, className: string, text?: string): HTMLElement {
    const node = this.doc.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  update(stats: BossStats): void {
    this.name.textContent = `${stats.boss} \u00D7${stats.barsLeft}`;
    this.time.textContent = timeLeftText(stats.secondsLeft);
    const share = Math.min(1, Math.max(0, stats.hpNow / stats.hpMax));
    this.hpFill.set(Math.round(GAUGE_WIDTH * share));
    this.hpText.textContent = `${formatDamage(stats.hpNow)} / ${formatDamage(stats.hpMax)}`;
    const lead = stats.rows[0]?.damage ?? 0;
    const me = this.myName();
    this.rows.replaceChildren(...stats.rows.map((row, i) => {
      const line = this.make('div', 'hud-wb-row');
      if (row.name === me) line.classList.add('is-me');
      if (i < 3) line.dataset.top = String(i + 1);
      const bar = this.make('div', 'hud-wb-row-bar');
      bar.style.width = `${lead > 0 ? Math.max(2, (row.damage * 100) / lead).toFixed(1) : 0}%`;
      line.append(bar, this.make('span', 'hud-wb-rank', String(i + 1)), this.make('span', 'hud-wb-name', row.name),
        this.make('span', 'hud-wb-dmg', formatDamage(row.damage)), this.make('span', 'hud-wb-dps', formatDamage(row.dps)),
        this.make('span', 'hud-wb-pct', formatPercent(row.damage, stats.hpMax)));
      return line;
    }));
    const own = stats.myRank > stats.rows.length && stats.myDamage > 0;
    this.ownLine = own;
    if (own) {
      this.mine.textContent = `You: #${stats.myRank}  ${formatDamage(stats.myDamage)} (${formatPercent(stats.myDamage, stats.hpMax)})  ${formatDamage(stats.myDps)}/s`;
      this.frame.body.append(this.mine);
    } else this.mine.remove();
    this.frame.setSize(WIDTH, this.collapsed ? HEIGHT_COLLAPSED : own ? HEIGHT_MINE : HEIGHT);

    const win = this.doc.defaultView ?? window;
    if (!this.frame.isOpen) {
      // past the right edge: the frame keeps it on its layer, against that edge
      this.frame.open({ x: 100_000, y: win.matchMedia?.(PHONE_QUERY).matches === true ? PHONE_TOP : TOP });
    }
    if (this.timer !== undefined) win.clearTimeout(this.timer);
    this.timer = win.setTimeout(() => this.hide(), BOSS_STATS_HIDE_MS);
  }

  /** The fight's updates stopped (or the world goes): gone until the next one. */
  hide(): void {
    if (this.timer !== undefined) (this.doc.defaultView ?? window).clearTimeout(this.timer);
    this.timer = undefined;
    this.frame.close();
  }

  dispose(): void {
    this.hide();
    this.frame.element.remove();
  }
}
