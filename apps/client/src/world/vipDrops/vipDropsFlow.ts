// custom (owner 2026-12-23, VIP Drops; docs/superpowers/specs/2026-12-23-vip-drops-design.md): what the VIP Drops window
// does, without the DOM. The website decides everything (apps/web/src/vipdrops/siteDrops.ts); this asks, counts the times
// down from the server's seconds, and claims.
//
// - The state is asked for as the window opens, every minute while it is open, and quietly while it is shut (every two
//   minutes with VIP, every ten without), for the gift icon. Quiet: no password row, and no word when nothing answers.
// - A claim keeps its request id until an answer comes, so a press again after a lost answer gives the item once; a state
//   that shows such a drop as claimed counts as the answer. A state asked for before a claim never undoes it.

import { GameSession } from '../../site/gameSession';
import type { SessionApi } from '../../site/gameSession';
import type { Answer, DropClaimView, DropItemView, DropView, DropsStateView } from '../../site/vipApi';

export const POLL_FIRST_MS = 6_000;
export const POLL_OPEN_MS = 60_000;
export const POLL_VIP_MS = 2 * 60_000;
export const POLL_PLAYER_MS = 10 * 60_000;

export const DROP_TEXTS = {
  loading: 'Asking the website...',
  vip: 'Items for VIP members. Claim them before their time runs out.',
  ended: 'Your VIP has ended. Renew it to claim these.',
  locked: 'VIP members get items here. These can drop:',
  none: 'VIP members get items here.',
  empty: 'Nothing to claim right now. Come back later.',
  soon: 'Next drop: any moment now',
  off: 'VIP Drops are off right now.',
  unreachable: 'The website does not answer. Try again in a minute.',
  lost: 'No answer from the website. Press Claim again: you get the item once.',
  tooMany: 'Too many tries. Wait a while and try again.',
  bag: 'Your bag is full. Make room for the item first.',
  gone: 'That item is no longer here.',
  noVip: 'You need VIP to claim items here.',
  character: 'This character is not on your account.',
  password: 'Type your password once to go on.',
  wrong: 'Wrong password.',
  claimed: 'Claimed. It comes into your bag in a moment.',
} as const;

export interface DropsApiLike extends SessionApi {
  dropsState(): Promise<Answer<DropsStateView>>;
  dropClaim(drop: number, character: number, requestId: string): Promise<Answer<DropClaimView>>;
}

export interface DropsFlowHost {
  api: DropsApiLike;
  account(): string;
  playerId(): number;
  freeSlots(): number;
  /** The drop whose mail the game moves into the bag (codeMailTaker.ts). */
  expectMails(dropId: number): void;
  newRequestId(): string;
  /** A steady clock in ms. */
  now(): number;
  /** One chat line: a claim's is kept there when the window is shut. */
  say(text: string): void;
}

/** An item as the window draws it: `id` null for one of the random list, shown locked. */
export interface DropCard {
  id: number | null; itemId: number; count: number; rarity: number;
  state: 'open' | 'claimed' | 'locked';
  /** The time left, while there is one to show. */
  left: string | null;
}
export interface DropsView {
  step: 'loading' | 'shown' | 'busy' | 'password';
  vip: boolean;
  head: string;
  /** The line under the items: the next drop, or how often they come. */
  next: string;
  cards: DropCard[];
  message: { text: string; bad: boolean } | null;
}

