// custom (owner 2026-11-20, redeem codes; "mail, then into bag"): a redeemed code's items come by in-game mail, one mail
// per stack, titled `Code reward #<use id>`, from the game itself (sender 0); the website writes them and the Database
// server hands them over. The game then takes each one's item into the bag, as the Post window's Get Item does
// (QUERYGETMAILITEM: the World needs one empty bag slot, anywhere in the world).
// - Only those mails: sender 0, the exact title, a use redeemed while this page is open (`expectedCodeUses`, kept at the
//   module so it outlives the log out and in that a VIP code asks for). Never a player's mail, never one it was not told
//   about; a mail's item is asked for again only if it is still there 5 seconds later (3 tries at most).
// - custom (owner 2026-12-09, "Remove delay on getting items from vote window and redeem code"): the Database server reads
//   the web's mails every second now (it was once a minute: the delay; outer repo patches/2026-12-09-vote-redeem.patch),
//   and the World tells of each new mail at once (MODIFYMODE with MODE_MAILBOX, `mailNotice`). So the mailbox is asked as
//   that notice comes, and besides 1 second after a redeem, every 2 seconds for 20 seconds, then every 10 seconds up to 3
//   minutes; a "wait" answer (the server still loading the box) is asked again 2 seconds later, and once items were asked
//   for, the box again 1.5 seconds later, to see them gone: the chat then says once per use that they are in the bag.
// - No room (the bag filled after the claim's own check): nothing is taken, the chat says once per use that the items wait
//   in the mailbox (Post, 15 days), and while this page is open they are taken as soon as the bag has room again.
// 2026-11-26 (GTOP100 daily vote): the same for a claimed vote reward's mails (`Vote reward #<claim id>`), with a taker of
// its own (VOTE_MAILS): the code mails and the vote mails never mix. 2026-11-28 (Quiz Event): a third kind, a quiz win's
// mails (`Quiz reward #<reward id>`, QUIZ_MAILS).

import { encodeQueryGetMailItem, encodeQueryMailBox } from '@flyffweb/protocol';
import type { PostMessage } from '@flyffweb/protocol';

/** The use ids redeemed while this page is open. */
export const expectedCodeUses = new Set<number>();
export const WAITING_TEXT = 'Your bag is full: your code items wait in your mailbox (Post). Make room and they come in.';
export const ARRIVED_TEXT = 'Your code items are in your bag.';
/** 2026-11-26: the vote claims made while this page is open. */
export const expectedVoteClaims = new Set<number>();

const TITLE = /^Code reward #(\d+)$/;

/** Which mails a taker takes: their title (the id in it), the ids it waits for, and its waiting and arrived lines. */
export interface MailKind { title: RegExp; expected: Set<number>; waitingText: string; arrivedText: string }
export const CODE_MAILS: MailKind = { title: TITLE, expected: expectedCodeUses, waitingText: WAITING_TEXT, arrivedText: ARRIVED_TEXT };
export const VOTE_MAILS: MailKind = {
  title: /^Vote reward #(\d+)$/, expected: expectedVoteClaims,
  waitingText: 'Your bag is full: your vote reward waits in your mailbox (Post). Make room and it comes in.',
  arrivedText: 'Your vote reward is in your bag.',
};
/** custom (owner 2026-11-28, Quiz Event): the quiz rewards won while this page is open (`Quiz reward #<reward id>`). */
export const expectedQuizRewards = new Set<number>();
export const QUIZ_MAILS: MailKind = {
  title: /^Quiz reward #(\d+)$/, expected: expectedQuizRewards,
  waitingText: 'Your bag is full: your quiz reward waits in your mailbox (Post). Make room and it comes in.',
  arrivedText: 'Your quiz reward is in your bag.',
};
/** custom (owner 2026-12-23, VIP Drops): the drops claimed while this page is open (`VIP drop #<drop id>`). */
export const expectedVipDrops = new Set<number>();
export const DROP_MAILS: MailKind = {
  title: /^VIP drop #(\d+)$/, expected: expectedVipDrops,
  waitingText: 'Your bag is full: your VIP Drop waits in your mailbox (Post). Make room and it comes in.',
  arrivedText: 'Your VIP Drop is in your bag.',
};
/** 2026-12-25 (Invite Friends): the invite rewards claimed while this page is open (`Invite reward #<claim id>`). */
export const expectedInviteClaims = new Set<number>();
export const INVITE_MAILS: MailKind = {
  title: /^Invite reward #(\d+)$/, expected: expectedInviteClaims,
  waitingText: 'Your bag is full: your invite reward waits in your mailbox (Post). Make room and it comes in.',
  arrivedText: 'Your invite reward is in your bag.',
};
/** The first ask after a redeem (the website writes the mails as it answers; the Database reads them each second). */
const FIRST_ASK_MS = 1_000;
/** Then this often for FAST_FOR_MS, then every ASK_EVERY_MS until ASK_FOR_MS (a Database server without the patch). */
const FAST_ASK_MS = 2_000;
const FAST_FOR_MS = 20_000;
const ASK_EVERY_MS = 10_000;
const ASK_FOR_MS = 3 * 60_000;
const WAIT_ANSWER_MS = 2_000;
/** A world that starts with uses still expected asks 5 seconds in (the entry's own packets first). */
const RESUME_ASK_MS = 5_000;
/** New-mail notices closer than this are one ask (one MODIFYMODE comes per mail). */
const NOTICE_GAP_MS = 500;
/** After items were asked for: the box again, to see them gone. */
const AFTER_TAKE_MS = 1_500;
/** A mail whose item is still there this long after it was asked for is asked again, at most MAX_TAKES times. */
const RETAKE_MS = 5_000;
const MAX_TAKES = 3;
/** While items wait for room: the bag looked at this often. */
const ROOM_CHECK_MS = 1_000;

