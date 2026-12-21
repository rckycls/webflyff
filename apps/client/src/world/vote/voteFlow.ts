// custom (owner 2026-11-26, GTOP100 daily vote; docs/2026-11-26-gtop-vote.md): what the Vote window does, without the
// window. Everything that counts is the website's (apps/web/src/vote/): the vote token, GTOP100's verification by its
// pingback, the 24-hour wait on the server's clock and the one claim per vote. The game only shows it and asks:
// - opening the window asks the state (on the site session the game opened at login, the game's own account); at the
//   log-in the game asks it once quietly and opens the window by itself when no vote was made yet (dueAtLogin);
// - Vote Now opens GTOP100 in the player's browser with the vote's token (votePage.ts) and tells the website, which
//   starts the pending wait; while the window is open and the vote is pending, the state is asked again every 20 seconds
//   and when the game's tab comes back to the front, never GTOP100 itself, and never once the website says delayed;
// - Claim Reward checks the bag has a free slot per reward stack (else the vote stays claimable), then claims with one
//   request id, kept after a lost answer, so a press again gets the first answer and never a second reward;
// - every call has 15 seconds; no answer is "can't reach", never a success; a lost session asks for the password.
// The reward comes by in-game mail (`Vote reward #<claim id>`), which the game moves into the bag (codeMailTaker.ts).
// custom (owner 2026-12-09, "Do not show the pop up for vote if already claimed reward. Disable vote now button if already
// voted."): Vote Now is off while the account's vote is confirmed (`ready`) or its reward claimed (`cooldown`); and the
// log-in pop-up stays shut for a fresh vote (`vote`) while this browser remembers a reward claimed less than 24 hours ago
// by any account (the same player's other account: GTOP100 takes one vote a day from them anyway). A confirmed vote to
// claim (`ready`) still pops up.

import type { Answer, VipError, VoteClaimView, VoteStatusView } from '../../site/vipApi';
import { voteUrl } from './votePage';
import type { OpenResult } from './votePage';

export const VOTE_TIMEOUT_MS = 15_000;
/** While pending and open: the state again this often (the website turns it to delayed after 15 minutes). */
export const VOTE_RECHECK_MS = 20_000;
/** Presses of Vote Now closer than this are one press. */
export const VOTE_PRESS_GAP_MS = 2_000;
/**
 * What the window shows until the website answers (apps/web/src/vote/voteStore.ts VOTE_REWARD is the one that counts):
 * Upcut Stone, Activition, Refresher Hold, Vital Drink X, (2026-11-27) the two 2-hour scrolls (items/voteScrolls.ts)
 * and (2026-12-22) the 1-hour Auto Play Time Capsule (items/autoPlayCapsules.ts), one each.
 */
export const VOTE_REWARD_SHOWN: ReadonlyArray<{ itemId: number; count: number }> = [
  { itemId: 10270, count: 1 }, { itemId: 10218, count: 1 }, { itemId: 10207, count: 1 }, { itemId: 10208, count: 1 },
  { itemId: 20281, count: 1 }, { itemId: 20282, count: 1 },
  { itemId: 20992, count: 1 },
];

/**
 * The window's words. The state's line has three lines of room (`failed` cuts GTOP100's reason to fit); a press's note
 * and a refusal share the two lines under it (the refusal wins); the chat gets the claim's whole line (`doneChat`).
 */
