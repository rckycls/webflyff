// The own mailbox and the post's sums (2026-11-10, docs/superpowers/specs/2026-11-10-bank-mail-research.md §2; B-mail.md §5-§7):
//
//   CMailBox::Serialize      _Common/post.cpp:360-381          QUERYMAILBOX replaces the whole box; each mail's m_tmCreate
//                                                              = the client's now less the age the server sent (:129-131)
//   CMailBox::Remove*        post.cpp:408-485                  REMOVEMAIL: 0 the mail, 1 its item, 2 its penya, 3 read
//   CMail::GetMailInfo       post.cpp:61-87                    the days and hours left, from the day of the month only
//   CWndPostReceive::OnDraw  _Interface/WndField.cpp:15089-15258  the sender ("FLYFF", 16 letters + "...", "Unknown"), the
//                                                              days' text and colour, the title (13 letters + "...")
//   CWndPostRead::MailReceiveItem  WndField.cpp:14794-14839    the storage fee after 7 days (the server's sum too,
//                                                              DPSrvr.cpp:5197-5218)
//   CItemBase::GetCost       _Common/Item.cpp:123-145          the item's cost with its upgrade level

import type { Mail, InventoryItem } from '@flyffweb/protocol';
import { RemoveMailType } from '@flyffweb/protocol';
import type { WebItemProp } from '@flyffweb/formats';
import { formatDuration } from '../hud/duration';

/** `MAX_KEEP_MAX_DAY`, `MAX_KEEP_BASIC_DAY` (`_Common/post.h:14-22`, the main server's): kept 15 days, the first 7 free. */
export const MAX_KEEP_MAX_DAY = 15;
export const MAX_KEEP_BASIC_DAY = 7;
/** `MAX_MAIL_LIST_PER_PAGE` (WndField.cpp:63): the inbox's rows. */
export const MAIL_ROWS = 6;
/** The game's own mail (`idSender` 0) and a sender whose name is not known yet. */
export const SYSTEM_SENDER = 'FLYFF';
export const UNKNOWN_SENDER = 'Unknown';

/** A mail as the client keeps it: the server's, with when it was sent by the client's clock. */
export interface KeptMail extends Mail {
  created: number;
}

export class PostBox {
  mails: KeptMail[] = [];
  /** Bumped on every change, for the inbox to redraw. */
  revision = 0;

  /** QUERYMAILBOX: the box replaced, each mail made `age` seconds before `now` (ms). */
  replace(mails: readonly Mail[], now: number): void {
    this.mails = mails.map((mail) => ({ ...mail, created: now - mail.age * 1000 }));
    this.revision++;
  }

  /** QUERYMAILBOX_REQ FALSE: the box is empty. */
  clear(): void {
    this.mails = [];
    this.revision++;
  }

  find(id: number): KeptMail | undefined {
    return this.mails.find((mail) => mail.id === id);
  }

  /** REMOVEMAIL: the mail gone, its item or penya taken, or read. */
  remove(id: number, kind: number): void {
    const at = this.mails.findIndex((mail) => mail.id === id);
    if (at < 0) return;
    const mail = this.mails[at]!;
    switch (kind) {
      case RemoveMailType.MAIL: this.mails.splice(at, 1); break;
      case RemoveMailType.ITEM: { const { item: _item, ...rest } = mail; this.mails[at] = rest; break; }
      case RemoveMailType.GOLD: this.mails[at] = { ...mail, gold: 0 }; break;
      case RemoveMailType.READ: this.mails[at] = { ...mail, read: true }; break;
      default: return;
    }
    this.revision++;
  }
}

// --- custom (owner 2026-12-02, "Button for read all emails that doesnt have item and delete all read items") ---
//
// Read All sends READMAIL for every unread mail with no item and no penya in it; Delete Read sends QUERYREMOVEMAIL for every
// read one with none left (a mail that still holds an item or penya is never deleted). The World checks neither packet
// against a rate (DPSrvr.cpp:5244-5374, OnQueryRemoveMail and OnQueryReadMail: the mail must be in the box, then the
// Database server is asked); the Cache server drops a connection's packets past 400 at once and 200 a second (CACHESERVER/
// Player.cpp, CPlayer::TakePacket, server-security-2 M1), and each one is a query on the Database server. A box holds at
// most 50 mails (`MAX_MAIL`, _Common/post.h:124): one packet every `BULK_PACE_MS` is 10 a second, at most 5 s for a full
// box, far under the Cache's budget and gentle on the database.

