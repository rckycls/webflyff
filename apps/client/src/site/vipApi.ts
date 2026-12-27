// The Support / VIP page's calls to the web service (apps/web/src/vip/siteVip.ts): the player's session, the page's
// data, the login, and a request with its receipt. Every POST carries the session's CSRF token in X-Site-Token.

import type { GiftStatus } from './vipPerks';

/** USD for everyone; PHP (pesos) for players in the Philippines, on tiers that have a peso price. */
export type Currency = 'USD' | 'PHP';
/**
 * `pricePhpCents`: the peso price in centavos, or `null` for US$ only. 2026-11-19 (VIP perks): `autoPlayHours`, the
 * tier's Auto Play hours a week (null: no limit).
 */
export interface VipTier { level: number; name: string; priceCents: number; pricePhpCents: number | null; autoPlayHours?: number | null }
export interface PayQr { id: number; label: string; accountName: string; note: string; image: string }
export type VipStatus = 'P' | 'A' | 'R';
/** `priceCents` is in `currency`; `receipt` is `null` once a rejected request's picture was deleted. */
export interface MyRequest {
  id: number; level: number; name: string | null; currency: Currency; priceCents: number; reference: string; status: VipStatus;
  reason: string | null; createdAt: string; decidedAt: string | null; vipEndsAt: string | null; receipt: string | null;
}
export interface VipNow { level: number; name: string | null; endsAt: string }
/** 2026-11-19 (VIP perks): `gift`, the latest gift box (vipPerks.ts GiftStatus). */
export interface Me { account: string; vip: VipNow | null; requests: MyRequest[]; gift?: GiftStatus | null }
export interface VipPageData { tiers: VipTier[]; qrs: PayQr[]; maxPending: number; me?: Me }

// 2026-11-20 (redeem codes): the code routes' answers (apps/web/src/codes/siteCodes.ts)
export interface VipLive { level: number; endsAt: string }
/** `bound` (owner 2026-11-20): the items come bound to the character (the game's binds flag: no trade). */
export interface CodeOfferView {
  codeId: number; label: string; vipLevel: number; vipDays: number; expiresAt: string; items: Array<{ itemId: number; count: number }>; bound: boolean;
}
export interface CodeCheckView { offer: CodeOfferView; vip: VipLive | null; replaces: boolean }
export interface CodeRedeemView { useId: number; offer: CodeOfferView; vip: VipLive | null; repeat: boolean }

/** The code refusals, each with its own message in the game (world/codes/codeRedeemer.ts). */
export type CodeError = 'format' | 'unknown' | 'expired' | 'inactive' | 'claimed' | 'key_used' | 'mine' | 'not_listed' | 'lower_vip' | 'confirm' | 'character';
const CODE_ERRORS: readonly CodeError[] = ['format', 'unknown', 'expired', 'inactive', 'claimed', 'key_used', 'mine', 'not_listed', 'lower_vip', 'confirm', 'character'];

// 2026-11-26 (GTOP100 daily vote): the vote routes' answers (apps/web/src/vote/siteVote.ts)
export type VoteStateName = 'off' | 'vote' | 'pending' | 'delayed' | 'failed' | 'ready' | 'cooldown';
const VOTE_STATES: readonly VoteStateName[] = ['off', 'vote', 'pending', 'delayed', 'failed', 'ready', 'cooldown'];
export interface VoteStatusView {
  state: VoteStateName;
  /** The open vote's token (GTOP100's pingUsername), or null. */
  token: string | null;
  nextAt: string | null;
  /** Seconds until nextAt, on the server's clock. */
  waitSec: number;
  verified: boolean;
  reason: string | null;
  reward: Array<{ itemId: number; count: number }>;
  cooldownHours: number;
}
export interface VoteClaimView { claimId: number; repeat: boolean; nextAt: string; waitSec: number }
/** The vote refusals (world/vote/voteFlow.ts says each). */
export type VoteError = 'not_verified' | 'cooldown';

