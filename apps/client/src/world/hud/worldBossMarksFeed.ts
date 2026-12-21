// custom (owner 2026-12-21): the badge drawer's data. The website answers `GET /api/badges` (apps/web/src/worldBoss.ts) with the
// World Boss Slayers and Hunters and each player's choice (`/badge`); the client asks at start and every 5 min and, with the
// Weekly Champion and Weekly MVP the siege feed already knows (guildCombat/siegeWebApi.ts), works out which badges a player
// owns and which one shows over their name. A badge is display only: the stats of a mark never depend on this.
import type { SiegeWeekly } from '../guildCombat/siegeWebApi';

export type TagBadge = 'weeklyChampion' | 'weeklyMvp' | 'bossSlayer' | 'bossHunter';
/** The words of `/badge`, as the website keeps them. */
export type BadgeChoice = 'slayer' | 'hunter' | 'champion' | 'mvp';

/** The order "auto" shows: the World Boss's first, then the siege's. */
export const BADGE_ORDER: readonly TagBadge[] = ['bossSlayer', 'bossHunter', 'weeklyMvp', 'weeklyChampion'];
export const BADGE_NAMES: Readonly<Record<TagBadge, string>> = {
  bossSlayer: 'World Boss Slayer', bossHunter: 'World Boss Hunter', weeklyMvp: 'Weekly MVP', weeklyChampion: 'Weekly Champion',
};
export const BADGE_NOTES: Readonly<Record<TagBadge, string>> = {
  bossSlayer: 'Struck the last blow of a World Boss: +10 all stats, forever.',
  bossHunter: 'Among the 10 who hurt the last World Boss most: +5 all stats until the next one falls.',
  weeklyMvp: 'The best fighter of last week\'s Guild Siege.',
  weeklyChampion: 'In the guild that won last week\'s Guild Siege.',
};
const CHOICE_OF: Readonly<Record<TagBadge, BadgeChoice>> = { bossSlayer: 'slayer', bossHunter: 'hunter', weeklyMvp: 'mvp', weeklyChampion: 'champion' };
const BADGE_OF: Readonly<Record<BadgeChoice, TagBadge>> = { slayer: 'bossSlayer', hunter: 'bossHunter', mvp: 'weeklyMvp', champion: 'weeklyChampion' };

export const choiceOf = (badge: TagBadge): BadgeChoice => CHOICE_OF[badge];
export const badgeOfChoice = (choice: string): TagBadge | null => (BADGE_OF as Record<string, TagBadge | undefined>)[choice] ?? null;

export interface BadgePlayer { playerId: number; name: string }
export interface BadgePref { playerId: number; choice: string; hidden: boolean }
export interface BadgeAnswer { slayers: BadgePlayer[]; hunters: BadgePlayer[]; prefs: BadgePref[] }

export const BADGES_URL = '/api/badges';
export const BADGES_EVERY_MS = 5 * 60_000;
export const BADGES_TIMEOUT_MS = 3000;

const isPlayers = (v: unknown): v is BadgePlayer[] =>
  Array.isArray(v) && v.every((p) => typeof p === 'object' && p !== null && typeof (p as BadgePlayer).playerId === 'number');
const isPrefs = (v: unknown): v is BadgePref[] =>
  Array.isArray(v) && v.every((p) => typeof p === 'object' && p !== null && typeof (p as BadgePref).playerId === 'number'
    && typeof (p as BadgePref).choice === 'string' && typeof (p as BadgePref).hidden === 'boolean');

/** Whether a parsed body is a well-formed answer: anything else counts as a failed fetch. */
export function isBadgeAnswer(body: unknown): body is BadgeAnswer {
  if (typeof body !== 'object' || body === null) return false;
  const { slayers, hunters, prefs } = body as Record<string, unknown>;
  return isPlayers(slayers) && isPlayers(hunters) && isPrefs(prefs);
}

