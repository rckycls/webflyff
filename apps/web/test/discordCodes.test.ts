// Redeem codes posted to Discord #codes (2026-12-01): the .env line, the post's text, and the webhook call with a fake
// fetch. The webhook link never shows in a reason or a log line.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { CodesWebhookSetting, codeMessage, escapeMarkdown, parseCodesWebhookEnv, phTime, webhookPoster } from '../src/codes/discordCodes';
import type { PostedCode } from '../src/codes/discordCodes';

const TOKEN = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-secret';
const URL_ = `https://discord.com/api/webhooks/123456789012345678/${TOKEN}`;
const NOW = Date.parse('2026-12-01T04:00:00.000Z');
const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

const code = (over: Partial<PostedCode> = {}): PostedCode => ({
  label: 'MT Dec 1 VIP', kind: 'E', key: 'MTDEC1VIP', vipLevel: 4, vipDays: 3, items: [], bound: false, maxUses: null, uses: 0,
  accounts: 0, expiresAt: '2026-12-03T15:59:00.000Z', ...over,
});
const field = (message: ReturnType<typeof codeMessage>, name: string) => message.embeds[0]!.fields.find((f) => f.name === name)?.value;

it('reads the webhook line: quotes, BOM, export, any case, the last line wins; other links and none are off', () => {
  expect(parseCodesWebhookEnv(`﻿PREREG_ONLY=true\nDISCORD_CODES_WEBHOOK_URL="${URL_}"\n`)).toEqual({ url: URL_ });
  expect(parseCodesWebhookEnv(`export discord_codes_webhook_url=https://discordapp.com/api/webhooks/123456789012345678/${TOKEN}/?thread_id=1 # #codes`))
    .toEqual({ url: URL_ });
  expect(parseCodesWebhookEnv(`DISCORD_CODES_WEBHOOK_URL=https://ptb.discord.com/api/v10/webhooks/123456789012345678/${TOKEN}`)).toEqual({ url: URL_ });
  expect(parseCodesWebhookEnv(`DISCORD_CODES_WEBHOOK_URL=x\nDISCORD_CODES_WEBHOOK_URL=${URL_}`)).toEqual({ url: URL_ });
  expect(parseCodesWebhookEnv('#DISCORD_CODES_WEBHOOK_URL=\nDISCORD_CODES_WEBHOOK_URL=')).toEqual({ url: null });
  const bad = parseCodesWebhookEnv(`DISCORD_CODES_WEBHOOK_URL=https://evil.example/api/webhooks/123456789012345678/${TOKEN}`);
  expect(bad.url).toBeNull();
  expect(bad.problem).toContain('not a Discord webhook link');
  expect(bad.problem).not.toContain(TOKEN);
  expect(parseCodesWebhookEnv(`DISCORD_CODES_WEBHOOK_URL=http://discord.com/api/webhooks/123456789012345678/${TOKEN}`).url).toBeNull();
});

it('re-reads the file at most every 5 seconds and logs on/off without the link', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'discord-codes-'));
  dirs.push(dir);
  const file = path.join(dir, '.env');
  writeFileSync(file, 'PREREG_ONLY=true\n');
  let now = NOW;
  const lines: string[] = [];
  const setting = new CodesWebhookSetting(file, { info: (l) => lines.push(l), warn: (l) => lines.push(l) }, () => now);
  expect(setting.current()).toBeNull();
  writeFileSync(file, `DISCORD_CODES_WEBHOOK_URL=${URL_}\n`);
  now += 4_000;
  expect(setting.current()).toBeNull();
  now += 1_000;
  expect(setting.current()).toBe(URL_);
  expect(lines).toEqual(['discord codes: off (no DISCORD_CODES_WEBHOOK_URL)', 'discord codes: on (the #codes webhook is set)']);
  expect(new CodesWebhookSetting(undefined, { info: () => {}, warn: () => {} }).current()).toBeNull();
});

it('writes the end time in PH time', () => {
  expect(phTime('2026-12-03T15:59:00.000Z')).toBe('December 3, 2026, 11:59 PM PH time');
  expect(phTime('2026-12-31T16:05:00.000Z')).toBe('January 1, 2027, 12:05 AM PH time');
});

it('posts an everyone VIP code: the code, VIP and days, everyone, unlimited, the end time with a countdown, how to redeem', () => {
  const message = codeMessage(code(), false, NOW);
  expect(message.content).toBeUndefined();
  expect(message.allowed_mentions).toEqual({ parse: [] });
  const embed = message.embeds[0]!;
  expect(embed.description).toBe('**MT Dec 1 VIP**\n## `MTDEC1VIP`');
  expect(embed.color).toBe(0xf1c40f);
  expect(field(message, 'What you get')).toBe('• **VIP 4** for 3 days');
  expect(field(message, 'Who can use it')).toBe('Everyone');
  expect(field(message, 'Uses')).toBe('Unlimited (once per account)');
  expect(field(message, 'Valid until')).toBe(`December 3, 2026, 11:59 PM PH time\nEnds <t:${Date.parse('2026-12-03T15:59:00.000Z') / 1000}:R>`);
  expect(field(message, 'How to redeem')).toBe('In game: **Start → Extras → Redeem Code**, type the code, press **Check**, then **Redeem**.');
  expect(embed.timestamp).toBe('2026-12-01T04:00:00.000Z');
});

