// Invite Friends (2026-12-25, docs/superpowers/specs/2026-12-25-invite-friends-design.md): an invite link is the home page
// with `?ref=<code>`. Every site page keeps a code it was opened with in this browser for 30 days (the newest wins), so it
// is still there when the visitor opens the sign-up page, which sends it with the form. The code names an inviter's
// account to the web service and nothing else; it is never shown, and a text that is not a code is never kept.

export const REF_KEY = 'flyffweb.inviteRef';
export const REF_DAYS = 30;
const DAY_MS = 24 * 3600_000;
/** The web service's CODE_PATTERN (apps/web/src/invite/inviteRules.ts): six characters, no 0 O 1 I L. */
const CODE = /^[A-HJKMNP-Z2-9]{6}$/;

/** Keeps `?ref=` of a URL's search text when it is an invite code (any letter case); the newest wins. */
export function rememberRef(search: string, storage: Pick<Storage, 'getItem' | 'setItem'> | null, now: number): void {
  if (storage === null) return;
  let code: string;
  try {
    code = (new URLSearchParams(search).get('ref') ?? '').trim().toUpperCase();
  } catch {
    return;
  }
  if (!CODE.test(code)) return;
  try {
    storage.setItem(REF_KEY, JSON.stringify({ code, at: now }));
  } catch {
    // a browser that keeps nothing: the visitor signs up without an inviter
  }
}

/** The kept code, or '' when there is none or it is over 30 days old. */
export function storedRef(storage: Pick<Storage, 'getItem'> | null, now: number): string {
  if (storage === null) return '';
  try {
    const kept: unknown = JSON.parse(storage.getItem(REF_KEY) ?? 'null');
    if (typeof kept !== 'object' || kept === null) return '';
    const { code, at } = kept as { code?: unknown; at?: unknown };
    if (typeof code !== 'string' || !CODE.test(code) || typeof at !== 'number') return '';
    return now - at <= REF_DAYS * DAY_MS ? code : '';
  } catch {
    return '';
  }
}

/** This browser's local storage, or null when it has none or refuses. */
export function refStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
