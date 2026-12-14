// Every Event GM trade posted to Discord #gm-trades (2026-12-10): the post's text, and which trades are posted when, with
// a fake store, a fake Discord and a state file in a temporary folder.

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { EventGmItem, EventGmLogRow } from '../src/admin/eventGmLog';
import type { AdminStore } from '../src/admin/adminStore';
import { GM_TRADES_KEY, GmTradesPoster, gmTradeMessages, gmTradesPath, loadTidTexts } from '../src/admin/gmTradesDiscord';
import { WebhookSetting, webhookPoster } from '../src/codes/discordCodes';
import type { DiscordMessage, PostResult } from '../src/codes/discordCodes';

type Trade = Extract<EventGmLogRow, { kind: 'trade' }>;
const NOW = Date.parse('2026-12-10T04:00:00.000Z'); // noon, PH time
const MINUTE = 60_000;
const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'gm-trades-'));
  dirs.push(dir);
  return dir;
};

const ITEMS: Record<number, string> = { 21: 'Wooden Sword', 2800: 'Lollipop' };
const itemName = (id: number): string => ITEMS[id] ?? `item ${id}`;
const TEXTS: Record<string, string> = { TID_TOOLTIP_STR: 'STR', TID_TOOLTIP_ATKSPEED: 'Attack Speed', TID_TOOLTIP_MAXHP: 'Max. HP' };
const tidText = (tid: string): string => TEXTS[tid] ?? '';
const AWAKENED = String(0x08cfa184b0041400n);
const item = (over: Partial<EventGmItem> = {}): EventGmItem =>
  ({ itemId: 2800, count: 1, upgrade: 0, element: 0, elementLevel: 0, randomOpt: '0', ...over });
const trade = (tradeId: number, at: number, over: Partial<Trade> = {}): Trade =>
  ({ at: new Date(at).toISOString(), kind: 'trade', tradeId, to: 'Winner', penya: 0, items: [item()], ...over });
const messages = (row: Trade): DiscordMessage[] => gmTradeMessages('Walker27', row, itemName, tidText);

describe('the post', () => {
  it('names the time, both players, and each item with its upgrade, element and awakening', () => {
    const row = trade(1, NOW, { items: [
      item({ itemId: 21, upgrade: 10, element: 1, elementLevel: 5, randomOpt: AWAKENED }), item({ count: 50 }),
    ] });
    expect(messages(row)).toEqual([{
      content: [
        '**Event GM trade** · December 10, 2026, 12:00 PM PH time',
        '**Walker27** gave **Winner**:',
        '• Wooden Sword +10 x1 · Fire +5 · STR +20, Attack Speed +15%, Max. HP +250',
        '• Lollipop x50',
      ].join('\n'),
      embeds: [],
      allowed_mentions: { parse: [] },
    }]);
  });

  it('has a penya line only for penya, and "item <id>" for an unknown item', () => {
    expect(messages(trade(1, NOW))[0]!.content).not.toContain('Penya');
    expect(messages(trade(1, NOW, { penya: 1000, items: [item({ itemId: 99999 })] }))[0]!.content!.split('\n').slice(2))
      .toEqual(['• item 99999 x1', '• Penya: 1,000']);
  });

  it('names the five elements', () => {
    const items = [1, 2, 3, 4, 5].map((element) => item({ element, elementLevel: element }));
    expect(messages(trade(1, NOW, { items }))[0]!.content!.split('\n').slice(2)).toEqual([
      '• Lollipop x1 · Fire +1', '• Lollipop x1 · Water +2', '• Lollipop x1 · Electricity +3', '• Lollipop x1 · Wind +4', '• Lollipop x1 · Earth +5',
    ]);
  });

  it('shows a name with Discord marks as it is, and pings nobody', () => {
    const [message] = messages(trade(1, NOW, { to: '@everyone_*x*' }));
    expect(message!.content).toContain('gave **\\@everyone\\_\\*x\\***:');
    expect(message!.allowed_mentions).toEqual({ parse: [] });
  });

  it('splits a trade that is too long for one Discord message (2,000 characters), with no item lost', () => {
    const items = Array.from({ length: 25 }, (_, i) =>
      item({ itemId: 5000 + i, upgrade: 10, element: 3, elementLevel: 10, randomOpt: AWAKENED }));
    const long = gmTradeMessages('Walker27', trade(1, NOW, { items }), (id) => `A very long item name for number ${id}`, tidText);
    expect(long.length).toBeGreaterThan(1);
    for (const message of long) {
      expect(message.content!.length).toBeLessThanOrEqual(2000);
      expect(message.content).toMatch(/^\*\*Event GM trade\*\* · .* \(\d of \d\)\n\*\*Walker27\*\* gave \*\*Winner\*\*:\n/);
    }
    const all = long.map((m) => m.content).join('\n');
    for (const i of items) expect(all.split(`number ${i.itemId} `).length).toBe(2);
  });
});