it('lists items by name and count, bound, a capped code\'s uses left, in green without VIP', () => {
  const message = codeMessage(code({
    vipLevel: 0, vipDays: 0, bound: true, maxUses: 100, uses: 37,
    items: [{ itemId: 10206, count: 20, name: 'Remantis Laccotte' }, { itemId: 777, count: 1, name: null }],
  }), false, NOW);
  expect(message.embeds[0]!.color).toBe(0x2ecc71);
  expect(field(message, 'What you get')).toBe('• Remantis Laccotte ×20\n• Item 777 ×1\n*The items are bound to your character: they can\'t be traded.*');
  expect(field(message, 'Uses')).toBe('First 100 accounts (63 left)');
  expect(field(message, 'How to redeem')).toContain('The items arrive by in-game mail.');
  expect(field(codeMessage(code({ maxUses: 1 }), false, NOW), 'Uses')).toBe('First 1 account');
});

it('says only how many accounts a listed code has, never their names', () => {
  const message = codeMessage(code({ kind: 'L', accounts: 12 }), false, NOW);
  expect(field(message, 'Who can use it')).toBe('Only the 12 accounts on its list');
  expect(field(message, 'Uses')).toBe('Once per listed account');
});

it('pings @everyone only when asked, and escapes the owner\'s name', () => {
  const pinged = codeMessage(code({ label: '*Launch* @everyone <@1> [x](y)' }), true, NOW);
  expect(pinged.content).toBe('@everyone');
  expect(pinged.allowed_mentions).toEqual({ parse: ['everyone'] });
  expect(pinged.embeds[0]!.description.split('\n')[0]).toBe('**\\*Launch\\* \\@everyone \\<\\@1\\> \\[x\\]\\(y\\)**');
  expect(escapeMarkdown('a_b~c|d`e')).toBe('a\\_b\\~c\\|d\\`e');
});

it('posts JSON to the webhook with ?wait=true', async () => {
  const fetchFn = vi.fn(async () => new Response(JSON.stringify({ id: '1' }), { status: 200 }));
  const poster = webhookPoster(() => URL_, fetchFn as unknown as typeof fetch);
  const message = codeMessage(code(), false, NOW);
  expect(poster.on()).toBe(true);
  expect(await poster.post(message)).toEqual({ posted: true });
  const [target, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
  expect(target).toBe(`${URL_}?wait=true`);
  expect(init.method).toBe('POST');
  expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
  expect(JSON.parse(init.body as string)).toEqual(message);
});

it('gives a short reason without the link when Discord refuses, limits, fails or does not answer', async () => {
  const answer = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    webhookPoster(() => URL_, (async () => new Response(JSON.stringify(body), { status, headers })) as unknown as typeof fetch);
  const message = codeMessage(code(), false, NOW);
  const r404 = await answer(404, { message: 'Unknown Webhook', code: 10015 }).post(message);
  expect(r404).toEqual({ posted: false, problem: expect.stringContaining('Discord answered 404 (Unknown Webhook): the webhook was deleted') });
  expect(await answer(401, { message: 'Invalid Webhook Token' }).post(message)).toEqual({ posted: false, problem: 'Discord answered 401 (Invalid Webhook Token): the webhook link is wrong' });
  expect(await answer(429, { message: 'You are being rate limited.', retry_after: 1.2 }).post(message))
    .toEqual({ posted: false, problem: 'Discord says too many posts (wait 2 s): try again in a minute' });
  expect(await answer(400, { message: 'Invalid Form Body' }).post(message)).toEqual({ posted: false, problem: 'Discord refused the message (400: Invalid Form Body)' });
  expect(await webhookPoster(() => URL_, (async () => new Response('<html>', { status: 502 })) as unknown as typeof fetch).post(message))
    .toEqual({ posted: false, problem: 'Discord answered 502' });

  const leaky = webhookPoster(() => URL_, (async () => {
    throw new TypeError('fetch failed', { cause: { message: `connect to ${URL_} failed; token ${TOKEN}` } });
  }) as unknown as typeof fetch);
  const failed = await leaky.post(message);
  expect(failed.posted).toBe(false);
  expect(JSON.stringify(failed)).not.toContain(TOKEN);
  expect(JSON.stringify(failed)).toContain('cannot reach Discord');
  const dns = webhookPoster(() => URL_, (async () => { throw new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } }); }) as unknown as typeof fetch);
  expect(await dns.post(message)).toEqual({ posted: false, problem: 'cannot reach Discord (ENOTFOUND)' });

  const slow = webhookPoster(() => URL_, ((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
    init.signal!.addEventListener('abort', () => reject(init.signal!.reason));
  })) as unknown as typeof fetch, 20);
  expect(await slow.post(message)).toEqual({ posted: false, problem: 'Discord did not answer within 0.02 s' });
});

it('is off, and posts nothing, without a webhook', async () => {
  const fetchFn = vi.fn();
  const poster = webhookPoster(() => null, fetchFn as unknown as typeof fetch);
  expect(poster.on()).toBe(false);
  expect(await poster.post(codeMessage(code(), false, NOW))).toEqual({ posted: false, problem: expect.stringContaining('Discord is off') });
  expect(fetchFn).not.toHaveBeenCalled();
});