export const VOTE_TEXTS = {
  heading: 'Support Our Server!',
  intro: 'Enjoying the server? Vote for us on GTOP100 and receive a daily reward!',
  foot: 'Daily reward: once every 24 hours after a verified vote.',
  bound: 'Bound to your character: no trade, no shop, no bank.',
  loading: 'Checking your vote…',
  vote: 'Press Vote Now, vote on GTOP100, then come back here.',
  pending: 'Waiting for GTOP100 to confirm your vote… This window checks again by itself.',
  delayed: "GTOP100 hasn't confirmed a vote yet. If you voted, it may be late: check again later. If not, press Vote Now.",
  failed: 'GTOP100 did not count the vote: {reason}. Press Vote Now to try again.',
  ready: 'Vote confirmed! Press Claim Reward.',
  cooldown: 'Reward claimed. Next reward: {time} (in {left}).',
  cooldownVerified: 'Vote confirmed. You can claim it at {time} (in {left}).',
  off: 'Vote rewards are not available right now. You can still vote for the server.',
  unreachable: "Can't reach the vote service. Try again in a minute. Nothing was lost.",
  password: 'Type your password to use vote rewards.',
  wrong: 'Wrong password.',
  banned: 'This account is banned.',
  opened: 'GTOP100 opened in your browser. Vote there, then come back.',
  already: 'GTOP100 is already open in another tab: vote there, then come back.',
  noReward: 'GTOP100 opened. This vote helps the server but gives no reward ({why}).',
  noRewardCooldown: 'next reward at {time}',
  noRewardOff: 'rewards are off right now',
  blocked: "Your browser blocked GTOP100's tab: allow pop-ups, or tap",
  bag: 'Your bag needs {needed} free slots (you have {free}). Your vote stays saved.',
  // custom (owner 2026-12-09, "Remove delay on getting items from vote window and redeem code"): the items come at once now
  // (codeMailTaker.ts); a full bag was refused before the claim (`bag`)
  done: 'Reward claimed! It is going into your bag now.',
  doneChat: 'Vote reward claimed! Your items are going into your bag now.',
  character: "Couldn't find your character. Log in again and retry.",
  notVerified: 'GTOP100 has not confirmed your vote yet.',
  tooMany: 'Too many tries. Wait a little and try again.',
  server: 'Something went wrong. Nothing was claimed. Try again.',
} as const;
/** GTOP100's reason, as much of it as the state's three lines hold. */
const REASON_CHARS = 60;
const reasonText = (reason: string | null): string => {
  const text = (reason ?? '').trim().replace(/[.\s]+$/, '');
  if (text === '') return 'no reason given';
  return text.length > REASON_CHARS ? `${text.slice(0, REASON_CHARS - 1)}…` : text;
};

const fill = (text: string, values: Record<string, string | number>): string => text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));

