// The owner's alert for each new Support / VIP request (2026-12-21): the env settings, the SMTP client against a fake mail
// server on localhost, and the alert's Discord post, mail, failures and hourly cap.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { CodePoster, DiscordMessage, PostResult } from '../src/codes/discordCodes';
import { SmtpSetting, parseSmtpEnv } from '../src/notify/alertSettings';
import { buildMessage, sendMail } from '../src/notify/smtp';
import type { SmtpConfig } from '../src/notify/smtp';
import { ALERTS_PER_HOUR, VipAlerts, alertMail, priceText } from '../src/notify/vipAlerts';
import type { NewVipRequest } from '../src/notify/vipAlerts';

const dirs: string[] = [];
const servers: net.Server[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  for (const server of servers.splice(0)) server.close();
});

const REQUEST: NewVipRequest = { id: 12, account: 'tester_1', level: 2, tierName: 'Gold', currency: 'PHP', priceCents: 23000, reference: 'GC 1234 5678' };
const NOW = Date.parse('2026-12-21T04:00:00.000Z');

describe('the env settings', () => {
  const good = [
    'VIP_ALERT_SMTP_HOST=smtp.example.com', 'VIP_ALERT_SMTP_USER=me@example.com', 'VIP_ALERT_SMTP_PASS="p@ss #1"',
    'VIP_ALERT_EMAIL_TO=me@example.com, 09171234567@sms.example.com',
  ].join('\r\n');

  it('read the host, the default port and encryption, the user, the password and the recipients', () => {
    expect(parseSmtpEnv(good)).toEqual({ smtp: {
      host: 'smtp.example.com', port: 587, secure: 'starttls', user: 'me@example.com', pass: 'p@ss #1', from: 'me@example.com',
      to: ['me@example.com', '09171234567@sms.example.com'],
    } });
    expect(parseSmtpEnv(`${good}\nVIP_ALERT_SMTP_PORT=465`).smtp).toMatchObject({ port: 465, secure: 'tls' });
    expect(parseSmtpEnv(`${good}\nVIP_ALERT_EMAIL_FROM=Server <noreply@example.com>`).smtp?.from).toBe('Server <noreply@example.com>');
  });

  it('are off without any line, and say why when a line is bad', () => {
    expect(parseSmtpEnv('')).toEqual({ smtp: null });
    expect(parseSmtpEnv('VIP_ALERT_SMTP_HOST=h.example.com').problem).toMatch(/EMAIL_TO is missing/);
    expect(parseSmtpEnv('VIP_ALERT_EMAIL_TO=a@b.co').problem).toMatch(/SMTP_HOST is missing/);
    expect(parseSmtpEnv(`${good}\nVIP_ALERT_EMAIL_TO=not-an-address`).problem).toMatch(/not one/);
    expect(parseSmtpEnv(`${good}\nVIP_ALERT_SMTP_PORT=abc`).problem).toMatch(/port/);
    expect(parseSmtpEnv(`${good}\nVIP_ALERT_SMTP_SECURE=maybe`).problem).toMatch(/tls, starttls or none/);
    expect(parseSmtpEnv('VIP_ALERT_SMTP_HOST=h.example.com\nVIP_ALERT_EMAIL_TO=a@b.co').problem).toMatch(/must be an email address/);
  });

  it('are read from the file again after 5 seconds, and the log never shows the password', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'vip-alerts-'));
    dirs.push(dir);
    const file = path.join(dir, '.env');
    writeFileSync(file, good);
    let now = 1000;
    const lines: string[] = [];
    const setting = new SmtpSetting(file, { info: (l) => lines.push(l), warn: (l) => lines.push(l) }, () => now);
    expect(setting.current()?.host).toBe('smtp.example.com');
    writeFileSync(file, '');
    expect(setting.current()?.host).toBe('smtp.example.com'); // kept
    now += 6000;
    expect(setting.current()).toBeNull();
    expect(lines).toEqual(['vip alerts email: on (smtp.example.com:587, 2 recipients)', 'vip alerts email: off (no VIP_ALERT_SMTP_HOST line)']);
    expect(lines.join('')).not.toContain('p@ss');
  });
});

