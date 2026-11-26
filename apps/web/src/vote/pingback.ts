// GTOP100 daily vote (2026-11-26, docs/2026-11-26-gtop-vote.md): `POST /api/vote/gtop100`, where GTOP100 sends the result
// of each vote (its "Pingback Voting", gtop100.com/test/pingback, read 2026-11-26). The pingback URL to set in the GTOP100
// account is https://osflyff.online/api/vote/gtop100 (port 443 is one GTOP100 allows: 80, 443, 2000-6000).
//
// What GTOP100 sends, as its page documents it (nothing else is assumed):
// - JSON (Content-Type application/json, the one GTOP100 recommends): `{"siteid", "pingbackkey", "Common": [vote...]}`,
//   up to 50 votes, each an array of one-key objects `{pb_id}`, `{ip}`, `{success}`, `{reason}`, `{pb_name}`;
// - or a form POST of one vote: `VoterIP`, `Successful`, `Reason`, `pingUsername`, `pingbackkey`.
// `success` / `Successful` 0 means the vote counted; anything else (1) that it did not, `reason` says why. `pb_name` /
// `pingUsername` is what the vote link carried: here the vote's random token (voteStore.ts), never an account name.
//
// Checks, in order: the vote is on (503 off); the sender's address, when GTOP100_PINGBACK_FROM lists some (403 from); 30
// wrong keys an hour from one address (429); at most 64 KB (413; Caddy's /api/vote/gtop100 block lets that much through);
// a body it can read (415 type, 400 invalid); the key, compared in constant time (403 key, counted); a JSON siteid other
// than this listing's (403 site). Then each vote: a token that is not 16 capitals and digits, or no vote's, is unknown; a
// vote is verified once (usp_WebVotePingback), so a repeated pingback gives nothing more. The answer is 200 with the
// counts, as GTOP100 asks ("always return 200-204"), and 503 when the database fails, so GTOP100 may send it again.
//
// One log line per vote: `vote pingback <address> <first 4 of the token>... <what>`. Never the key.

import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isIP } from 'node:net';
import type { HourlyLimit } from '../hourlyLimit';
import type { Logger } from '../log';
import { readBody } from '../server';
import { refuseUnread, send } from '../vip/siteVip';
import type { VoteSettings } from './voteSettings';
import { TOKEN_PATTERN } from './voteStore';
import type { VoteSiteStore } from './voteStore';

export const PINGBACK_PATH = '/api/vote/gtop100';
export const PINGBACK_BODY_LIMIT = 64 * 1024;
/** GTOP100 sends up to 50 votes at once; more than this many are not read. */
export const PINGBACK_MAX_VOTES = 100;
export const PINGBACK_BAD_KEYS_PER_HOUR = 30;

export interface PingbackDeps {
  store: Pick<VoteSiteStore, 'pingback'>;
  settings(): VoteSettings | null;
  /** Wrong keys from one address in an hour. */
  badKeys: HourlyLimit;
  log: Logger;
}

/** One vote of a pingback, as sent. */
export interface PingbackVote { token: unknown; success: unknown; reason: unknown; ip: unknown; pbId: unknown }
interface ReadPingback { key: unknown; siteId: unknown; votes: PingbackVote[] }

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const message = (error: unknown): string => String((error as Error)?.message ?? error).replace(/[\r\n]+/g, ' ');

/** A JSON vote: its one-key objects as one (a null-prototype object, so no key can reach a prototype), or one object. */
function voteOf(raw: unknown): PingbackVote | undefined {
  const merged: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  if (Array.isArray(raw)) {
    for (const part of raw) if (isObject(part)) for (const [key, value] of Object.entries(part)) merged[key] = value;
  } else if (isObject(raw)) {
    for (const [key, value] of Object.entries(raw)) merged[key] = value;
  } else return undefined;
  return { token: merged.pb_name, success: merged.success, reason: merged.reason, ip: merged.ip, pbId: merged.pb_id };
}

/** A form's fields (application/x-www-form-urlencoded). */
function formFields(body: string): Map<string, string> {
  const fields = new Map<string, string>();
  for (const [key, value] of new URLSearchParams(body)) if (!fields.has(key)) fields.set(key, value);
  return fields;
}