/** `5h 20m`, `12m`, `under a minute`. */
export function leftText(ms: number): string {
  const minutes = Math.ceil(Math.max(0, ms) / 60_000);
  if (minutes <= 0) return 'under a minute';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? (m > 0 ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
}

/** `27 Nov, 8:15 PM` in the player's own time zone: when the server says the next reward is. */
export function timeText(iso: string | null): string {
  const ms = iso === null ? NaN : Date.parse(iso);
  if (!Number.isFinite(ms)) return 'soon';
  return new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
}

/** The calls the window makes (site/vipApi.ts VipApi). */
export interface VoteApiLike {
  /** The session's account (and its token for the POSTs), or `undefined` (no session, or no answer). */
  session(): Promise<string | undefined>;
  login(account: string, password: string): Promise<Answer<string>>;
  voteStatus(opened: boolean): Promise<Answer<VoteStatusView>>;
  voteClaim(character: number, requestId: string): Promise<Answer<VoteClaimView>>;
}

/**
 * custom (owner 2026-12-09): this browser's memory of a claimed reward (any account on it), until the server's next reward
 * time; kept in localStorage (`browserVoteMemory`).
 */
export interface VoteClaimMemory {
  /** A reward was claimed here and its wait still runs. */
  active(): boolean;
  /** A claim's wait, until the server's next reward time (ISO). */
  keep(nextAt: string | null): void;
}

export const VOTE_MEMORY_KEY = 'flyffweb.voteClaimedUntil';
/** The memory never runs longer than a day and an hour from now, whatever the date it is given. */
const MEMORY_MAX_MS = 25 * 3_600_000;

/** The memory in the browser's localStorage (none, or a storage that refuses: nothing remembered). */
export function browserVoteMemory(storage: Pick<Storage, 'getItem' | 'setItem'> | null, wallNow: () => number): VoteClaimMemory {
  const read = (): number => {
    try { return Number(storage?.getItem(VOTE_MEMORY_KEY) ?? NaN); } catch { return NaN; }
  };
  return {
    active: () => {
      const until = read();
      return Number.isFinite(until) && until > wallNow() && until <= wallNow() + MEMORY_MAX_MS;
    },
    keep: (nextAt) => {
      const at = nextAt === null ? NaN : Date.parse(nextAt);
      if (!Number.isFinite(at) || at <= wallNow()) return;
      const until = Math.min(at, wallNow() + MEMORY_MAX_MS);
      const old = read();
      if (Number.isFinite(old) && old >= until && old <= wallNow() + MEMORY_MAX_MS) return;
      try { storage?.setItem(VOTE_MEMORY_KEY, String(until)); } catch { /* only this visit's checks */ }
    },
  };
}

export interface VoteFlowHost {
  api: VoteApiLike;
  /** The game account (the one the game logged in with): the site session must be the same account's. */
  account(): string;
  /** The playing character's id: the reward goes there. */
  playerId(): number;
  freeSlots(): number;
  /** The claim whose mails the game moves into the bag (codeMailTaker.ts). */
  expectMails(claimId: number): void;
  newRequestId(): string;
  /** A steady clock in ms (performance.now): the waits shown count from the server's seconds, never the PC's date. */
  now(): number;
  /** The player's browser, for the GTOP100 tab. */
  openPage(url: string): OpenResult;
  /** One chat line (the claim's line goes there too, so a window closed meanwhile loses nothing). */
  say(text: string): void;
  /** custom (owner 2026-12-09): this browser's memory of a claimed reward (none: no memory). */
  claimMemory?: VoteClaimMemory;
}

export type VoteStep = 'loading' | 'shown' | 'busy' | 'password';
/** The window's state: the website's, or `unreachable` (no answer). */
export type VoteShown = VoteStatusView['state'] | 'unreachable';

export interface VoteView {
  step: VoteStep;
  shown: VoteShown | null;
  status: VoteStatusView | null;
  /** The state's line (with the wait counted down). */
  line: string;
  /** A line of what the last press did (the GTOP100 tab, the claim), or null. */
  note: string | null;
  /** A refusal or a problem, in red, or null. */
  message: string | null;
  /** The link to show when the browser blocked the tab. */
  blockedUrl: string | null;
  canVote: boolean;
  canClaim: boolean;
}

type Refusal = Extract<Answer<unknown>, { ok: false }>;
const UNREACHABLE: Refusal = { ok: false, error: 'unreachable' };

function timed<T>(promise: Promise<T>, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), VOTE_TIMEOUT_MS);
    promise.then((value) => { clearTimeout(timer); resolve(value); }, () => { clearTimeout(timer); resolve(fallback); });
  });
}

const sessionLost = (error: VipError): boolean => error === 'session' || error === 'forbidden';
/** States whose vote has a token Vote Now can carry. */
const OPEN_STATES: ReadonlyArray<VoteShown> = ['vote', 'pending', 'delayed', 'failed'];
/** custom (owner 2026-12-09, "Disable vote now button if already voted"): a confirmed vote, or its reward claimed. */
export const VOTED_STATES: ReadonlyArray<VoteShown> = ['ready', 'cooldown'];
/**
 * The states the window opens by itself for at the log-in (the owner 2026-11-26: "Vote should pop up on login if not
 * voted yet"): no vote yet since the last reward (`vote`), and a confirmed vote still to claim (`ready`). A vote waiting
 * for GTOP100, one GTOP100 refused, the 24-hour wait, off and no answer stay shut.
 */
export const VOTE_LOGIN_STATES: ReadonlyArray<VoteShown> = ['vote', 'ready'];

export class VoteFlow {
  view: VoteView;
  private status: VoteStatusView | null = null;
  private shown: VoteShown | null = null;
  /** When (host.now) the server's wait ends, from its waitSec; null: none. */
  private waitUntil: number | null = null;
  private note: string | null = null;
  private message: string | null = null;
  private blockedUrl: string | null = null;
  private step: VoteStep = 'loading';
  private ready = false;
  /** What a session loss stopped, done again after the password. */
  private resume: (() => Promise<void>) | null = null;
  /** The claim press's request id: kept after a lost answer, so a press again gets the first answer. */
  private requestId: string | null = null;
  /** The last claim press got no answer (the website may have taken it). */
  private lostClaim = false;
  private lastPress = -Infinity;
  private recheck: ReturnType<typeof setTimeout> | null = null;
  private open = false;

