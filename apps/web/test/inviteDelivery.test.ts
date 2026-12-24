// Invite Friends (2026-12-25): a claim's capsule goes by in-game mail (invite/inviteDelivery.ts), and the feature's switch
// in the --env file (invite/inviteSetting.ts).

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { deliverInviteClaim, deliverInviteClaims, INVITE_MAIL_TEXT, InviteMailJob, inviteMailTitle } from '../src/invite/inviteDelivery';
import { InviteSetting, parseInviteEnv } from '../src/invite/inviteSetting';
import { MemoryInviteStore } from './support/memoryInviteStore';

const WEEK = '2026-12-21';
const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

async function setup() {
  const now = Date.UTC(2026, 11, 25, 12);
  const store = new MemoryInviteStore(() => now);
  const lines: string[] = [];
  const log = { info: (line: string) => lines.push(line), warn: (line: string) => lines.push(`WARN ${line}`) };
  await store.state({ account: 'hero', newCode: 'AAAAAA', address: '1.1.1.1', browser: 'b1', week: WEEK, perWeek: 5 });
  await store.join({ newAccount: 'friend', code: 'AAAAAA', address: '2.2.2.2', browser: 'b2' });
  await store.reached('hero', 'friend');
  let press = 0;
  const claim = async (account: string, kind: 'S' | 'W' | 'F', idPlayer: string | null = null) => {
    const answer = await store.claim({ account, kind, requestId: `r${++press}`, idPlayer, address: '1.1.1.1', week: WEEK, perWeek: 5 });
    if (!answer.ok) throw new Error(`claim refused: ${answer.refused}`);
    return answer.claimId;
  };
  return { store, lines, log, claim, stores: { admin: store, mail: store } };
}

it('mails each kind its capsule, bound, under its own title, and marks the claim', async () => {
  const s = await setup();
  s.store.addCharacter('hero', '0000001', 'Hero', 50);
  s.store.addCharacter('friend', '0000002', 'Friend', 100);
  const share = await s.claim('hero', 'S', '0000001');
  const welcome = await s.claim('friend', 'W', '0000002');
  const friend = await s.claim('hero', 'F', '0000001');
  expect(await deliverInviteClaims(s.stores, s.log)).toEqual({ sent: 3, waiting: 0 });
  expect(s.store.sentMails.map((m) => [m.claimId, m.idPlayer, m.itemId, m.count, m.title, m.text])).toEqual([
    [share, '0000001', 20992, 1, `Invite reward #${share}`, INVITE_MAIL_TEXT.S],
    [welcome, '0000002', 20992, 1, `Invite reward #${welcome}`, INVITE_MAIL_TEXT.W],
    [friend, '0000001', 20993, 1, `Invite reward #${friend}`, INVITE_MAIL_TEXT.F],
  ]);
  expect(s.store.claims.every((c) => c.deliveredAt !== null)).toBe(true);
  expect(s.lines).toEqual(['invite: 3 reward(s) mailed, 0 waiting']);
  for (const text of Object.values(INVITE_MAIL_TEXT)) expect(text.length).toBeLessThanOrEqual(255);
  expect(inviteMailTitle(7)).toBe('Invite reward #7');
});

it('sends a claim made on the site to a character of the account, and waits while there is none', async () => {
  const s = await setup();
  const id = await s.claim('hero', 'S');
  expect(await deliverInviteClaims(s.stores, s.log)).toEqual({ sent: 0, waiting: 1 });
  expect(s.store.sentMails).toEqual([]);
  s.store.addCharacter('hero', '0000001', 'Hero', 1);
  expect(await deliverInviteClaims(s.stores, s.log)).toEqual({ sent: 1, waiting: 0 });
  expect(s.store.sentMails).toMatchObject([{ claimId: id, idPlayer: '0000001' }]);
  expect(s.store.claims[0]).toMatchObject({ idPlayer: '0000001', deliveredName: 'Hero' });
});

it('sends each claim once, however often it runs', async () => {
  const s = await setup();
  s.store.addCharacter('hero', '0000001', 'Hero', 1);
  const id = await s.claim('hero', 'S', '0000001');
  await deliverInviteClaim(s.stores, s.log, id);
  await deliverInviteClaim(s.stores, s.log, id);
  const job = new InviteMailJob(s.stores, s.log);
  await job.run();
  await job.run();
  expect(s.store.sentMails).toHaveLength(1);
});

