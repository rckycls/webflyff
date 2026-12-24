// Invite Friends (2026-12-25): the browser id that tells an inviter's own browser from a friend's. The sign-up's `fw_id`
// cookie cannot do it: it is sent only to /api/sign-up (the pre-registration cap, signUpBook.ts) and stays as it is. This
// one, `fw_inv`, goes to every /api call, so both the panel (the inviter) and the sign-up (the new account) send it. A
// random id, HttpOnly: no page script reads or changes it. It names a browser, never a person or an account.

import { randomBytes } from 'node:crypto';

export const INVITE_COOKIE = 'fw_inv';
const INVITE_ID = /^[A-Za-z0-9_-]{22}$/;
/** 400 days, the most browsers keep a cookie. */
const INVITE_COOKIE_SECONDS = 400 * 24 * 3600;

/** The cookie's id, or '' when the browser sent none (or one the service never gives). */
export function inviteBrowserOf(cookieHeader: string | undefined): string {
  for (const part of (cookieHeader ?? '').split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0 || part.slice(0, eq).trim() !== INVITE_COOKIE) continue;
    const value = part.slice(eq + 1).trim();
    if (INVITE_ID.test(value)) return value;
  }
  return '';
}

/** A new random id and the Set-Cookie value that gives it to the browser. */
export function newInviteCookie(secure: boolean): { id: string; header: string } {
  const id = randomBytes(16).toString('base64url');
  return { id, header: `${INVITE_COOKIE}=${id}; Path=/api; Max-Age=${INVITE_COOKIE_SECONDS}; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}` };
}