/** The time between two packets of a Read All or a Delete Read, in ms. */
export const BULK_PACE_MS = 100;
/** How long the run waits after its last packet for the server's answers (REMOVEMAIL) before it gives its count. */
export const BULK_SETTLE_MS = 3000;

export type BulkKind = 'read' | 'delete';

/** A mail with neither an item nor penya in it (taken, or never sent with one). */
export function isEmptyMail(mail: Pick<Mail, 'item' | 'gold'>): boolean {
  return mail.item === undefined && mail.gold <= 0;
}

/** Whether `mail` is one a Read All (unread) or a Delete Read (read) takes: never one with an item or penya in it. */
export function bulkTakes(kind: BulkKind, mail: Pick<Mail, 'item' | 'gold' | 'read'>): boolean {
  return isEmptyMail(mail) && (kind === 'read' ? !mail.read : mail.read);
}

/** The ids of the mails a Read All or a Delete Read takes, in the box's order. */
export function bulkTargets(kind: BulkKind, mails: readonly Mail[]): number[] {
  return mails.filter((mail) => bulkTakes(kind, mail)).map((mail) => mail.id);
}

/** The result's line: "Deleted 12 mails.", "Marked 1 mail as read.". */
export function bulkResultText(kind: BulkKind, count: number): string {
  const mails = `${count} mail${count === 1 ? '' : 's'}`;
  return kind === 'delete' ? `Deleted ${mails}.` : `Marked ${mails} as read.`;
}

/**
 * A Read All or a Delete Read under way: its mails sent one at a time, `BULK_PACE_MS` apart (`next`), each checked again
 * just before (a mail gone, read, or given an item meanwhile is passed over); the server's answers counted (`answered`:
 * REMOVEMAIL 3 read, 0 the mail gone); over once every mail is sent and answered, or `BULK_SETTLE_MS` after the last.
 */
export class BulkMailRun {
  /** The mails the server answered for. */
  done = 0;
  /** The packets sent. */
  sent = 0;
  private readonly queue: number[];
  private readonly pending = new Set<number>();
  private nextAt: number;
  private lastSentAt: number;

  constructor(readonly kind: BulkKind, ids: readonly number[], now: number) {
    this.queue = [...ids];
    this.nextAt = now;
    this.lastSentAt = now;
  }

  /** The next mail to send at `now`, or null (none due yet, or none left); `takes` says whether a mail still qualifies. */
  next(now: number, takes: (id: number) => boolean): number | null {
    if (now < this.nextAt) return null;
    while (this.queue.length > 0) {
      const id = this.queue.shift()!;
      if (!takes(id)) continue;
      this.pending.add(id);
      this.sent++;
      this.nextAt = now + BULK_PACE_MS;
      this.lastSentAt = now;
      return id;
    }
    return null;
  }

  /** REMOVEMAIL `kind` for mail `id`: counted when it is this run's answer for one of its mails. */
  answered(id: number, kind: number): void {
    const wanted = this.kind === 'read' ? RemoveMailType.READ : RemoveMailType.MAIL;
    if (kind === wanted && this.pending.delete(id)) this.done++;
  }

  /** Every mail sent, and answered or waited for long enough. */
  finished(now: number): boolean {
    return this.queue.length === 0 && (this.pending.size === 0 || now - this.lastSentAt >= BULK_SETTLE_MS);
  }

  /** Nothing more sent (the window closed): what was sent and answered stays counted. */
  stop(): void {
    this.queue.length = 0;
  }
}

/**
 * `CMail::GetMailInfo`: the span from the mail's day of the month, hour, minute and second to now's (the month and the year
 * are not used, so it is wrong across a month change, as in Neuz, whose server sums the fee the same way), then
 * `nDay = (int)( 16 - totalDays )` and `hoursLeft = (DWORD)( 360 - totalHours )`. Local time, as `COleDateTime`. `left`
 * (2026-11-14) is the seconds of the 15 days still to go, for the inbox's time.
 */
export function mailInfo(created: number, now: number): { days: number; hours: number; left: number } {
  const a = new Date(created), b = new Date(now);
  const seconds = (b.getDate() - a.getDate()) * 86400 + (b.getHours() - a.getHours()) * 3600
    + (b.getMinutes() - a.getMinutes()) * 60 + (b.getSeconds() - a.getSeconds());
  const days = Math.trunc(MAX_KEEP_MAX_DAY + 1 - seconds / 86400);
  const hours = Math.trunc(MAX_KEEP_MAX_DAY * 24 - seconds / 3600) >>> 0;
  return { days, hours, left: MAX_KEEP_MAX_DAY * 86400 - seconds };
}