it('keeps a claim waiting when the mail store fails, with one warning and nothing thrown', async () => {
  const s = await setup();
  s.store.addCharacter('hero', '0000001', 'Hero', 1);
  const id = await s.claim('hero', 'S', '0000001');
  const failing = { admin: s.store, mail: { send: async () => { throw new Error('mail\ndown'); } } };
  await expect(deliverInviteClaim(failing, s.log, id)).resolves.toBeUndefined();
  expect(await deliverInviteClaims(failing, s.log)).toEqual({ sent: 0, waiting: 0 });
  expect(s.lines.filter((line) => line.startsWith('WARN invite:'))).toHaveLength(2);
  expect(s.lines.join('|')).toContain('mail down');
  expect(s.store.claims[0]!.deliveredAt).toBeNull();
  expect(await deliverInviteClaims(s.stores, s.log)).toEqual({ sent: 1, waiting: 0 });
});

it('reads the switch from the env file\'s text', () => {
  for (const text of ['INVITE_FRIENDS=on', 'A=1\nINVITE_FRIENDS=ON\n', 'invite_friends = "On"', 'INVITE_FRIENDS=off\r\nINVITE_FRIENDS=on', '\uFEFFINVITE_FRIENDS=on # open']) {
    expect(parseInviteEnv(text), text).toBe(true);
  }
  for (const text of ['', 'INVITE_FRIENDS=off', '#INVITE_FRIENDS=on', 'INVITE_FRIENDS=1', 'INVITE_FRIENDS=', 'INVITE_FRIENDS=on\nINVITE_FRIENDS=off', 'XINVITE_FRIENDS=on']) {
    expect(parseInviteEnv(text), text).toBe(false);
  }
});

it('reads the file again every 5 seconds, logs each change once, and is off with no file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'invite-setting-'));
  dirs.push(dir);
  const file = join(dir, '.env');
  const lines: string[] = [];
  const log = { info: (line: string) => lines.push(line), warn: (line: string) => lines.push(line) };
  let now = 1_000_000;
  const setting = new InviteSetting(file, log, () => now);
  expect(setting.current()).toBe(false); // no file yet
  writeFileSync(file, 'INVITE_FRIENDS=on\n');
  expect(setting.current()).toBe(false); // read under 5 seconds ago
  now += 5000;
  expect(setting.current()).toBe(true);
  now += 5000;
  expect(setting.current()).toBe(true);
  writeFileSync(file, 'INVITE_FRIENDS=off\n');
  now += 5000;
  expect(setting.current()).toBe(false);
  expect(lines).toHaveLength(3);
  expect(lines[0]).toMatch(/^invite: off \(cannot read /);
  expect(lines.slice(1)).toEqual(['invite: on', 'invite: off (no INVITE_FRIENDS=on)']);
  const none = new InviteSetting(undefined, log, () => now);
  expect(none.current()).toBe(false);
  expect(lines.at(-1)).toBe('invite: off (no --env file given)');
});

// review 2026-12-25: before invite.sql is run the procedures do not exist; a job that is off must not ask every 5 minutes
it('does not read the claims while the feature is off, and mails them once it is on', async () => {
  const s = await setup();
  s.store.addCharacter('hero', '0000001', 'Hero', 1);
  await s.claim('hero', 'S', '0000001');
  let on = false;
  let reads = 0;
  const admin = { top: (max: number) => s.store.top(max), pending: async (max: number, afterId: number) => { reads++; return s.store.pending(max, afterId); }, pendingOne: (id: number) => s.store.pendingOne(id), markDelivered: (id: number, idPlayer: string, name: string) => s.store.markDelivered(id, idPlayer, name) };
  const job = new InviteMailJob({ admin, mail: s.store }, s.log, () => on);
  expect(await job.run()).toBeUndefined();
  expect(reads).toBe(0);
  expect(s.store.sentMails).toHaveLength(0);
  on = true;
  expect(await job.run()).toEqual({ sent: 1, waiting: 0 });
});
