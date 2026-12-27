// custom (owner bug 2026-12-27, "APT Capsule not reflecting to autoplay window"): a game tab's own pass for Auto Play's
// hours. The site's session is a cookie, one for the whole browser, at most 12 hours old and gone when the service
// restarts; the game asked for its hours with it. So with two accounts in two tabs a tab was shown the other account's
// hours and its own ticks were refused, and after 12 hours in the game (or a restart of the service) the window could not
// ask any more: a used capsule's time never showed, and Start stayed locked.
//
// The login (and the session answer) now also hand out this token; the game keeps it for its tab and sends it with
// `GET /api/autoplay` and `POST /api/autoplay/tick` (siteVip.ts). It is the account, the time it runs out and an HMAC of
// both, so nothing is kept here and it lives through a restart. It opens nothing but one account's Auto Play hours.

import { createHmac, timingSafeEqual } from 'node:crypto';

/** A token is good this long (ms): far longer than anyone stays in the game without a new login. */
export const PLAY_TOKEN_MS = 30 * 86_400_000;
/** The header the game sends it in. */
export const PLAY_TOKEN_HEADER = 'x-play-token';
const MAX_LENGTH = 256;

export class PlayTokens {
  private readonly key: Buffer;

  /** `secret`: the service's own (config `ticketSecret`); the key here is derived from it, so no ticket is a token. */
  constructor(secret: string, private readonly now: () => number, private readonly lifeMs = PLAY_TOKEN_MS) {
    this.key = createHmac('sha256', secret).update('flyffweb auto play token v1').digest();
  }

  private mark(body: string): Buffer {
    return createHmac('sha256', this.key).update(body).digest();
  }

  issue(account: string): string {
    const body = `${Buffer.from(account, 'utf8').toString('base64url')}.${(this.now() + this.lifeMs).toString(36)}`;
    return `${body}.${this.mark(body).toString('base64url')}`;
  }

  /** The account a good token was made for; `undefined` for one that is changed, run out or no token at all. */
  read(token: string): string | undefined {
    if (token.length > MAX_LENGTH) return undefined;
    const parts = token.split('.');
    if (parts.length !== 3) return undefined;
    const [account, until, mark] = parts as [string, string, string];
    if (!/^[0-9a-z]{1,12}$/.test(until)) return undefined;
    const given = Buffer.from(mark, 'base64url'), wanted = this.mark(`${account}.${until}`);
    if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return undefined;
    if (this.now() >= parseInt(until, 36)) return undefined;
    const name = Buffer.from(account, 'base64url').toString('utf8');
    return name === '' ? undefined : name;
  }
}
