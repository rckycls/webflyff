// 2026-12-25 (Watch tab): the panel looks for trouble by itself every 10 minutes and keeps what it found until the
// owner has looked: a character that gained a lot of penya since the day before, one address many accounts played
// from, a trade that moved a lot of penya, and a watched item whose count in the game jumped. A new finding also goes
// to the owner's Discord (adminAlerts.ts). The rules (a limit of 0 turns one off) and the findings live in one file
// next to the sign-up log; without a path (the tests, the demo) only in memory.

import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { Logger } from '../log';
import type { AdminAlerts } from './adminAlerts';
import type { AdminStore } from './adminStore';
import { holdersCutShort, itemHolders } from './insights';

export const WATCH_FILE = 'admin-watch.json';
export const WATCH_EVERY_MS = 10 * 60_000;
const ITEMS_EVERY_MS = 60 * 60_000;
const FINDINGS_KEPT = 200;
const MAX_ITEMS = 20;

export interface WatchRules {
  /** A character whose bag + bank grew by this much since the day before. */
  gainPenya: number;
  /** This many different accounts played from one address in a day. */
  accountsPerAddress: number;
  /** One player gave this much penya in one trade. */
  tradePenya: number;
  /** Items to count every hour; `jump`: how many more than the hour before raises a finding. */
  items: { id: number; jump: number }[];
}
export const DEFAULT_RULES: WatchRules = { gainPenya: 500_000_000, accountsPerAddress: 5, tradePenya: 1_000_000_000, items: [] };

export type FindingKind = 'gain' | 'address' | 'trade' | 'item';
export interface Finding {
  key: string; kind: FindingKind; at: string; text: string;
  /** What a click opens. */
  idPlayer?: string; account?: string; itemId?: number;
  seen: boolean;
}
interface Book { rules: WatchRules; findings: Finding[]; itemCounts: Record<string, number>; itemsAt: number }

const whole = (value: unknown, max: number): number | undefined =>
  (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max ? value : undefined);

/** Rules from untrusted input (the page, the file); `undefined` when a value is not a whole number in range. */
export function parseRules(value: unknown): WatchRules | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const v = value as Record<string, unknown>;
  const gainPenya = whole(v.gainPenya, 1e13), accountsPerAddress = whole(v.accountsPerAddress, 1000), tradePenya = whole(v.tradePenya, 1e13);
  if (gainPenya === undefined || accountsPerAddress === undefined || tradePenya === undefined || !Array.isArray(v.items) || v.items.length > MAX_ITEMS) return undefined;
  const items: WatchRules['items'] = [];
  for (const entry of v.items as unknown[]) {
    const e = (typeof entry === 'object' && entry !== null ? entry : {}) as Record<string, unknown>;
    const id = whole(e.id, 2_147_483_647), jump = whole(e.jump, 1e9);
    if (id === undefined || id === 0 || jump === undefined || jump === 0 || items.some((i) => i.id === id)) return undefined;
    items.push({ id, jump });
  }
  return { gainPenya, accountsPerAddress: accountsPerAddress === 1 ? 2 : accountsPerAddress, tradePenya, items };
}

const penya = (n: number) => n.toLocaleString('en-US');
const oneLine = (error: unknown) => String((error as Error)?.message ?? error).replace(/[\r\n]+/g, ' ');

export class Watcher {
  private book: Book = { rules: { ...DEFAULT_RULES, items: [] }, findings: [], itemCounts: {}, itemsAt: 0 };
  private running = false;

  constructor(
    private readonly path: string | undefined, private readonly store: () => AdminStore | undefined,
    private readonly itemName: (id: number) => string, private readonly log: Logger,
    private readonly alerts?: AdminAlerts, private readonly now: () => number = Date.now,
  ) {
    if (path === undefined) return;
    try {
      const read = JSON.parse(readFileSync(path, 'utf8')) as Partial<Book>;
      const rules = parseRules(read.rules);
      if (rules !== undefined) this.book.rules = rules;
      if (Array.isArray(read.findings)) {
        this.book.findings = read.findings.filter((f) => typeof f?.key === 'string' && typeof f?.text === 'string' && typeof f?.at === 'string').slice(0, FINDINGS_KEPT);
      }
      if (typeof read.itemCounts === 'object' && read.itemCounts !== null) this.book.itemCounts = read.itemCounts;
      if (typeof read.itemsAt === 'number') this.book.itemsAt = read.itemsAt;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') log.warn(`watch: ${path} not read, starting empty: ${oneLine(error)}`);
    }
  }

  rules(): WatchRules { return { ...this.book.rules, items: this.book.rules.items.map((i) => ({ ...i })) }; }
  findings(): Finding[] { return this.book.findings.map((f) => ({ ...f })); }
  unseen(): number { return this.book.findings.filter((f) => !f.seen).length; }

  saveRules(rules: WatchRules): void {
    // an item no longer watched forgets its count; a new one is counted at the next look
    const kept: Record<string, number> = {};
    for (const item of rules.items) if (this.book.itemCounts[item.id] !== undefined) kept[item.id] = this.book.itemCounts[item.id]!;
    this.book.rules = rules;
    this.book.itemCounts = kept;
    this.book.itemsAt = 0;
    this.save();
  }