// custom (owner 2026-11-28, Quiz Event): the quiz routes' answers (apps/web/src/quiz/; the contract of
// docs/superpowers/specs/2026-11-28-quiz-event-design.md "API"). Times are epoch ms on the SERVER's clock; `*InMs` are
// counted from the moment the server answered.
export type QuizEventStatus = 'scheduled' | 'open' | 'running' | 'done' | 'cancelled' | 'missed';
export type QuizParticipantStatus = 'active' | 'out' | 'winner';
export type QuizOutReason = 'wrong' | 'timeout';
export type QuizAnnouncementKind = 'soon' | 'end' | 'cancel' | 'missed';
export type QuizChoices = [string, string, string, string];
export type QuizChoiceIndex = 0 | 1 | 2 | 3;
export interface QuizQuestion { position: number; text: string; choices: QuizChoices }
export interface QuizEventView {
  id: number; status: QuizEventStatus; label: string; announceAt: number; startAt: number; quizStartsAt: number | null;
  /** Humans and bots. */
  registered: number;
  humanWinners: number | null;
  endedAt: number | null;
}
/** GET /api/quiz/public: `event` is the open or running one, or the last ended one for 10 minutes. */
export interface QuizPublicView {
  serverNow: number;
  enabled: boolean;
  /** 'HH:MM' in Manila time (UTC+8). */
  schedule: Array<{ time: string; label: string }>;
  event: QuizEventView | null;
  /** Those of the last 30 minutes. */
  announcements: Array<{ id: number; kind: QuizAnnouncementKind; text: string; at: number }>;
}
/**
 * POST /api/quiz/me. `question` only once the current one is open; `out` only for a player who is out, its `rightChoice`
 * and `explanation` both null while somebody may still answer that question (the server holds them; asked again).
 */
export interface QuizMeView {
  eventId: number; joined: boolean; status: 'none' | QuizParticipantStatus; position: number; total: number;
  opensInMs: number | null; deadlineInMs: number | null;
  question: QuizQuestion | null;
  out: null | { reason: QuizOutReason; position: number; rightChoice: QuizChoiceIndex | null; explanation: string | null };
  character: string | null; rewardId: number | null;
}
/** POST /api/quiz/join's 200. */
export interface QuizJoinResult { joined: true; repeat: boolean; registered: number }
/** POST /api/quiz/answer's 200: the server's verdict, never the game's (the key held as in QuizMeView's `out`). */
export type QuizAnswerResult =
  | { result: 'right'; nextInMs: number; position: number }
  | { result: 'winner'; rewardId: number | null }
  | { result: 'wrong' | 'timeout'; rightChoice: QuizChoiceIndex | null; explanation: string | null };
/** The quiz refusals (409): join's `closed` and `started`, answer's four. */
export type QuizError = 'closed' | 'started' | 'answered' | 'position' | 'not_active' | 'not_running';
const QUIZ_ERRORS: readonly QuizError[] = ['closed', 'started', 'answered', 'position', 'not_active', 'not_running'];

// custom (owner 2026-12-23, VIP Drops): the web service's vipdrops/siteDrops.ts
/** `rarity` 1 common, 2 uncommon, 3 rare; 0 (a drop's only): a GM sent it. */
export interface DropItemView { itemId: number; count: number; rarity: number }
export interface DropView extends DropItemView { id: number; claimed: boolean; leftSec: number }
/** `vip` the live VIP level (0 none); `random` whether random drops are on; `nextSec` to the next one (null: no time yet). */
export interface DropsStateView { vip: number; perDay: number; random: boolean; nextSec: number | null; drops: DropView[]; pool: DropItemView[] }
export interface DropClaimView { repeat: boolean }
/** `target` 0 every VIP, 1-4 that level, 9 the player `name`. */
export interface DropSendView { target: number; name: string | null; itemId: number; count: number; sentTo: number; claimed: number; at: string }
/** The GM Panel's tab: `vips` the live VIPs of level 1 to 4; `sentTo` how many the send just made went to. */
export interface DropGmView { perDay: number; vips: number[]; pool: DropItemView[]; sends: DropSendView[]; sentTo: number | null }
export type DropGmOp =
  | { op: 'list' } | { op: 'perDay'; perDay: number } | { op: 'add'; itemId: number; count: number; rarity: number } | { op: 'remove'; itemId: number }
  | { op: 'send'; target: number; name?: string; itemId: number; count: number; requestId: string };
