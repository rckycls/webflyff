// 2026-12-09 (bot service): a worker thread's bots. The manager says who logs in and out; the worker does it, steps the
// bots in the world (`StepLoop`) and tells the manager what happened. A logout waits for the bot's fight to end (checked
// every second, a minute at the most), as a player finishes the monster before leaving. A session that ends by itself
// (the server closed it, a vendor's restock relog) is `left` not asked. Its status goes up every 10 s, the bots' stock
// every 5 minutes, at the stop and as each bot leaves (its last count, 2026-12-09 review).
import { StepLoop } from '../runner';
import type { Steppable } from '../runner';
import type { FromWorker, ToWorker, WorkerBotStatus } from './protocol';

export interface WorkerBot extends Steppable {
  readonly account: string;
  enter(): Promise<void>;
  leave(): Promise<void>;
  /** Its role ends and what it held is free (`BotController.end`). */
  end(sessionOver?: boolean): void;
  fighting(): boolean;
  status(): WorkerBotStatus;
  supplies(): Record<number, number> | undefined;
  /** Set by the worker: its session ended while in the world (`relog`: it left to come back, a vendor's restock). */
  onEnded: ((message: string, relog: boolean) => void) | undefined;
}

export interface WorkerDeps {
  now(): number;
  log(line: string): void;
  every(ms: number, fn: () => void): { stop(): void };
  /** How busy the thread was since the last status (%); none: 0. */
  busy?: () => number;
}

const STATUS_EVERY_MS = 10_000;
const STOCK_EVERY_MS = 300_000;
const FIGHT_CHECK_MS = 1_000;
const FIGHT_WAIT_MS = 60_000;

export class BotWorker {
  private readonly byAccount = new Map<string, WorkerBot>();
  private readonly entering = new Set<string>();
  private readonly leaving = new Set<string>();
  private readonly loop: StepLoop;
  private timers: Array<{ stop(): void }> = [];
  private stopping = false;

  constructor(private readonly bots: WorkerBot[], private readonly post: (m: FromWorker) => void, private readonly deps: WorkerDeps) {
    for (const bot of bots) {
      this.byAccount.set(bot.account, bot);
      bot.onEnded = (message, relog) => {
        if (this.stopping || this.leaving.has(bot.account)) return;
        this.postStock(bot);
        post({ type: 'left', account: bot.account, message, asked: false, relog });
      };
    }
    this.loop = new StepLoop(() => bots, deps);
  }

  handle(msg: ToWorker): void {
    if (msg.type === 'stop') void this.stop();
    else if (msg.type === 'login') this.login(msg.account);
    else if (msg.type === 'logout') void this.logout(msg.account);
    // (2026-12-09, part 2: a habit answer goes to the worker's habit gate, not here)
  }

  /** The step loop and the timers; says it is ready. */
  start(): void {
    this.loop.start();
    this.timers = [
      this.deps.every(STATUS_EVERY_MS, () => this.post({ type: 'status', busyPercent: this.deps.busy?.() ?? 0, bots: this.bots.map((b) => b.status()) })),
      this.deps.every(STOCK_EVERY_MS, () => this.postStock()),
    ];
    this.post({ type: 'ready' });
  }

  /** The stock, then every bot leaves; then `stopped`. */
  async stop(): Promise<void> {
    if (this.stopping) return;
    this.stopping = true;
    for (const t of this.timers) t.stop();
    this.timers = [];
    this.loop.stop();
    this.postStock();
    await Promise.all(this.bots.map(async (bot) => {
      bot.end();
      await bot.leave().catch((error: Error) => this.deps.log(`${bot.name} leave: ${error.message}`));
    }));
    this.post({ type: 'stopped' });
  }

  private login(account: string): void {
    if (this.stopping) return;
    const bot = this.byAccount.get(account);
    if (bot === undefined) {
      this.post({ type: 'enterFailed', account, message: 'not in this worker' });
      return;
    }
    if (bot.playing() || this.entering.has(account) || this.leaving.has(account)) return;
    this.entering.add(account);
    bot.enter().then(
      () => {
        this.entering.delete(account);
        if (!this.stopping) this.post({ type: 'entered', account });
      },
      (error: Error) => {
        this.entering.delete(account);
        if (!this.stopping) this.post({ type: 'enterFailed', account, message: error.message });
      },
    );
  }

  private async logout(account: string): Promise<void> {
    const bot = this.byAccount.get(account);
    if (bot === undefined || this.leaving.has(account) || this.stopping) return;
    this.leaving.add(account);
    await this.fightOver(bot);
    if (this.stopping) return;
    this.postStock(bot);
    bot.end();
    await bot.leave().catch((error: Error) => this.deps.log(`${bot.name} leave: ${error.message}`));
    this.leaving.delete(account);
    if (!this.stopping) this.post({ type: 'left', account, message: 'logged out', asked: true, relog: false });
  }

  /** Resolves once the bot is not fighting, a minute at the most (or at the stop). */
  private fightOver(bot: WorkerBot): Promise<void> {
    if (!bot.fighting()) return Promise.resolve();
    const until = this.deps.now() + FIGHT_WAIT_MS;
    return new Promise((resolve) => {
      const check = this.deps.every(FIGHT_CHECK_MS, () => {
        if (bot.fighting() && this.deps.now() < until && !this.stopping) return;
        check.stop();
        resolve();
      });
    });
  }

  /** The counts of the bots in the world (all, or `only` as it leaves: none posted when it is not in the world). */
  private postStock(only?: WorkerBot): void {
    const bots: Record<string, Record<number, number>> = {};
    for (const bot of only === undefined ? this.bots : [only]) {
      const held = bot.supplies();
      if (held !== undefined) bots[bot.account] = held;
    }
    if (only !== undefined && Object.keys(bots).length === 0) return;
    this.post({ type: 'stock', at: this.deps.now(), bots });
  }
}
