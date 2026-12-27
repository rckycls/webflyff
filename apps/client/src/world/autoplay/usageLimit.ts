/**
 * custom (owner 2026-11-17): Auto Play's weekly hours, as the web service counts them per account (apps/web
 * vip/autoPlayUsage.ts): normal 14 h, VIP1 24, VIP2 36, VIP3 48, VIP4 no limit, from Monday 00:00 server time. The game
 * opens the site's account session once its own login is accepted (the lobby hands the typed account and password over,
 * then forgets them), asks the count, and ticks once a minute while the farm bot or Support mode runs. Unknown (no session,
 * the service off or unreachable) holds nothing back: the limit is the server's, and the game plays on without it.
 *
 * 2026-12-27 (owner bug, "APT Capsule not reflecting to autoplay window"): the count was asked for on the site's cookie,
 * which is one for the whole browser and at most 12 hours old. With two accounts in two tabs a tab showed the other
 * account's hours (a capsule used here never showed, Start stayed locked) and its own ticks were refused; after 12 hours
 * in the game, or a restart of the web service, nothing could be asked any more. Now the login hands out a token for
 * this account's hours (apps/web vip/playToken.ts); it is kept for this tab (also across a reload, in the tab's
 * sessionStorage) and sent with every count. Before a sign-in nothing is asked: the cookie may be anyone's.
 */
import { pageSessionStorage } from '../../site/handoff';
import { VipApi } from '../../site/vipApi';

/** `bonusMin`: the Auto Play Time Capsules' time left (owner 2026-12-21), spent after the week's hours; absent from an older web service. */
export interface UsageState { usedMin: number; limitMin: number | null; resetsAt: string; bonusMin?: number }

/** The minutes left to play: the week's hours left plus the capsule time; null with no limit (VIP4). */
export function usageLeftMin(state: UsageState): number | null {
  if (state.limitMin === null) return null;
  return Math.max(0, state.limitMin - state.usedMin) + Math.max(0, state.bonusMin ?? 0);
}

export interface UsageApi {
  /** The site's login with the game's: the account's play token ('' from an older web service), or `undefined` when refused. */
  login(account: string, password: string): Promise<string | undefined>;
  /** The account the site's session (its cookie) is still logged in as, and a play token for it; also takes its CSRF token. */
  session(): Promise<{ account: string; token: string } | undefined>;
  /** `token`: the tab's play token; '' asks on the cookie's session (an older web service). */
  status(token: string): Promise<UsageState | null>;
  /** `ms`: the running time since the last tick (2026-11-18). */
  tick(ms: number, token: string): Promise<UsageState | null>;
}

/** Where the tab keeps its token across a reload. */
export const PLAY_TOKEN_KEY = 'flyffweb.play';
type TabStorage = Pick<Storage, 'getItem' | 'setItem'>;

export class AutoPlayLimit {
  /** The server's count, or null while unknown. */
  state: UsageState | null = null;
  /** This tab's play token; '' on the cookie's session (an older web service); null before a sign-in: nothing is asked. */
  private token: string | null = null;

  constructor(private readonly api: UsageApi, private readonly storage: TabStorage | null = null) {}

  /** The game's login was accepted: the site session with the same account, then the count. A new login starts unknown. */
  async signIn(account: string, password: string): Promise<void> {
    this.token = null;
    this.state = null;
    const token = await this.api.login(account, password);
    if (token === undefined) return;
    this.hold(account, token);
    this.state = await this.api.status(token);
  }

  /**
   * 2026-12-12: the game logged back in after a reload, with no password. The tab's kept token first (2026-12-27); when
   * there is none, or the service does not take it, the site's session, if it is this account's.
   */
  async resume(account: string): Promise<void> {
    const kept = this.kept(account);
    if (kept !== undefined) {
      this.token = kept; // also when no answer came now: the next refresh asks with it again
      this.state = await this.api.status(kept);
      if (this.state !== null) return;
    }
    const session = await this.api.session();
    if (session === undefined || session.account.toLowerCase() !== account.toLowerCase()) return;
    this.hold(account, session.token);
    this.state = await this.api.status(session.token);
  }

  /** Running time (a minute, or the part-minute at a stop); the server answers with the new count. */
  async tick(ms: number): Promise<void> {
    if (this.token === null) return;
    const next = await this.api.tick(ms, this.token);
    if (next !== null) this.state = next;
  }

  /** Minutes left (the week's hours and the capsule time); null when there is no limit or it is not known. */
  leftMin(): number | null {
    return this.state === null ? null : usageLeftMin(this.state);
  }

  /** 2026-12-21: asks the server for the count again (a capsule was used); the old count stays if it does not answer. */
  async refresh(): Promise<void> {
    if (this.token === null) return;
    const next = await this.api.status(this.token);
    if (next !== null) this.state = next;
  }

  /** Takes the token for this tab, and keeps a real one for a reload. */
  private hold(account: string, token: string): void {
    this.token = token;
    if (token === '') return;
    try {
      this.storage?.setItem(PLAY_TOKEN_KEY, JSON.stringify({ account: account.toLowerCase(), token }));
    } catch {
      // storage full or blocked: a reload asks the site's session
    }
  }

  /** The token this tab kept for `account`, if any. */
  private kept(account: string): string | undefined {
    try {
      const value: unknown = JSON.parse(this.storage?.getItem(PLAY_TOKEN_KEY) ?? 'null');
      if (typeof value !== 'object' || value === null) return undefined;
      const { account: owner, token } = value as Record<string, unknown>;
      return owner === account.toLowerCase() && typeof token === 'string' && token !== '' ? token : undefined;
    } catch {
      return undefined;
    }
  }
}

/** The web service's routes, on the site's own session (VipApi keeps the cookie's CSRF token). */
export function siteUsageApi(fetchFn: typeof fetch): UsageApi {
  const site = new VipApi(fetchFn);
  return {
    login: async (account, password) => ((await site.login(account, password)).ok ? site.playToken() : undefined),
    session: async () => {
      const account = await site.session();
      return account === undefined ? undefined : { account, token: site.playToken() };
    },
    status: (token) => site.autoPlayStatus(token),
    tick: (ms, token) => site.autoPlayTick(ms, token),
  };
}

/** The page's one count (the lobby signs it in; every world screen reads and ticks it). */
export const autoPlayLimit = new AutoPlayLimit(siteUsageApi((...args) => globalThis.fetch(...args)), pageSessionStorage());
