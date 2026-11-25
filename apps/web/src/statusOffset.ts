// A number added to the players count of `GET /api/status` (status.ts), set by STATUS_COUNT_OFFSET in the `--env`
// file. No line, an empty one or 0: nothing is added (the default). The file is read again on each status load, so a
// change shows within a minute, without a restart.
// - The extra is picked here, on the server, so every visitor sees the same count. It stays the same for
//   OFFSET_HOLD_MS, then moves at most OFFSET_STEP up or down, never out of the range, so a refresh does not make the
//   count jump.
// - Nothing is added while the servers are offline or the count is not known (players null).
// - Only the public status: the admin panel counts the characters itself (admin/actions/status.ts).

import { readFileSync } from 'node:fs';
import type { Logger } from './log';
import type { StatusAnswer } from './status';

export const OFFSET_KEY = 'STATUS_COUNT_OFFSET';
export const OFFSET_HOLD_MS = 5 * 60_000;
export const OFFSET_STEP = 3;
const OFFSET_LIMIT = 1000;

/** Whole numbers, 0 <= min <= max <= 1000, max above 0. */
export interface OffsetRange { min: number; max: number }

/** The value of one `KEY=VALUE` line: quotes taken off, or a ` #` comment after an unquoted value (as prereg.ts). */
function value(raw: string): string {
  const text = raw.trim();
  const quote = text[0];
  if ((quote === '"' || quote === "'") && text.length >= 2 && text.endsWith(quote)) return text.slice(1, -1).trim();
  return text.replace(/\s+#.*$/, '').trim();
}

/**
 * STATUS_COUNT_OFFSET in the text of a `.env` file (keys in any case, the last line wins): `A-B`, a number from A to
 * B picked as above, or `N`, always N. No line, empty, 0 or 0-0: null (off). Anything else: null, with a warning.
 */
export function parseOffsetEnv(text: string): { range: OffsetRange | null; warning?: string } {
  let setting = '';
  for (const line of text.replace(/^﻿/, '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    if (trimmed.slice(0, eq).trim().replace(/^export\s+/i, '').toUpperCase() === OFFSET_KEY) setting = value(trimmed.slice(eq + 1));
  }
  if (setting === '') return { range: null };
  const match = /^(\d{1,4})(?:\s*-\s*(\d{1,4}))?$/.exec(setting);
  const min = match === null ? NaN : Number(match[1]);
  const max = match === null ? NaN : Number(match[2] ?? match[1]);
  if (!(min <= max && max <= OFFSET_LIMIT)) {
    return { range: null, warning: `${OFFSET_KEY}=${setting} is not N or A-B (whole numbers, A <= B <= ${OFFSET_LIMIT}): nothing is added` };
  }
  return { range: max === 0 ? null : { min, max } };
}

/** Reads the `--env` file each time; no path, no file or a file that cannot be read: off. Logs a line when it changes. */
export class OffsetSetting {
  private lastLine: string | undefined;

  constructor(private readonly path: string | undefined, private readonly log: Logger) {}

  range(): OffsetRange | null {
    let range: OffsetRange | null = null;
    let line: string;
    let warn = false;
    if (this.path === undefined) {
      line = 'status: count as it is (no --env file given)';
    } else {
      try {
        const parsed = parseOffsetEnv(readFileSync(this.path, 'utf8'));
        range = parsed.range;
        warn = parsed.warning !== undefined;
        line = parsed.warning ?? (range === null ? 'status: count as it is'
          : `status: count offset ${range.min === range.max ? range.min : `${range.min}-${range.max}`}`);
      } catch (error) {
        line = `status: count as it is (cannot read ${this.path}: ${(error as NodeJS.ErrnoException).code ?? (error as Error).message})`;
      }
    }
    if (line !== this.lastLine) {
      if (warn) this.log.warn(`status: ${line}`);
      else this.log.info(line);
      this.lastLine = line;
    }
    return range;
  }
}

/** A whole number from `low` to `high`, both included. */
function pick(low: number, high: number, random: () => number): number {
  return low + Math.min(high - low, Math.floor(random() * (high - low + 1)));
}

/** Adds the extra to an answer; one per site, kept in memory (a restart picks a new one). */
export class StatusOffset {
  private held: { value: number; until: number; min: number; max: number } | undefined;

  constructor(
    private readonly range: () => OffsetRange | null,
    private readonly now: () => number,
    private readonly random: () => number = Math.random,
  ) {}

  apply(answer: StatusAnswer): StatusAnswer {
    if (!answer.online || answer.players === null) return answer;
    const range = this.range();
    if (range === null) return answer;
    return { ...answer, players: answer.players + this.extra(range) };
  }

  private extra({ min, max }: OffsetRange): number {
    const at = this.now();
    const held = this.held;
    const sameRange = held !== undefined && held.min === min && held.max === max;
    if (sameRange && at < held.until) return held.value;
    // a new range starts anywhere in it; then each move is to a number at most OFFSET_STEP away that stays in range
    const value = sameRange
      ? pick(Math.max(min, held.value - OFFSET_STEP), Math.min(max, held.value + OFFSET_STEP), this.random)
      : pick(min, max, this.random);
    this.held = { value, until: at + OFFSET_HOLD_MS, min, max };
    return value;
  }
}
