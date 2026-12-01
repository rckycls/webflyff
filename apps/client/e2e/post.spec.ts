// 2026-11-10 (bank-mail): the post (docs/superpowers/specs/2026-11-10-bank-mail-research.md §2), played against a scripted world
// server on the desktop and on the phone: the new-mail notice, the Post Box, the request box until the box comes, the inbox,
// reading a mail (READMAIL), taking its penya and its item, Reply, a mail sent with an item and penya after its confirm box.
// Each step leaves a picture in the test's output folder.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { NULL_ID, PostPacket, decodeWorldPacket } from '@flyffweb/protocol';
import type { Mail } from '@flyffweb/protocol';
import {
  createWorldScript, newVagrantOwn, writeAddNpc, writeAddSelf, writeMailBox, writeModifyMode, writeQueryPlayerData, writeRemoveMail,
} from '@flyffweb/testkit';
import type { WorldScript } from '@flyffweb/testkit';
import { MADRIGAL, NPC_ID, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, julia, playGateway, self, sentOf, tapMover, targetsOf } from './worldHarness';
import type { Gateway } from './worldHarness';

test.setTimeout(150_000);

const RUBY = 2032;
const WOODEN_SWORD = 21;
const ALICE = 700;
/** MODE_MAILBOX (`_Common/authorization.h:121`). */
const MAILBOX = 0x8000;

/** Webby with a Wooden Sword (object 6) and 5,000 penya; the Post Box beside the square. */
function scriptOf(): WorldScript {
  const own = newVagrantOwn();
  own.gold = 5000;
  own.inventory = [{ objectId: 6, itemId: WOODEN_SWORD, count: 1 }];
  const postbox = { ...julia, npc: { ...julia.npc!, characterKey: 'MaFl_Postbox' } };
  return createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own, equipmentObjectIds: Array(31).fill(NULL_ID) } }),
    others: [writeAddNpc(NPC_ID, postbox)],
  });
}

const MAILS: Mail[] = [
  { id: 41, senderId: ALICE, item: { objectId: 0, itemId: RUBY, count: 3 }, gold: 1500, age: 3600, read: false, title: 'Rubies for you', text: 'Two lines,\nfrom Alice.' },
  { id: 42, senderId: 0, gold: 0, age: 9 * 86400, read: true, title: 'Event', text: '' },
];

const isPhone = (): boolean => test.info().project.use.hasTouch === true;
const bagCell = (page: Page, slot: number) => page.locator(`.hud-inventory [data-bag-slot="${slot}"]`);
const lastOf = (gateway: Gateway, type: number) => {
  const all = sentOf(gateway, type);
  return decodeWorldPacket(new Uint8Array(all[all.length - 1]!.body));
};

/** The Post Box: its one entry runs at once (a second tap on the phone, the first selecting it). */
async function openPost(page: Page, gateway: Gateway): Promise<void> {
  await tapMover(page, NPC_ID);
  const post = page.locator('.hud-post');
  if (isPhone() && !(await post.isVisible())) {
    await expect.poll(() => targetsOf(gateway).some(([target]) => target === NPC_ID), ON_FRAMES).toBe(true);
    if (!(await post.isVisible())) await tapMover(page, NPC_ID);
  }
  await expect(post).toBeVisible(ON_FRAMES);
}

