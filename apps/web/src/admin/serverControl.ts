// The Status tab's server buttons and error view (2026-12-25, owner: "more server functions"). The buttons run the
// owner's own deploy scripts, in <gameDir>\deploy, exactly as he runs them by hand: a fixed list of six jobs, each a
// script name and fixed options. Nothing the page sends ever reaches a command line: it picks a job by name only.
// One job at a time; its output's last lines are kept for the page. The web service runs as SYSTEM on the server
// (NSSM's default), which the scripts' "as administrator" check accepts.
//
// The error view reads the newest error*.txt files the game servers write in <gameDir> and <gameDir>\Program.
// `admin.gameDir` not set: both are off.

import { spawn } from 'node:child_process';
import { open, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import type { Logger } from '../log';

export type ControlJob = 'start' | 'stop' | 'restart' | 'backup' | 'maintenanceOn' | 'maintenanceOff';

/** Each job's script in <gameDir>\deploy and its options. */
export const CONTROL_JOBS: Readonly<Record<ControlJob, { script: string; args: readonly string[] }>> = Object.freeze({
  start: { script: 'Start-Servers.ps1', args: [] },
  stop: { script: 'Stop-Servers.ps1', args: [] },
  restart: { script: 'Stop-Servers.ps1', args: ['-Restart'] },
  backup: { script: 'Backup-Databases.ps1', args: [] },
  maintenanceOn: { script: 'Maintenance.ps1', args: ['-On'] },
  maintenanceOff: { script: 'Maintenance.ps1', args: ['-Off'] },
});

export function isControlJob(value: unknown): value is ControlJob {
  return typeof value === 'string' && Object.hasOwn(CONTROL_JOBS, value);
}

export interface JobRecord {
  job: ControlJob;
  by: string;
  startedAt: string;
  /** Not set while it runs. */
  endedAt?: string;
  /** The script's exit code (0: it worked); null when it was ended or could not start. */
  code?: number | null;
  /** The last lines it wrote. */
  lines: string[];
}

export interface ServerControl {
  state(): { running: JobRecord | null; last: JobRecord | null };
  /** Starts the job; false while another runs. `onEnd` gets the finished record. */
  run(job: ControlJob, by: string, onEnd: (record: JobRecord) => void): boolean;
}

const MAX_LINES = 200;
/** A restart waits for the saves (5 minutes at most) and for the World's maps: well under this. */
const JOB_TIMEOUT_MS = 30 * 60_000;
// the scripts colour their lines; the page shows text only
// eslint-disable-next-line no-control-regex
const COLOUR = /\u001b\[[0-9;]*[A-Za-z]/g;

/** Runs the jobs with Windows PowerShell. `start` is for the tests: it stands in for the process. */
export function scriptControl(
  gameDir: string, log: Logger, now: () => number,
  start: typeof spawn = spawn,
): ServerControl {
  let running: JobRecord | null = null;
  let last: JobRecord | null = null;
  return {
    state: () => ({ running, last }),
    run(job, by, onEnd) {
      if (running !== null) return false;
      const { script, args } = CONTROL_JOBS[job];
      const record: JobRecord = { job, by, startedAt: new Date(now()).toISOString(), lines: [] };
      running = record;
      let rest = '';
      const take = (chunk: Buffer) => {
        const parts = (rest + chunk.toString('utf8')).split(/\r?\n/);
        rest = parts.pop() ?? '';
        for (const part of parts) {
          const line = part.replace(COLOUR, '').trimEnd();
          if (line !== '') record.lines.push(line.slice(0, 400));
        }
        if (record.lines.length > MAX_LINES) record.lines.splice(0, record.lines.length - MAX_LINES);
      };
      let ended = false;
      const end = (code: number | null, note?: string) => {
        if (ended) return;
        ended = true;
        clearTimeout(timer);
        if (rest.trim() !== '') record.lines.push(rest.replace(COLOUR, '').trimEnd().slice(0, 400));
        if (note !== undefined) record.lines.push(note);
        record.code = code;
        record.endedAt = new Date(now()).toISOString();
        running = null;
        last = record;
        log.info(`admin: server job ${job} ended, exit code ${code ?? 'none'}`);
        onEnd(record);
      };
      log.info(`admin: server job ${job} started by ${by}`);
      const child = start('powershell.exe', [
        '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(gameDir, 'deploy', script), ...args,
      ], { cwd: path.join(gameDir, 'deploy'), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      const timer = setTimeout(() => {
        child.kill();
        end(null, 'Ended by the panel: it ran for more than 30 minutes.');
      }, JOB_TIMEOUT_MS);
      timer.unref?.();
      child.stdout?.on('data', take);
      child.stderr?.on('data', take);
      child.once('error', (error: Error) => end(null, `Could not start: ${error.message.replace(/[\r\n]+/g, ' ')}`));
      child.once('close', (code: number | null) => end(code));
      return true;
    },
  };
}

export interface ErrorLog { file: string; modifiedAt: string; lines: string[] }

const ERROR_FILES = 3;
const ERROR_LINES = 40;
const ERROR_TAIL_BYTES = 16 * 1024;

/** The newest error*.txt files of the game servers (<gameDir> and <gameDir>\Program), each with its last lines. */
export async function readErrorLogs(gameDir: string): Promise<ErrorLog[]> {
  const found: { file: string; full: string; at: number; size: number }[] = [];
  for (const dir of [gameDir, path.join(gameDir, 'Program')]) {
    let names: string[] = [];
    try {
      names = await readdir(dir);
    } catch {
      continue;
    }
    for (const name of names) {
      if (!/^error.*\.txt$/i.test(name)) continue;
      try {
        const info = await stat(path.join(dir, name));
        if (info.isFile()) found.push({ file: dir === gameDir ? name : `Program\\${name}`, full: path.join(dir, name), at: info.mtimeMs, size: info.size });
      } catch {
        // gone since the listing
      }
    }
  }
  found.sort((a, b) => b.at - a.at);
  const logs: ErrorLog[] = [];
  for (const entry of found.slice(0, ERROR_FILES)) {
    try {
      const handle = await open(entry.full, 'r');
      try {
        const length = Math.min(entry.size, ERROR_TAIL_BYTES);
        const buffer = Buffer.alloc(length);
        await handle.read(buffer, 0, length, entry.size - length);
        // the servers write in the machine's code page; latin1 keeps every byte as one character
        const lines = buffer.toString('latin1').split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l !== '');
        if (length < entry.size) lines.shift(); // the first line is cut
        logs.push({ file: entry.file, modifiedAt: new Date(entry.at).toISOString(), lines: lines.slice(-ERROR_LINES).map((l) => l.slice(0, 400)) });
      } finally {
        await handle.close();
      }
    } catch {
      // not readable now (the server is writing it): left out
    }
  }
  return logs;
}
