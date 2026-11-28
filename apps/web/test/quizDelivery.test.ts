// Quiz Event (2026-11-28): the reward mail job on a memory mail store: one mail set per reward even when run twice at once,
// a failure marked and retried next run, a bot's reward skipped, a gone character left waiting.

import { expect, it } from 'vitest';
import type { Logger } from '../src/log';
import { QUIZ_MAIL_TEXT, QuizMailJob, quizMailTitle } from '../src/quiz/quizDelivery';
import type { QuizMailStore, QuizRewardRow } from '../src/quiz/quizStore';

interface Row extends QuizRewardRow { status: 'waiting' | 'sent' | 'bot'; lastError: string | null }

class MemoryMail implements QuizMailStore {
  rows: Row[] = [];
  mails: Array<{ rewardId: number; title: string; text: string }> = [];
  failSend = new Set<number>();
  gone = new Set<number>();
  delayMs = 0;
  async pendingRewards(limit: number, afterId: number) {
    return this.rows.filter((r) => r.status === 'waiting' && r.id > afterId).slice(0, limit);
  }
  async pendingReward(id: number) {
    return this.rows.find((r) => r.id === id && r.status === 'waiting');
  }
  async send(reward: QuizRewardRow, title: string, text: string): Promise<{ result: 0 | 1 }> {
    if (this.delayMs > 0) await new Promise((r) => setTimeout(r, this.delayMs));
    if (this.failSend.has(reward.id)) throw new Error('mail table locked');
    if (this.gone.has(reward.id)) return { result: 0 };
    if (!this.mails.some((m) => m.rewardId === reward.id)) this.mails.push({ rewardId: reward.id, title, text });
    return { result: 1 };
  }
  async markSent(id: number) { this.rows.find((r) => r.id === id)!.status = 'sent'; }
  async markFailed(id: number, error: string) {
    const r = this.rows.find((x) => x.id === id)!;
    r.tries++;
    r.lastError = error;
  }
}

function setup() {
  const mail = new MemoryMail();
  const lines = { info: [] as string[], warn: [] as string[] };
  const log: Logger = { info: (l) => lines.info.push(l), warn: (l) => lines.warn.push(l) };
  const add = (id: number, o: Partial<Row> = {}) => {
    mail.rows.push({ id, eventId: 1, idPlayer: '0000001', characterName: `Hero${id}`, items: [{ itemId: 100, count: 2 }], bound: true, tries: 0, status: 'waiting', lastError: null, ...o });
  };
  return { mail, lines, add, job: new QuizMailJob(mail, log, () => 1_000) };
}

it('mails each waiting reward once, titled by its id, then marks it sent', async () => {
  const t = setup();
  t.add(1);
  t.add(2);
  expect(await t.job.run()).toBe(2);
  expect(t.mail.mails.map((m) => m.title)).toEqual([quizMailTitle(1), quizMailTitle(2)]);
  expect(t.mail.mails[0]!.text).toBe(QUIZ_MAIL_TEXT);
  expect(t.mail.rows.every((r) => r.status === 'sent')).toBe(true);
  expect(t.lines.info).toHaveLength(2);
  expect(await t.job.run()).toBe(0);
  expect(t.mail.mails).toHaveLength(2);
});

it('drops the Bound sentence when the reward is not bound', async () => {
  const t = setup();
  t.add(1, { bound: false });
  await t.job.run();
  expect(t.mail.mails[0]!.text).toBe('Congratulations on winning the FlyFF Quiz Event! Collect within 15 days.');
});

it('writes one mail set when run twice at once (the second run is skipped), also against runOne', async () => {
  const t = setup();
  t.mail.delayMs = 20;
  t.add(1);
  const [a, b, c] = await Promise.all([t.job.run(), t.job.run(), t.job.runOne(1)]);
  expect([a, b].filter((x) => x === undefined)).toHaveLength(1);
  expect(c).toBeUndefined();
  expect(t.mail.mails).toHaveLength(1);
});

it('a store failure marks the reward failed with a warning and the next run retries it', async () => {
  const t = setup();
  t.add(1);
  t.add(2);
  t.mail.failSend.add(1);
  expect(await t.job.run()).toBe(1);
  expect(t.mail.rows[0]).toMatchObject({ status: 'waiting', tries: 1, lastError: 'mail table locked' });
  expect(t.mail.rows[1]!.status).toBe('sent');
  expect(t.lines.warn.some((l) => /reward 1 not mailed/.test(l))).toBe(true);
  t.mail.failSend.clear();
  expect(await t.job.run()).toBe(1);
  expect(t.mail.rows[0]!.status).toBe('sent');
});

it('skips a bot reward and anything not waiting', async () => {
  const t = setup();
  t.add(1, { status: 'bot' });
  t.add(2, { status: 'sent' });
  expect(await t.job.run()).toBe(0);
  await t.job.runOne(1);
  await t.job.runOne(99);
  expect(t.mail.mails).toHaveLength(0);
});

it('leaves a reward waiting, with a warning, when its character is gone', async () => {
  const t = setup();
  t.add(1);
  t.mail.gone.add(1);
  expect(await t.job.run()).toBe(0);
  expect(t.mail.rows[0]!.status).toBe('waiting');
  expect(t.lines.warn.some((l) => /reward 1 waits/.test(l))).toBe(true);
});

it('runOne mails one reward now; a failed pending read is a warning, not a throw', async () => {
  const t = setup();
  t.add(1);
  await t.job.runOne(1);
  expect(t.mail.rows[0]!.status).toBe('sent');
  t.mail.pendingReward = async () => { throw new Error('down'); };
  await t.job.runOne(1);
  expect(t.lines.warn.some((l) => /reward 1 not mailed now/.test(l))).toBe(true);
  t.mail.pendingRewards = async () => { throw new Error('down'); };
  expect(await t.job.run()).toBe(0);
});
