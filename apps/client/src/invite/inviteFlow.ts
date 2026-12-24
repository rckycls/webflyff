// Invite Friends (2026-12-25, docs/superpowers/specs/2026-12-25-invite-friends-design.md): the panel's flow, the same in
// the game's window (world/invite/inviteWindow.ts) and on the site's account page (site/invitePanel.ts):
// - opening asks the state on the site session (in the game: the one the game opened at login, which must be the game
//   account's; on the site: the logged-in account's);
// - a share button opens the network's own share page in a new tab (TikTok: copies the link and a caption), then claims
//   the weekly share reward when it is still open. Nobody checks the post: the reward is small and once a week;
// - Claim takes the welcome gift, or one friend reward (a friend who reached the level);
// - every call has 15 seconds; no answer is "can't reach", never a success. A lost session gets one fresh try, then the
//   panel says to log in again: it never asks for a password.
// One thing at a time: a press while another runs does nothing.

import type { Answer, InviteClaimKind, InviteClaimView, InviteStatusView, VipError } from '../site/vipApi';
import { copyText, inviteLink, shareUrl } from './inviteShare';
import type { ShareNetwork } from './inviteShare';

export const INVITE_TIMEOUT_MS = 15_000;

export interface InviteApiLike {
  /** The session's account (and its token for the POSTs), or `undefined` (no session, or no answer). */
  session(): Promise<string | undefined>;
  inviteStatus(): Promise<Answer<InviteStatusView>>;
  inviteClaim(kind: InviteClaimKind, character: number | null, requestId: string): Promise<Answer<InviteClaimView>>;
}

export interface InviteFlowHost {
  api: InviteApiLike;
  /** The playing character's id in the game; null on the site. */
  playerId(): number | null;
  /** The game account, which the site session must be for; null on the site (any logged-in account). */
  account(): string | null;
  origin(): string;
  newRequestId(): string;
  /** Opens a share page in a new tab; false when the browser blocked it. */
  openPage(url: string): boolean;
  /** Puts text on the clipboard; false when the browser refused. */
  copy(text: string): Promise<boolean>;
  /** The game only: the claim whose mail the game moves into the bag. */
  expectMails?(claimId: number): void;
}

export type InviteStep = 'loading' | 'off' | 'unreachable' | 'session' | 'shown' | 'busy';
export interface InviteView { step: InviteStep; status: InviteStatusView | null; link: string; /** One line under the buttons; '' for none. */ note: string }

export const INVITE_TEXTS = {
  shareOpen: 'Weekly share reward: APT Capsule (1h)',
  shareDone: 'Claimed - resets Monday',
  sharePaid: 'Thanks for sharing! Your APT Capsule (1h) is on its way by mail.',
  copied: 'Copied. Paste it in your post.',
  tiktokCopied: 'Link and caption copied. Paste them in your TikTok post.',
  copyFailed: 'Your browser did not allow the copy. Select the link and copy it yourself.',
  blocked: 'Your browser blocked the new tab. Allow pop-ups and try again.',
  noCharacter: 'Make a character first. Your reward will wait.',
  character: 'That character is not on this account. Log in again and retry.',
  limit: "You reached this week's 5 friend rewards. The rest wait for Monday.",
  nothing: 'Nothing to claim right now.',
  tooMany: 'Too many tries. Wait a while and try again.',
  claimed: 'Your reward is on its way by mail.',
  siteWhere: 'It goes to your online or most played character.',
  unreachable: "Can't reach the server. Try again in a moment.",
  off: 'Invite Friends is closed right now.',
  sessionGame: 'Your session ended. Log out of the game and back in, then open this again.',
  sessionSite: 'Your session ended. Log in again.',
} as const;

const UNREACHABLE = { ok: false as const, error: 'unreachable' as const };
const sessionLost = (error: VipError): boolean => error === 'session' || error === 'forbidden';

function timed<T>(promise: Promise<T>, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), INVITE_TIMEOUT_MS);
    promise.then((value) => { clearTimeout(timer); resolve(value); }, () => { clearTimeout(timer); resolve(fallback); });
  });
}

function refusalText(error: VipError): string {
  if (error === 'limit') return INVITE_TEXTS.limit;
  if (error === 'nothing') return INVITE_TEXTS.nothing;
  if (error === 'no_character') return INVITE_TEXTS.noCharacter;
  if (error === 'character') return INVITE_TEXTS.character;
  if (error === 'too_many') return INVITE_TEXTS.tooMany;
  if (error === 'off') return INVITE_TEXTS.off;
  return INVITE_TEXTS.unreachable;
}

export class InviteFlow {
  private step: InviteStep = 'loading';
  private status: InviteStatusView | null = null;
  private note = '';
  /** A session of the right account was seen (its token is in the API). */
  private ready = false;

  constructor(private readonly host: InviteFlowHost, private readonly onChange: (view: InviteView) => void) {}