/** A multipart/form-data body's text fields (a PHP-style form POST may come so). */
function multipartFields(body: Buffer, contentType: string): Map<string, string> | undefined {
  const boundary = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  const mark = boundary?.[1] ?? boundary?.[2];
  if (mark === undefined || mark.length > 200) return undefined;
  const fields = new Map<string, string>();
  for (const part of body.toString('utf8').split(`--${mark}`)) {
    const split = part.indexOf('\r\n\r\n');
    if (split < 0) continue;
    const name = /content-disposition:[^\r\n]*\bname="([^"]*)"/i.exec(part.slice(0, split))?.[1];
    if (name === undefined || fields.has(name)) continue;
    fields.set(name, part.slice(split + 4).replace(/\r\n$/, ''));
  }
  return fields;
}

/** The body as GTOP100 documents it, or the answer for one it is not. */
export function readPingback(body: Buffer, contentType: string): ReadPingback | { refused: 'type' | 'invalid' } {
  const type = contentType.toLowerCase();
  const textBody = body.toString('utf8');
  if (type.includes('json') || (!type.includes('form') && textBody.trimStart().startsWith('{'))) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(textBody);
    } catch {
      return { refused: 'invalid' };
    }
    if (!isObject(parsed) || !Array.isArray(parsed.Common)) return { refused: 'invalid' };
    const votes = parsed.Common.slice(0, PINGBACK_MAX_VOTES).map(voteOf).filter((v): v is PingbackVote => v !== undefined);
    return { key: parsed.pingbackkey, siteId: parsed.siteid, votes };
  }
  let fields: Map<string, string> | undefined;
  if (type.includes('application/x-www-form-urlencoded')) fields = formFields(textBody);
  else if (type.includes('multipart/form-data')) fields = multipartFields(body, contentType);
  else return { refused: 'type' };
  if (fields === undefined) return { refused: 'invalid' };
  return {
    key: fields.get('pingbackkey'), siteId: undefined,
    votes: [{ token: fields.get('pingUsername'), success: fields.get('Successful'), reason: fields.get('Reason'), ip: fields.get('VoterIP'), pbId: undefined }],
  };
}

/** Whether `sent` is `key`, in constant time (both hashed first, so their lengths never show). */
export function sameKey(sent: unknown, key: string): boolean {
  if (typeof sent !== 'string' || sent === '') return false;
  const a = createHash('sha256').update(sent).digest();
  const b = createHash('sha256').update(key).digest();
  return timingSafeEqual(a, b);
}

/** An address in one spelling: IPv6 compressed in lower case (via URL), an IPv4-mapped IPv6 as its IPv4, else as given. */
export function canonicalAddress(text: string): string {
  let address = text.trim().toLowerCase();
  if (address.startsWith('[') && address.endsWith(']')) address = address.slice(1, -1);
  if (isIP(address) === 6) {
    try {
      address = new URL(`http://[${address}]/`).hostname.slice(1, -1);
    } catch {
      return address;
    }
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(address);
    if (mapped !== null) return mapped[1]!;
    const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(address);
    if (hex !== null) {
      const high = parseInt(hex[1]!, 16), low = parseInt(hex[2]!, 16);
      return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
    }
  }
  return address;
}

/** Whether two addresses are the same, however each is written (GTOP100_PINGBACK_FROM against the sender). */
export const sameAddress = (a: string, b: string): boolean => canonicalAddress(a) === canonicalAddress(b);

/** GTOP100's "success": only 0 (or "0") is a vote that counted; anything else, or nothing, is not. */
export function countedOf(success: unknown): boolean {
  return success === 0 || (typeof success === 'string' && success.trim() === '0');
}

/** The vote's token as kept: capitals, 16 of A-Z and 0-9, or undefined. */
export function tokenOf(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const token = value.trim().toUpperCase();
  return TOKEN_PATTERN.test(token) ? token : undefined;
}

