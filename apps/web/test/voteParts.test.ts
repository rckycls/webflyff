// GTOP100 daily vote (2026-11-26): its settings (the --env file), the mail job, the pingback's readers, the state rule,
// and vote.sql's text (it cannot run here: no SQL Server).

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { canonicalAddress, countedOf, readPingback, sameAddress, sameKey, tokenOf } from '../src/vote/pingback';
import { stateOf } from '../src/vote/siteVote';
import { deliverVoteClaims, VOTE_MAIL_TEXT, voteMailTitle, VoteMailJob } from '../src/vote/voteDelivery';
import { parseVoteEnv, VoteSetting } from '../src/vote/voteSettings';
import { newToken, TOKEN_PATTERN, VOTE_REWARD } from '../src/vote/voteStore';
import type { VoteRow } from '../src/vote/voteStore';
import { MemoryVoteStore } from './support/memoryVoteStore';

const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

describe('settings', () => {
  it('is off without a key, and reads the key, the listing and the senders', () => {
    expect(parseVoteEnv('PREREG_ONLY=false\n').settings).toBeNull();
    expect(parseVoteEnv('GTOP100_PINGBACK_KEY=\n').settings).toBeNull();
    expect(parseVoteEnv('gtop100_pingback_key = "abcdefgh12345678"  \n').settings).toEqual({ pingbackKey: 'abcdefgh12345678', siteId: 107338, from: [] });
    expect(parseVoteEnv('GTOP100_PINGBACK_KEY=abcdefgh12345678 # mine\nGTOP100_SITE_ID=42\nGTOP100_PINGBACK_FROM=1.2.3.4, 2001:db8::1\n').settings)
      .toEqual({ pingbackKey: 'abcdefgh12345678', siteId: 42, from: ['1.2.3.4', '2001:db8::1'] });
    expect(parseVoteEnv('GTOP100_PINGBACK_KEY=short\n').problem).toMatch(/8 to 128/);
    expect(parseVoteEnv('GTOP100_PINGBACK_KEY=abcdefgh12345678\nGTOP100_SITE_ID=abc\n').problem).toMatch(/not a listing/);
    expect(parseVoteEnv('GTOP100_PINGBACK_KEY=abcdefgh12345678\nGTOP100_PINGBACK_FROM=evil.example\n').problem).toMatch(/not an address/);
  });

  it('reads the file again after 5 seconds and logs each change once', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'vote-env-'));
    dirs.push(dir);
    const file = path.join(dir, '.env');
    writeFileSync(file, 'PREREG_ONLY=false\n');
    let now = 0;
    const lines: string[] = [];
    const setting = new VoteSetting(file, { info: (l) => lines.push(l), warn: (l) => lines.push(l) }, () => now);
    expect(setting.current()).toBeNull();
    writeFileSync(file, 'GTOP100_PINGBACK_KEY=abcdefgh12345678\n');
    expect(setting.current()).toBeNull();
    now += 5_000;
    expect(setting.current()?.pingbackKey).toBe('abcdefgh12345678');
    now += 5_000;
    setting.current();
    expect(lines).toEqual(['vote: off (no GTOP100_PINGBACK_KEY)', 'vote: on, GTOP100 listing 107338 (the pingback key is short: 24 or more characters are much harder to guess)']);
    expect(new VoteSetting(undefined, { info: () => {}, warn: () => {} }).current()).toBeNull();
  });
});

