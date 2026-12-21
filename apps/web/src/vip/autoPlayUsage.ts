// custom (owner 2026-11-17): Auto Play's weekly hours, counted here per game account, not in the browser (so clearing the
// site's data, another browser or a phone does not start the week again). The game ticks once a minute while its farm
// bot or Support mode runs (`POST /api/autoplay/tick`, siteVip.ts); each tick adds the time since the account's last tick,
// at most 70 s (two tabs ticking in turn count the time once), and a first tick a minute. The week starts on Monday 00:00
// of the server's own clock. The hours by VIP level: normal 14, VIP1 24, VIP2 36, VIP3 48, VIP4 no limit (owner).
// Kept in one small JSON file in the VIP uploads folder (`C:\flyff-web\vip-uploads\autoplay-usage.json` on the VPS), rewritten whole on
// each tick (a temporary file, then a rename). Nobody's password, only account names and milliseconds.
//
// custom (owner 2026-12-21, Auto Play Time Capsules): a used capsule adds bonus time to the account. The World server
// appends one line per used capsule to a file ("AP1<TAB>unix seconds<TAB>account<TAB>minutes<TAB>player id", written by
// WORLDSERVER AutoPlayCapsuleRules.h); this book reads the new lines (it remembers how far it has read), keeps each
// account's bonus across weeks, and spends it only once the week's hours are used up. VIP4 (no limit) never spends it.

import { closeSync, fstatSync, openSync, readFileSync, readSync, renameSync, writeFileSync } from 'node:fs';

/** A tick adds at most this much (ms): the game ticks every 60 s; a later one counts only this. */
export const TICK_MAX_MS = 70_000;
/** A first tick (or one after a pause) counts one minute (ms). */
export const TICK_MS = 60_000;
const DAY_MS = 86_400_000;

/** The weekly minutes for a VIP level (0 normal); null: no limit. */
export function limitMinutes(vipLevel: number): number | null {
  if (vipLevel >= 4) return null;
  if (vipLevel === 3) return 48 * 60;
  if (vipLevel === 2) return 36 * 60;
  if (vipLevel === 1) return 24 * 60;
  return 14 * 60;
}

/** Monday 00:00 (the server's local time) of the week `now` is in. */
export function weekStart(now: number): number {
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  const sinceMonday = (day.getDay() + 6) % 7;
  day.setDate(day.getDate() - sinceMonday);
  return day.getTime();
}

/** The Monday after `week` (a DST-safe 7 days on, at 00:00 local). */
function nextWeek(week: number): number {
  const day = new Date(week + 7 * DAY_MS + DAY_MS / 2);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
}

interface Entry { usedMs: number; lastTick: number }
interface Saved { week: number; accounts: Record<string, Entry>; bonus?: Record<string, number>; capsuleOffset?: number }

/** One capsule is at most this many minutes (the biggest is 24 h); a bigger line is not ours. */
const CAPSULE_MAX_MIN = 24 * 60 * 7;
/** The most of the capsule file read at once (bytes); the rest comes with the next call. */
const CAPSULE_READ_MAX = 256 * 1024;

export interface UsageStatus { usedMs: number; /** capsule time left (ms) */ bonusMs: number; weekStart: number; resetsAt: number }

export class AutoPlayUsage {
  private week = 0;
  private accounts = new Map<string, Entry>();
  private bonus = new Map<string, number>();
  private capsuleOffset = 0;

  constructor(private readonly file: string | undefined, private readonly now: () => number, private readonly capsuleFile?: string) {
    if (file === undefined) return;
    try {
      const saved = JSON.parse(readFileSync(file, 'utf8')) as Saved;
      if (typeof saved.week === 'number' && saved.accounts !== null && typeof saved.accounts === 'object') {
        this.week = saved.week;
        if (saved.bonus !== undefined && saved.bonus !== null && typeof saved.bonus === 'object') {
          for (const [account, ms] of Object.entries(saved.bonus)) if (typeof ms === 'number' && ms > 0) this.bonus.set(account, ms);
        }
        if (typeof saved.capsuleOffset === 'number' && saved.capsuleOffset >= 0) this.capsuleOffset = saved.capsuleOffset;
        for (const [account, entry] of Object.entries(saved.accounts)) {
          if (typeof entry?.usedMs === 'number' && typeof entry.lastTick === 'number') this.accounts.set(account, { ...entry });
        }
      }
    } catch {
      // no file yet, or one that cannot be read: start empty
    }
  }