const reasonOf = (value: unknown): string | null => {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const reason = String(value).replace(/[\x00-\x1f\x7f]+/g, ' ').trim().slice(0, 100);
  return reason === '' ? null : reason;
};
const ipOf = (value: unknown): string | null => (typeof value === 'string' && /^[0-9A-Fa-f.:]{2,45}$/.test(value.trim()) ? value.trim() : null);
const pbIdOf = (value: unknown): number | null => {
  const id = typeof value === 'string' && /^\d{1,10}$/.test(value.trim()) ? Number(value) : value;
  return typeof id === 'number' && Number.isInteger(id) && id > 0 && id <= 2_147_483_647 ? id : null;
};
const logWord = (text: string): string => text.replace(/[^\x21-\x7e]/g, '?').slice(0, 40) || '-';

export async function handlePingback(req: IncomingMessage, res: ServerResponse, address: string, deps: PingbackDeps): Promise<void> {
  const { log } = deps;
  const who = `vote pingback ${address}`;
  if (req.method !== 'POST') return send(res, 405, { error: 'method' }, { Allow: 'POST' });
  const settings = deps.settings();
  if (settings === null) {
    log.info(`${who} off`);
    return refuseUnread(req, res, 503, { error: 'off' });
  }
  if (settings.from.length > 0 && !settings.from.some((allowed) => sameAddress(allowed, address))) {
    log.warn(`${who} refused: not from GTOP100_PINGBACK_FROM`);
    return refuseUnread(req, res, 403, { error: 'from' });
  }
  if (!deps.badKeys.allows(address)) {
    log.info(`${who} too_many`);
    return refuseUnread(req, res, 429, { error: 'too_many' });
  }
  // counted as a wrong try now, before the body is read, and taken back once the key is right: requests sent side by
  // side all count (the final review, 2026-11-26)
  deps.badKeys.add(address);
  const { body, whole } = await readBody(req, PINGBACK_BODY_LIMIT);
  if (!whole || body.length > PINGBACK_BODY_LIMIT) {
    log.warn(`${who} refused: over ${PINGBACK_BODY_LIMIT} bytes`);
    return refuseUnread(req, res, 413, { error: 'size' });
  }
  const read = readPingback(body, String(req.headers['content-type'] ?? ''));
  if ('refused' in read) {
    log.warn(`${who} refused: ${read.refused === 'type' ? `content type ${logWord(String(req.headers['content-type'] ?? 'none'))}` : 'unreadable body'}`);
    return send(res, read.refused === 'type' ? 415 : 400, { error: read.refused });
  }
  if (!sameKey(read.key, settings.pingbackKey)) {
    log.warn(`${who} refused: wrong pingback key`);
    return send(res, 403, { error: 'key' });
  }
  deps.badKeys.release(address);
  if (read.siteId !== undefined && read.siteId !== null && Number(read.siteId) !== settings.siteId) {
    log.warn(`${who} refused: siteid ${logWord(String(read.siteId))} is not ${settings.siteId}`);
    return send(res, 403, { error: 'site' });
  }

  const counts = { counted: 0, repeated: 0, refused: 0, unknown: 0 };
  for (const vote of read.votes) {
    const token = tokenOf(vote.token);
    if (token === undefined) {
      counts.unknown++;
      log.info(`${who} ${logWord(String(vote.token ?? '-')).slice(0, 4)}... unknown (not a vote token)`);
      continue;
    }
    const counted = countedOf(vote.success);
    const reason = reasonOf(vote.reason);
    let result;
    try {
      result = await deps.store.pingback(token, counted, counted ? null : reason, ipOf(vote.ip), pbIdOf(vote.pbId));
    } catch (error) {
      log.warn(`${who} ${token.slice(0, 4)}... not recorded (GTOP100 may send it again): ${message(error)}`);
      return send(res, 503, { error: 'server' });
    }
    const line = `${who} ${token.slice(0, 4)}...`;
    if (result === 1) {
      counts.counted++;
      log.info(`${line} counted`);
    } else if (result === 2) {
      counts.repeated++;
      log.info(`${line} repeat (verified before)`);
    } else if (result === 3) {
      counts.refused++;
      log.info(`${line} not counted by GTOP100: ${reason ?? '-'}`);
    } else {
      counts.unknown++;
      log.info(`${line} unknown token`);
    }
  }
  send(res, 200, { ok: true, ...counts });
}
