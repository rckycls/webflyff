// custom (owner 2026-12-21): the World Boss. The World sends its damage stats as plain text lines to the players who hit the boss
// or stand within 100 m of it (WorldBossRules.h StatsLines, every 2 s). A text is at most 259 characters, so one update is a
// "!WBS|" line (the header and the first rows) and, when the rows did not fit, "!WBT|" lines with the rest:
//   !WBS|boss|hpNow|hpMax|secLeft|barsLeft|myRank|myDamage|myDps|n|name,damage,dps;name,damage,dps;...
//   !WBT|name,damage,dps;...
// The same way come the player's gifts and prizes ("!WBG|tier|item id|count|upgrade|reason") and, to everyone as a system
// notice, the Mythical and Legendary wins ("!WBD|tier|player|item id|count|upgrade"). None of them is a chat line: the window
// and the chat draw them in their own design.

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
 * The Damage Stats window, top right: the boss's name and bars left, its HP gauge and the time left, the top ten (damage, damage a
 * second, share of the boss's HP) with a bar behind each as long as its damage compared with the leader's, and the player's own
 * line under them when the player is not in the ten. It opens on the first update and closes 10 s after the last.
 */
export class WorldBossStatsWindow {
  readonly element: HTMLElement;
  private timer: number | undefined;

  constructor(private readonly doc: Document = document, private readonly myName: () => string = () => '') {
    const element = doc.createElement('div');
    element.className = 'hud-wb-stats';
    element.setAttribute('role', 'status');
    element.hidden = true;
    this.element = element;
  }

  get isShown(): boolean {
    return !this.element.hidden;
  }

  update(stats: BossStats): void {
    const doc = this.doc;
    const make = (tag: string, className: string, text?: string): HTMLElement => {
      const node = doc.createElement(tag);
      node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };
    const head = make('div', 'hud-wb-head');
    head.append(make('span', 'hud-wb-title', `${stats.boss} \u00D7${stats.barsLeft}`), make('span', 'hud-wb-time', timeLeftText(stats.secondsLeft)));
    const gauge = make('div', 'hud-wb-gauge');
    const fill = make('div', 'hud-wb-gauge-fill');
    fill.style.width = `${Math.min(100, Math.max(0, (stats.hpNow * 100) / stats.hpMax)).toFixed(2)}%`;
    gauge.append(fill, make('span', 'hud-wb-gauge-text', `${formatDamage(stats.hpNow)} / ${formatDamage(stats.hpMax)}`));
    const rows = make('div', 'hud-wb-rows');
    const lead = stats.rows[0]?.damage ?? 0;
    const me = this.myName();
    stats.rows.forEach((row, i) => {
      const line = make('div', 'hud-wb-row');
      if (row.name === me) line.classList.add('is-me');
      if (i < 3) line.dataset.top = String(i + 1);
      const bar = make('div', 'hud-wb-row-bar');
      bar.style.width = `${lead > 0 ? Math.max(2, (row.damage * 100) / lead).toFixed(1) : 0}%`;
      line.append(bar, make('span', 'hud-wb-rank', String(i + 1)), make('span', 'hud-wb-name', row.name),
        make('span', 'hud-wb-dmg', formatDamage(row.damage)), make('span', 'hud-wb-dps', `${formatDamage(row.dps)}/s`),
        make('span', 'hud-wb-pct', formatPercent(row.damage, stats.hpMax)));
      rows.append(line);
    });
    const children: HTMLElement[] = [head, gauge, rows];
    if (stats.myRank > stats.rows.length && stats.myDamage > 0) {
      children.push(make('div', 'hud-wb-mine', `You: #${stats.myRank}  ${formatDamage(stats.myDamage)} (${formatPercent(stats.myDamage, stats.hpMax)})  ${formatDamage(stats.myDps)}/s`));
    }
    this.element.replaceChildren(...children);
    this.element.hidden = false;
    const win = this.doc.defaultView ?? window;
    if (this.timer !== undefined) win.clearTimeout(this.timer);
    this.timer = win.setTimeout(() => this.hide(), BOSS_STATS_HIDE_MS);
  }

  hide(): void {
    if (this.timer !== undefined) (this.doc.defaultView ?? window).clearTimeout(this.timer);
    this.timer = undefined;
    this.element.hidden = true;
  }

  dispose(): void {
    this.hide();
    this.element.remove();
  }
}