/** The siege's badges of a player from the weekly answer, regardless of what is shown (a player can be the MVP and in the champion guild). */
export function weeklyBadges(weekly: SiegeWeekly | null, playerId: number, guildId: number, now: number): TagBadge[] {
  if (weekly === null) return [];
  if (weekly.expiresAt !== null) {
    const at = Date.parse(weekly.expiresAt);
    if (!Number.isNaN(at) && now >= at) return [];
  }
  const owned: TagBadge[] = [];
  if (weekly.mvp !== null && weekly.mvp.playerId === playerId) owned.push('weeklyMvp');
  if (weekly.champion !== null && guildId !== 0 && weekly.champion.guildId === guildId) owned.push('weeklyChampion');
  return owned;
}

export interface BadgeFeedOptions {
  fetcher?: (url: string, init?: RequestInit) => Promise<Response>;
  /** A new answer, or the own choice changed: the tags are drawn again. */
  onChange?: () => void;
  timeoutMs?: number;
}

/** Asks for the badges at start and every 5 min (one call in flight, 3 s each; a failure keeps the last good answer). */
export class BadgeFeed {
  private answer: BadgeAnswer = { slayers: [], hunters: [], prefs: [] };
  private readonly own = new Map<number, BadgePref>();
  private interval: ReturnType<typeof setInterval> | undefined;
  private running = false;
  private inFlight = false;

  constructor(private readonly options: BadgeFeedOptions = {}) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    void this.fetchOnce();
    this.interval = setInterval(() => { void this.fetchOnce(); }, BADGES_EVERY_MS);
  }

  stop(): void {
    this.running = false;
    if (this.interval !== undefined) clearInterval(this.interval);
    this.interval = undefined;
  }

  /** Asks now (after a World Boss fell, or a choice was made). */
  refresh(): void { void this.fetchOnce(); }

  /** The own choice at once, before the website's answer has caught up (it is read from the World's file within 10 s + 5 min). */
  setOwn(pref: BadgePref): void {
    this.own.set(pref.playerId, pref);
    this.options.onChange?.();
  }

  pref(playerId: number): BadgePref | null {
    return this.own.get(playerId) ?? this.answer.prefs.find((p) => p.playerId === playerId) ?? null;
  }

  /** The World Boss badges a player owns. */
  boss(playerId: number): TagBadge[] {
    const owned: TagBadge[] = [];
    if (this.answer.slayers.some((p) => p.playerId === playerId)) owned.push('bossSlayer');
    if (this.answer.hunters.some((p) => p.playerId === playerId)) owned.push('bossHunter');
    return owned;
  }

  private async fetchOnce(): Promise<void> {
    if (this.inFlight) return;
    this.inFlight = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.options.timeoutMs ?? BADGES_TIMEOUT_MS);
    try {
      const fetcher = this.options.fetcher ?? ((url, init) => fetch(url, init));
      const response = await fetcher(BADGES_URL, { signal: controller.signal });
      if (!response.ok) return;
      const body: unknown = await response.json();
      if (!isBadgeAnswer(body) || !this.running) return;
      const changed = JSON.stringify(body) !== JSON.stringify(this.answer);
      this.answer = body;
      for (const p of body.prefs) this.own.delete(p.playerId); // the website has caught up with it
      if (changed) this.options.onChange?.();
    } catch {
      // keep the last good answer
    } finally {
      clearTimeout(timer);
      this.inFlight = false;
    }
  }
}

/** Every badge a player owns, in `BADGE_ORDER`. */
export function ownedBadges(feed: BadgeFeed, weekly: SiegeWeekly | null, playerId: number, guildId: number, now: number): TagBadge[] {
  const owned = new Set<TagBadge>([...feed.boss(playerId), ...weeklyBadges(weekly, playerId, guildId, now)]);
  return BADGE_ORDER.filter((b) => owned.has(b));
}

/** The badge over a player's name: their choice when they own it, else the best they own; none when they hid it or own none. */
export function shownBadge(feed: BadgeFeed, weekly: SiegeWeekly | null, playerId: number, guildId: number, now: number): TagBadge | null {
  const owned = ownedBadges(feed, weekly, playerId, guildId, now);
  if (owned.length === 0) return null;
  const pref = feed.pref(playerId);
  if (pref?.hidden === true) return null;
  const chosen = pref === null ? null : badgeOfChoice(pref.choice);
  return chosen !== null && owned.includes(chosen) ? chosen : owned[0]!;
}
