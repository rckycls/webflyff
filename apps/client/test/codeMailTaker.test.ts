// custom (owner 2026-11-20, redeem codes): the game moves a redeemed code's mails (`Code reward #<use id>`, from the game
// itself) into the bag; never a player's mail, never one it was not told about, never twice. 2026-12-09 (owner, "Remove
// delay on getting items from vote window and redeem code"): asked at once, and in the bag within seconds.
import { beforeEach, expect, it } from 'vitest';
import { encodeQueryGetMailItem, encodeQueryMailBox } from '@flyffweb/protocol';
import type { InventoryItem, Mail } from '@flyffweb/protocol';
import { ARRIVED_TEXT, CodeMailTaker, WAITING_TEXT, expectedCodeUses } from '../src/world/codes/codeMailTaker';

const ITEM = { itemId: 10206, count: 5 } as unknown as InventoryItem;
const mail = (id: number, title: string, senderId = 0, item: InventoryItem | undefined = ITEM): Mail => ({ id, senderId, item, gold: 0, age: 30, read: false, title, text: 'x' });
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

function setUp(free = 10) {
  const sent: Uint8Array[] = [];
  const said: string[] = [];
  const host = { send: (bytes: Uint8Array) => { sent.push(bytes); }, freeSlots: () => free, say: (text: string) => { said.push(text); } };
  const taker = new CodeMailTaker(host);
  const takes = () => sent.filter((b) => !same(b, encodeQueryMailBox()));
  const asks = () => sent.filter((b) => same(b, encodeQueryMailBox())).length;
  return { taker, sent, said, takes, asks, setFree: (n: number) => { free = n; } };
}

beforeEach(() => expectedCodeUses.clear());

it('takes the item of a system mail of an expected use, once', () => {
  const { taker, takes } = setUp();
  taker.expect(7, 0);
  taker.handle({ type: 'mailBox', receiverId: 1, mails: [mail(41, 'Code reward #7'), mail(42, 'Code reward #7')] }, 1000);
  taker.handle({ type: 'mailBox', receiverId: 1, mails: [mail(41, 'Code reward #7'), mail(42, 'Code reward #7')] }, 2000);
  expect(takes()).toEqual([encodeQueryGetMailItem(41), encodeQueryGetMailItem(42)]);
});

it('never takes a player\'s mail with the same title, nor a use it was not told about', () => {
  const { taker, takes } = setUp();
  taker.expect(7, 0);
  taker.handle({ type: 'mailBox', receiverId: 1, mails: [mail(41, 'Code reward #7', 55), mail(43, 'Code reward #8'), mail(44, 'Code reward #7 ')] }, 1000);
  expect(takes()).toEqual([]);
});

it('takes nothing with a full bag and says once that the items wait in the mailbox', () => {
  const { taker, takes, said } = setUp(0);
  taker.expect(7, 0);
  taker.handle({ type: 'mailBox', receiverId: 1, mails: [mail(41, 'Code reward #7'), mail(42, 'Code reward #7')] }, 1000);
  taker.handle({ type: 'mailBox', receiverId: 1, mails: [mail(41, 'Code reward #7'), mail(42, 'Code reward #7')] }, 2000);
  expect(takes()).toEqual([]);
  expect(said).toEqual([WAITING_TEXT]);
});

it('takes only as many as the bag has room for', () => {
  const { taker, takes, said } = setUp(1);
  taker.expect(7, 0);
  taker.handle({ type: 'mailBox', receiverId: 1, mails: [mail(41, 'Code reward #7'), mail(42, 'Code reward #7')] }, 1000);
  expect(takes()).toEqual([encodeQueryGetMailItem(41)]);
  expect(said).toEqual([WAITING_TEXT]);
});

it('asks the mailbox 1 s after a redeem, every 2 s for 20 s, then every 10 s up to 3 minutes, and 2 s after a wait answer', () => {
  const { taker, asks } = setUp();
  taker.expect(7, 0);
  taker.update(900);
  expect(asks()).toBe(0);
  taker.update(1_000);
  expect(asks()).toBe(1);
  taker.update(2_900);
  expect(asks()).toBe(1);
  taker.update(3_000);
  expect(asks()).toBe(2);
  for (let t = 3_100; t <= 20_000; t += 100) taker.update(t);
  expect(asks()).toBe(10); // 5, 7 ... 19 s
  for (let t = 20_100; t <= 25_000; t += 100) taker.update(t);
  expect(asks()).toBe(11); // 21 s, the next at 31 s
  taker.handle({ type: 'mailBoxReq', hasMail: true }, 25_000);
  taker.update(26_900);
  expect(asks()).toBe(11);
  taker.update(27_000);
  expect(asks()).toBe(12);
  for (let t = 27_100; t <= 180_000; t += 100) taker.update(t);
  expect(asks()).toBe(27); // every 10 s, 37 s to 177 s
  taker.update(600_000);
  expect(asks()).toBe(27);
});

it('asks at once when the World tells of a new mail, one ask for notices closer than half a second', () => {
  const { taker, asks } = setUp();
  taker.expect(7, 0);
  taker.mailNotice(300);
  expect(asks()).toBe(1);
  taker.mailNotice(400);
  taker.mailNotice(500);
  expect(asks()).toBe(1);
  taker.update(799);
  expect(asks()).toBe(1);
  taker.update(800);
  expect(asks()).toBe(2);
  taker.mailNotice(1_400);
  expect(asks()).toBe(3);
});

