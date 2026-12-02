// 2026-12-03 (owner): the online peak, for the admin panel and the home page. Two counts are kept apart:
// - `players`: the players the admin panel counts (the accounts in WEB_NOT_COUNTED, the bots, left out);
// - `site`: the number the home page shows (everyone in a world, plus STATUS_COUNT_OFFSET when it is set).
// For each: the record (all time) and the peak of each Manila day, the last DAYS_KEPT days. The web service notes the
// counts every minute, with or without visitors (main.ts), and at each status the panel or the page loads.
// Kept in one small JSON file, next to signups.jsonl on the VPS (C:\flyff-web\online-peak.json), written only when a
// peak goes up; without a file (no --signups, a dev run) the peaks live in memory until a restart.

import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Logger } from './log';
import { manilaDate } from './quiz/quizTime';
import type { StatusAnswer } from './status';

export type PeakKind = 'players' | 'site';
export const PEAK_KINDS: readonly PeakKind[] = ['players', 'site'];
export const DAYS_KEPT = 30;
/** How often the web service notes the counts (main.ts). */
export const PEAK_EVERY_MS = 60_000;
export const PEAK_FILE = 'online-peak.json';

/** A count and when it was first seen (ISO time). */
export interface PeakMark { count: number; at: string }
export interface PeakDay { date: string; players?: PeakMark; site?: PeakMark }
interface PeakBook { record: Partial<Record<PeakKind, PeakMark>>; days: PeakDay[] }

/** The peak file's path: next to the sign-ups file, or none (memory only). */
export function peakPath(signUpsPath: string | undefined): string | undefined {
  return signUpsPath === undefined ? undefined : join(dirname(signUpsPath), PEAK_FILE);
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function mark(value: unknown): PeakMark | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { count, at } = value as Record<string, unknown>;
  return typeof count === 'number' && Number.isInteger(count) && count >= 0 && typeof at === 'string' && !Number.isNaN(Date.parse(at))
    ? { count, at } : undefined;
}

/** The file's text as a book; anything that is not a good mark or day is left out. Throws on text that is not JSON. */
export function parsePeakFile(text: string): PeakBook {
  const raw = JSON.parse(text) as Record<string, unknown>;
  const book: PeakBook = { record: {}, days: [] };
  const record = (typeof raw?.record === 'object' && raw.record !== null ? raw.record : {}) as Record<string, unknown>;
  for (const kind of PEAK_KINDS) {
    const m = mark(record[kind]);
    if (m !== undefined) book.record[kind] = m;
  }
  for (const day of Array.isArray(raw?.days) ? raw.days as unknown[] : []) {
    if (typeof day !== 'object' || day === null) continue;
    const { date } = day as Record<string, unknown>;
    if (typeof date !== 'string' || !DATE.test(date) || book.days.some((d) => d.date === date)) continue;
    const kept: PeakDay = { date };
    for (const kind of PEAK_KINDS) {
      const m = mark((day as Record<string, unknown>)[kind]);
      if (m !== undefined) kept[kind] = m;
    }
    book.days.push(kept);
  }
  book.days.sort((a, b) => (a.date < b.date ? 1 : -1)); // newest first
  book.days.length = Math.min(book.days.length, DAYS_KEPT);
  return book;
}

/** What the panel's Status tab gets: the record and today's peak of each count, and the last `days` days, newest first. */
export interface PeakSummary {
  record: Partial<Record<PeakKind, PeakMark>>;
  today: PeakDay;
  days: PeakDay[];
}

export class OnlinePeaks {
  private book: PeakBook;
  private writeFailed = false;

  private constructor(private readonly path: string | undefined, private readonly log: Logger, private readonly now: () => number, book: PeakBook) {
    this.book = book;
  }

  /**
   * Reads the file at `path` (none there: an empty book). A file that cannot be used is kept aside as `<path>.bad`
   * and the peaks start again, with a warning: a bad file never stops the site.
   */
  static open(path: string | undefined, log: Logger, now: () => number): OnlinePeaks {
    let book: PeakBook = { record: {}, days: [] };
    if (path !== undefined && existsSync(path)) {
      try {
        book = parsePeakFile(readFileSync(path, 'utf8'));
        log.info(`peak: players record ${book.record.players?.count ?? 'none'}, home page record ${book.record.site?.count ?? 'none'} (${path})`);
      } catch (error) {
        log.warn(`peak: cannot read ${path} (${(error as Error).message}): kept as ${path}.bad, the peaks start again`);
        try { renameSync(path, `${path}.bad`); } catch { /* the next write replaces it */ }
      }
    }
    return new OnlinePeaks(path, log, now, book);
  }

  /** A count seen now: raises today's peak and the record when it is above them, and then writes the file. */
  note(kind: PeakKind, count: number): void {
    if (!Number.isInteger(count) || count < 0) return;
    const at = this.now();
    const date = manilaDate(at);
    const seen: PeakMark = { count, at: new Date(at).toISOString() };
    let day = this.book.days[0];
    if (day === undefined || day.date !== date) {
      day = { date };
      this.book.days.unshift(day);
      this.book.days.length = Math.min(this.book.days.length, DAYS_KEPT);
    }
    let changed = false;
    const dayPeak = day[kind];
    if (dayPeak === undefined || count > dayPeak.count) {
      day[kind] = seen;
      changed = true;
    }
    const record = this.book.record[kind];
    if (record === undefined || count > record.count) {
      this.book.record[kind] = seen;
      changed = true;
    }
    if (changed) this.save();
  }

  /** The record of `kind`, or undefined before any count. */
  record(kind: PeakKind): PeakMark | undefined {
    return this.book.record[kind];
  }

  /** Today's (Manila) peak of `kind`, or undefined while nothing was counted today. */
  today(kind: PeakKind): PeakMark | undefined {
    const day = this.book.days[0];
    return day !== undefined && day.date === manilaDate(this.now()) ? day[kind] : undefined;
  }

  /** Notes the home page's count of a status answer and adds the home page's peak to it (none before any count). */
  withSitePeak(answer: StatusAnswer): StatusAnswer {
    if (answer.online && answer.players !== null) this.note('site', answer.players);
    const record = this.record('site');
    return record === undefined ? answer : { ...answer, peak: { today: this.today('site')?.count ?? null, record: record.count } };
  }

  summary(days = 7): PeakSummary {
    const date = manilaDate(this.now());
    const today = this.book.days[0]?.date === date ? this.book.days[0] : { date };
    return {
      record: { ...this.book.record },
      today: { ...today },
      days: this.book.days.slice(0, days).map((d) => ({ ...d })),
    };
  }

  /** Writes the whole book to a side file, then puts it in place, so a crash never leaves half a file. */
  private save(): void {
    if (this.path === undefined) return;
    const side = `${this.path}.tmp`;
    try {
      writeFileSync(side, `${JSON.stringify(this.book, null, 1)}\n`);
      renameSync(side, this.path);
      if (this.writeFailed) this.log.info(`peak: ${this.path} written again`);
      this.writeFailed = false;
    } catch (error) {
      // said once until a write works again; the peaks stay in memory meanwhile
      if (!this.writeFailed) this.log.warn(`peak: cannot write ${this.path}: ${(error as Error).message}`);
      this.writeFailed = true;
    }
  }
}
