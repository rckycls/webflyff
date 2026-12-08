// The bots' loop: logins through the scheduler (one at a time, a few seconds apart, waiting longer after each failure),
// and the world screen's frame loop without a screen: the rules steps owed by the real clock (`FixedStepper`, 60 a
// second) for every bot in the world. A bot that throws is logged (once a minute at most) and the others go on.
import { FixedStepper } from '@flyffweb/client/src/world/sim/stepper';
import { LoginScheduler } from './scheduler';

/** 2026-12-09 (bot service): a bot the step loop steps while it is in the world. */
export interface Steppable {
  readonly name: string;
  playing(): boolean;
  frame(): void;
  step(): void;
}

export interface BotHandle extends Steppable {
  enter(): Promise<void>;
  leave(): Promise<void>;
  /** Set by the runner: the bot's session ended while it was in the world. */
  onEnded: ((message: string) => void) | undefined;
}

export interface RunnerDeps {
  now(): number;
  log(line: string): void;
}

const PUMP_MS = 250;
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

export class Runner {
  private readonly scheduler: LoginScheduler;
  private readonly byName = new Map<string, BotHandle>();
  private readonly entering = new Set<string>();
  private readonly steps: StepLoop;
  private pumpTimer: ReturnType<typeof setInterval> | undefined;
  private stopping = false;

  constructor(private readonly handles: readonly BotHandle[], private readonly deps: RunnerDeps) {
    this.steps = new StepLoop(() => handles, deps);
    this.scheduler = new LoginScheduler(deps.now);
    for (const handle of handles) {
      this.byName.set(handle.name, handle);
      this.scheduler.add(handle.name);
      handle.onEnded = (message) => {
        if (this.stopping) return;
        deps.log(`${handle.name} left the world: ${message}`);
        this.scheduler.ended(handle.name);
      };
    }
  }

  /** Starts the logins and the rules loop. */
  start(): void {
    this.pumpTimer = setInterval(() => void this.pump(), PUMP_MS);
    this.steps.start();
  }

  /** Hands out the next login, if one is due. Resolves once that login settled (tests await it; the timer does not). */
  async pump(): Promise<void> {
    if (this.stopping) return;
    const name = this.scheduler.next();
    if (name === undefined) return;
    const handle = this.byName.get(name)!;
    this.entering.add(name);
    try {
      await handle.enter();
      if (this.stopping) return;
      this.scheduler.entered(name);
      this.deps.log(`${name} entered`);
    } catch (error) {
      this.deps.log(`${name} could not enter: ${(error as Error).message}`);
      this.scheduler.failed(name);
    } finally {
      this.entering.delete(name);
    }
  }

  /** Stops logging in and stepping, and leaves every bot (both connections closed). */
  async stop(): Promise<void> {
    this.stopping = true;
    if (this.pumpTimer !== undefined) clearInterval(this.pumpTimer);
    this.steps.stop();
    await Promise.all(this.handles.map((handle) => handle.leave().catch((error: Error) => this.deps.log(`${handle.name} leave: ${error.message}`))));
  }
}
