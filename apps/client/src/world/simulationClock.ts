import { FixedStepper } from './sim/stepper';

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
    if (steps > 0) this.tick(steps, time);
  }
  dispose(): void { this.worker.terminate(); }
}
