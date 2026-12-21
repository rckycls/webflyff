/**
 * custom (owner 2026-11-17): Auto Play's weekly hours, as the web service counts them per account (apps/web
 * vip/autoPlayUsage.ts): normal 14 h, VIP1 24, VIP2 36, VIP3 48, VIP4 no limit, from Monday 00:00 server time. The game
 * opens the site's account session once its own login is accepted (the lobby hands the typed account and password over,
 * then forgets them), asks the count, and ticks once a minute while the farm bot or Support mode runs. Unknown (no session,
 * the service off or unreachable) holds nothing back: the limit is the server's, and the game plays on without it.
 */
import { VipApi } from '../../site/vipApi';

/** `bonusMin`: the Auto Play Time Capsules' time left (owner 2026-12-21), spent after the week's hours; absent from an older web service. */
export interface UsageState { usedMin: number; limitMin: number | null; resetsAt: string; bonusMin?: number }

/** The minutes left to play: the week's hours left plus the capsule time; null with no limit (VIP4). */
export function usageLeftMin(state: UsageState): number | null {
  if (state.limitMin === null) return null;
  return Math.max(0, state.limitMin - state.usedMin) + Math.max(0, state.bonusMin ?? 0);
}

export interface UsageApi {
  login(account: string, password: string): Promise<boolean>;
  /** The account the site's session (its cookie) is still logged in as; also takes its token for `tick`. */
  session(): Promise<string | undefined>;
  status(): Promise<UsageState | null>;
  /** `ms`: the running time since the last tick (2026-11-18). */
  tick(ms: number): Promise<UsageState | null>;
}

export class AutoPlayLimit {
  /** The server's count, or null while unknown. */
  state: UsageState | null = null;

  constructor(private readonly api: UsageApi) {}

  /** The game's login was accepted: the site session with the same account, then the count. */
  async signIn(account: string, password: string): Promise<void> {
    if (!(await this.api.login(account, password))) return;
    this.state = await this.api.status();
  }

  /** 2026-12-12: the game logged back in after a reload, with no password: the site's session, if it is this account's. */
  async resume(account: string): Promise<void> {
    if ((await this.api.session())?.toLowerCase() !== account.toLowerCase()) return;
    this.state = await this.api.status();
  }

  /** Running time (a minute, or the part-minute at a stop); the server answers with the new count. */
  async tick(ms: number): Promise<void> {
    const next = await this.api.tick(ms);
    if (next !== null) this.state = next;
  }

  /** Minutes left (the week's hours and the capsule time); null when there is no limit or it is not known. */
  leftMin(): number | null {
    return this.state === null ? null : usageLeftMin(this.state);
  }

  /** 2026-12-21: asks the server for the count again (a capsule was used); the old count stays if it does not answer. */
  async refresh(): Promise<void> {
    const next = await this.api.status();
    if (next !== null) this.state = next;
  }
}

/** The web service's routes, on the site's own session (VipApi keeps the cookie's CSRF token). */
export function siteUsageApi(fetchFn: typeof fetch): UsageApi {
  const site = new VipApi(fetchFn);
  return {
    login: async (account, password) => (await site.login(account, password)).ok,
    session: () => site.session(),
    status: () => site.autoPlayStatus(),
    tick: (ms) => site.autoPlayTick(ms),
  };
}

/** The page's one count (the lobby signs it in; every world screen reads and ticks it). */
export const autoPlayLimit = new AutoPlayLimit(siteUsageApi((...args) => globalThis.fetch(...args)));