  constructor(private readonly host: VoteFlowHost, private readonly onChange: (view: VoteView) => void) {
    this.view = this.make();
  }

  private make(): VoteView {
    const status = this.status;
    const shown = this.shown;
    const left = this.waitUntil === null ? 0 : this.waitUntil - this.host.now();
    let line: string;
    if (this.step === 'password') line = VOTE_TEXTS.password;
    else if (this.step === 'loading' || shown === null) line = VOTE_TEXTS.loading;
    else if (shown === 'failed') line = fill(VOTE_TEXTS.failed, { reason: reasonText(status?.reason ?? null) });
    else if (shown === 'cooldown') line = fill(status?.verified === true ? VOTE_TEXTS.cooldownVerified : VOTE_TEXTS.cooldown, { time: timeText(status?.nextAt ?? null), left: leftText(left) });
    else line = VOTE_TEXTS[shown];
    const settled = this.step === 'shown';
    return {
      step: this.step, shown, status, line, note: this.note, message: this.message, blockedUrl: this.blockedUrl,
      // until the first answer Vote Now waits (it would open GTOP100 without the token); then it works unless the account
      // voted already (owner 2026-12-09: a confirmed vote, or the reward claimed and its 24 hours running)
      canVote: this.step !== 'loading' && !(shown !== null && VOTED_STATES.includes(shown)),
      canClaim: settled && shown === 'ready',
    };
  }

  private show(): void {
    this.view = this.make();
    this.onChange(this.view);
  }

  /** The countdown's line again (the window calls it while a wait shows). */
  tick(): void {
    if (this.shown === 'cooldown' && this.waitUntil !== null && this.host.now() >= this.waitUntil && this.step === 'shown') {
      void this.refresh();
      return;
    }
    this.show();
  }

  /**
   * One call on the session: a session (the game account's) first, then the call; a session refusal gets a fresh
   * session and one more try, then the password row (`undefined`: the window now asks for it, and `again` waits).
   */
  private async call<T>(run: () => Promise<Answer<T>>, again: () => Promise<void>): Promise<Answer<T> | undefined> {
    const own = this.host.account().toLowerCase();
    const sessionOk = async (): Promise<boolean> => (await timed(this.host.api.session(), undefined))?.toLowerCase() === own;
    if (!this.ready) this.ready = await sessionOk();
    let answer: Answer<T> = this.ready ? await timed(run(), UNREACHABLE as Answer<T>) : { ok: false, error: 'session' };
    if (!answer.ok && sessionLost(answer.error)) {
      this.ready = await sessionOk();
      if (this.ready) answer = await timed(run(), UNREACHABLE as Answer<T>);
      if (!answer.ok && sessionLost(answer.error)) {
        this.ready = false;
        this.resume = again;
        this.step = 'password';
        this.show();
        return undefined;
      }
    }
    return answer;
  }

  private take(status: VoteStatusView): void {
    // a press's line belongs to the state it was made in ("GTOP100 opened" is old news once the vote is confirmed)
    if (this.shown !== null && status.state !== this.shown && status.state !== 'pending') this.note = null;
    this.status = status;
    this.shown = status.state;
    this.waitUntil = status.waitSec > 0 ? this.host.now() + status.waitSec * 1000 : null;
    // owner 2026-12-09: the account's reward was claimed (its wait runs from the claim): remembered in this browser
    if (status.state === 'cooldown') this.host.claimMemory?.keep(status.nextAt);
  }