/** The refusals: a claim's `gone` and `no_vip`, the GM Panel's four. */
export type DropError = 'gone' | 'no_vip' | 'not_gm' | 'full' | 'no_player' | 'nobody';
const DROP_ERRORS: readonly DropError[] = ['gone', 'no_vip', 'not_gm', 'full', 'no_player', 'nobody'];
const rows = (value: unknown): Array<Record<string, unknown>> => (Array.isArray(value) ? value as Array<Record<string, unknown>> : []);
const readDropItem = (r: Record<string, unknown>): DropItemView => ({ itemId: Number(r.itemId), count: Number(r.count), rarity: Number(r.rarity ?? 0) });

// 2026-12-25 (Invite Friends): the panel's state and a claim's answer (apps/web/src/invite/siteInvite.ts)
export interface InviteStatusView {
  on: boolean; code: string; shareClaimed: boolean; welcome: 'none' | 'open' | 'claimed';
  invited: number; reached: number; paidThisWeek: number; claimable: number;
  perWeek: number; level: number; hasCharacter: boolean;
}
export type InviteClaimKind = 'share' | 'welcome' | 'friend';
export interface InviteClaimView { claimId: number; repeat: boolean }
/** A claim's refusals (`character` is the codes' too). */
export type InviteError = 'nothing' | 'limit' | 'no_character';
const INVITE_ERRORS: readonly InviteError[] = ['nothing', 'limit', 'no_character'];
const INVITE_CODE = /^[A-HJKMNP-Z2-9]{6}$/;
const count = (value: unknown): number => Math.max(0, Math.floor(Number(value ?? 0)) || 0);

/** The status answer; off, or a code that is not one: a view that is off with nothing in it. */
function readInviteStatus(b: Record<string, unknown>): InviteStatusView {
  const code = typeof b.code === 'string' && INVITE_CODE.test(b.code) ? b.code : '';
  if (b.on !== true || code === '') {
    return { on: false, code: '', shareClaimed: false, welcome: 'none', invited: 0, reached: 0, paidThisWeek: 0, claimable: 0, perWeek: 0, level: 0, hasCharacter: false };
  }
  return {
    on: true, code, shareClaimed: b.shareClaimed === true, welcome: b.welcome === 'open' || b.welcome === 'claimed' ? b.welcome : 'none',
    invited: count(b.invited), reached: count(b.reached), paidThisWeek: count(b.paidThisWeek), claimable: count(b.claimable),
    perWeek: count(b.perWeek), level: count(b.level), hasCharacter: b.hasCharacter === true,
  };
}

export type VipError =
  | 'off' | 'wrong' | 'banned' | 'too_many' | 'session' | 'forbidden' | 'invalid' | 'size' | 'reference' | 'repeat' | 'slow_down'
  | 'server' | 'unreachable' | CodeError | VoteError | QuizError | DropError | InviteError;
/**
 * A refusal keeps the code's `offer` and the account's live `vip` when the answer has them (a code refusal), and the
 * vote's `waitSec` (2026-11-26).
 */
export type Answer<T> = { ok: true; value: T } | { ok: false; error: VipError; field?: string; max?: number; offer?: CodeOfferView | null; vip?: VipLive | null; waitSec?: number };

const NAMED: readonly VipError[] = ['off', 'wrong', 'banned', 'too_many', 'session', 'forbidden', 'invalid', 'size', 'reference', 'repeat', 'slow_down', 'server', ...CODE_ERRORS, 'not_verified', 'cooldown', ...QUIZ_ERRORS, ...DROP_ERRORS, ...INVITE_ERRORS];

