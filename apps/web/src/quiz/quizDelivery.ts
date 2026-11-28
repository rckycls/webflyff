// Quiz Event (2026-11-28): a winner's reward goes by in-game mail (the game moves "Quiz reward #<id>" mails into the bag),
// with the panel's login: right after the win (the engine's onReward -> runOne) and every 5 minutes for whatever still
// waits (QuizMailJob, a minute after start). usp_AdminQuizMailSend writes a reward's mails once; the reward is then marked
// sent. Nothing here throws: a failure marks the reward failed (tries + 1) with one warning line and the next run tries
// again; a character that is gone leaves it waiting. A run asked for while one runs is skipped.

import type { Logger } from '../log';
import { logWord } from '../vip/siteVip';
import type { QuizMailStore, QuizRewardRow } from './quizStore';

export const QUIZ_REWARDS_PER_PAGE = 50;
export const QUIZ_MAX_REWARD_PAGES = 40;
export const QUIZ_JOB_FIRST_MS = 60_000;
export const QUIZ_JOB_EVERY_MS = 5 * 60_000;

export const quizMailTitle = (rewardId: number): string => `Quiz reward #${rewardId}`;
export const QUIZ_MAIL_TEXT = 'Congratulations on winning the FlyFF Quiz Event! Bound to your character. Collect within 15 days.';
const BOUND_SENTENCE = ' Bound to your character.';
export const quizMailText = (bound: boolean): string => (bound ? QUIZ_MAIL_TEXT : QUIZ_MAIL_TEXT.replace(BOUND_SENTENCE, ''));

const message = (error: unknown): string => String((error as Error)?.message ?? error).replace(/[\r\n]+/g, ' ');

export class QuizMailJob {
  private running = false;
  private readonly inFlight = new Set<number>();
  private timers: NodeJS.Timeout[] = [];

  constructor(private readonly store: QuizMailStore, private readonly log: Logger, private readonly clock: () => number) {}

  /** One reward: true when its mail is written (now or before). Never throws. */
  private async deliver(reward: QuizRewardRow): Promise<boolean> {
    if (this.inFlight.has(reward.id)) return false;
    this.inFlight.add(reward.id);
    try {
      const sent = await this.store.send(reward, quizMailTitle(reward.id), quizMailText(reward.bound));
      if (sent.result === 0) {
        this.log.warn(`quiz: reward ${reward.id} waits: the character ${logWord(reward.characterName)} is gone`);
        return false;
      }
      await this.store.markSent(reward.id, this.clock());
      this.log.info(`quiz: reward ${reward.id} mailed to ${logWord(reward.characterName)} (event ${reward.eventId})`);
      return true;
    } catch (error) {
      this.log.warn(`quiz: reward ${reward.id} not mailed (tried again in 5 minutes): ${message(error)}`);
      try {
        await this.store.markFailed(reward.id, message(error), this.clock());
      } catch (again) {
        this.log.warn(`quiz: reward ${reward.id} not marked failed: ${message(again)}`);
      }
      return false;
    } finally {
      this.inFlight.delete(reward.id);
    }
  }

  /** Every waiting reward; how many were mailed, or undefined when a run was already going. */
  async run(): Promise<number | undefined> {
    if (this.running) return undefined;
    this.running = true;
    try {
      const pending: QuizRewardRow[] = [];
      try {
        for (let afterId = 0, page = 0; page < QUIZ_MAX_REWARD_PAGES; page++) {
          const rows = await this.store.pendingRewards(QUIZ_REWARDS_PER_PAGE, afterId);
          pending.push(...rows);
          if (rows.length < QUIZ_REWARDS_PER_PAGE) break;
          afterId = rows[rows.length - 1]!.id;
        }
      } catch (error) {
        this.log.warn(`quiz: the rewards waiting for their mail could not be read: ${message(error)}`);
        return 0;
      }
      let sent = 0;
      for (const reward of pending) if (await this.deliver(reward)) sent++;
      return sent;
    } finally {
      this.running = false;
    }
  }

  /** One reward, right after the win; a reward not waiting (sent, a bot's) is skipped. */
  async runOne(id: number): Promise<void> {
    try {
      const reward = await this.store.pendingReward(id);
      if (reward !== undefined) await this.deliver(reward);
    } catch (error) {
      this.log.warn(`quiz: reward ${id} not mailed now (the mail job tries again): ${message(error)}`);
    }
  }

  start(firstMs = QUIZ_JOB_FIRST_MS, everyMs = QUIZ_JOB_EVERY_MS): void {
    const tick = () => { void this.run(); };
    this.timers.push(setTimeout(tick, firstMs).unref(), setInterval(tick, everyMs).unref());
  }

  stop(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers = [];
  }
}
