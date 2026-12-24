// `POST /api/sign-up` (website spec §3.4), in its steps:
//
// 1. the request: JSON (415), at most 1 KB (413), from the site's own Origin (403), an object whose fields are strings
//    (400 invalid). Only account, password, email, website and ticket are read: `cash` or `authority` never reach the
//    database. 2026-12-25 (Invite Friends): and an optional `ref`, an invite code; one that is not a code is as none;
// 2. the address's attempts: 20 an hour (429 too_many);
// 3. the ticket: signed, 3 s to 30 min old, used once (400 ticket);
// 4. the trap field: filled, answer 201 as if made, make nothing (logged as a bot);
// 5. the rules and the reserved names (400 invalid, with the field);
// 6. the accounts made: 3 an hour from the address (429 too_many), 60 an hour in all (429 paused); while the
//    pre-registration lock is on, PREREG_MAX_ACCOUNTS_PER_IP in all from the address and from the browser's `fw_id`
//    cookie, kept across restarts (429 prereg_limit, with `max`; signUpBook.ts);
// 7. `usp_CreateNewAccount` with the password as the login sends it, `hashPassword`: 1 → 201, 0 → 409 taken, anything
//    else or a database error → 500 server.
//
// One log line per request: `signup <address> <account or -> <result>`. Never the password, the email or the ticket.
// The refusals a flood can repeat (type, size, forbidden, a body that is not a form, past the attempts) go through a
// RefusalLog: the first of a kind each minute, then a count.

import { checkSignUp, hashPassword, normalizeAccount } from '@flyffweb/protocol';
import type { PreregRule } from '@flyffweb/protocol';
import type { AccountStore } from './accountStore';
import type { WebConfig } from './config';
import type { HourlyLimit } from './hourlyLimit';
import { readCode } from './invite/inviteRules';
import type { Logger } from './log';
import type { RefusalLog } from './refusalLog';
import type { SignUpBook } from './signUpBook';
import type { TicketBook } from './ticket';

export const MAX_BODY_BYTES = 1024;
/** The site-wide limit's one key. */
const ALL = 'all';

export interface HttpAnswer { status: number; body: Record<string, unknown> }
export interface SignUpRequest {
  address: string; origin: string | undefined; contentType: string | undefined; body: Buffer;
  /** The browser's `fw_id` cookie, empty when it sent none. */
  browser: string;
  /** 2026-12-25 (Invite Friends): the browser's `fw_inv` cookie (invite/inviteCookie.ts), empty when it sent none. */
  inviteBrowser: string;
}
export interface SignUpDeps {
  config: WebConfig;
  store: AccountStore;
  tickets: TicketBook;
  attempts: HourlyLimit;
  createdByAddress: HourlyLimit;
  createdInAll: HourlyLimit;
  log: Logger;
  /** Where the refusals a flood can repeat go, so that they cannot fill the log. */
  refusals: RefusalLog;
  /** The accounts made, kept on disk, and the pre-registration counts by IP and browser. */
  signUps: SignUpBook;
  /** The pre-registration settings now (the `.env` file). */
  prereg: () => PreregRule;
  /**
   * 2026-12-25 (Invite Friends): links a new account to the inviter whose code the form's `ref` holds. Absent (the
   * feature is not set up) or throwing, the sign-up's answer is the same.
   */
  invite?: (join: { newAccount: string; code: string; address: string; browser: string }) => Promise<void>;
}

const FIELDS = ['account', 'password', 'email', 'website', 'ticket'] as const;
type Form = Record<(typeof FIELDS)[number], string> & { /** The invite code (`ref`), when the form has one that looks like a code. */ ref?: string };

/** A name as a log line can hold it: one word of printable ASCII, at most 32 characters, `-` for none. */
function logName(account: string | undefined): string {
  const name = normalizeAccount(account ?? '').replace(/[^\x21-\x7e]/g, '?').slice(0, 32);
  return name === '' ? '-' : name;
}

/** The fields, when the body is a JSON object whose read fields are strings (missing ones are empty). */
function readForm(body: Buffer): Form | undefined {
  let json: unknown;
  try {
    json = JSON.parse(body.toString('utf8'));
  } catch {
    return undefined;
  }
  if (typeof json !== 'object' || json === null || Array.isArray(json)) return undefined;
  const form = {} as Form;
  for (const name of FIELDS) {
    const value = (json as Record<string, unknown>)[name] ?? '';
    if (typeof value !== 'string') return undefined;
    form[name] = value;
  }
  // 2026-12-25 (Invite Friends): optional, and never a reason to refuse the form, whatever it holds
  const ref = readCode((json as Record<string, unknown>).ref);
  if (ref !== undefined) form.ref = ref;
  return form;
}