export interface CodeMailHost {
  send(bytes: Uint8Array): void;
  /** The empty main-bag slots now. */
  freeSlots(): number;
  /** One chat line. */
  say(text: string): void;
}

export class CodeMailTaker {
  /** When the mailbox is asked next (null: not). */
  private nextAsk: number | null = null;
  /** The last time a redeem's asks run until, and its fast asks. */
  private asksUntil = 0;
  private fastUntil = 0;
  private lastAsk = -Infinity;
  /** The mails whose item was asked for: when, and how many times. */
  private readonly taken = new Map<number, { at: number; tries: number }>();
  /** The uses whose mails were taken from, and the uses the waiting line was said for. */
  private readonly takenUses = new Set<number>();
  private readonly waitingSaid = new Set<number>();
  /** Items left in the mailbox for want of room: the box is asked again once the bag has some. */
  private roomWait = false;
  private lastRoomCheck = -Infinity;

  constructor(private readonly host: CodeMailHost, private readonly kind: MailKind = CODE_MAILS) {}

  expect(useId: number, now: number): void {
    this.kind.expected.add(useId);
    this.asksUntil = now + ASK_FOR_MS;
    this.fastUntil = now + FAST_FOR_MS;
    this.nextAsk = now + FIRST_ASK_MS;
  }

  /** The World said a mail came (the own MODIFYMODE with MODE_MAILBOX), or the mode turned on: the box now. */
  mailNotice(now: number): void {
    if (this.kind.expected.size === 0) return;
    if (now - this.lastAsk >= NOTICE_GAP_MS) {
      this.ask(now);
      return;
    }
    const at = this.lastAsk + NOTICE_GAP_MS;
    this.asksUntil = Math.max(this.asksUntil, at);
    if (this.nextAsk === null || this.nextAsk > at) this.nextAsk = at;
  }

  /** Whether the own MODE_MAILBOX was on at the last frame: a new world starts with it off. */
  private mailOn = false;

  /**
   * The own MODE_MAILBOX each frame (the final review, 2026-11-20): turning on asks the mailbox. The World sets it at
   * entry without a MODIFYMODE (AdjustMailboxState), so the code mails that came during a log out and in are found too.
   */
  mailMode(on: boolean, now: number): void {
    if (on && !this.mailOn) this.mailNotice(now);
    this.mailOn = on;
  }

  /** A world starts while uses are still expected (redeemed before a log out and in): ask again for a while. */
  resume(now: number): void {
    if (this.kind.expected.size === 0) return;
    this.asksUntil = now + ASK_FOR_MS;
    this.nextAsk = now + RESUME_ASK_MS;
  }

  update(now: number): void {
    if (this.roomWait && now - this.lastRoomCheck >= ROOM_CHECK_MS) {
      this.lastRoomCheck = now;
      if (this.kind.expected.size === 0) this.roomWait = false;
      else if (this.host.freeSlots() > 0) {
        this.roomWait = false;
        this.asksUntil = Math.max(this.asksUntil, now);
        this.ask(now);
        return;
      }
    }
    if (this.nextAsk === null || now < this.nextAsk) return;
    if (this.kind.expected.size === 0 || now > this.asksUntil) {
      this.nextAsk = null;
      return;
    }
    this.ask(now);
  }

  private ask(now: number): void {
    this.host.send(encodeQueryMailBox());
    this.lastAsk = now;
    const next = now + (now < this.fastUntil ? FAST_ASK_MS : ASK_EVERY_MS);
    this.nextAsk = next <= this.asksUntil ? next : null;
  }

  /** The box again at `at` (or sooner, as planned), even past the redeem's asks. */
  private askAt(at: number): void {
    this.asksUntil = Math.max(this.asksUntil, at);
    if (this.nextAsk === null || this.nextAsk > at) this.nextAsk = at;
  }

  handle(message: PostMessage, now: number): void {
    if (message.type === 'mailBoxReq') {
      if (message.hasMail && this.kind.expected.size > 0) this.askAt(now + WAIT_ANSWER_MS);
      return;
    }
    if (message.type !== 'mailBox') return;
    let free = this.host.freeSlots();
    const left = new Set<number>();
    let took = false;
    let full = false;
    const waiting = (useId: number): void => {
      if (this.waitingSaid.has(useId)) return;
      this.waitingSaid.add(useId);
      this.host.say(this.kind.waitingText);
    };
    for (const mail of message.mails) {
      const match = this.kind.title.exec(mail.title);
      if (match === null || mail.senderId !== 0 || mail.item === undefined) continue;
      const useId = Number(match[1]);
      if (!this.kind.expected.has(useId)) continue;
      left.add(useId);
      const asked = this.taken.get(mail.id);
      if (asked !== undefined && now - asked.at < RETAKE_MS) continue;
      if (asked !== undefined && asked.tries >= MAX_TAKES) {
        waiting(useId);
        continue;
      }
      if (free <= 0) {
        full = true;
        waiting(useId);
        continue;
      }
      this.host.send(encodeQueryGetMailItem(mail.id));
      this.taken.set(mail.id, { at: now, tries: (asked?.tries ?? 0) + 1 });
      this.takenUses.add(useId);
      free--;
      took = true;
    }
    this.roomWait = full;
    if (took) this.askAt(now + AFTER_TAKE_MS);
    // a use whose mails were taken from and have no item left is done: in the bag
    for (const useId of [...this.kind.expected]) {
      if (this.takenUses.has(useId) && !left.has(useId)) {
        this.kind.expected.delete(useId);
        this.takenUses.delete(useId);
        this.host.say(this.kind.arrivedText);
      }
    }
  }
}
