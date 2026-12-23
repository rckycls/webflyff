// VIP Drops (custom, owner 2026-12-23): the job, every minute: each live VIP whose time has come gets a random item of their
// own and a new time (a VIP without one gets their first time), and the claimed drops still waiting for their mail are
// mailed. A claim is also mailed at once (deliverDrop). Nothing here throws: a failure is one warning line and the next
// minute tries again; a drop is never lost and its mail never written twice (WEB_VIPDROP_SENT).

import type { Logger } from '../log';
import { firstDropSec, nextDropSec, pickDrop } from './dropStore';
import type { DropAdminStore, PendingDrop } from './dropStore';

export const DROP_JOB_FIRST_MS = 30_000;
export const DROP_JOB_EVERY_MS = 60_000;
/** The most VIPs rolled for, and the most mails written, in one run. */
const ROLLS_A_RUN = 200;
const MAILS_A_RUN = 200;

export const dropMailTitle = (dropId: number): string => `VIP drop #${dropId}`;
export const DROP_MAIL_TEXT = 'Your VIP Drop. Thank you for supporting the server! Bound to your character. Collect within 15 days.';

const message = (error: unknown): string => String((error as Error)?.message ?? error).replace(/[\r\n]+/g, ' ');

async function deliver(store: DropAdminStore, drop: PendingDrop): Promise<void> {
  const sent = await store.mail(drop, dropMailTitle(drop.id), DROP_MAIL_TEXT);
  if (sent.result !== 0 && sent.idPlayer !== null) await store.markDelivered(drop.id, sent.idPlayer, sent.characterName);
}

/** One claimed drop's mail, right after the claim. */
export async function deliverDrop(store: DropAdminStore, log: Logger, dropId: number): Promise<void> {
  try {
    for (const drop of await store.pending(1, 0, dropId)) await deliver(store, drop);
  } catch (error) {
    log.warn(`vip drops: drop ${dropId} not mailed now (tried again in a minute): ${message(error)}`);
  }
}

export class DropJob {
  private running = false;
  private timers: NodeJS.Timeout[] = [];
  /** The last warning of each kind: the same trouble (vipdrops.sql not run yet) is said once, not every minute. */
  private readonly said = new Map<string, string>();

  constructor(private readonly store: DropAdminStore, private readonly log: Logger, private readonly random: () => number = Math.random) {}

  async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.roll();
      await this.mails();
    } finally {
      this.running = false;
    }
  }

  private warn(kind: string, line: string): void {
    if (this.said.get(kind) === line) return;
    this.said.set(kind, line);
    this.log.warn(line);
  }

  private async roll(): Promise<void> {
    try {
      const { perDay, pool, accounts } = await this.store.due(ROLLS_A_RUN);
      let given = 0;
      for (const { account, turn } of accounts) {
        const item = turn < 0 ? null : pickDrop(pool, this.random);
        const nextSec = turn < 0 ? firstDropSec(this.random) : nextDropSec(perDay, this.random);
        if ((await this.store.give(account, turn, nextSec, item)) && item !== null) given++;
      }
      this.said.delete('roll');
      if (given > 0) this.log.info(`vip drops: ${given} random drop(s) given`);
    } catch (error) {
      this.warn('roll', `vip drops: the random drops were not given (tried again in a minute): ${message(error)}`);
    }
  }

  private async mails(): Promise<void> {
    try {
      const waiting = await this.store.pending(MAILS_A_RUN, 0);
      this.said.delete('mails');
      for (const drop of waiting) {
        try {
          await deliver(this.store, drop);
        } catch (error) {
          this.warn(`drop ${drop.id}`, `vip drops: drop ${drop.id} not mailed (tried again in a minute): ${message(error)}`);
        }
      }
    } catch (error) {
      this.warn('mails', `vip drops: the drops waiting for their mail could not be read: ${message(error)}`);
    }
  }

  start(firstMs = DROP_JOB_FIRST_MS, everyMs = DROP_JOB_EVERY_MS): void {
    const tick = (): void => { void this.run(); };
    this.timers.push(setTimeout(tick, firstMs).unref(), setInterval(tick, everyMs).unref());
  }

  stop(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers = [];
  }
}