describe('the pingback readers', () => {
  it('reads tokens, success and keys strictly', () => {
    expect(TOKEN_PATTERN.test(newToken())).toBe(true);
    expect(new Set(Array.from({ length: 200 }, newToken)).size).toBe(200);
    expect(tokenOf(' abcdefghijklmnop ')).toBe('ABCDEFGHIJKLMNOP');
    for (const bad of ['tester1', 'ABCDEFGHIJKLMNO', 'ABCDEFGHIJKLMNOPQ', 'ABCDEFGH-JKLMNOP', 12, null]) expect(tokenOf(bad)).toBeUndefined();
    expect(countedOf(0)).toBe(true);
    expect(countedOf(' 0 ')).toBe(true);
    for (const no of [1, '1', -0.5, 'abc', '', undefined, null, false, true]) expect(countedOf(no)).toBe(false);
    expect(sameKey('k'.repeat(20), 'k'.repeat(20))).toBe(true);
    expect(sameKey('k'.repeat(19), 'k'.repeat(20))).toBe(false);
    expect(sameKey(undefined, 'k'.repeat(20))).toBe(false);
  });

  it('compares the senders however they are written (the final review)', () => {
    expect(sameAddress('2001:DB8::1', '2001:db8:0:0:0:0:0:1')).toBe(true);
    expect(sameAddress('[2001:db8::1]', '2001:db8::0001')).toBe(true);
    expect(sameAddress('::ffff:203.0.113.9', '203.0.113.9')).toBe(true);
    expect(canonicalAddress('::FFFF:CB00:7109')).toBe('203.0.113.9');
    expect(sameAddress(' 203.0.113.9 ', '203.0.113.9')).toBe(true);
    expect(sameAddress('203.0.113.9', '203.0.113.10')).toBe(false);
    expect(sameAddress('2001:db8::1', '2001:db8::2')).toBe(false);
  });

  it('reads the JSON of GTOP100 page, one vote per Common entry', () => {
    const body = Buffer.from(JSON.stringify({
      siteid: 12345, pingbackkey: 'Your-Secret-Pingback-Key',
      Common: [
        [{ pb_id: 1 }, { ip: '1111:a11:1:a111:1a111:1a111:111:aaaa' }, { success: 0 }, { reason: 'Vote accepted' }, { pb_name: 'Player1' }],
        [{ pb_id: 2 }, { ip: '111.11.11.111' }, { success: 0 }, { reason: 'Vote accepted' }, { pb_name: 'Player2' }],
      ],
    }));
    const read = readPingback(body, 'application/json');
    expect(read).toEqual({
      key: 'Your-Secret-Pingback-Key', siteId: 12345,
      votes: [
        { token: 'Player1', success: 0, reason: 'Vote accepted', ip: '1111:a11:1:a111:1a111:1a111:111:aaaa', pbId: 1 },
        { token: 'Player2', success: 0, reason: 'Vote accepted', ip: '111.11.11.111', pbId: 2 },
      ],
    });
    expect(readPingback(Buffer.from('{"Common":"x"}'), 'application/json')).toEqual({ refused: 'invalid' });
    expect(readPingback(Buffer.from('[]'), 'application/json')).toEqual({ refused: 'invalid' });
  });
});

describe('the state rule', () => {
  const row = (vote: Partial<NonNullable<VoteRow['vote']>> | null, waitSec = 0): VoteRow => ({
    nowAt: '2026-11-26T08:00:00Z', lastClaimAt: null, nextAt: null, waitSec,
    vote: vote === null ? null : { id: 1, token: 'A'.repeat(16), openedAt: null, openedAgoSec: null, verifiedAt: null, failedAt: null, failReason: null, ...vote },
  });
  it('maps the row to the window states', () => {
    expect(stateOf(row(null, 100))).toBe('cooldown');
    expect(stateOf(row({}))).toBe('vote');
    expect(stateOf(row({ openedAt: '2026-11-26T07:59:00Z', openedAgoSec: 60 }))).toBe('pending');
    expect(stateOf(row({ openedAt: '2026-11-26T07:00:00Z', openedAgoSec: 3600 }))).toBe('delayed');
    expect(stateOf(row({ openedAt: '2026-11-26T07:59:00Z', openedAgoSec: 60, failedAt: '2026-11-26T07:59:30Z', failReason: 'x' }))).toBe('failed');
    expect(stateOf(row({ openedAt: '2026-11-26T07:59:40Z', openedAgoSec: 20, failedAt: '2026-11-26T07:59:30Z', failReason: 'x' }))).toBe('pending');
    expect(stateOf(row({ verifiedAt: '2026-11-26T07:59:00Z' }))).toBe('ready');
    expect(stateOf(row({ verifiedAt: '2026-11-26T07:59:00Z' }, 50))).toBe('cooldown');
  });
});

describe('the mails', () => {
  it('mails each claim once, waits without a character or on a failure, and never sends twice', async () => {
    let now = Date.UTC(2026, 10, 26);
    const store = new MemoryVoteStore([{ account: 'tester1', idPlayer: '0000001', name: 'Alpha' }], () => now);
    const lines: string[] = [];
    const log = { info: (l: string) => lines.push(l), warn: (l: string) => lines.push(l) };
    for (const account of ['tester1', 'nobody']) {
      const token = (await store.state(account, newToken(), true)).vote!.token;
      await store.pingback(token, true, null, null, null);
      await store.claim({ account, requestId: 'r1', idPlayer: '0000001', characterName: 'Alpha', address: '1.2.3.4' });
    }
    store.failNext = 'mail down';
    expect(await deliverVoteClaims({ admin: store, mail: store }, log)).toEqual({ sent: 0, waiting: 0 });
    expect(lines.some((l) => l.includes('could not be read'))).toBe(true);
    expect(await deliverVoteClaims({ admin: store, mail: store }, log)).toEqual({ sent: 1, waiting: 1 });
    expect(store.mails.map((m) => [m.itemId, m.count, m.title, m.text])).toEqual(VOTE_REWARD.map((r) => [r.itemId, r.count, voteMailTitle(1), VOTE_MAIL_TEXT]));
    expect(await deliverVoteClaims({ admin: store, mail: store }, log)).toEqual({ sent: 0, waiting: 1 });
    expect(store.mails).toHaveLength(VOTE_REWARD.length);
    now += 1000;
    const job = new VoteMailJob({ admin: store, mail: store }, log);
    const [a, b] = await Promise.all([job.run(), job.run()]);
    expect([a, b].filter((r) => r === undefined)).toHaveLength(1);
    expect(VOTE_MAIL_TEXT.length).toBeLessThanOrEqual(255);
  });
});