async function bodyOf(response: Response): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await response.json();
    return typeof body === 'object' && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const record = (value: unknown): Record<string, unknown> | null =>
  (typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null);

/** A code's offer from an answer, or null. */
function readOffer(value: unknown): CodeOfferView | null {
  const o = record(value);
  if (o === null) return null;
  const items = Array.isArray(o.items) ? o.items.map(record).filter((i): i is Record<string, unknown> => i !== null) : [];
  return {
    codeId: Number(o.codeId ?? 0), label: String(o.label ?? ''), vipLevel: Number(o.vipLevel ?? 0), vipDays: Number(o.vipDays ?? 0),
    expiresAt: String(o.expiresAt ?? ''), items: items.map((i) => ({ itemId: Number(i.itemId ?? 0), count: Number(i.count ?? 0) })),
    bound: o.bound === true,
  };
}

/** A live VIP from an answer, or null. */
function readLive(value: unknown): VipLive | null {
  const v = record(value);
  return v === null || !(Number(v.level) > 0) ? null : { level: Number(v.level), endsAt: String(v.endsAt ?? '') };
}

/** A refusal by the body's `{error, field, max}`; an unnamed one is `server`. */
async function refusal(response: Response): Promise<{ ok: false; error: VipError; field?: string; max?: number; offer?: CodeOfferView | null; vip?: VipLive | null; waitSec?: number }> {
  const { error, field, max, offer, vip, waitSec } = await bodyOf(response);
  const named = NAMED.find((e) => e === error) ?? (response.status === 403 ? 'forbidden' : 'server');
  return {
    ok: false, error: named,
    ...(typeof field === 'string' ? { field } : {}),
    ...(typeof max === 'number' ? { max } : {}),
    ...(offer !== undefined ? { offer: readOffer(offer) } : {}),
    ...(vip !== undefined ? { vip: readLive(vip) } : {}),
    ...(typeof waitSec === 'number' ? { waitSec } : {}),
  };
}

/** 2026-11-26: the vote's status answer; an unknown state is `off` (nothing is claimed on it). */
function readVoteStatus(b: Record<string, unknown>): VoteStatusView {
  const state = VOTE_STATES.find((s) => s === b.state) ?? 'off';
  const token = typeof b.token === 'string' && /^[A-Z0-9]{16}$/.test(b.token) ? b.token : null;
  const reward = Array.isArray(b.reward) ? b.reward.map(record).filter((r): r is Record<string, unknown> => r !== null) : [];
  return {
    state, token, nextAt: typeof b.nextAt === 'string' ? b.nextAt : null,
    waitSec: Math.max(0, Number(b.waitSec ?? 0) || 0), verified: b.verified === true,
    reason: typeof b.reason === 'string' ? b.reason.slice(0, 100) : null,
    reward: reward.map((r) => ({ itemId: Number(r.itemId ?? 0), count: Number(r.count ?? 0) })).filter((r) => r.itemId > 0 && r.count > 0),
    cooldownHours: Number(b.cooldownHours ?? 24) || 24,
  };
}

// custom (owner 2026-11-28, Quiz Event): the quiz answers read as the contract writes them; anything off is dropped
const QUIZ_EVENT_STATUSES: readonly QuizEventStatus[] = ['scheduled', 'open', 'running', 'done', 'cancelled', 'missed'];
const QUIZ_KINDS: readonly QuizAnnouncementKind[] = ['soon', 'end', 'cancel', 'missed'];
const num = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
const numOrNull = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
/** A shown index 0-3, or null (never a guessed 0: the game shows no right answer the server did not give). */
const choiceIndex = (value: unknown): QuizChoiceIndex | null => (value === 0 || value === 1 || value === 2 || value === 3 ? value : null);