describe('the mail', () => {
  const config: SmtpConfig = { host: 'localhost', port: 1, secure: 'none', from: 'Me <me@example.com>', to: ['a@example.com'] };

  it('is encoded: base64 UTF-8 body, an encoded subject for non-ASCII, dot-stuffed, no header injection', () => {
    const message = buildMessage({ ...config, to: ['a@example.com', 'b@example.com\r\nBcc: x@y.z'] }, 'Pagbabayad ñ\r\nBcc: evil@example.com', 'line one\n.line two', new Date(NOW), 'id1');
    const [head, body] = message.split('\r\n\r\n');
    expect(head).toContain('Subject: =?UTF-8?B?');
    expect(head).not.toMatch(/\r\nBcc:/);
    expect(head).toContain('Content-Transfer-Encoding: base64');
    expect(Buffer.from(body!.replace(/\r\n/g, ''), 'base64').toString('utf8')).toBe('line one\r\n.line two');
  });

  /** A fake mail server that records what it was told, with optional AUTH and an optional refusal of RCPT. */
  async function fakeServer(options: { refuseRcpt?: boolean } = {}) {
    const said: string[] = [];
    let data = '';
    const server = net.createServer((socket) => {
      let buffer = '';
      let inData = false;
      socket.write('220 fake ESMTP\r\n');
      socket.on('data', (chunk) => {
        buffer += chunk.toString('latin1');
        for (;;) {
          if (inData) {
            const end = buffer.indexOf('\r\n.\r\n');
            if (end < 0) break;
            data = buffer.slice(0, end);
            buffer = buffer.slice(end + 5);
            inData = false;
            socket.write('250 queued\r\n');
            continue;
          }
          const eol = buffer.indexOf('\r\n');
          if (eol < 0) break;
          const line = buffer.slice(0, eol);
          buffer = buffer.slice(eol + 2);
          said.push(line);
          if (line.startsWith('EHLO')) socket.write('250-fake\r\n250 AUTH PLAIN LOGIN\r\n');
          else if (line.startsWith('AUTH PLAIN')) socket.write('235 ok\r\n');
          else if (line.startsWith('RCPT') && options.refuseRcpt) socket.write('550 no such user\r\n');
          else if (line === 'DATA') { inData = true; socket.write('354 go\r\n'); }
          else if (line === 'QUIT') socket.end('221 bye\r\n');
          else socket.write('250 ok\r\n');
        }
      });
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    return { port: (server.address() as net.AddressInfo).port, said, data: () => data };
  }

  it('is sent with AUTH PLAIN to every recipient, and arrives whole', async () => {
    const fake = await fakeServer();
    await sendMail({ ...config, host: '127.0.0.1', port: fake.port, user: 'me@example.com', pass: 'secret', to: ['a@example.com', 'b@example.com'] },
      'New VIP request', 'Hello\nworld', new Date(NOW));
    expect(fake.said.filter((line) => !line.startsWith('AUTH'))).toEqual([
      'EHLO flyff-web', 'MAIL FROM:<me@example.com>', 'RCPT TO:<a@example.com>', 'RCPT TO:<b@example.com>', 'DATA', 'QUIT',
    ]);
    expect(fake.said.find((line) => line.startsWith('AUTH'))).toBe(`AUTH PLAIN ${Buffer.from('\0me@example.com\0secret').toString('base64')}`);
    const [head, body] = fake.data().split('\r\n\r\n');
    expect(head).toContain('Subject: New VIP request');
    expect(Buffer.from(body!.replace(/\r\n/g, ''), 'base64').toString('utf8')).toBe('Hello\r\nworld');
  });

  it('fails with the server\'s words, never with the password', async () => {
    const fake = await fakeServer({ refuseRcpt: true });
    const error = await sendMail({ ...config, host: '127.0.0.1', port: fake.port, user: 'u', pass: 'topsecret' }, 's', 't').catch((e: Error) => e);
    expect((error as Error).message).toBe('the mail server said 550 no such user');
    expect((error as Error).message).not.toContain('topsecret');
  });

  it('refuses no encryption for a host that is not this computer, and gives up on a silent server', async () => {
    await expect(sendMail({ ...config, host: 'smtp.example.com', secure: 'none' }, 's', 't')).rejects.toThrow(/only allowed for localhost/);
    const silent = net.createServer(() => undefined);
    servers.push(silent);
    await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve));
    await expect(sendMail({ ...config, host: '127.0.0.1', port: (silent.address() as net.AddressInfo).port }, 's', 't', new Date(), 200)).rejects.toThrow(/did not answer within/);
  });
});