it('asks again 1.5 s after taking, and says once that the items are in the bag', () => {
  const { taker, takes, asks, said } = setUp();
  taker.expect(7, 0);
  taker.mailNotice(500);
  taker.handle({ type: 'mailBox', receiverId: 1, mails: [mail(41, 'Code reward #7'), mail(42, 'Code reward #7')] }, 600);
  expect(takes()).toEqual([encodeQueryGetMailItem(41), encodeQueryGetMailItem(42)]);
  taker.update(2_099);
  expect(asks()).toBe(1);
  taker.update(2_100);
  expect(asks()).toBe(2);
  const emptied = (id: number): Mail => ({ ...mail(id, 'Code reward #7'), item: undefined });
  taker.handle({ type: 'mailBox', receiverId: 1, mails: [emptied(41), emptied(42)] }, 2_200);
  taker.handle({ type: 'mailBox', receiverId: 1, mails: [emptied(41), emptied(42)] }, 2_300);
  expect(said).toEqual([ARRIVED_TEXT]);
  expect([...expectedCodeUses]).toEqual([]);
});

it('asks for a mail\'s item again if it is still there 5 s later, 3 times at most, then says it waits', () => {
  const { taker, takes, said } = setUp();
  taker.expect(7, 0);
  const box = { type: 'mailBox' as const, receiverId: 1, mails: [mail(41, 'Code reward #7')] };
  taker.handle(box, 1_000);
  taker.handle(box, 5_999);
  expect(takes().length).toBe(1);
  taker.handle(box, 6_000);
  taker.handle(box, 11_000);
  expect(takes().length).toBe(3);
  taker.handle(box, 16_000);
  expect(takes().length).toBe(3);
  expect(said).toEqual([WAITING_TEXT]);
});

it('with a full bag, takes the items once the bag has room again', () => {
  const { taker, takes, asks, said, setFree } = setUp(0);
  taker.expect(7, 0);
  taker.handle({ type: 'mailBox', receiverId: 1, mails: [mail(41, 'Code reward #7')] }, 500);
  expect(said).toEqual([WAITING_TEXT]);
  for (let t = 600; t <= 900; t += 100) taker.update(t);
  expect(asks()).toBe(0);
  setFree(2);
  taker.update(1_600);
  expect(asks()).toBe(1);
  taker.handle({ type: 'mailBox', receiverId: 1, mails: [mail(41, 'Code reward #7')] }, 1_700);
  expect(takes()).toEqual([encodeQueryGetMailItem(41)]);
  expect(said).toEqual([WAITING_TEXT]);
});

it('asks the mailbox when the new-mail notice comes, only while a use is expected', () => {
  const { taker, asks } = setUp();
  taker.mailNotice(0);
  expect(asks()).toBe(0);
  taker.expect(7, 0);
  taker.mailNotice(1000);
  expect(asks()).toBe(1);
});

it('forgets a use once its mails were taken, and keeps it across a new taker (a log out and in)', () => {
  const { taker } = setUp();
  taker.expect(7, 0);
  taker.expect(9, 0);
  taker.handle({ type: 'mailBox', receiverId: 1, mails: [mail(41, 'Code reward #7')] }, 1000);
  const emptied: Mail = { ...mail(41, 'Code reward #7'), item: undefined }; // its item taken, the mail kept
  taker.handle({ type: 'mailBox', receiverId: 1, mails: [emptied] }, 2000);
  expect([...expectedCodeUses]).toEqual([9]);
  const again = setUp();
  again.taker.handle({ type: 'mailBox', receiverId: 1, mails: [mail(50, 'Code reward #9')] }, 0);
  expect(again.takes()).toEqual([encodeQueryGetMailItem(50)]);
});

it('asks the mailbox when the mail mode turns on, the first frame of a world included (the final review)', () => {
  expectedCodeUses.add(7); // redeemed before a log out and in
  const { taker, asks } = setUp();
  taker.mailMode(true, 0);
  expect(asks()).toBe(1);
  taker.mailMode(true, 100);
  expect(asks()).toBe(1);
  taker.mailMode(false, 600);
  taker.mailMode(true, 700);
  expect(asks()).toBe(2);
});

it('goes on asking for uses still expected when a world starts', () => {
  expectedCodeUses.add(7);
  const { taker, asks } = setUp();
  taker.resume(0);
  taker.update(4_000);
  expect(asks()).toBe(0);
  taker.update(5_000);
  expect(asks()).toBe(1);
  taker.update(25_000);
  expect(asks()).toBe(2);
  const quiet = setUp();
  expectedCodeUses.clear();
  quiet.taker.resume(0);
  quiet.taker.update(5_000);
  expect(quiet.asks()).toBe(0);
});

// 2026-12-25 (Invite Friends): a claimed invite reward's mail (`Invite reward #<claim id>`), with a taker of its own
it('takes an expected invite reward\'s mail, and leaves the other kinds alone', async () => {
  const { INVITE_MAILS, expectedInviteClaims } = await import('../src/world/codes/codeMailTaker');
  expectedInviteClaims.clear();
  const sent: Uint8Array[] = [];
  const said: string[] = [];
  const taker = new CodeMailTaker({ send: (bytes) => { sent.push(bytes); }, freeSlots: () => 10, say: (text) => { said.push(text); } }, INVITE_MAILS);
  taker.expect(12, 0);
  taker.handle({ type: 'mailBox', receiverId: 1, mails: [mail(51, 'Invite reward #12'), mail(52, 'Vote reward #12'), mail(53, 'Invite reward #13'), mail(54, 'Invite reward #12', 55)] }, 1000);
  expect(sent.filter((b) => !same(b, encodeQueryMailBox()))).toEqual([encodeQueryGetMailItem(51)]);
  expect(INVITE_MAILS.waitingText).toBe('Your bag is full: your invite reward waits in your mailbox (Post). Make room and it comes in.');
  expect(INVITE_MAILS.arrivedText).toBe('Your invite reward is in your bag.');
  expectedInviteClaims.clear();
});