function readQuizQuestion(value: unknown): QuizQuestion | null {
  const q = record(value);
  if (q === null || !Array.isArray(q.choices) || q.choices.length !== 4) return null;
  return { position: num(q.position), text: String(q.text ?? ''), choices: q.choices.map((c) => String(c ?? '')) as QuizChoices };
}

function readQuizPublic(b: Record<string, unknown>): QuizPublicView {
  const e = record(b.event);
  const status = e === null ? undefined : QUIZ_EVENT_STATUSES.find((s) => s === e.status);
  const schedule = Array.isArray(b.schedule) ? b.schedule.map(record).filter((s): s is Record<string, unknown> => s !== null) : [];
  const said = Array.isArray(b.announcements) ? b.announcements.map(record).filter((a): a is Record<string, unknown> => a !== null) : [];
  return {
    serverNow: num(b.serverNow), enabled: b.enabled === true,
    schedule: schedule.filter((s) => typeof s.time === 'string' && /^\d{2}:\d{2}$/.test(s.time)).map((s) => ({ time: String(s.time), label: String(s.label ?? '') })),
    event: e === null || status === undefined ? null : {
      id: num(e.id), status, label: String(e.label ?? ''), announceAt: num(e.announceAt), startAt: num(e.startAt),
      quizStartsAt: numOrNull(e.quizStartsAt), registered: num(e.registered), humanWinners: numOrNull(e.humanWinners), endedAt: numOrNull(e.endedAt),
    },
    announcements: said.flatMap((a) => {
      const kind = QUIZ_KINDS.find((k) => k === a.kind);
      return kind === undefined || typeof a.text !== 'string' ? [] : [{ id: num(a.id), kind, text: a.text, at: num(a.at) }];
    }),
  };
}

/**
 * The right choice and its explanation as the server gave them: both null while it holds them, else a shown index 0-3
 * and its text; undefined for anything else (a right choice that is not one, missing, or null with an explanation).
 */
function readKey(rightChoice: unknown, explanation: unknown): { rightChoice: QuizChoiceIndex | null; explanation: string | null } | undefined {
  if (rightChoice === null) return explanation === null ? { rightChoice: null, explanation: null } : undefined;
  const index = choiceIndex(rightChoice);
  return index === null ? undefined : { rightChoice: index, explanation: String(explanation ?? '') };
}

/** A player's verdict as the server gave it, or null when it is not one (an unknown reason, a right choice that is not one). */
function readQuizOut(value: unknown): QuizMeView['out'] | null {
  const out = record(value);
  const key = out === null ? undefined : readKey(out.rightChoice, out.explanation);
  if (out === null || (out.reason !== 'wrong' && out.reason !== 'timeout') || key === undefined) return null;
  return { reason: out.reason, position: num(out.position), ...key };
}

/** `me`, or null for an answer that is not one (an unknown status, an `out` that is not the server's verdict). */
function readQuizMe(b: Record<string, unknown>): QuizMeView | null {
  const status = b.status === 'none' || b.status === 'active' || b.status === 'out' || b.status === 'winner' ? b.status : null;
  const out = b.out === null || b.out === undefined ? null : readQuizOut(b.out);
  if (status === null || (b.out !== null && b.out !== undefined && out === null) || (status === 'out' && out === null)) return null;
  return {
    eventId: num(b.eventId), joined: b.joined === true, status, position: num(b.position), total: num(b.total),
    opensInMs: numOrNull(b.opensInMs), deadlineInMs: numOrNull(b.deadlineInMs), question: readQuizQuestion(b.question),
    out, character: typeof b.character === 'string' ? b.character : null, rewardId: numOrNull(b.rewardId),
  };
}

