import { FixedStepper, MAX_STEPS_PER_FRAME, STEPS_PER_SECOND } from './sim/stepper';

interface PulseSource { addEventListener(type: 'message', listener: () => void): void; terminate(): void }

/**
 * Gameplay time is independent of requestAnimationFrame, which stops in hidden tabs. 2026-11-27: a drawn frame also
 * asks for the steps owed by its time (`pump`) before it draws, so steps and frames keep in time; the worker's pulses
 * then find little or nothing owed, and run the steps alone while no frame is drawn.
 */
export class SimulationClock {
  private readonly worker: PulseSource;
  private readonly stepper = new FixedStepper();
  private last: number;
  /**
   * Told the steps a stall (a frozen or hidden page) dropped, before the ones that run: the world's clock takes their
   * time, or every buff would show that much more left than the server has (owner 2026-12-14).
   */
  onLost: ((steps: number) => void) | null = null;
  constructor(private readonly tick: (steps: number, now: number) => void, private readonly paused: () => boolean,
    factory: () => PulseSource = () => new Worker(new URL('./simulation.worker.ts', import.meta.url), { type: 'module' }),
    private readonly now: () => number = () => performance.now()) {
    this.last = now();
    this.worker = factory();
    this.worker.addEventListener('message', () => this.pump());
  }
  /** Runs the steps owed since the last call (none while paused, whose time is let go). */
  pump(): void {
    const time = this.now(), dt = (time - this.last) / 1000; this.last = time;
    if (this.paused()) return;
    const steps = this.stepper.advance(dt);
    if (this.stepper.lost > 0) this.onLost?.(this.stepper.lost);
    if (steps > 0) this.tick(steps, time);
  }
  /** Before messages are applied: a stall's time goes on the clock first, or a buff just sent would lose it again. */
  settle(): void {
    if (this.paused()) return;
    const over = Math.floor((this.now() - this.last) * STEPS_PER_SECOND / 1000) - MAX_STEPS_PER_FRAME;
    if (over <= 0) return;
    this.last += over * 1000 / STEPS_PER_SECOND;
    this.onLost?.(over);
  }
  dispose(): void { this.worker.terminate(); }
}

/**
 * The time a map takes to load: no rules run (there is no `SimulationClock` yet), and every buff the server sent with
 * the character goes on ticking there (owner 2026-12-14). `settle` gives the steps passed since the last one.
 */
export class LoadClock {
  private last: number;
  constructor(private readonly onLost: (steps: number) => void,
    private readonly now: () => number = () => performance.now()) {
    this.last = now();
  }
  settle(): void {
    const steps = Math.floor((this.now() - this.last) * STEPS_PER_SECOND / 1000);
    if (steps <= 0) return;
    this.last += steps * 1000 / STEPS_PER_SECOND;
    this.onLost(steps);
  }
}
