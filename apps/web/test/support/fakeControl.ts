// A made-up ServerControl for the tests and the demo server (2026-12-25): a job writes a few lines, then ends with
// exit code 0 after `ms` (0: at once, on `finish()`); nothing is run.

import type { ControlJob, JobRecord, ServerControl } from '../../src/admin/serverControl';

export class FakeControl implements ServerControl {
  running: JobRecord | null = null;
  last: JobRecord | null = null;
  maintenance = false;
  private onEnd: ((record: JobRecord) => void) | undefined;

  constructor(private readonly now: () => number = Date.now, private readonly ms = 0) {}

  state() { return { running: this.running, last: this.last }; }

  run(job: ControlJob, by: string, onEnd: (record: JobRecord) => void): boolean {
    if (this.running !== null) return false;
    this.running = { job, by, startedAt: new Date(this.now()).toISOString(), lines: [`== ${job} (made up: the demo runs nothing)`, '  step 1 of 2'] };
    this.onEnd = onEnd;
    if (this.ms > 0) setTimeout(() => this.finish(), this.ms);
    return true;
  }

  /** Ends the running job. */
  finish(code = 0): void {
    const record = this.running;
    if (record === null) return;
    record.lines.push('  step 2 of 2', code === 0 ? 'Done.' : 'STOPPED: it failed.');
    record.code = code;
    record.endedAt = new Date(this.now()).toISOString();
    if (record.job === 'maintenanceOn') this.maintenance = true;
    if (record.job === 'maintenanceOff') this.maintenance = false;
    this.running = null;
    this.last = record;
    this.onEnd?.(record);
  }
}