export async function handleSignUp(req: SignUpRequest, deps: SignUpDeps): Promise<HttpAnswer> {
  const { address } = req;
  let name = '-';
  const answer = (status: number, body: Record<string, unknown>, result: string): HttpAnswer => {
    deps.log.info(`signup ${address} ${name} ${result}`);
    return { status, body };
  };
  /** An answer a flood can repeat without end (before the attempt is counted, or past the attempts): logged capped. */
  const refuse = (status: number, body: Record<string, unknown>, result: string): HttpAnswer => {
    deps.refusals.note(`signup ${address} ${result}`, `signup ${address} ${name} ${result}`);
    return { status, body };
  };

  if (req.contentType?.toLowerCase().startsWith('application/json') !== true) return refuse(415, { error: 'type' }, 'type');
  if (req.body.length > MAX_BODY_BYTES) return refuse(413, { error: 'size' }, 'size');
  if (req.origin !== deps.config.siteOrigin) return refuse(403, { error: 'forbidden' }, 'forbidden');
  const form = readForm(req.body);
  if (form === undefined) return refuse(400, { error: 'invalid' }, 'invalid');
  name = logName(form.account);

  // every attempt that gets this far counts, whatever comes of it
  if (!deps.attempts.allows(address)) return refuse(429, { error: 'too_many' }, 'too_many');
  deps.attempts.add(address);

  if (deps.tickets.check(form.ticket) !== 'ok') return answer(400, { error: 'ticket' }, 'ticket');
  if (form.website !== '') return answer(201, { ok: true }, 'bot');

  const email = form.email.trim();
  const problem = checkSignUp({ account: form.account, password: form.password, email }, deps.config.reservedNames);
  if (problem !== undefined) return answer(400, { error: 'invalid', field: problem.field }, `invalid:${problem.field}`);

  if (!deps.createdByAddress.allows(address)) return answer(429, { error: 'too_many' }, 'too_many');
  if (!deps.createdInAll.allows(ALL)) return answer(429, { error: 'paused' }, 'paused');
  const { browser } = req;
  const prereg = deps.prereg();
  if (prereg.on && prereg.maxAccounts > 0) {
    const full = deps.signUps.full(address, browser, prereg.maxAccounts);
    if (full !== undefined) return answer(429, { error: 'prereg_limit', max: prereg.maxAccounts }, `prereg_limit:${full}`);
  }

  // The places are taken now, before the database answers: requests sent at once all pass the checks above before
  // any of them is made, so a place counted only afterwards would let every one of them through. One that is not
  // made after all gives its places back.
  deps.createdByAddress.add(address);
  deps.createdInAll.add(ALL);
  if (prereg.on) deps.signUps.reserve(address, browser);
  const giveBack = () => {
    deps.createdByAddress.release(address);
    deps.createdInAll.release(ALL);
    if (prereg.on) deps.signUps.release(address, browser);
  };

  let made: number;
  try {
    made = await deps.store.create(normalizeAccount(form.account), hashPassword(form.password), email);
  } catch (error) {
    giveBack();
    // the database's message, on one line, with nothing of the request's secrets in it
    let message = String((error as Error)?.message ?? error).replace(/[\r\n]+/g, ' ');
    for (const secret of [form.password, email, form.ticket]) if (secret !== '') message = message.split(secret).join('***');
    deps.log.warn(`signup database error: ${message}`);
    return answer(500, { error: 'server' }, 'error');
  }
  if (made === 1) {
    const account = normalizeAccount(form.account);
    deps.signUps.keep({ time: new Date().toISOString(), account, ip: address, browser, prereg: prereg.on });
    if (form.ref !== undefined && deps.invite !== undefined) {
      // the account is made whatever comes of its invite link
      try {
        await deps.invite({ newAccount: account, code: form.ref, address, browser: req.inviteBrowser });
      } catch (error) {
        let message = String((error as Error)?.message ?? error).replace(/[\r\n]+/g, ' ');
        for (const secret of [form.password, email, form.ticket]) if (secret !== '') message = message.split(secret).join('***');
        deps.log.warn(`signup invite link failed for ${name}: ${message}`);
      }
    }
    return answer(201, { ok: true }, 'created');
  }
  giveBack();
  if (made === 0) return answer(409, { error: 'taken' }, 'taken');
  return answer(500, { error: 'server' }, 'error');
}