  view(): InviteView {
    const status = this.status;
    const link = status !== null && status.on && status.code !== '' ? inviteLink(this.host.origin(), status.code) : '';
    return { step: this.step, status, link, note: this.note };
  }

  private show(step: InviteStep, note: string): void {
    this.step = step;
    this.note = note;
    this.onChange(this.view());
  }

  private async sessionOk(): Promise<boolean> {
    const account = await timed(this.host.api.session(), undefined);
    if (account === undefined || account === '') return false;
    const own = this.host.account();
    return own === null || account.toLowerCase() === own.toLowerCase();
  }

  /** One call on the session: a session first, then the call; a session refusal gets a fresh session and one more try. */
  private async call<T>(run: () => Promise<Answer<T>>): Promise<Answer<T>> {
    if (!this.ready) this.ready = await this.sessionOk();
    if (!this.ready) return { ok: false, error: 'session' };
    let answer: Answer<T> = await timed(run(), UNREACHABLE as Answer<T>);
    if (!answer.ok && sessionLost(answer.error)) {
      this.ready = await this.sessionOk();
      if (!this.ready) return { ok: false, error: 'session' };
      answer = await timed(run(), UNREACHABLE as Answer<T>);
      if (!answer.ok && sessionLost(answer.error)) this.ready = false;
    }
    return answer;
  }

  private showLost(): void {
    this.show('session', this.host.account() === null ? INVITE_TEXTS.sessionSite : INVITE_TEXTS.sessionGame);
  }

  /** Reads the state; false when it could not be read (the step then says why). */
  private async read(note: string): Promise<boolean> {
    const answer = await this.call(() => this.host.api.inviteStatus());
    if (!answer.ok) {
      if (sessionLost(answer.error)) this.showLost();
      else if (answer.error === 'off') this.show('off', INVITE_TEXTS.off);
      else this.show('unreachable', INVITE_TEXTS.unreachable);
      return false;
    }
    this.status = answer.value;
    if (!answer.value.on) this.show('off', INVITE_TEXTS.off);
    else this.show('shown', note);
    return answer.value.on;
  }

  async load(): Promise<void> {
    if (this.step === 'busy') return;
    this.show('loading', '');
    await this.read('');
  }

  /** The claim, then the state again. `before` goes in front of the result's line. */
  private async pay(kind: InviteClaimKind, paidText: string, before = ''): Promise<void> {
    const status = this.status;
    if (status === null) return;
    const lead = before === '' ? '' : `${before} `;
    const pressId = this.host.newRequestId();
    const character = this.host.playerId();
    const answer = await this.call(() => this.host.api.inviteClaim(kind, character, pressId));
    if (!answer.ok) {
      if (sessionLost(answer.error)) this.showLost();
      else if (answer.error === 'off') this.show('off', INVITE_TEXTS.off);
      else this.show('shown', `${lead}${refusalText(answer.error)}`);
      return;
    }
    this.host.expectMails?.(answer.value.claimId);
    // shown at once from what the claim changed, then read again (the counts are the server's)
    this.status = {
      ...status,
      ...(kind === 'share' ? { shareClaimed: true } : {}),
      ...(kind === 'welcome' ? { welcome: 'claimed' as const } : {}),
      ...(kind === 'friend' ? { claimable: Math.max(0, status.claimable - 1), paidThisWeek: status.paidThisWeek + 1 } : {}),
    };
    const note = `${lead}${paidText}${character === null ? ` ${INVITE_TEXTS.siteWhere}` : ''}`;
    const fresh = await this.call(() => this.host.api.inviteStatus());
    if (fresh.ok && fresh.value.on) this.status = fresh.value;
    this.show('shown', note);
  }

  /** Opens or copies, then claims the weekly share reward when it is still open. */
  async share(network: ShareNetwork): Promise<void> {
    if (this.step !== 'shown' || this.status === null) return;
    const { link } = this.view();
    if (link === '') return;
    const open = !this.status.shareClaimed;
    this.show('busy', '');
    const url = shareUrl(network, link);
    let done = '';
    if (url === null) {
      if (!(await this.host.copy(copyText(link, true)))) return this.show('shown', INVITE_TEXTS.copyFailed);
      done = INVITE_TEXTS.tiktokCopied;
    } else if (!this.host.openPage(url)) return this.show('shown', INVITE_TEXTS.blocked);
    if (!open) return this.show('shown', done);
    await this.pay('share', INVITE_TEXTS.sharePaid, done);
  }

  async copyLink(): Promise<void> {
    if (this.step !== 'shown') return;
    const { link } = this.view();
    if (link === '') return;
    this.show('busy', '');
    const ok = await this.host.copy(copyText(link, false));
    this.show('shown', ok ? INVITE_TEXTS.copied : INVITE_TEXTS.copyFailed);
  }

  async claim(kind: 'welcome' | 'friend'): Promise<void> {
    if (this.step !== 'shown' || this.status === null) return;
    this.show('busy', '');
    await this.pay(kind, INVITE_TEXTS.claimed);
  }
}