  /** The website's state again; `opened`: Vote Now was just pressed. */
  async refresh(opened = false): Promise<void> {
    this.stopRecheck();
    if (this.step === 'password') return;
    if (this.step !== 'loading') this.step = 'busy';
    this.show();
    const answer = await this.call(() => this.host.api.voteStatus(opened), () => this.refresh(opened));
    if (answer === undefined) return;
    this.step = 'shown';
    if (answer.ok) {
      this.take(answer.value);
      // a blocked tab's line stays with its link
      if (this.blockedUrl === null) this.message = null;
      // a claim press's id lives only while the vote it was for can be claimed (the final review: an old id must never
      // answer for a later vote); a press whose answer was lost and that the website did take now shows the wait: its
      // first answer once more, so its mails are still moved into the bag
      const pressId = this.requestId;
      if (pressId !== null && answer.value.state !== 'ready') {
        const lost = this.lostClaim;
        this.requestId = null;
        this.lostClaim = false;
        if (lost && answer.value.state === 'cooldown') await this.recoverClaim(pressId);
      }
    } else if (answer.error === 'off') {
      this.shown = 'off';
      this.status = null;
      this.waitUntil = null;
    } else {
      // no state from the website: never a success
      this.shown = 'unreachable';
      this.status = null;
      this.waitUntil = null;
      if (answer.error === 'too_many') this.message = VOTE_TEXTS.tooMany;
    }
    this.show();
    this.planRecheck();
  }

  /** The first answer of a claim press whose answer was lost (the website answers a repeat within the hour). */
  private async recoverClaim(pressId: string): Promise<void> {
    const again = await timed(this.host.api.voteClaim(this.host.playerId(), pressId), UNREACHABLE as Answer<VoteClaimView>);
    if (!again.ok) return;
    this.host.claimMemory?.keep(again.value.nextAt);
    this.host.expectMails(again.value.claimId);
    this.host.say(VOTE_TEXTS.doneChat);
    this.note = VOTE_TEXTS.done;
  }

  private planRecheck(): void {
    this.stopRecheck();
    if (!this.open || this.shown !== 'pending') return;
    this.recheck = setTimeout(() => { this.recheck = null; void this.refresh(); }, VOTE_RECHECK_MS);
  }

  private stopRecheck(): void {
    if (this.recheck !== null) clearTimeout(this.recheck);
    this.recheck = null;
  }

  /**
   * The log-in check: whether the window should open by itself (VOTE_LOGIN_STATES). Quiet: only on a session of the game's
   * own account (never the password row), and no answer is a no; one status call, never GTOP100.
   */
  async dueAtLogin(): Promise<boolean> {
    const own = this.host.account().toLowerCase();
    if ((await timed(this.host.api.session(), undefined))?.toLowerCase() !== own) return false;
    this.ready = true;
    const answer = await timed(this.host.api.voteStatus(false), UNREACHABLE as Answer<VoteStatusView>);
    if (!answer.ok) return false;
    const state = answer.value.state;
    if (state === 'cooldown') this.host.claimMemory?.keep(answer.value.nextAt);
    // owner 2026-12-09, "Do not show the pop up for vote if already claimed reward": a fresh vote of an account that was
    // not the one claimed in this browser today stays shut too
    if (state === 'vote' && this.host.claimMemory?.active() === true) return false;
    return VOTE_LOGIN_STATES.includes(state);
  }

  /** The window opened: the state now. */
  opened(): Promise<void> {
    this.open = true;
    this.note = null;
    this.message = null;
    this.blockedUrl = null;
    return this.refresh();
  }

  /** The window closed: no more checks. */
  closed(): void {
    this.open = false;
    this.stopRecheck();
  }

  /** The game's tab came back to the front (the player voted in the other tab): check now. */
  visible(): void {
    if (this.open && this.step === 'shown' && this.shown !== null && OPEN_STATES.includes(this.shown)) void this.refresh();
  }

  /**
   * Vote Now. The tab opens in this call, before anything waits (a browser opens tabs only inside the press); then the
   * website is told, which starts the pending wait. A vote outside an open vote (the 24-hour wait, off, no answer)
   * opens the listing without a token: it helps the server and gives nothing.
   */
  voteNow(): void {
    if (!this.view.canVote) return;
    const now = this.host.now();
    if (now - this.lastPress < VOTE_PRESS_GAP_MS) return;
    this.lastPress = now;
    const shown = this.shown;
    const token = shown !== null && OPEN_STATES.includes(shown) ? this.status?.token ?? null : null;
    const url = voteUrl(token);
    const result = this.host.openPage(url);
    this.message = null;
    if (result === 'blocked') {
      this.blockedUrl = url;
      this.note = null;
      this.message = VOTE_TEXTS.blocked;
    } else if (result === 'already') {
      this.blockedUrl = null;
      this.note = VOTE_TEXTS.already;
    } else {
      this.blockedUrl = null;
      this.note = token !== null ? VOTE_TEXTS.opened
        : fill(VOTE_TEXTS.noReward, { why: shown === 'cooldown' ? fill(VOTE_TEXTS.noRewardCooldown, { time: timeText(this.status?.nextAt ?? null) }) : VOTE_TEXTS.noRewardOff });
    }
    this.show();
    // the tab is open: the website starts (or starts again) the vote's pending wait (a blocked tab waits for the link)
    if (token !== null && result !== 'blocked') void this.refresh(true);
  }