describe('vote.sql', () => {
  const sql = readFileSync(fileURLToPath(new URL('../sql/vote.sql', import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
  const body = (name: string): string => {
    const start = sql.indexOf(`CREATE PROCEDURE dbo.${name}\n`);
    expect(start, name).toBeGreaterThanOrEqual(0);
    return sql.slice(start, sql.indexOf('\nGO\n', start));
  };
  const grants = [...sql.matchAll(/GRANT EXECUTE ON OBJECT::dbo\.(\w+) TO \[(\w+)\]/g)].map((m) => `${m[1]} ${m[2]}`);

  it('makes its tables only when missing, and never touches the game tables but by MAIL_STR', () => {
    for (const table of ['WEB_VOTE_ACCOUNT', 'WEB_VOTE', 'WEB_VOTE_SENT']) expect(sql).toContain(`IF OBJECT_ID(N'dbo.${table}', N'U') IS NULL`);
    expect(sql).not.toMatch(/DROP TABLE|TRUNCATE|DELETE /i);
    expect(sql).not.toMatch(/(UPDATE|INSERT)\s+(dbo\.)?(CHARACTER_TBL|INVENTORY|BANK|MAIL_TBL|ACCOUNT_TBL)/i);
    expect(sql).toContain('token char(16) NOT NULL CONSTRAINT UQ_WEB_VOTE_token UNIQUE');
    expect(sql).toContain('CHECK (claimedAt IS NULL OR verifiedAt IS NOT NULL)');
  });

  it('claims and makes tokens under the account lock, on the server clock, after the repeat check', () => {
    for (const name of ['usp_WebVoteState', 'usp_WebVoteClaim']) {
      const text = body(name);
      expect(text).toContain('SET XACT_ABORT ON');
      expect(text).toContain('WEB_VOTE_ACCOUNT WITH (UPDLOCK, HOLDLOCK)');
      expect(text).toContain('SYSUTCDATETIME()');
      expect(text).toContain('DATEADD(hour, @cooldownHours');
    }
    const claim = body('usp_WebVoteClaim');
    expect(claim.indexOf('requestId = @requestId')).toBeLessThan(claim.indexOf('BEGIN TRANSACTION'));
    expect(claim).toContain('WHEN @next > @now THEN -2 WHEN @verified IS NULL THEN -1 ELSE 1');
    expect(body('usp_WebVotePingback')).toContain('IF @verified IS NOT NULL');
    // never under 24 hours whatever the caller sends; a repeat only within the hour (the final review)
    for (const name of ['usp_WebVoteState', 'usp_WebVoteClaim']) expect(body(name)).toContain('IF @cooldownHours IS NULL OR @cooldownHours < 24 SET @cooldownHours = 24');
    expect(claim.split('requestId = @requestId AND claimedAt > DATEADD(hour, -1, @now)')).toHaveLength(3);
  });

  it('takes a slot per reward stack: the seven of VOTE_REWARD, the 1-hour Auto Play capsule last (2026-12-22)', () => {
    const mail = body('usp_AdminVoteMailSend');
    expect(VOTE_REWARD.map((r) => r.itemId)).toEqual([10270, 10218, 10207, 10208, 20281, 20282, 20992]);
    const last = VOTE_REWARD.length;
    for (let slot = 1; slot <= last; slot++) {
      expect(mail).toContain(`@item${slot} int = 0, @count${slot} int = 0`);
      expect(mail).toContain(slot < last ? `WHEN ${slot} THEN @item${slot} ` : `ELSE @item${slot} END`);
    }
    expect(mail).not.toContain(`@item${last + 1}`);
    expect(mail).toContain(`WHILE @slot <= ${last}\n`);
  });

  it('mails the reward bound, once, and gives each login only its own procedures', () => {
    const mail = body('usp_AdminVoteMailSend');
    expect(mail).toContain('@byFlag = 2');
    expect(mail).toContain('WEB_VOTE_SENT WITH (UPDLOCK, HOLDLOCK)');
    expect(mail).toContain("@serverindex = '51'");
    expect(grants.sort()).toEqual([
      'usp_AdminVoteMailSend flyffweb_admin', 'usp_AdminVoteMarkDelivered flyffweb_admin', 'usp_AdminVotePending flyffweb_admin',
      'usp_AdminVotePendingOne flyffweb_admin', 'usp_WebVoteClaim flyffweb_site', 'usp_WebVotePingback flyffweb_site', 'usp_WebVoteState flyffweb_site',
    ]);
  });
});