describe('the alert', () => {
  const smtp: SmtpConfig = { host: 'smtp.example.com', port: 587, secure: 'starttls', from: 'me@example.com', to: ['me@example.com'] };
  function rig(options: { discord?: boolean; mail?: boolean; discordResult?: PostResult; mailError?: Error } = {}) {
    const posts: DiscordMessage[] = [];
    const mails: { subject: string; text: string }[] = [];
    const lines: string[] = [];
    let now = NOW;
    const discord: CodePoster = {
      on: () => options.discord ?? true,
      post: async (message) => { posts.push(message); return options.discordResult ?? { posted: true }; },
    };
    const alerts = new VipAlerts(discord, () => (options.mail === false ? null : smtp), async (_c, subject, text) => {
      if (options.mailError !== undefined) throw options.mailError;
      mails.push({ subject, text });
    }, { info: (l) => lines.push(l), warn: (l) => lines.push(`WARN ${l}`) }, () => now);
    return { alerts, posts, mails, lines, advance: (ms: number) => { now += ms; } };
  }

  it('posts to Discord and mails, with the account, tier, price and reference, and no mention of everyone', async () => {
    const { alerts, posts, mails, lines } = rig();
    await alerts.submitted(REQUEST);
    expect(posts).toHaveLength(1);
    expect(posts[0]!.allowed_mentions).toEqual({ parse: [] });
    expect(posts[0]!.content).toContain('New Support / VIP request #12');
    expect(posts[0]!.content).toContain('tester\\_1');
    expect(posts[0]!.content).toContain('VIP 2 \\(Gold\\)');
    expect(posts[0]!.content).toContain('P230.00');
    expect(posts[0]!.content).toContain('`GC 1234 5678`');
    expect(mails).toEqual([alertMail(REQUEST, new Date(NOW).toISOString())]);
    expect(mails[0]!.subject).toBe('New VIP request #12: VIP 2 (Gold), P230.00, tester_1');
    expect(mails[0]!.text).toContain('Reference: GC 1234 5678');
    expect(lines).toEqual(['vip alerts: discord ok for request 12', 'vip alerts: email ok for request 12']);
  });

  it('does nothing when both channels are off, and uses the one that is on', async () => {
    const off = rig({ discord: false, mail: false });
    await off.alerts.submitted(REQUEST);
    expect([off.posts.length, off.mails.length, off.lines.length]).toEqual([0, 0, 0]);
    const mailOnly = rig({ discord: false });
    await mailOnly.alerts.submitted(REQUEST);
    expect([mailOnly.posts.length, mailOnly.mails.length]).toEqual([0, 1]);
    const discordOnly = rig({ mail: false });
    await discordOnly.alerts.submitted(REQUEST);
    expect([discordOnly.posts.length, discordOnly.mails.length]).toEqual([1, 0]);
  });

  it('writes one warning per failed channel and never throws; the other channel still goes', async () => {
    const { alerts, mails, lines } = rig({ discordResult: { posted: false, problem: 'Discord did not answer within 5 s' }, mailError: new Error('the mail server said 535 bad login\r\nsecond line') });
    await expect(alerts.submitted(REQUEST)).resolves.toBeUndefined();
    expect(lines).toEqual([
      'WARN vip alerts: discord failed for request 12: Discord did not answer within 5 s',
      'WARN vip alerts: email failed for request 12: the mail server said 535 bad login second line',
    ]);
    expect(mails).toEqual([]);
  });

  it(`sends at most ${ALERTS_PER_HOUR} an hour, then again after it`, async () => {
    const { alerts, posts, lines, advance } = rig({ mail: false });
    for (let i = 0; i < ALERTS_PER_HOUR + 2; i++) await alerts.submitted({ ...REQUEST, id: i + 1 });
    expect(posts).toHaveLength(ALERTS_PER_HOUR);
    expect(lines.filter((l) => l.includes('not announced'))).toHaveLength(2);
    advance(3_700_000);
    await alerts.submitted({ ...REQUEST, id: 999 });
    expect(posts).toHaveLength(ALERTS_PER_HOUR + 1);
  });

  it('shows the price in the currency it was asked in', () => {
    expect(priceText(400, 'USD')).toBe('US$4.00');
    expect(priceText(23000, 'PHP')).toBe('P230.00');
    expect(priceText(null, 'USD')).toBe('(price unknown)');
  });
});
