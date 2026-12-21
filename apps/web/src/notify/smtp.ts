// A small SMTP client for the owner's alerts (2026-12-21, docs/2026-12-21-vip-alerts.md): one plain-text mail to a few
// addresses through the owner's own mail account (Gmail app password, a hosting mailbox, ...). No dependency: node:net and
// node:tls only. Port 465 is TLS from the first byte ('tls'), port 587 starts plain and upgrades with STARTTLS
// ('starttls'); 'none' (no encryption) exists for the tests and is refused for any host but localhost. AUTH PLAIN when a
// user is given. The body goes as base64 UTF-8, the subject as an encoded word, so any text is safe; line breaks in the
// addresses and the subject are removed (no header injection).

import net from 'node:net';
import tls from 'node:tls';

export interface SmtpConfig {
  host: string;
  port: number;
  secure: 'tls' | 'starttls' | 'none';
  user?: string;
  pass?: string;
  from: string;
  to: string[];
}

export const SMTP_TIMEOUT_MS = 15_000;

const clean = (text: string): string => text.replace(/[\r\n]+/g, ' ').trim();
const ASCII = /^[\x20-\x7e]*$/;
const address = (text: string): string => {
  // "Name <a@b.c>" or "a@b.c": the bare address for the envelope
  const match = /<([^<>\s]+)>\s*$/.exec(text);
  return clean(match === null ? text : match[1]!);
};

function encodeSubject(subject: string): string {
  const one = clean(subject);
  return ASCII.test(one) ? one : `=?UTF-8?B?${Buffer.from(one, 'utf8').toString('base64')}?=`;
}

/** The message as the DATA part sends it, dot-stuffed, ending in the lone dot. */
export function buildMessage(config: SmtpConfig, subject: string, text: string, now: Date, id: string): string {
  const body = Buffer.from(text.replace(/\r?\n/g, '\r\n'), 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n');
  const lines = [
    `From: ${clean(config.from)}`,
    `To: ${config.to.map(clean).join(', ')}`,
    `Subject: ${encodeSubject(subject)}`,
    `Date: ${now.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${id}@${clean(config.host)}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    body,
  ];
  return lines.join('\r\n').replace(/\r\n\./g, '\r\n..');
}

/** Replies of one connection, whole (a multi-line reply `250-...` ends at `250 ...`). */
class Replies {
  private buffer = '';
  private waiting: { resolve: (reply: { code: number; text: string }) => void; reject: (error: Error) => void } | undefined;
  private readonly ready: { code: number; text: string }[] = [];
  private failure: Error | undefined;
  private lines: string[] = [];

  attach(socket: net.Socket): void {
    socket.on('data', (chunk) => {
      this.buffer += chunk.toString('latin1');
      for (;;) {
        const end = this.buffer.indexOf('\r\n');
        if (end < 0) break;
        const line = this.buffer.slice(0, end);
        this.buffer = this.buffer.slice(end + 2);
        this.lines.push(line);
        if (/^\d{3} /.test(line) || /^\d{3}$/.test(line)) {
          this.push({ code: Number(line.slice(0, 3)), text: this.lines.join('\n') });
          this.lines = [];
        }
      }
    });
    socket.on('error', (error) => this.fail(error));
    socket.on('close', () => this.fail(new Error('the mail server closed the connection')));
  }

  private push(reply: { code: number; text: string }): void {
    const waiting = this.waiting;
    if (waiting === undefined) this.ready.push(reply);
    else {
      this.waiting = undefined;
      waiting.resolve(reply);
    }
  }

  private fail(error: Error): void {
    this.failure ??= error;
    const waiting = this.waiting;
    if (waiting !== undefined) {
      this.waiting = undefined;
      waiting.reject(error);
    }
  }

  next(): Promise<{ code: number; text: string }> {
    const reply = this.ready.shift();
    if (reply !== undefined) return Promise.resolve(reply);
    if (this.failure !== undefined) return Promise.reject(this.failure);
    return new Promise((resolve, reject) => { this.waiting = { resolve, reject }; });
  }
}

/** Sends one mail; throws a short, secret-free Error when anything goes wrong. */
export async function sendMail(config: SmtpConfig, subject: string, text: string, now: Date = new Date(), timeoutMs = SMTP_TIMEOUT_MS): Promise<void> {
  if (config.secure === 'none' && !['localhost', '127.0.0.1', '::1'].includes(config.host)) {
    throw new Error('SMTP without encryption is only allowed for localhost');
  }
  let socket: net.Socket | undefined;
  const run = async (): Promise<void> => {
    let replies = new Replies();
    const open = (): Promise<net.Socket> => new Promise((resolve, reject) => {
      const connected = config.secure === 'tls'
        ? tls.connect({ host: config.host, port: config.port, servername: config.host }, () => resolve(connected))
        : net.connect({ host: config.host, port: config.port }, () => resolve(connected));
      connected.once('error', reject);
    });
    socket = await open();
    replies.attach(socket);
    const say = (line: string): void => { socket!.write(`${line}\r\n`); };
    const expect = async (...codes: number[]): Promise<string> => {
      const reply = await replies.next();
      if (!codes.includes(reply.code)) throw new Error(`the mail server said ${clean(reply.text).slice(0, 120)}`);
      return reply.text;
    };
    await expect(220);
    say('EHLO flyff-web');
    let features = await expect(250);
    if (config.secure === 'starttls') {
      say('STARTTLS');
      await expect(220);
      socket.removeAllListeners('data');
      socket.removeAllListeners('close');
      socket.removeAllListeners('error');
      const upgraded = await new Promise<tls.TLSSocket>((resolve, reject) => {
        const secured = tls.connect({ socket: socket!, servername: config.host }, () => resolve(secured));
        secured.once('error', reject);
      });
      socket = upgraded;
      replies = new Replies();
      replies.attach(upgraded);
      say('EHLO flyff-web');
      features = await expect(250);
    }
    if (config.user !== undefined && config.user !== '') {
      if (!/\bAUTH\b[^\n]*\bPLAIN\b/i.test(features)) throw new Error('the mail server does not offer AUTH PLAIN');
      say(`AUTH PLAIN ${Buffer.from(`\0${config.user}\0${config.pass ?? ''}`, 'utf8').toString('base64')}`);
      await expect(235);
    }
    say(`MAIL FROM:<${address(config.from)}>`);
    await expect(250);
    for (const to of config.to) {
      say(`RCPT TO:<${address(to)}>`);
      await expect(250, 251);
    }
    say('DATA');
    await expect(354);
    socket.write(`${buildMessage(config, subject, text, now, `${now.getTime().toString(36)}.${Math.random().toString(36).slice(2, 10)}`)}\r\n.\r\n`);
    await expect(250);
    say('QUIT');
    await replies.next().catch(() => undefined); // its 221, best effort
  };
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      run(),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`the mail server did not answer within ${timeoutMs / 1000} s`)), timeoutMs); }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    socket?.destroy();
  }
}
