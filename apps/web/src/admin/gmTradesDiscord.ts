// Every trade of an Event GM (letter K) posted to a public Discord channel, #gm-trades (2026-12-10, the owner's request;
// docs/superpowers/specs/2026-12-10-event-gm-design.md in the server repo): who gave what to whom, with each item's
// upgrade, element and awakening. The trades come from the panel's store (usp_AdminEventGmLog), once a minute (main.ts);
// the posts go through a channel webhook, as the redeem codes' do (codes/discordCodes.ts). Its link is a secret that lives
// only in the web service's `--env` file, as DISCORD_GMTRADES_WEBHOOK_URL. No account name or address is ever posted.
//
// What was posted is kept in a small file next to signups.jsonl (C:\flyff-web\gm-trades.json), so a restart posts nothing
// twice, and the first start posts nothing from before it.

import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { awakeningTexts } from '@flyffweb/protocol';
import { escapeMarkdown, phTime } from '../codes/discordCodes';
import type { CodePoster, DiscordMessage } from '../codes/discordCodes';
import type { Logger } from '../log';
import type { AdminStore } from './adminStore';
import type { EventGmItem, EventGmLogRow } from './eventGmLog';
import { readConvertedData } from './itemCatalog';

export const GM_TRADES_KEY = 'DISCORD_GMTRADES_WEBHOOK_URL';
export const GM_TRADES_EVERY_MS = 60_000;
export const GM_TRADES_FILE = 'gm-trades.json';

/** Discord's limit on a message's text. */
const MESSAGE_MAX = 2000;
/** Discord allows about 30 webhook posts a minute in one channel. */
const POSTS_PER_TICK = 10;
/** Trades are looked for again this far back: the World's log rows can arrive late, and not in order. */
const LOOK_BACK_MS = 10 * 60_000;
/** Posted trades are remembered this long before `since`, well past the look back. */
const REMEMBER_MS = 86_400_000;
const ELEMENTS = ['', 'Fire', 'Water', 'Electricity', 'Wind', 'Earth'];

type Trade = Extract<EventGmLogRow, { kind: 'trade' }>;

/** The state file's path: next to the sign-ups file, or none (memory only). */
export function gmTradesPath(signUpsPath: string | undefined): string | undefined {
  return signUpsPath === undefined ? undefined : join(dirname(signUpsPath), GM_TRADES_FILE);
}

/** The game's texts by TID, from the converted data/texts.json; `''` for an unknown one, with one warning without the file. */
export function loadTidTexts(assetsDir: string, warn: (line: string) => void): (tid: string) => string {
  try {
    const { data } = readConvertedData(assetsDir, 'data/texts.json');
    const texts = data as Record<string, { text?: unknown } | undefined>;
    return (tid) => {
      const text = Object.hasOwn(texts, tid) ? texts[tid]?.text : undefined;
      return typeof text === 'string' ? text : '';
    };
  } catch (error) {
    warn(`discord gm trades: no texts from ${assetsDir}, awakenings show numbers only: ${oneLine(error)}`);
    return () => '';
  }
}

const oneLine = (error: unknown): string => String((error as Error)?.message ?? error).replace(/[\r\n]+/g, ' ').slice(0, 200);

function itemLine(item: EventGmItem, itemName: (id: number) => string, tidText: (tid: string) => string): string {
  const parts = [`${escapeMarkdown(itemName(item.itemId))}${item.upgrade > 0 ? ` +${item.upgrade}` : ''} x${item.count.toLocaleString('en-US')}`];
  if (item.element > 0 && item.elementLevel > 0) parts.push(`${ELEMENTS[item.element] ?? `Element ${item.element}`} +${item.elementLevel}`);
  const awakening = awakeningTexts(BigInt(item.randomOpt), tidText);
  if (awakening.length > 0) parts.push(escapeMarkdown(awakening.join(', ')));
  return `• ${parts.join(' · ')}`;
}

/** The posts of one trade: one, or more when its items do not fit one Discord message. */
export function gmTradeMessages(gm: string, row: Trade, itemName: (id: number) => string, tidText: (tid: string) => string): DiscordMessage[] {
  const lines = row.items.map((item) => itemLine(item, itemName, tidText));
  if (row.penya !== 0) lines.push(`• Penya: ${row.penya.toLocaleString('en-US')}`);
  if (lines.length === 0) lines.push('• nothing');
  const head = (part: string) => `**Event GM trade** · ${phTime(row.at)}${part}\n**${escapeMarkdown(gm)}** gave **${escapeMarkdown(row.to)}**:`;
  const room = MESSAGE_MAX - head(' (99 of 99)').length;
  const parts: string[] = [];
  for (const line of lines) {
    const last = parts.at(-1);
    if (last !== undefined && last.length + 1 + line.length <= room) parts[parts.length - 1] = `${last}\n${line}`;
    else parts.push(`\n${line}`);
  }
  return parts.map((part, i) => ({
    content: `${head(parts.length > 1 ? ` (${i + 1} of ${parts.length})` : '')}${part}`, embeds: [], allowed_mentions: { parse: [] },
  }));
}

/** What was posted. `id`: the trade's, or `<trade>/<part>` for the second and later messages of a long one. */
interface State {
  /** The first start: nothing from before it is ever posted. */
  start: number;
  /** Every trade before this time was posted (but for rows the World logs late, up to LOOK_BACK_MS). */
  since: number;
  posted: { id: string; at: string }[];
}