  /** Marks one finding (or, with no key, every one) as looked at; how many changed. */
  markSeen(key?: string): number {
    let changed = 0;
    for (const f of this.book.findings) if (!f.seen && (key === undefined || f.key === key)) { f.seen = true; changed += 1; }
    if (changed > 0) this.save();
    return changed;
  }

  private add(found: Omit<Finding, 'at' | 'seen'>, fresh: Finding[]): void {
    if (this.book.findings.some((f) => f.key === found.key)) return;
    const finding: Finding = { ...found, at: new Date(this.now()).toISOString(), seen: false };
    this.book.findings.unshift(finding);
    fresh.push(finding);
  }

  /** One look. Each rule stands alone: one that fails (an older database) only warns. Returns the new findings. */
  async check(): Promise<Finding[]> {
    const store = this.store();
    if (store === undefined || this.running) return [];
    this.running = true;
    const fresh: Finding[] = [];
    const { rules } = this.book;
    const day = new Date(this.now()).toISOString().slice(0, 10);
    const rule = async (name: string, work: () => Promise<void>) => {
      try { await work(); } catch (error) { this.log.warn(`watch: ${name} not checked: ${oneLine(error)}`); }
    };
    const names = new Map<string, string>();
    const nameOf = async (idPlayer: string | null): Promise<string> => {
      if (idPlayer === null) return 'nobody';
      if (!names.has(idPlayer)) names.set(idPlayer, (await store.getCharacter(idPlayer).catch(() => undefined))?.name ?? `character ${idPlayer}`);
      return names.get(idPlayer)!;
    };
    try {
      if (rules.gainPenya > 0) await rule('penya gains', async () => {
        await store.goldSnapshot();
        const economy = await store.economy();
        for (const g of economy.gains) {
          if (g.now - g.before < rules.gainPenya) continue;
          this.add({
            key: `gain|${g.idPlayer}|${day}`, kind: 'gain', idPlayer: g.idPlayer, account: g.account,
            text: `${g.name} (account ${g.account}) gained ${penya(g.now - g.before)} penya since the day before: ${penya(g.before)} then, ${penya(g.now)} now.`,
          }, fresh);
        }
      });
      if (rules.accountsPerAddress > 0) await rule('shared addresses', async () => {
        for (const a of await store.watchAddresses(24, rules.accountsPerAddress)) {
          this.add({
            key: `address|${a.ip}|${day}`, kind: 'address', account: a.accounts[0],
            text: `${a.accounts.length} accounts played from the address ${a.ip} in the last day: ${a.accounts.slice(0, 12).join(', ')}${a.accounts.length > 12 ? '…' : ''}.`,
          }, fresh);
        }
      });
      if (rules.tradePenya > 0) await rule('big trades', async () => {
        for (const t of await store.watchTrades(24, rules.tradePenya)) {
          const back = t.penyaBack === 0 && t.itemsBack === 0 ? 'and got nothing back'
            : `and got back ${t.penyaBack > 0 ? `${penya(t.penyaBack)} penya` : ''}${t.penyaBack > 0 && t.itemsBack > 0 ? ' and ' : ''}${t.itemsBack > 0 ? `${t.itemsBack} kind${t.itemsBack === 1 ? '' : 's'} of item` : ''}`;
          this.add({
            key: `trade|${t.tradeId}`, kind: 'trade', idPlayer: t.giverId,
            text: `${await nameOf(t.giverId)} gave ${penya(t.penya)} penya to ${await nameOf(t.otherId)} in one trade ${back}.`,
          }, fresh);
        }
      });
      if (rules.items.length > 0 && this.now() - this.book.itemsAt >= ITEMS_EVERY_MS) await rule('item counts', async () => {
        for (const item of rules.items) {
          const raw = await store.itemHolders(item.id);
          // a place cut short at its 300 rows: the count is too low and changes by itself, so no jump is called from it
          if (holdersCutShort(raw)) { delete this.book.itemCounts[item.id]; continue; }
          const count = itemHolders(raw, item.id).reduce((sum, h) => sum + h.count, 0);
          const before = this.book.itemCounts[item.id];
          this.book.itemCounts[item.id] = count;
          if (before === undefined || count - before < item.jump) continue;
          this.add({
            key: `item|${item.id}|${this.now()}`, kind: 'item', itemId: item.id,
            text: `${this.itemName(item.id)} (id ${item.id}): ${penya(count - before)} more in the game than at the last count (${penya(before)} then, ${penya(count)} now).`,
          }, fresh);
        }
        this.book.itemsAt = this.now();
      });
    } finally {
      this.running = false;
    }
    if (this.book.findings.length > FINDINGS_KEPT) this.book.findings.length = FINDINGS_KEPT;
    this.save();
    // the kind in the alert's key is the finding's own, so each finding is said once and none hides another
    for (const f of fresh) void this.alerts?.say(`watch|${f.key}`, `:mag: **Watch**: ${f.text} Open the admin panel > Watch.`);
    if (fresh.length > 0) this.log.info(`watch: ${fresh.length} new finding${fresh.length === 1 ? '' : 's'}`);
    return fresh;
  }

  private save(): void {
    if (this.path === undefined) return;
    const side = `${this.path}.tmp`;
    try {
      writeFileSync(side, `${JSON.stringify(this.book, null, 1)}\n`);
      renameSync(side, this.path);
    } catch (error) {
      this.log.warn(`watch: ${this.path} not written: ${oneLine(error)}`);
    }
  }
}
