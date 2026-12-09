// 2026-12-09 (bot service): what the manager keeps across a restart of the service: today's played minutes, deaths,
// held bots, events and hourly counts, and the pause and the admin's targets (those whatever the day). Written to a
// temporary file first and renamed over the old one, so a crash mid-write leaves the old file whole.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

export interface BotEvent { at: string; name: string; kind: 'died' | 'stuck' | 'left' | 'failed' | 'command'; detail: string }

export interface SavedState {
  /** The Philippine date these are for. */
  day: string;
  played: Record<string, number>;
  deaths: Record<string, number>;
  held: string[];
  paused: boolean;
  vendorsToo: boolean;
  /** The admin's targets, in place of the schedule's. */
  targets?: { peak: number; night: number };
  /** Today's, the last 500. */
  events: BotEvent[];
  /** Today's, each hour's last count. */
  samples: Array<{ hour: number; online: number }>;
}

const KINDS: ReadonlyArray<BotEvent['kind']> = ['died', 'stuck', 'left', 'failed', 'command'];

function isObject(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function counts(x: unknown): Record<string, number> {
  if (!isObject(x)) return {};
  return Object.fromEntries(Object.entries(x).filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isFinite(e[1])));
}

function isEvent(x: unknown): x is BotEvent {
  return isObject(x) && typeof x.at === 'string' && typeof x.name === 'string' && typeof x.detail === 'string'
    && KINDS.includes(x.kind as BotEvent['kind']);
}

/** The saved state; undefined when there is no file (quietly) or it cannot be read (saying why). */
export function loadState(file: string, log: (line: string) => void): SavedState | undefined {
  if (!existsSync(file)) return undefined;
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    log(`the state file ${file} could not be read (${(e as Error).message}): starting without it`);
    return undefined;
  }
  if (!isObject(json) || typeof json.day !== 'string') {
    log(`the state file ${file} is not a saved state: starting without it`);
    return undefined;
  }
  const t = json.targets;
  const state: SavedState = {
    day: json.day,
    played: counts(json.played),
    deaths: counts(json.deaths),
    held: Array.isArray(json.held) ? json.held.filter((a): a is string => typeof a === 'string') : [],
    paused: json.paused === true,
    vendorsToo: json.vendorsToo === true,
    events: Array.isArray(json.events) ? json.events.filter(isEvent) : [],
    samples: Array.isArray(json.samples)
      ? json.samples.filter((s): s is { hour: number; online: number } => isObject(s) && Number.isInteger(s.hour) && typeof s.online === 'number')
      : [],
  };
  if (isObject(t) && Number.isInteger(t.peak) && Number.isInteger(t.night) && (t.night as number) <= (t.peak as number)) {
    state.targets = { peak: t.peak as number, night: t.night as number };
  }
  return state;
}

export function saveState(file: string, state: SavedState): void {
  const temp = `${file}.tmp`;
  writeFileSync(temp, JSON.stringify(state));
  renameSync(temp, file);
}