  status(account: string): UsageStatus {
    this.roll();
    this.readCapsules();
    return this.answer(account.toLowerCase(), this.accounts.get(account.toLowerCase())?.usedMs ?? 0);
  }

  /**
   * Running time of Auto Play: `ms`, what the game measured since its last tick (a minute, or the part-minute at a stop,
   * 2026-11-18), at most a minute, and never more than the real time since the account's last tick when that was within
   * 70 s (two tabs count the time once). An old game sends none, or a bad one: a minute, as before.
   */
  tick(account: string, ms?: number, limitMs?: number | null): UsageStatus {
    this.roll();
    this.readCapsules();
    const now = this.now(), key = account.toLowerCase();
    const entry = this.accounts.get(key);
    const since = entry === undefined ? Infinity : now - entry.lastTick;
    const carried = ms !== undefined && Number.isFinite(ms) && ms >= 0 ? Math.min(ms, TICK_MS) : TICK_MS;
    const add = since >= 0 && since <= TICK_MAX_MS ? Math.min(carried, since) : carried;
    // 2026-12-21: with a known weekly limit the week's hours fill first, then the capsule time; no limit (VIP4) spends no capsule
    let usedMs = entry?.usedMs ?? 0;
    if (limitMs === undefined || limitMs === null) usedMs += add;
    else {
      const toWeek = Math.min(add, Math.max(0, limitMs - usedMs));
      usedMs += toWeek;
      const toBonus = Math.min(add - toWeek, this.bonus.get(key) ?? 0);
      if (toBonus > 0) this.setBonus(key, (this.bonus.get(key) ?? 0) - toBonus);
    }
    this.accounts.set(key, { usedMs, lastTick: now });
    this.save();
    return this.answer(key, usedMs);
  }

  private answer(key: string, usedMs: number): UsageStatus {
    return { usedMs, bonusMs: this.bonus.get(key) ?? 0, weekStart: this.week, resetsAt: nextWeek(this.week) };
  }

  private setBonus(key: string, ms: number): void {
    if (ms > 0) this.bonus.set(key, ms);
    else this.bonus.delete(key);
  }

  /**
   * The capsule file's new lines, from where the last read stopped, whole lines only. A file shorter than that was
   * replaced (an admin cleared it): read it from the start. A line that is not ours is skipped.
   */
  private readCapsules(): void {
    if (this.capsuleFile === undefined) return;
    let fd: number | undefined;
    try {
      fd = openSync(this.capsuleFile, 'r');
      const size = fstatSync(fd).size;
      if (size < this.capsuleOffset) this.capsuleOffset = 0;
      if (size === this.capsuleOffset) return;
      const buffer = Buffer.alloc(Math.min(size - this.capsuleOffset, CAPSULE_READ_MAX));
      const read = readSync(fd, buffer, 0, buffer.length, this.capsuleOffset);
      const text = buffer.subarray(0, read).toString('latin1');
      const end = text.lastIndexOf('\n');
      if (end < 0) {
        if (read >= CAPSULE_READ_MAX) this.capsuleOffset += read; // one endless line: not ours, step past it
        return;
      }
      for (const line of text.slice(0, end).split('\n')) {
        const part = line.replace(/\r$/, '').split('\t');
        if (part.length < 4 || part[0] !== 'AP1') continue;
        const minutes = Number(part[3]);
        if (!/^[\x21-\x7e]+$/.test(part[2] ?? '') || !Number.isInteger(minutes) || minutes < 1 || minutes > CAPSULE_MAX_MIN) continue;
        const key = (part[2] as string).toLowerCase();
        this.setBonus(key, (this.bonus.get(key) ?? 0) + minutes * 60_000);
      }
      this.capsuleOffset += end + 1;
      this.save();
    } catch {
      // no file yet (no capsule used), or one that cannot be read now: try again at the next call
    } finally {
      if (fd !== undefined) closeSync(fd);
    }
  }

  /** A new week: everyone's hours again. */
  private roll(): void {
    const week = weekStart(this.now());
    if (week === this.week) return;
    this.week = week;
    this.accounts.clear();
    this.save();
  }

  private save(): void {
    if (this.file === undefined) return;
    const saved: Saved = { week: this.week, accounts: Object.fromEntries(this.accounts), bonus: Object.fromEntries(this.bonus), capsuleOffset: this.capsuleOffset };
    try {
      writeFileSync(`${this.file}.tmp`, JSON.stringify(saved));
      renameSync(`${this.file}.tmp`, this.file);
    } catch {
      // a full disk or a locked file: the hours are kept in memory until the next write works
    }
  }
}
