// The bots' step loop (2026-12-09: the logins are the manager's, src/manager): the world screen's frame loop without a
// screen: the rules steps owed by the real clock (`FixedStepper`, 60 a second) for every bot in the world. A bot that
// throws is logged (once a minute at most) and the others go on.
import { FixedStepper } from '@flyffweb/client/src/world/sim/stepper';

/** 2026-12-09 (bot service): a bot the step loop steps while it is in the world. */
export interface Steppable {
  readonly name: string;
  playing(): boolean;
  frame(): void;
  step(): void;
}

export interface RunnerDeps {
  now(): number;
  log(line: string): void;
}

const LOOP_MS = 8;
const ERROR_EVERY_MS = 60_000;
/** Loops this far apart (the loop runs every few ms): the program stood still in between (ms). */
const STOOD_STILL_MS = 5_000;

/**
 * Says how long the program stood still when a loop comes `STOOD_STILL_MS` late or more (2026-11-24, first run of 120:
 * whether a busy server stops the bots' program for seconds, as every walking bot then said "stuck" at once).
 */
export class StallWatch {
  private last: number | undefined;

  seen(now: number): number | undefined {
    const gap = this.last === undefined ? 0 : now - this.last;
    this.last = now;
    return gap >= STOOD_STILL_MS ? gap : undefined;
  }
}

/**
 * The world screen's frame loop without a screen (2026-12-09: out of `Runner`, for the bot service's workers): the
 * rules steps owed by the real clock (`FixedStepper`, 60 a second) for every bot in the world, `bots()` read at each
 * loop. A bot that throws is logged (once a minute at most) and the others go on.
 */
export class StepLoop {
  private readonly lastError = new Map<string, number>();
  private readonly stepper = new FixedStepper();
  private readonly stall = new StallWatch();
  private timer: ReturnType<typeof setInterval> | undefined;
  private last = performance.now();

  constructor(private readonly bots: () => readonly Steppable[], private readonly deps: RunnerDeps) {}

  start(): void {
    this.last = performance.now();
    this.timer = setInterval(() => this.loop(), LOOP_MS);
  }

  stop(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
  }

  private loop(): void {
    const stood = this.stall.seen(this.deps.now());
    if (stood !== undefined) this.deps.log(`the program stood still for ${(stood / 1000).toFixed(1)} s (a walk does not count that time as stuck)`);
    const now = performance.now();
    const steps = this.stepper.advance((now - this.last) / 1000);
    this.last = now;
    const bots = this.bots();
    for (const bot of bots) if (bot.playing()) this.guard(bot, () => bot.frame());
    for (let i = 0; i < steps; i++) {
      for (const bot of bots) if (bot.playing()) this.guard(bot, () => bot.step());
    }
  }

  private guard(bot: Steppable, run: () => void): void {
    try {
      run();
    } catch (error) {
      const now = this.deps.now();
      if (now - (this.lastError.get(bot.name) ?? -Infinity) >= ERROR_EVERY_MS) {
        this.lastError.set(bot.name, now);
        this.deps.log(`${bot.name}: a step failed: ${(error as Error).stack ?? (error as Error).message}`);
      }
    }
  }
}