test('the post: the notice, the inbox, reading and taking, a reply sent with an item and penya', async ({ page }, info) => {
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`) });

  // the new-mail notice follows MODE_MAILBOX
  const notice = page.locator('.hud-mail-notice');
  await expect(notice).toBeHidden();
  gateway.pushCache(script.later([writeModifyMode(SELF_ID, MAILBOX), writeQueryPlayerData(SELF_ID, ALICE, 'Alice', { job: 1, level: 30, sex: 1, version: 1, login: 1 })]));
  await expect(notice).toBeVisible();
  await expect(notice).toHaveAttribute('aria-label', 'New mail has arrived');
  await shot('post-notice');
  // 2026-11-28 (owner, "move the mail notif icon on bottom right edge for mobile"): a phone's notice in the bottom right
  // corner, outside Attack's round button; the desktop's stays at the top
  const noticeBox = (await notice.boundingBox())!;
  const size = page.viewportSize()!;
  if (isPhone()) {
    expect(size.width - (noticeBox.x + noticeBox.width)).toBeLessThanOrEqual(6);
    expect(size.height - (noticeBox.y + noticeBox.height)).toBeLessThanOrEqual(6);
    const attack = (await page.locator('.hud-attack').boundingBox())!;
    const [cx, cy, r] = [attack.x + attack.width / 2, attack.y + attack.height / 2, attack.width / 2];
    expect(Math.hypot(cx - noticeBox.x, cy - noticeBox.y), 'the notice clear of Attack').toBeGreaterThan(r);
    await page.screenshot({ path: info.outputPath('post-notice-corner.png'), clip: { x: size.width - 200, y: size.height - 200, width: 200, height: 200 } });
  } else {
    expect(noticeBox.y).toBeLessThan(10);
  }

  // the Post Box: the bag and the post, disabled, on Inbox, asking for the box with the request box up
  await openPost(page, gateway);
  const post = page.locator('.hud-post');
  await expect(post.locator('.hud-window-title')).toHaveText('POST');
  await expect.poll(() => sentOf(gateway, PostPacket.QUERYMAILBOX).length).toBe(1);
  const request = page.locator('.hud-post-request');
  await expect(request).toBeVisible();
  await expect(request).toContainText('Requesting the post...');
  await expect(page.locator('.hud-inventory')).toBeVisible();
  gateway.pushCache(script.later([writeMailBox(SELF_ID, SELF_PLAYER.playerId, MAILS)]));
  await expect(request).toBeHidden();
  const rows = post.locator('.hud-post-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).locator('.hud-post-row-sender')).toHaveText('Alice');
  // 2026-11-14: formatDuration of what is left of the 15 days (an hour old: 14d23h, or 14d22h a moment later)
  await expect(rows.nth(0).locator('.hud-post-row-time')).toHaveText(/^14d2[23]h$/);
  await expect(rows.nth(0).locator('.hud-post-row-title')).toHaveText('Rubies for yo...');
  await expect(rows.nth(1).locator('.hud-post-row-sender')).toHaveText('FLYFF');
  await expect(rows.nth(1).locator('.hud-post-row-read')).toHaveCount(1);
  await shot('post-inbox');

  // reading: READMAIL; the penya taken (right click / tap), then the item
  if (isPhone()) await rows.nth(0).tap();
  else await rows.nth(0).dblclick();
  const read = page.locator('.hud-post-read');
  await expect(read).toBeVisible();
  await expect.poll(() => sentOf(gateway, PostPacket.READMAIL).length).toBe(1);
  expect(lastOf(gateway, PostPacket.READMAIL)).toEqual({ type: 'readMailRequest', mailId: 41 });
  await expect(read.locator('[data-control="WIDC_EDIT1"]')).toHaveText('Alice');
  await expect(read.locator('[data-control="WIDC_TEXT1"]')).toContainText('from Alice.');
  await expect(read.locator('[data-control="WIDC_EDIT3"]')).toHaveText('1,500');
  await shot('post-read');
  const coin = read.locator('[data-control="WIDC_STATIC4"]');
  if (isPhone()) await coin.tap();
  else await coin.click({ button: 'right' });
  await expect.poll(() => sentOf(gateway, PostPacket.QUERYGETMAILGOLD).length).toBe(1);
  await expect(read.locator('[data-control="WIDC_EDIT3"]')).toHaveText('0');
  gateway.pushCache(script.later([writeRemoveMail(SELF_ID, 41, 2)]));
  const slot = read.locator('[data-control="WIDC_STATIC3"]');
  if (isPhone()) await slot.tap();
  else await slot.click({ button: 'right' });
  await expect.poll(() => sentOf(gateway, PostPacket.QUERYGETMAILITEM).length).toBe(1);
  expect(lastOf(gateway, PostPacket.QUERYGETMAILITEM)).toEqual({ type: 'queryGetMailItemRequest', mailId: 41 });
  gateway.pushCache(script.later([writeRemoveMail(SELF_ID, 41, 1), writeRemoveMail(SELF_ID, 41, 3), writeModifyMode(SELF_ID, 0)]));
  await expect(slot.locator('img')).toHaveCount(0);
  await expect(notice).toBeHidden();

  if (isPhone()) {
    // the phone (2026-11-14, the V15 look, compact): the read window's words Neuz's 12 px, its own frame
    for (const target of [read.locator('[data-control="WIDC_EDIT1"] .hud-res-edit-words'), read.locator('[data-control="WIDC_TEXT1"] .hud-res-text-body')]) {
      expect(await target.evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBe(12);
    }
    await expect(read.locator('.hud-window-frame')).toHaveCSS('display', 'grid');
  }

  // Reply: the Send page, the receiver Alice, the title "Re:" and the shown title
  await read.locator('[data-control="WIDC_BUTTON2"]').click();
  await expect(read).toBeHidden();
  await expect(post).toHaveAttribute('data-tab', 'send');
  await expect(post.locator('[data-control="WIDC_COMBOBOX1"] input')).toHaveValue('Alice');
  await expect(post.locator('[data-control="WIDC_EDIT2"] input')).toHaveValue('Re:Rubies for yo...');

  // the Wooden Sword attached (its name the title), 100 penya, a line of text; Send asks first
  if (isPhone()) await bagCell(page, 6).tap();
  else await bagCell(page, 6).dragTo(post.locator('[data-control="WIDC_STATIC3"]'));
  await expect(post.locator('[data-control="WIDC_STATIC3"] img')).toHaveCount(1);
  await expect(post.locator('[data-control="WIDC_EDIT2"] input')).toHaveValue('Wooden Sword');
  await post.locator('.hud-post-text').fill('Thanks!');
  if (isPhone()) {
    await post.locator('[data-control="WIDC_EDIT4"] input').tap();
    const sheet = page.locator('.hud-amount-box:visible');
    await expect(sheet).toBeVisible();
    await sheet.locator('[data-pad-key="escape"]').click();
    for (const key of '100') await sheet.locator(`[data-pad-key="${key}"]`).click();
    await sheet.locator('[data-button="ok"]').click();
    await expect(post.locator('[data-control="WIDC_EDIT4"] input')).toHaveValue('100');
  } else {
    await post.locator('[data-control="WIDC_EDIT4"] input').fill('100');
  }
  await shot('post-send');
  await post.locator('[data-control="WIDC_SEND"]').click();
  const confirm = page.locator('.hud-message:visible .hud-message-text');
  await expect(confirm).toContainText('Would you like to send mail?');
  await expect(confirm).toContainText('Received mail will be deleted after 15 days.');
  await page.locator('.hud-message:visible [data-button="ok"]').click();
  await expect.poll(() => sentOf(gateway, PostPacket.QUERYPOSTMAIL).length).toBe(1);
  expect(lastOf(gateway, PostPacket.QUERYPOSTMAIL)).toEqual({
    type: 'queryPostMailRequest', itemObjectId: 6, count: 1, receiver: 'Alice', gold: 100, title: 'Wooden Sword', text: 'Thanks!',
  });
  // only the attachment goes
  await expect(post.locator('[data-control="WIDC_STATIC3"] img')).toHaveCount(0);
  await expect(post.locator('[data-control="WIDC_COMBOBOX1"] input')).toHaveValue('Alice');

  if (isPhone()) {
    // (2026-11-14, the V15 look, compact: Neuz's 12 px words; Send its own picture)
    for (const target of [post.locator('.hud-tab-title').first(), post.locator('[data-control="WIDC_STATIC1"] .hud-res-static-text'),
      post.locator('.hud-post-text')]) {
      expect(await target.evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBe(12);
    }
    expect((await post.locator('[data-control="WIDC_SEND"]').boundingBox())!.height).toBeGreaterThanOrEqual(24);
  }

  // back to Inbox: the box is asked for again
  await post.locator('.hud-tab-title[data-tab="1"]').click();
  await expect.poll(() => sentOf(gateway, PostPacket.QUERYMAILBOX).length).toBe(2);
  await post.locator('.hud-window-close').click();
  await expect(post).toBeHidden();
});

// custom (owner 2026-12-02, "Button for read all emails that doesnt have item and delete all read items")
test('Read All and Delete Read: only mails with no item and no penya, Delete Read asked first, the count said', async ({ page }, info) => {
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`) });
  await openPost(page, gateway);
  const post = page.locator('.hud-post');
  await expect.poll(() => sentOf(gateway, PostPacket.QUERYMAILBOX).length).toBe(1);
  const mails: Mail[] = [
    { id: 51, senderId: 0, gold: 0, age: 60, read: false, title: 'Welcome', text: '' },
    { id: 52, senderId: ALICE, item: { objectId: 0, itemId: RUBY, count: 1 }, gold: 0, age: 60, read: false, title: 'A ruby', text: '' },
    { id: 53, senderId: 0, gold: 300, age: 60, read: true, title: 'Penya', text: '' },
    { id: 54, senderId: 0, gold: 0, age: 60, read: true, title: 'Old news', text: '' },
    { id: 55, senderId: 0, gold: 0, age: 60, read: false, title: 'Event', text: '' },
  ];
  gateway.pushCache(script.later([
    writeQueryPlayerData(SELF_ID, ALICE, 'Alice', { job: 1, level: 30, sex: 1, version: 1, login: 1 }),
    writeMailBox(SELF_ID, SELF_PLAYER.playerId, mails),
  ]));
  const rows = post.locator('.hud-post-row');
  await expect(rows).toHaveCount(5);
  const readAll = post.locator('.hud-post-inbox-tools [data-button="readAll"]');
  const deleteRead = post.locator('.hud-post-inbox-tools [data-button="deleteRead"]');
  await expect(readAll).toBeVisible();
  await expect(deleteRead).toBeVisible();
  // under the list, inside the window, the list not covered
  const list = (await post.locator('.hud-post-list').boundingBox())!, panel = (await post.boundingBox())!;
  for (const button of [readAll, deleteRead]) {
    const box = (await button.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(list.y + list.height - 1);
    expect(box.y + box.height).toBeLessThanOrEqual(panel.y + panel.height);
    expect(box.x + box.width).toBeLessThanOrEqual(panel.x + panel.width);
  }
  await shot('bulk-inbox');
  const ids = (type: number) => sentOf(gateway, type).map((s) => (decodeWorldPacket(new Uint8Array(s.body)) as { mailId: number }).mailId);
  const message = page.locator('.hud-message:visible .hud-message-text');

  // Read All: the two unread mails with nothing in them, not the ruby's
  await readAll.click();
  await expect.poll(() => ids(PostPacket.READMAIL)).toEqual([51, 55]);
  gateway.pushCache(script.later([writeRemoveMail(SELF_ID, 51, 3), writeRemoveMail(SELF_ID, 55, 3)]));
  await expect(message).toHaveText('Marked 2 mails as read.');
  await shot('bulk-read-result');
  await page.locator('.hud-message:visible [data-button="ok"]').click();
  await expect(post.locator('.hud-post-row-read')).toHaveCount(4);

  // Delete Read: asked first; the read mails with nothing in them, never the penya's (read) nor the ruby's
  await deleteRead.click();
  const confirm = page.locator('.hud-post-delete-read');
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('Delete 3 read mails?');
  await shot('bulk-delete-confirm');
  await confirm.locator('[data-control="WIDC_YES"]').click();
  await expect.poll(() => ids(PostPacket.QUERYREMOVEMAIL)).toEqual([51, 54, 55]);
  gateway.pushCache(script.later([writeRemoveMail(SELF_ID, 51, 0), writeRemoveMail(SELF_ID, 54, 0), writeRemoveMail(SELF_ID, 55, 0)]));
  await expect(message).toHaveText('Deleted 3 mails.');
  await expect(rows).toHaveCount(2);
  await shot('bulk-delete-result');
  await page.locator('.hud-message:visible [data-button="ok"]').click();
  // nothing left to delete: said, nothing sent
  await deleteRead.click();
  await expect(message).toHaveText('No read mail without an item or penya to delete.');
  expect(ids(PostPacket.QUERYREMOVEMAIL)).toEqual([51, 54, 55]);
});