/**
 * The inbox's time left (WndField.cpp:15210-15218, which showed hours, "%.1dhr", at a day or less, else days): since
 * 2026-11-14 `formatDuration` of what is left ("14d23h", "23h5m"; the owner).
 */
export function timeLeftText(info: { left: number }): string {
  return formatDuration(info.left);
}

/**
 * The time left's colour (:15114-15117, 15220-15226): `f = nDay / 7.0`, red `255 - 255 f`, green `150 f`, kept to their low 8
 * bits by `D3DCOLOR_XRGB` and not clamped, so past 7 days they wrap.
 */
export function timeLeftColor(days: number): [number, number, number] {
  const f = Math.fround(days / 7);
  return [Math.trunc(255 - 255 * f) & 0xff, Math.trunc(150 * f) & 0xff, 0];
}

/** `GetCost`: `dwCost`, raised by an upgrade level `a` to `dwCost + dwCost (0.1 + a²/18)`; -1 for 0xFFFFFFFF. */
export function itemCost(item: InventoryItem, prop: WebItemProp | undefined): number {
  const cost = prop?.cost ?? 0;
  if (cost === 0xffffffff) return -1;
  const level = (item.abilityOption ?? 0) & 0xff;
  return level > 0 ? Math.trunc(cost + cost * (0.1 + (level * level) / 18)) : cost;
}

/**
 * The storage fee of taking the item (`MailReceiveItem`, WndField.cpp:14807-14837): only when `(360 - hoursLeft) > 168`
 * (unsigned: more than 7 days old), `cost * (15 - 7 - nDay) / (15 - 7)`, at least 0; null when there is none to ask.
 */
export function storageFee(info: { days: number; hours: number }, cost: number): number | null {
  if (((MAX_KEEP_MAX_DAY * 24 - info.hours) >>> 0) <= MAX_KEEP_BASIC_DAY * 24) return null;
  const fee = (cost * (MAX_KEEP_MAX_DAY - MAX_KEEP_BASIC_DAY - info.days)) / (MAX_KEEP_MAX_DAY - MAX_KEEP_BASIC_DAY);
  return fee < 0 ? 0 : Math.trunc(fee);
}

/** The sender as the inbox and the read window write it (:15173-15202, :14682-14707). */
export function senderText(senderId: number, name: string): string {
  if (senderId === 0) return SYSTEM_SENDER;
  if (name === '') return UNKNOWN_SENDER;
  return name.length > 16 ? `${name.slice(0, 16)}...` : name;
}

/** The title as the inbox and the read window write it: 13 letters and "..." when it has 13 or more (:15228-15234). */
export function titleText(title: string): string {
  return title.length >= 13 ? `${title.slice(0, 13)}...` : title;
}

/** `COleDateTime( m_tmCreate ).Format()`: the date and time in the en-US form ("11/10/2026 3:42:11 PM"). */
export function receivedDate(created: number): string {
  const d = new Date(created);
  const hour = d.getHours() % 12 === 0 ? 12 : d.getHours() % 12;
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()} ${hour}:${two(d.getMinutes())}:${two(d.getSeconds())} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
}

/**
 * `CWndPostSend`'s Send checks, in order (WndField.cpp:14404-14508), lengths in bytes (the code page's one byte a letter):
 * null when nothing happens (an empty receiver or title, penya not all digits), a TID box, or the mail to confirm.
 */
export function sendCheck(form: { receiver: string; title: string; text: string; penya: string }):
  | { kind: 'none' } | { kind: 'box'; tid: string; args?: number[] } | { kind: 'ok'; gold: number } {
  if (form.receiver === '' || form.title === '') return { kind: 'none' };
  // the "no item and no penya" check never runs (a BYTE compared with NULL_ID, :14427-14430)
  const penya = form.penya === '' ? '0' : form.penya;
  if (!/^[0-9]+$/.test(penya)) return { kind: 'none' };
  if (Number(penya) > 1_000_000_000) return { kind: 'box', tid: 'TID_GAME_LIMITPENYA' };
  if (form.receiver.length < 3 || form.receiver.length > 16) return { kind: 'box', tid: 'TID_DIAG_0057' };
  if (form.text.length > 255) return { kind: 'box', tid: 'TID_GAME_MAILBOX_TEXT_MAX', args: [256] };
  if (form.title.length > 31) return { kind: 'box', tid: 'TID_GAME_MAILBOX_TITLE_MAX', args: [32] };
  return { kind: 'ok', gold: Number.parseInt(penya, 10) };
}
