import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { STATUS_ACTIONS } from '../src/admin/actions/status';
import type { Logger } from '../src/log';
import { DAYS_KEPT, OnlinePeaks, parsePeakFile, peakPath } from '../src/onlinePeak';
import type { StatusAnswer } from '../src/status';
import { MemoryAdminStore, memoryCharacter } from './support/memoryAdminStore';
import { testContext, testDeps } from './support/adminDeps';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
function tempFile(): string {
  const dir = mkdtempSync(join(tmpdir(), 'online-peak-'));
  dirs.push(dir);
  return join(dir, 'online-peak.json');
}
function memoryLog(): Logger & { lines: string[] } {
  const lines: string[] = [];
  return { lines, info: (line) => lines.push(line), warn: (line) => lines.push(`WARN ${line}`) };
}

// 2026-12-03 10:00 in Manila (02:00 UTC)
const MORNING = Date.UTC(2026, 11, 3, 2, 0);
const HOUR = 3_600_000;
const up = (players: number | null): StatusAnswer => ({ online: true, players, checkedAt: 'x' });

it('keeps the file next to the sign-ups file, or none', () => {
  expect(peakPath(join('C:', 'flyff-web', 'signups.jsonl'))).toBe(join('C:', 'flyff-web', 'online-peak.json'));
  expect(peakPath(undefined)).toBeUndefined();
});

it('raises today and the record only when a count is above them', () => {
  let now = MORNING;
  const peaks = OnlinePeaks.open(undefined, memoryLog(), () => now);
  expect(peaks.record('players')).toBeUndefined();
  peaks.note('players', 12);
  now += HOUR;
  peaks.note('players', 30);
  now += HOUR;
  peaks.note('players', 20);
  expect(peaks.today('players')).toEqual({ count: 30, at: new Date(MORNING + HOUR).toISOString() });
  expect(peaks.record('players')?.count).toBe(30);
  expect(peaks.record('site')).toBeUndefined();
  // a count that is not a whole number from 0 is not noted
  peaks.note('players', -1);
  peaks.note('players', 2.5);
  expect(peaks.record('players')?.count).toBe(30);
});

it('starts a new day at midnight Manila time and keeps the record', () => {
  let now = MORNING;
  const peaks = OnlinePeaks.open(undefined, memoryLog(), () => now);
  peaks.note('players', 40);
  now = Date.UTC(2026, 11, 3, 15, 59); // 23:59 Manila
  expect(peaks.today('players')?.count).toBe(40);
  now = Date.UTC(2026, 11, 3, 16, 0); // 00:00 Manila, the 4th
  expect(peaks.today('players')).toBeUndefined();
  peaks.note('players', 5);
  expect(peaks.today('players')?.count).toBe(5);
  expect(peaks.record('players')?.count).toBe(40);
  const summary = peaks.summary();
  expect(summary.today.date).toBe('2026-12-04');
  expect(summary.days.map((d) => [d.date, d.players?.count])).toEqual([['2026-12-04', 5], ['2026-12-03', 40]]);
});

it('keeps the last 30 days', () => {
  let now = MORNING;
  const peaks = OnlinePeaks.open(undefined, memoryLog(), () => now);
  for (let day = 0; day < DAYS_KEPT + 5; day += 1) {
    peaks.note('site', day + 1);
    now += 24 * HOUR;
  }
  expect(peaks.summary(100).days).toHaveLength(DAYS_KEPT);
  expect(peaks.summary().days).toHaveLength(7);
  expect(peaks.record('site')?.count).toBe(DAYS_KEPT + 5);
});

it('writes the file when a peak goes up and reads it back after a restart', () => {
  const path = tempFile();
  let now = MORNING;
  const first = OnlinePeaks.open(path, memoryLog(), () => now);
  expect(existsSync(path)).toBe(false);
  first.note('players', 9);
  first.note('site', 25);
  const written = readFileSync(path, 'utf8');
  now += HOUR;
  first.note('players', 3); // below: nothing written
  expect(readFileSync(path, 'utf8')).toBe(written);
  expect(existsSync(`${path}.tmp`)).toBe(false);

  const log = memoryLog();
  const again = OnlinePeaks.open(path, log, () => now);
  expect(again.record('players')?.count).toBe(9);
  expect(again.today('site')?.count).toBe(25);
  expect(log.lines).toEqual([`peak: players record 9, home page record 25 (${path})`]);
});