/** An answer's verdict, or null for one that is not the contract's (never turned into a made-up Time's Up). */
function readQuizAnswer(b: Record<string, unknown>): QuizAnswerResult | null {
  if (b.result === 'right') {
    const nextInMs = numOrNull(b.nextInMs);
    const position = numOrNull(b.position);
    return nextInMs === null || position === null ? null : { result: 'right', nextInMs, position };
  }
  if (b.result === 'winner') return { result: 'winner', rewardId: numOrNull(b.rewardId) };
  const key = readKey(b.rightChoice, b.explanation);
  if ((b.result !== 'wrong' && b.result !== 'timeout') || key === undefined) return null;
  return { result: b.result, ...key };
}

/** A 200 the reader could not take is a refusal (`server`): the game reads `me` again, never a verdict of its own. */
function readable<T>(answer: Answer<T | null>): Answer<T> {
  if (!answer.ok) return answer;
  return answer.value === null ? { ok: false, error: 'server' } : { ok: true, value: answer.value };
}

/** A price as the page shows it: $2, $4.50, ₱115, ₱1,150. */
export function priceText(cents: number, currency: Currency = 'USD'): string {
  const amount = (cents / 100).toLocaleString('en-US', { minimumFractionDigits: cents % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 });
  return `${currency === 'PHP' ? '₱' : '$'}${amount}`;
}

/**
 * The currency of the player's country, as the browser tells it without asking: the Philippines' time zone, or a
 * language of the Philippines (en-PH, fil-PH...), gives pesos; anywhere else, US dollars.
 */
export function countryCurrency(timeZone: string | undefined, languages: readonly string[]): Currency {
  if (timeZone === 'Asia/Manila') return 'PHP';
  return languages.some((language) => /-PH$/i.test(language)) ? 'PHP' : 'USD';
}

/** What a tier costs in `currency`: its peso price when it has one, else its dollar price. */
export function tierPrice(tier: VipTier, currency: Currency): { cents: number; currency: Currency } {
  return currency === 'PHP' && tier.pricePhpCents !== null ? { cents: tier.pricePhpCents, currency: 'PHP' } : { cents: tier.priceCents, currency: 'USD' };
}

/** custom (owner 2026-11-17): the answer of /api/autoplay. */
function readUsage(b: Record<string, unknown>): { usedMin: number; limitMin: number | null; resetsAt: string; bonusMin: number } {
  return {
    usedMin: Number(b.usedMin ?? 0), limitMin: b.limitMin === null || b.limitMin === undefined ? null : Number(b.limitMin), resetsAt: String(b.resetsAt ?? ''),
    bonusMin: Math.max(0, Number(b.bonusMin ?? 0) || 0), // 2026-12-21: the capsule time left
  };
}

export class VipApi {
  private csrf = '';
  /** 2026-12-27 (owner bug): the `play` of the last login or session answer: the Auto Play token of that account ('' from an older web service). */
  private play = '';

  constructor(private readonly fetchFn: typeof fetch, private readonly newId: () => string = () => crypto.randomUUID()) {}

  private async call<T>(url: string, init: RequestInit, read: (body: Record<string, unknown>) => T): Promise<Answer<T>> {
    let response: Response;
    try {
      response = await this.fetchFn(url, { cache: 'no-store', credentials: 'same-origin', ...init });
    } catch {
      return { ok: false, error: 'unreachable' };
    }
    if (!response.ok) return refusal(response);
    return { ok: true, value: read(await bodyOf(response)) };
  }