  /** The player opened GTOP100 by the link shown for a blocked tab (the link itself opens it). */
  linkUsed(): void {
    const shown = this.shown;
    const token = shown !== null && OPEN_STATES.includes(shown) ? this.status?.token ?? null : null;
    this.blockedUrl = null;
    this.message = null;
    this.note = token !== null ? VOTE_TEXTS.opened : null;
    this.show();
    if (token !== null) void this.refresh(true);
  }

  async claim(): Promise<void> {
    if (!this.view.canClaim) return;
    const needed = this.status?.reward.length ?? VOTE_REWARD_SHOWN.length;
    const free = this.host.freeSlots();
    if (free < needed) {
      this.message = fill(VOTE_TEXTS.bag, { needed, free });
      this.show();
      return;
    }
    this.requestId ??= this.host.newRequestId();
    const requestId = this.requestId;
    this.step = 'busy';
    this.message = null;
    this.show();
    const answer = await this.call(() => this.host.api.voteClaim(this.host.playerId(), requestId), () => this.claimAgain());
    if (answer === undefined) return;
    this.step = 'shown';
    if (answer.ok) {
      this.requestId = null;
      this.lostClaim = false;
      this.host.claimMemory?.keep(answer.value.nextAt);
      this.host.expectMails(answer.value.claimId);
      this.host.say(VOTE_TEXTS.doneChat);
      this.note = VOTE_TEXTS.done;
      this.shown = 'cooldown';
      this.status = this.status === null ? null : { ...this.status, state: 'cooldown', token: null, nextAt: answer.value.nextAt, waitSec: answer.value.waitSec, verified: false };
      this.waitUntil = answer.value.waitSec > 0 ? this.host.now() + answer.value.waitSec * 1000 : null;
      this.show();
      return;
    }
    if (answer.error === 'unreachable' || answer.error === 'server') {
      // the same request id on the next press: a claim the website made before the answer was lost answers again
      this.lostClaim = true;
      this.message = answer.error === 'unreachable' ? VOTE_TEXTS.unreachable : VOTE_TEXTS.server;
      this.show();
      return;
    }
    this.requestId = null;
    this.lostClaim = false;
    if (answer.error === 'character') this.message = VOTE_TEXTS.character;
    else if (answer.error === 'too_many') this.message = VOTE_TEXTS.tooMany;
    else if (answer.error === 'not_verified') this.message = VOTE_TEXTS.notVerified;
    else if (answer.error !== 'cooldown') this.message = VOTE_TEXTS.server;
    this.show();
    // the website's state as it is now (the wait, or the vote not verified)
    if (answer.error === 'cooldown' || answer.error === 'not_verified' || answer.error === 'off') await this.refresh();
  }

  private async claimAgain(): Promise<void> {
    this.step = 'shown';
    this.show();
    await this.claim();
  }

  async password(text: string): Promise<void> {
    if (this.step !== 'password') return;
    if (text === '') {
      this.show();
      return;
    }
    this.step = 'busy';
    this.message = null;
    this.show();
    const answer = await timed(this.host.api.login(this.host.account(), text), UNREACHABLE as Answer<string>);
    if (!answer.ok) {
      this.step = 'password';
      this.message = answer.error === 'wrong' ? VOTE_TEXTS.wrong : answer.error === 'banned' ? VOTE_TEXTS.banned : VOTE_TEXTS.unreachable;
      this.show();
      return;
    }
    this.ready = true;
    this.step = 'shown';
    const resume = this.resume;
    this.resume = null;
    if (resume !== null) await resume();
    else await this.refresh();
  }
}