/** A store with one Event GM whose trades are `trades`, as usp_AdminEventGmLog gives them: from `from`, before `to`. */
function fakeStore(trades: Trade[]) {
  const asked: Array<{ from: number; to: number; tradesOnly: boolean | undefined }> = [];
  const store = {
    eventGmCharacters: async () => [{ idPlayer: '0000036', name: 'Walker27', account: 'secretaccount' }],
    eventGmLog: async (_id: string, from: Date, to: Date, tradesOnly?: boolean): Promise<EventGmLogRow[]> => {
      asked.push({ from: from.getTime(), to: to.getTime(), tradesOnly });
      const rows: EventGmLogRow[] = trades.filter((t) => Date.parse(t.at) >= from.getTime() && Date.parse(t.at) < to.getTime());
      rows.push({ at: new Date(to.getTime() - 1).toISOString(), kind: 'command', text: 'ci 21 Wooden Sword x1' });
      return rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    },
  } as unknown as AdminStore;
  return { store, asked };
}

/** A poster over `trades` whose Discord says `answers` in turn (then yes). Trades are told apart by their receiver. */
function rig(trades: Trade[], options: { file?: string; on?: boolean; store?: AdminStore | null } = {}) {
  const file = options.file ?? path.join(tempDir(), 'gm-trades.json');
  const clock = { now: NOW };
  const answers: PostResult[] = [];
  const sent: string[] = [];
  const lines: string[] = [];
  const fake = fakeStore(trades);
  const log = { info: (l: string) => void lines.push(l), warn: (l: string) => void lines.push(l) };
  const poster = new GmTradesPoster(
    () => (options.store === null ? undefined : fake.store),
    {
      on: () => options.on ?? true,
      post: async (message) => {
        const answer = answers.shift() ?? { posted: true };
        if (answer.posted) sent.push(/gave \*\*(.*)\*\*:/.exec(message.content!)![1]!);
        return answer;
      },
    }, itemName, tidText, file, log, () => clock.now);
  return { poster, file, clock, answers, sent, lines, asked: fake.asked, trades };
}
/** A rig that has started: its first tick is done, and new trades come after it. */
async function started(options: Parameters<typeof rig>[1] = {}) {
  const r = rig([], options);
  await r.poster.tick();
  r.clock.now += MINUTE;
  return r;
}