it('keeps a bad file aside and starts again, without stopping', () => {
  const path = tempFile();
  writeFileSync(path, '{ not json');
  const log = memoryLog();
  const peaks = OnlinePeaks.open(path, log, () => MORNING);
  expect(peaks.record('players')).toBeUndefined();
  expect(log.lines[0]).toMatch(/^WARN peak: cannot read .* kept as .*online-peak\.json\.bad/);
  expect(readFileSync(`${path}.bad`, 'utf8')).toBe('{ not json');
  peaks.note('players', 4);
  expect(OnlinePeaks.open(path, memoryLog(), () => MORNING).record('players')?.count).toBe(4);
});

it('leaves out the parts of a file that are not good', () => {
  const book = parsePeakFile(JSON.stringify({
    record: { players: { count: 7, at: '2026-12-03T02:00:00.000Z' }, site: { count: -2, at: 'x' } },
    days: [
      { date: '2026-12-02', players: { count: 7, at: '2026-12-02T02:00:00.000Z' } },
      { date: 'yesterday', players: { count: 1, at: '2026-12-02T02:00:00.000Z' } },
      { date: '2026-12-03', site: { count: 3, at: '2026-12-03T02:00:00.000Z' }, players: 'many' },
      null,
    ],
  }));
  expect(book.record).toEqual({ players: { count: 7, at: '2026-12-03T02:00:00.000Z' } });
  expect(book.days).toEqual([
    { date: '2026-12-03', site: { count: 3, at: '2026-12-03T02:00:00.000Z' } },
    { date: '2026-12-02', players: { count: 7, at: '2026-12-02T02:00:00.000Z' } },
  ]);
});

it("notes the home page's count of an online answer and adds the peak to every answer once there is one", () => {
  let now = MORNING;
  const peaks = OnlinePeaks.open(undefined, memoryLog(), () => now);
  expect(peaks.withSitePeak({ online: false, players: 0, checkedAt: 'x' })).toEqual({ online: false, players: 0, checkedAt: 'x' });
  expect(peaks.withSitePeak(up(null))).toEqual(up(null));
  expect(peaks.withSitePeak(up(18)).peak).toEqual({ today: 18, record: 18 });
  expect(peaks.withSitePeak(up(11)).peak).toEqual({ today: 18, record: 18 });
  now += 24 * HOUR;
  // offline the next day: the record stays, today has none yet
  expect(peaks.withSitePeak({ online: false, players: 30, checkedAt: 'x' }).peak).toEqual({ today: null, record: 18 });
  expect(peaks.withSitePeak({ ...up(6), maintenance: true }).peak).toEqual({ today: 6, record: 18 });
});

it("gives the Status tab the peaks and notes its players count, bots left out", async () => {
  const store = new MemoryAdminStore({
    characters: [
      memoryCharacter('0000001', 'Hero', 'tester1', { online: true }),
      memoryCharacter('0000002', 'Sidekick', 'tester2', { online: true }),
      memoryCharacter('0000003', 'Botty', 'bot01', { online: true, counted: false }),
    ],
  });
  const deps = testDeps({ store });
  deps.peaks = OnlinePeaks.open(undefined, memoryLog(), deps.now);
  deps.peaks.note('site', 40);
  const answer = await STATUS_ACTIONS.status({}, testContext(deps), deps);
  expect(answer.body).toMatchObject({ players: 2, bots: 1 });
  const peak = answer.body.peak as ReturnType<OnlinePeaks['summary']>;
  expect(peak.record.players?.count).toBe(2);
  expect(peak.record.site?.count).toBe(40);
  expect(peak.today.players?.count).toBe(2);
  expect(peak.days).toHaveLength(1);
});

it('answers the Status tab without peaks when none are given', async () => {
  const deps = testDeps();
  const answer = await STATUS_ACTIONS.status({}, testContext(deps), deps);
  expect(answer.body.peak).toBeNull();
});