function parseState(text: string): State {
  const raw = JSON.parse(text) as Record<string, unknown> | null;
  const start = Date.parse(String(raw?.start));
  const since = Date.parse(String(raw?.since));
  if (Number.isNaN(start) || Number.isNaN(since) || !Array.isArray(raw?.posted)) throw new Error('not a gm-trades file');
  const posted = (raw.posted as unknown[]).filter((p): p is { id: string; at: string } => typeof p === 'object' && p !== null
    && typeof (p as { id?: unknown }).id === 'string' && !Number.isNaN(Date.parse(String((p as { at?: unknown }).at))));
  return { start, since, posted: posted.map(({ id, at }) => ({ id, at })) };
}

export class GmTradesPoster {
  private state: State | undefined;
  private running = false;
  /** The last problem said, so that a lasting one is said once. */
  private problem: string | undefined;
  private writeFailed = false;

  constructor(
    private readonly store: () => AdminStore | undefined, private readonly poster: CodePoster,
    private readonly itemName: (id: number) => string, private readonly tidText: (tid: string) => string,
    private readonly statePath: string | undefined, private readonly log: Logger, private readonly now: () => number = Date.now,
  ) {}

  /** Posts the Event GM trades not posted yet, oldest first, and gives how many trades it finished. Never throws. */
  async tick(): Promise<number> {
    if (this.running || !this.poster.on()) return 0;
    const store = this.store();
    if (store === undefined) return 0;
    this.running = true;
    try {
      return await this.post(store);
    } catch (error) {
      this.say(`cannot read the trades (${oneLine(error)})`);
      return 0;
    } finally {
      this.running = false;
    }
  }

  private async post(store: AdminStore): Promise<number> {
    const now = this.now();
    this.state ??= this.open();
    const state = this.state;
    if (state === undefined) {
      this.state = { start: now, since: now, posted: [] };
      this.save();
      return 0;
    }
    const from = new Date(Math.max(state.start, state.since - LOOK_BACK_MS));
    const trades: { gm: string; row: Trade }[] = [];
    for (const gm of await store.eventGmCharacters()) {
      for (const row of await store.eventGmLog(gm.idPlayer, from, new Date(now), true)) if (row.kind === 'trade') trades.push({ gm: gm.name, row });
    }
    trades.sort((a, b) => Date.parse(a.row.at) - Date.parse(b.row.at) || a.row.tradeId - b.row.tradeId);

    const done = new Set(state.posted.map((p) => p.id));
    let finished = 0;
    let sent = 0;
    for (const { gm, row } of trades) {
      const messages = gmTradeMessages(gm, row, this.itemName, this.tidText);
      const ids = messages.map((_, i) => (i === 0 ? String(row.tradeId) : `${row.tradeId}/${i + 1}`));
      if (ids.every((id) => done.has(id))) continue;
      for (const [i, message] of messages.entries()) {
        if (done.has(ids[i]!)) continue;
        if (sent >= POSTS_PER_TICK) return finished; // the next tick goes on
        const result = await this.poster.post(message);
        if (!result.posted) {
          this.say(result.problem);
          return finished;
        }
        sent++;
        done.add(ids[i]!);
        state.posted.push({ id: ids[i]!, at: row.at });
        if (i === messages.length - 1) {
          finished++;
          state.since = Math.max(state.since, Date.parse(row.at));
        }
        this.save();
      }
    }
    // all posted: the next tick starts from here, so a quiet day never makes it read (or post) old trades again
    this.problem = undefined;
    state.since = now;
    state.posted = state.posted.filter((p) => Date.parse(p.at) >= now - REMEMBER_MS);
    this.save();
    return finished;
  }

  private say(problem: string): void {
    if (problem !== this.problem) this.log.warn(`discord gm trades: ${problem}`);
    this.problem = problem;
  }

  /** The state file; none, or one that cannot be used (kept aside as `.bad`): undefined, a first start. */
  private open(): State | undefined {
    if (this.statePath === undefined || !existsSync(this.statePath)) return undefined;
    try {
      return parseState(readFileSync(this.statePath, 'utf8'));
    } catch (error) {
      this.log.warn(`discord gm trades: cannot read ${this.statePath} (${oneLine(error)}): kept as ${this.statePath}.bad, it starts from now`);
      try { renameSync(this.statePath, `${this.statePath}.bad`); } catch { /* the next write replaces it */ }
      return undefined;
    }
  }

  /** Writes a side file, then puts it in place, so a crash never leaves half a file (as onlinePeak.ts). */
  private save(): void {
    if (this.statePath === undefined || this.state === undefined) return;
    const { start, since, posted } = this.state;
    try {
      writeFileSync(`${this.statePath}.tmp`, `${JSON.stringify({ start: new Date(start).toISOString(), since: new Date(since).toISOString(), posted }, null, 1)}\n`);
      renameSync(`${this.statePath}.tmp`, this.statePath);
      this.writeFailed = false;
    } catch (error) {
      // said once until a write works again; the list stays in memory meanwhile
      if (!this.writeFailed) this.log.warn(`discord gm trades: cannot write ${this.statePath}: ${oneLine(error)}`);
      this.writeFailed = true;
    }
  }
}
