// 2026-12-25: the owner's private Discord channel hears when the panel sees trouble, so he knows without opening it:
// the World server down while the Database server runs (a crash), up again, a failed panel login, a server button's
// job that failed, and no database backup for more than a day. On while the --env file has
// DISCORD_ADMIN_ALERTS_WEBHOOK_URL. Each kind posts at most once in 10 minutes; a post that fails only warns.

import type { Logger } from '../log';

export const ADMIN_ALERTS_KEY = 'DISCORD_ADMIN_ALERTS_WEBHOOK_URL';
const QUIET_MS = 10 * 60_000;
export const BACKUP_OLD_MS = 26 * 3_600_000;

export interface AlertPoster {
  on(): boolean;
  post(message: { content: string; embeds: never[]; allowed_mentions: { parse: never[] } }): Promise<{ posted: boolean; problem?: string }>;
}

export class AdminAlerts {
  private readonly last = new Map<string, number>();
  private worldDown = false;
  private backupDay = '';

  constructor(private readonly poster: AlertPoster, private readonly log: Logger, private readonly now: () => number = Date.now) {}

  /** Posts unless this kind was posted in the last 10 minutes. Never throws. */
  async say(kind: string, text: string): Promise<boolean> {
    if (!this.poster.on()) return false;
    const now = this.now();
    if (now - (this.last.get(kind) ?? -QUIET_MS) < QUIET_MS) return false;
    this.last.set(kind, now);
    try {
      // no mentions, and Discord's markdown cannot be opened by a name: the text is the panel's own words
      const result = await this.poster.post({ content: text.slice(0, 1800), embeds: [], allowed_mentions: { parse: [] } });
      if (!result.posted) this.log.warn(`admin alerts: not posted (${kind}): ${result.problem ?? 'no answer'}`);
      return result.posted;
    } catch (error) {
      this.log.warn(`admin alerts: not posted (${kind}): ${String((error as Error)?.message ?? error).replace(/[\r\n]+/g, ' ')}`);
      return false;
    }
  }

  /** The minute's look at the servers: says when the World goes down while the Database server runs, and when it is back. */
  async servers(servers: { name: string; up: string }[]): Promise<void> {
    const up = (name: string) => servers.find((s) => s.name === name)?.up === 'up';
    const down = !up('World') && up('Database');
    if (down && !this.worldDown) {
      this.worldDown = true;
      await this.say('world-down', ':red_circle: **The World server is down** while the Database server runs. It may have crashed: nobody can play. Open the admin panel > Status.');
    } else if (!down && this.worldDown && up('World')) {
      this.worldDown = false;
      await this.say('world-up', ':green_circle: The World server is up again.');
    }
  }

  async loginFailed(address: string): Promise<void> {
    await this.say('login-failed', `:warning: A failed login on the admin panel from \`${address.replace(/[^0-9a-fA-F.:]/g, '').slice(0, 45)}\`. If that was not you, check the panel's Log.`);
  }

  async jobFailed(job: string, code: number | null): Promise<void> {
    await this.say(`job-${job}`, `:x: The panel's server job **${job.replace(/[^A-Za-z]/g, '')}** failed (exit code ${code ?? 'none'}). Its last lines are in the panel's Log.`);
  }

  /** Once a day at most: the newest backup is older than 26 hours, or there is none. */
  async backups(newestAt: string | null): Promise<void> {
    const now = this.now();
    if (newestAt !== null && now - Date.parse(newestAt) < BACKUP_OLD_MS) return;
    const day = new Date(now).toISOString().slice(0, 10);
    if (day === this.backupDay) return;
    this.backupDay = day;
    await this.say('backup-old', newestAt === null ? ':warning: There is no database backup in the backups folder.'
      : `:warning: The newest database backup is ${Math.floor((now - Date.parse(newestAt)) / 3_600_000)} hours old. The daily backup may have stopped.`);
  }
}