describe('which trades are posted', () => {
  it('asks for the trades alone: this runs every minute, and the GM chat is a big table', async () => {
    const r = await started();
    await r.poster.tick();
    expect(r.asked.length).toBeGreaterThan(0);
    expect(r.asked.every((a) => a.tradesOnly === true)).toBe(true);
  });

  it('the first start posts no old trades and starts from now', async () => {
    const r = rig([trade(1, NOW - 5 * MINUTE), trade(2, NOW - 3 * MINUTE), trade(3, NOW - MINUTE)]);
    expect(await r.poster.tick()).toBe(0);
    expect(r.sent).toEqual([]);
    expect(JSON.parse(readFileSync(r.file, 'utf8'))).toMatchObject({ since: new Date(NOW).toISOString() });
    // nor on the next ticks, which look ten minutes back
    r.clock.now += MINUTE;
    expect(await r.poster.tick()).toBe(0);
    expect(r.sent).toEqual([]);
  });

  it('a new trade is posted once, oldest first, also after a website restart', async () => {
    const r = await started();
    r.trades.push(trade(12, NOW + 40_000, { to: 'Second' }), trade(11, NOW + 30_000, { to: 'First' }));
    expect(await r.poster.tick()).toBe(2);
    expect(r.sent).toEqual(['First', 'Second']);
    r.clock.now += MINUTE;
    expect(await r.poster.tick()).toBe(0);
    const again = rig(r.trades, { file: r.file });
    again.clock.now = r.clock.now + MINUTE;
    expect(await again.poster.tick()).toBe(0);
    expect(again.sent).toEqual([]);
  });

  it('a trade logged late, up to ten minutes, is still posted', async () => {
    const r = await started();
    r.clock.now += 9 * MINUTE;
    await r.poster.tick();
    r.trades.push(trade(11, NOW + 30_000, { to: 'Late' }));
    r.clock.now += MINUTE;
    expect(await r.poster.tick()).toBe(1);
    expect(r.sent).toEqual(['Late']);
  });

  it('quiet days never bring an old trade back', async () => {
    const r = await started();
    r.trades.push(trade(11, NOW + 30_000));
    await r.poster.tick();
    for (let i = 0; i < 3; i++) {
      r.clock.now += 86_400_000;
      expect(await r.poster.tick()).toBe(0);
    }
    expect(r.sent).toEqual(['Winner']);
    expect(JSON.parse(readFileSync(r.file, 'utf8'))).toMatchObject({ posted: [] }); // and the file does not grow
  });

  it('when Discord refuses one, it stops there and goes on with it at the next tick', async () => {
    const r = await started();
    r.trades.push(...['One', 'Two', 'Three'].map((to, i) => trade(11 + i, NOW + (30 + i) * 1000, { to })));
    r.answers.push({ posted: true }, { posted: false, problem: 'Discord answered 500' });
    expect(await r.poster.tick()).toBe(1);
    expect(r.sent).toEqual(['One']);
    expect(r.lines.filter((l) => l.includes('Discord answered 500'))).toHaveLength(1);
    r.clock.now += MINUTE;
    expect(await r.poster.tick()).toBe(2);
    expect(r.sent).toEqual(['One', 'Two', 'Three']);
  });

  it('says the same Discord problem once, not every minute', async () => {
    const r = await started();
    r.trades.push(trade(11, NOW + 30_000));
    for (let i = 0; i < 5; i++) {
      r.answers.push({ posted: false, problem: 'Discord answered 500' });
      await r.poster.tick();
      r.clock.now += MINUTE;
    }
    expect(r.lines.filter((l) => l.includes('Discord answered 500'))).toHaveLength(1);
  });

  it('of a trade in two messages, the first is not posted again when the second failed', async () => {
    const r = await started();
    const items = Array.from({ length: 25 }, () => item({ itemId: 123456, upgrade: 10, element: 3, elementLevel: 10, randomOpt: AWAKENED }));
    r.trades.push(trade(11, NOW + 30_000, { items }));
    const parts = messages(r.trades[0]!).length;
    expect(parts).toBe(2);
    r.answers.push({ posted: true }, { posted: false, problem: 'x' });
    expect(await r.poster.tick()).toBe(0);
    r.clock.now += MINUTE;
    expect(await r.poster.tick()).toBe(1);
    expect(r.sent).toHaveLength(2);
  });

  it('asks nothing while the webhook is not set or the panel is off', async () => {
    const off = rig([], { on: false });
    expect(await off.poster.tick()).toBe(0);
    expect(off.asked).toEqual([]);
    expect(existsSync(off.file)).toBe(false);
    const noStore = rig([], { store: null });
    expect(await noStore.poster.tick()).toBe(0);
    expect(existsSync(noStore.file)).toBe(false);
  });

  it('posts at most 10 a tick, and the rest at the next', async () => {
    const r = await started();
    r.trades.push(...Array.from({ length: 15 }, (_, i) => trade(100 + i, NOW + 30_000 + i * 1000, { to: `P${i}` })));
    expect(await r.poster.tick()).toBe(10);
    r.clock.now += MINUTE;
    expect(await r.poster.tick()).toBe(5);
    expect(r.sent).toEqual(Array.from({ length: 15 }, (_, i) => `P${i}`));
  });

  it('a failing SQL Server posts nothing, is said once, and loses no trade', async () => {
    const r = await started();
    r.trades.push(trade(11, NOW + 30_000));
    const broken = new GmTradesPoster(
      () => ({ eventGmCharacters: () => Promise.reject(new Error('no SQL Server')) }) as unknown as AdminStore,
      { on: () => true, post: async () => ({ posted: true }) }, itemName, tidText, r.file,
      { info: (l) => void r.lines.push(l), warn: (l) => void r.lines.push(l) }, () => r.clock.now);
    expect(await broken.tick()).toBe(0);
    expect(await broken.tick()).toBe(0);
    expect(r.lines.filter((l) => l.includes('no SQL Server'))).toHaveLength(1);
    expect(await r.poster.tick()).toBe(1);
  });

  it('a second tick while one is still posting does nothing', async () => {
    const r = await started();
    r.trades.push(trade(11, NOW + 30_000));
    expect(await Promise.all([r.poster.tick(), r.poster.tick()])).toEqual([1, 0]);
    expect(r.sent).toHaveLength(1);
  });

  it('a state file it cannot use is kept aside, and it starts from now', async () => {
    const file = path.join(tempDir(), 'gm-trades.json');
    writeFileSync(file, '{"since": "yesterday"}');
    const r = rig([trade(1, NOW - MINUTE)], { file });
    expect(await r.poster.tick()).toBe(0);
    expect(existsSync(`${file}.bad`)).toBe(true);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ since: new Date(NOW).toISOString() });
  });
});

