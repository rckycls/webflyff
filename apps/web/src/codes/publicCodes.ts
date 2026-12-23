// custom (owner 2026-12-22, "Put page for codes that is still active to use for everyone"): GET /api/codes/public, what the
// site's Codes page shows. Only codes for everyone (kind E) that are on, not ended and not used up (usp_WebCodePublic);
// a listed-accounts or one-use code never. Public, no session; the database is asked at most once in 30 seconds.

import type { CodeSiteStore, PublicCode } from './codeStore';

export const PUBLIC_CODES_TTL_MS = 30_000;

export interface PublicCodeCard {
  key: string; label: string; vipLevel: number; vipDays: number; expiresAt: string;
  /** How many more accounts can use it; null for no limit. */
  usesLeft: number | null;
  bound: boolean;
  items: Array<{ name: string; count: number }>;
}
export interface PublicCodesAnswer { codes: PublicCodeCard[] }

export function publicCodesView(
  store: Pick<CodeSiteStore, 'publicCodes'>, itemName: (id: number) => string | undefined, now: () => number = Date.now,
): () => Promise<PublicCodesAnswer> {
  let kept: { codes: PublicCode[]; at: number } | undefined;
  return async () => {
    if (kept === undefined || now() - kept.at > PUBLIC_CODES_TTL_MS) kept = { codes: await store.publicCodes(), at: now() };
    return {
      // a code that ended since the list was read is left out
      codes: kept.codes.filter((c) => Date.parse(c.expiresAt) > now()).map((c) => ({
        key: c.key, label: c.label, vipLevel: c.vipLevel, vipDays: c.vipDays, expiresAt: c.expiresAt,
        usesLeft: c.maxUses === null ? null : Math.max(0, c.maxUses - c.uses), bound: c.bound,
        items: c.items.map((i) => ({ name: itemName(i.itemId) ?? 'A special item', count: i.count })),
      })),
    };
  };
}