/** '6d 23h', '23h 10m', '4m'; the last minute is '1m'. */
export function leftText(sec: number): string {
  const minutes = Math.max(1, Math.floor(sec / 60)), hours = Math.floor(minutes / 60);
  if (hours >= 48) return `${Math.floor(hours / 24)}d ${hours % 24}h`;
  return hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

export class VipDropsFlow {
  view: DropsView;
  private readonly session: GameSession;
  private state: DropsStateView | null = null;
  /** When (host.now) the state came: its seconds count down from here. */
  private at = 0;
  private step: DropsView['step'] = 'loading';
  private message: DropsView['message'] = null;
  /** The claims sent with no answer yet, by drop. */
  private readonly requests = new Map<number, string>();
  /** Counts the claims answered: a state asked for before one is old. */
  private turn = 0;
  private resume: (() => Promise<void>) | null = null;
  private open = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;

  constructor(private readonly host: DropsFlowHost, private readonly onChange: () => void) {
    this.session = new GameSession(host.api, () => host.account());
    this.view = this.make();
  }

  /** How many items the account can claim now: the gift icon's number. */
  get waiting(): number {
    return (this.state?.vip ?? 0) > 0 ? this.state!.drops.filter((drop) => !drop.claimed && this.left(drop.leftSec) > 0).length : 0;
  }

  private left(sec: number): number {
    return sec - (this.host.now() - this.at) / 1000;
  }

  private make(): DropsView {
    const state = this.state, vip = (state?.vip ?? 0) > 0;
    const drops = state?.drops.filter((drop) => drop.claimed || this.left(drop.leftSec) > 0) ?? [];
    const card = (drop: DropView): DropCard => ({
      id: drop.id, itemId: drop.itemId, count: drop.count, rarity: drop.rarity, state: drop.claimed ? 'claimed' : vip ? 'open' : 'locked',
      left: drop.claimed ? null : leftText(this.left(drop.leftSec)),
    });
    const listed = (item: DropItemView): DropCard => ({ id: null, itemId: item.itemId, count: item.count, rarity: item.rarity, state: 'locked', left: null });
    const ended = !vip && drops.some((drop) => !drop.claimed);
    const cards = vip || ended ? drops.map(card) : state?.pool.map(listed) ?? [];
    let next = '';
    if (state !== null && state.random) {
      const sec = state.nextSec === null ? 0 : this.left(state.nextSec);
      if (!vip) next = `About ${state.perDay} random ${state.perDay === 1 ? 'item' : 'items'} a day, each open for 24 hours.`;
      else next = sec > 0 ? `Next drop in ${leftText(sec)}` : DROP_TEXTS.soon;
    }
    return {
      step: this.step, vip, cards, next, message: this.message,
      head: this.step === 'password' ? DROP_TEXTS.password : state === null ? (this.message === null ? DROP_TEXTS.loading : '')
        : vip ? DROP_TEXTS.vip : ended ? DROP_TEXTS.ended : cards.length > 0 ? DROP_TEXTS.locked : DROP_TEXTS.none,
    };
  }

  private show(): void {
    this.view = this.make();
    this.onChange();
  }

  /** The times again (the window calls it now and then). */
  tick(): void {
    this.show();
  }

  // ---- the state -------------------------------------------------------------------------------------------------------

  /** The world is on screen: the quiet asking starts. */
  start(): void {
    this.plan(POLL_FIRST_MS);
  }

  stop(): void {
    this.stopped = true;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private plan(ms = this.open ? POLL_OPEN_MS : (this.state?.vip ?? 0) > 0 ? POLL_VIP_MS : POLL_PLAYER_MS): void {
    if (this.stopped) return;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => { void this.check(); }, ms);
  }

  /** The state, quietly: nothing is said when it does not come, and nothing is asked of the player. */
  async check(): Promise<void> {
    if (this.step !== 'busy' && this.step !== 'password') {
      const turn = this.turn;
      const answer = await this.session.call(() => this.host.api.dropsState());
      if (answer.ok && turn === this.turn && !this.stopped) {
        this.take(answer.value);
        this.show();
      }
    }
    this.plan();
  }

  private take(state: DropsStateView): void {
    this.state = state;
    this.at = this.host.now();
    // what the last asking said no longer holds
    if (this.step === 'loading') this.step = 'shown';
    if (this.message?.text === DROP_TEXTS.unreachable || this.message?.text === DROP_TEXTS.off) this.message = null;
    // a claim whose answer was lost, and that the website did take: its mail is on the way
    for (const drop of state.drops) if (drop.claimed && this.requests.has(drop.id)) this.arrived(drop.id);
  }

  /** A claim the website took, told once however its answer came. */
  private arrived(dropId: number): void {
    if (!this.requests.delete(dropId)) return;
    this.host.expectMails(dropId);
    this.host.say(DROP_TEXTS.claimed);
    this.message = { text: DROP_TEXTS.claimed, bad: false };
  }

  async opened(): Promise<void> {
    this.open = true;
    this.message = null;
    await this.refresh();
  }

  closed(): void {
    this.open = false;
    if (this.step === 'password') {
      this.step = this.state === null ? 'loading' : 'shown';
      this.resume = null;
    }
    this.plan();
  }

  private async refresh(): Promise<void> {
    if (this.step === 'password' || this.step === 'busy') return;
    const turn = this.turn;
    this.show();
    const answer = await this.session.call(() => this.host.api.dropsState());
    if (turn !== this.turn || this.stopped) return;
    if (answer.ok) this.take(answer.value);
    else if (answer.error === 'session' && this.open) { this.ask(() => this.refresh()); return; }
    else this.message = { text: answer.error === 'off' ? DROP_TEXTS.off : answer.error === 'too_many' ? DROP_TEXTS.tooMany : DROP_TEXTS.unreachable, bad: true };
    this.show();
    this.plan();
  }

  // ---- the claim -------------------------------------------------------------------------------------------------------

  async claim(dropId: number): Promise<void> {
    const drop = this.state?.drops.find((each) => each.id === dropId);
    if (this.step !== 'shown' || drop === undefined || drop.claimed) return;
    if (this.host.freeSlots() < 1) {
      this.message = { text: DROP_TEXTS.bag, bad: true };
      this.show();
      return;
    }
    const requestId = this.requests.get(dropId) ?? this.host.newRequestId();
    this.requests.set(dropId, requestId);
    this.step = 'busy';
    this.message = null;
    this.show();
    const answer = await this.session.call(() => this.host.api.dropClaim(dropId, this.host.playerId(), requestId));
    this.turn++;
    if (!answer.ok && answer.error === 'session') { this.ask(() => this.claim(dropId)); return; }
    this.step = 'shown';
    if (answer.ok) {
      this.state!.drops = this.state!.drops.map((each) => (each.id === dropId ? { ...each, claimed: true } : each));
      this.arrived(dropId);
      this.show();
      return;
    }
    if (answer.error === 'unreachable' || answer.error === 'server') {
      this.message = { text: DROP_TEXTS.lost, bad: true };
      this.show();
      return;
    }
    this.requests.delete(dropId);
    this.message = {
      text: answer.error === 'gone' ? DROP_TEXTS.gone : answer.error === 'no_vip' ? DROP_TEXTS.noVip : answer.error === 'character' ? DROP_TEXTS.character
        : answer.error === 'too_many' ? DROP_TEXTS.tooMany : answer.error === 'off' ? DROP_TEXTS.off : DROP_TEXTS.unreachable,
      bad: true,
    };
    this.show();
    // the items as they are now
    if (answer.error === 'gone' || answer.error === 'no_vip') await this.check();
  }

  // ---- a session that ran out ------------------------------------------------------------------------------------------

  private ask(resume: () => Promise<void>): void {
    this.step = 'password';
    this.resume = resume;
    this.show();
  }

  async password(text: string): Promise<void> {
    const resume = this.resume;
    if (this.step !== 'password' || resume === null || text === '') return;
    const answer = await this.session.login(text);
    if (this.step !== 'password') return; // shut meanwhile
    if (!answer.ok) {
      this.message = { text: answer.error === 'wrong' ? DROP_TEXTS.wrong : answer.error === 'too_many' ? DROP_TEXTS.tooMany : DROP_TEXTS.unreachable, bad: true };
      this.show();
      return;
    }
    this.message = null;
    this.resume = null;
    this.step = this.state === null ? 'loading' : 'shown';
    await resume();
  }
}