it('keeps its file next to the sign-ups file', () => {
  expect(gmTradesPath(undefined)).toBeUndefined();
  expect(gmTradesPath(path.join('C:', 'flyff-web', 'signups.jsonl'))).toBe(path.join('C:', 'flyff-web', 'gm-trades.json'));
});

it('has its own webhook line in the .env file, and a log that never shows the link', async () => {
  const token = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-secret';
  const file = path.join(tempDir(), '.env');
  const lines: string[] = [];
  const log = { info: (l: string) => void lines.push(l), warn: (l: string) => void lines.push(l) };
  writeFileSync(file, `DISCORD_CODES_WEBHOOK_URL=https://discord.com/api/webhooks/123456789012345678/${token}\n`);
  expect(new WebhookSetting(file, log, GM_TRADES_KEY, 'discord gm trades').current()).toBeNull();
  writeFileSync(file, `${GM_TRADES_KEY}=https://discord.com/api/webhooks/123456789012345678/${token}\n`);
  expect(new WebhookSetting(file, log, GM_TRADES_KEY, 'discord gm trades').current()).toBe(`https://discord.com/api/webhooks/123456789012345678/${token}`);
  expect(lines).toEqual(['discord gm trades: off (no DISCORD_GMTRADES_WEBHOOK_URL)', 'discord gm trades: on (the webhook is set)']);
  const off = webhookPoster(() => null, fetch, 5000, 'gm trades are off');
  expect(await off.post({ content: 'x', embeds: [], allowed_mentions: { parse: [] } })).toEqual({ posted: false, problem: 'gm trades are off' });
});

it('reads the DST names from the converted texts, and says nothing but "" without them', () => {
  const dir = tempDir();
  writeFileSync(path.join(dir, 'index.json'), JSON.stringify({ files: { 'data/texts.json': 'texts.0123.json' } }));
  writeFileSync(path.join(dir, 'texts.0123.json'), JSON.stringify({ TID_TOOLTIP_STR: { text: 'STR', color: 0xffffffff } }));
  const warnings: string[] = [];
  expect(loadTidTexts(dir, (l) => warnings.push(l))('TID_TOOLTIP_STR')).toBe('STR');
  expect(loadTidTexts(dir, (l) => warnings.push(l))('TID_NONE')).toBe('');
  expect(warnings).toEqual([]);
  expect(loadTidTexts(path.join(dir, 'none'), (l) => warnings.push(l))('TID_TOOLTIP_STR')).toBe('');
  expect(warnings).toHaveLength(1);
});