  private post<T>(url: string, body: unknown, read: (body: Record<string, unknown>) => T, headers: Record<string, string> = {}): Promise<Answer<T>> {
    return this.call(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Site-Token': this.csrf, ...headers }, body: JSON.stringify(body),
    }, read);
  }

  /** The logged-in account, or `undefined` (also keeps the session's token for the POSTs). */
  async session(): Promise<string | undefined> {
    const answer = await this.call('/api/account/session', {}, (b) => ({ account: String(b.account ?? ''), csrf: String(b.csrf ?? ''), play: String(b.play ?? '') }));
    if (!answer.ok) return undefined;
    this.csrf = answer.value.csrf;
    this.play = answer.value.play;
    return answer.value.account;
  }

  data(): Promise<Answer<VipPageData>> {
    return this.call('/api/vip', {}, (b) => b as unknown as VipPageData);
  }

  async login(account: string, password: string): Promise<Answer<string>> {
    const answer = await this.post('/api/account/login', { account, password }, (b) => ({ account: String(b.account ?? ''), csrf: String(b.csrf ?? ''), play: String(b.play ?? '') }));
    if (!answer.ok) return answer;
    this.csrf = answer.value.csrf;
    this.play = answer.value.play;
    return { ok: true, value: answer.value.account };
  }

  /**
   * 2026-12-27 (owner bug, "APT Capsule not reflecting to autoplay window"): the Auto Play token of the account the last
   * login or session answer was for; '' before one, or from an older web service. The game keeps it for its tab
   * (world/autoplay/usageLimit.ts): the cookie is the whole browser's, and may be another tab's account or gone.
   */
  playToken(): string {
    return this.play;
  }

  /**
   * custom (owner 2026-11-17): Auto Play's weekly hours, or null (no session, off, unreachable). 2026-12-27: of `token`'s
   * account (a tab's own play token); without one, of the cookie's session, as an older web service knows it.
   */
  async autoPlayStatus(token = ''): Promise<{ usedMin: number; limitMin: number | null; resetsAt: string; bonusMin: number } | null> {
    const answer = await this.call('/api/autoplay', token === '' ? {} : { headers: { 'X-Play-Token': token } }, readUsage);
    return answer.ok ? answer.value : null;
  }

  /** custom (owner 2026-11-17): one running minute of Auto Play; the new count, or null. */
  async autoPlayTick(ms: number, token = ''): Promise<{ usedMin: number; limitMin: number | null; resetsAt: string; bonusMin: number } | null> {
    const answer = await this.post('/api/autoplay/tick', { ms: Math.round(ms) }, readUsage, token === '' ? {} : { 'X-Play-Token': token });
    return answer.ok ? answer.value : null;
  }

  async logout(): Promise<void> {
    await this.post('/api/account/logout', {}, () => undefined);
    this.csrf = '';
  }

  /** 2026-11-20 (redeem codes): what a code would give the session's account now. */
  codeCheck(code: string): Promise<Answer<CodeCheckView>> {
    return this.post('/api/codes/check', { code }, (b) => ({ offer: readOffer(b.offer)!, vip: readLive(b.vip), replaces: b.replaces === true }));
  }

  /** 2026-11-20 (redeem codes): uses a code; its items go to `character` (the playing character's id). */
  codeRedeem(code: string, character: number, requestId: string, confirm: boolean): Promise<Answer<CodeRedeemView>> {
    return this.post('/api/codes/redeem', { code, character, requestId, confirm }, (b) => ({
      useId: Number(b.useId ?? 0), offer: readOffer(b.offer)!, vip: readLive(b.vip), repeat: b.repeat === true,
    }));
  }

  /** 2026-11-26 (GTOP100 daily vote): the session account's vote; `opened`: the game just opened GTOP100 (Vote Now). */
  voteStatus(opened: boolean): Promise<Answer<VoteStatusView>> {
    return this.post('/api/vote/status', opened ? { opened: true } : {}, readVoteStatus);
  }

  /** 2026-11-26 (GTOP100 daily vote): claims the verified vote's reward for `character` (the playing character's id). */
  voteClaim(character: number, requestId: string): Promise<Answer<VoteClaimView>> {
    return this.post('/api/vote/claim', { character, requestId }, (b) => ({
      claimId: Number(b.claimId ?? 0), repeat: b.repeat === true, nextAt: String(b.nextAt ?? ''), waitSec: Math.max(0, Number(b.waitSec ?? 0) || 0),
    }));
  }

  /** 2026-12-25 (Invite Friends): the session account's invite link, counts and open rewards. */
  inviteStatus(): Promise<Answer<InviteStatusView>> {
    return this.post('/api/invite/status', {}, readInviteStatus);
  }

  /** 2026-12-25 (Invite Friends): claims a reward for `character` (the playing character's id; null on the site: the mail chooses). */
  inviteClaim(kind: InviteClaimKind, character: number | null, requestId: string): Promise<Answer<InviteClaimView>> {
    return this.post('/api/invite/claim', { kind, ...(character === null ? {} : { character }), requestId }, (b) => ({
      claimId: Number(b.claimId ?? 0), repeat: b.repeat === true,
    }));
  }

  /** custom (owner 2026-12-23, VIP Drops): the session account's drops. */
  dropsState(): Promise<Answer<DropsStateView>> {
    return this.post('/api/vipdrops/state', {}, (b) => ({
      vip: Number(b.vip ?? 0), perDay: Number(b.perDay ?? 0), random: b.random === true, nextSec: typeof b.nextSec === 'number' ? b.nextSec : null,
      drops: rows(b.drops).map((r) => ({ ...readDropItem(r), id: Number(r.id), claimed: r.claimed === true, leftSec: Number(r.leftSec ?? 0) })),
      pool: rows(b.pool).map(readDropItem),
    }));
  }

  /** custom (owner 2026-12-23, VIP Drops): claims a drop for `character` (the playing character's id). */
  dropClaim(drop: number, character: number, requestId: string): Promise<Answer<DropClaimView>> {
    return this.post('/api/vipdrops/claim', { drop, character, requestId }, (b) => ({ repeat: b.repeat === true }));
  }

  /** custom (owner 2026-12-23, VIP Drops): the GM Panel's tab; the website checks that `character` plays as an administrator. */
  dropsGm(character: number, op: DropGmOp): Promise<Answer<DropGmView>> {
    return this.post('/api/vipdrops/gm', { character, ...op }, (b) => ({
      perDay: Number(b.perDay ?? 0), vips: (Array.isArray(b.vips) ? b.vips : []).map(Number), pool: rows(b.pool).map(readDropItem),
      sends: rows(b.sends).map((r) => ({
        target: Number(r.target), name: r.name === null || r.name === undefined ? null : String(r.name), itemId: Number(r.itemId), count: Number(r.count),
        sentTo: Number(r.sentTo ?? 0), claimed: Number(r.claimed ?? 0), at: String(r.at ?? ''),
      })),
      sentTo: typeof b.sentTo === 'number' ? b.sentTo : null,
    }));
  }

  /** custom (owner 2026-11-28, Quiz Event): the public state (no session): the schedule, the event, the announcements. */
  quizPublic(): Promise<Answer<QuizPublicView>> {
    return this.call('/api/quiz/public', {}, readQuizPublic);
  }

  /** custom (owner 2026-11-28, Quiz Event): the session account's place in event `eventId`. */
  async quizMe(eventId: number): Promise<Answer<QuizMeView>> {
    return readable(await this.post('/api/quiz/me', { eventId }, readQuizMe));
  }

  /** custom (owner 2026-11-28, Quiz Event): joins event `eventId` with `character` (the playing character's id). */
  quizJoin(eventId: number, character: number): Promise<Answer<QuizJoinResult>> {
    return this.post('/api/quiz/join', { eventId, character }, (b) => ({ joined: true as const, repeat: b.repeat === true, registered: num(b.registered) }));
  }

  /** custom (owner 2026-11-28, Quiz Event): `choice` (the shown index) for question `position`; the server says right or wrong. */
  async quizAnswer(eventId: number, position: number, choice: QuizChoiceIndex): Promise<Answer<QuizAnswerResult>> {
    return readable(await this.post('/api/quiz/answer', { eventId, position, choice }, readQuizAnswer));
  }

  /** A request: the tier, the currency paid in, the reference number, the receipt as base64. A new request id each time. */
  send(request: { tier: number; currency: Currency; reference: string; receipt: string }): Promise<Answer<number>> {
    return this.post('/api/vip/requests', { ...request, requestId: this.newId() }, (b) => Number(b.id));
  }
}
