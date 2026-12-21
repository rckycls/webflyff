// custom (owner 2026-11-17): Auto Play's weekly hours, counted on the server per account (src/vip/autoPlayUsage.ts).
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AutoPlayUsage, limitMinutes, weekStart } from '../src/vip/autoPlayUsage';

const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

/** A local time (the server's own clock, as the week is Monday 00:00 server time). */
const at = (y: number, m: number, d: number, h = 0, min = 0, s = 0) => new Date(y, m - 1, d, h, min, s).getTime();

describe('limitMinutes: the owner\'s hours (2026-11-17)', () => {
  it('normal 14 h, VIP1 24 h, VIP2 36 h, VIP3 48 h, VIP4 no limit', () => {
    expect([0, 1, 2, 3, 4].map(limitMinutes)).toEqual([14 * 60, 24 * 60, 36 * 60, 48 * 60, null]);
    expect(limitMinutes(9)).toBeNull();
    expect(limitMinutes(-1)).toBe(14 * 60);
  });
});

describe('weekStart: Monday 00:00 server time', () => {
  it('a Wednesday and the Monday itself fall in the week that began that Monday; Sunday night in the one before', () => {
    // 2026-11-16 is a Monday
    expect(weekStart(at(2026, 11, 18, 15, 30))).toBe(at(2026, 11, 16));
    expect(weekStart(at(2026, 11, 16, 0, 0))).toBe(at(2026, 11, 16));
    expect(weekStart(at(2026, 11, 22, 23, 59))).toBe(at(2026, 11, 16));
    expect(weekStart(at(2026, 11, 23, 0, 0))).toBe(at(2026, 11, 23));
  });
});

describe('AutoPlayUsage', () => {
  function book(start: number) {
    let now = start;
    const dir = mkdtempSync(path.join(os.tmpdir(), 'autoplay-usage-'));
    dirs.push(dir);
    const file = path.join(dir, 'autoplay-usage.json');
    const usage = new AutoPlayUsage(file, () => now);
    return { usage, file, dir, tick: (ms: number) => { now += ms; }, setNow: (ms: number) => { now = ms; } };
  }

  it('the first tick counts a minute; the next ones the time since, at most 70 s', () => {
    const { usage, tick } = book(at(2026, 11, 18, 10));
    expect(usage.tick('tester1').usedMs).toBe(60_000);
    tick(60_000);
    expect(usage.tick('tester1').usedMs).toBe(120_000);
    tick(30 * 60_000); // a pause: the next tick counts one minute, not the gap
    expect(usage.tick('tester1').usedMs).toBe(180_000);
  });

  it('two tabs of one account ticking in turn count the time once, not twice', () => {
    const { usage, tick } = book(at(2026, 11, 18, 10));
    usage.tick('tester1');
    for (let i = 0; i < 10; i++) { tick(30_000); usage.tick('tester1'); }
    expect(usage.status('tester1').usedMs).toBe(60_000 + 10 * 30_000);
  });

  it('accounts are apart; names are kept in lower case', () => {
    const { usage } = book(at(2026, 11, 18, 10));
    usage.tick('Tester1');
    expect(usage.status('tester1').usedMs).toBe(60_000);
    expect(usage.status('tester2').usedMs).toBe(0);
  });

  it('Monday 00:00 starts the week again; resetsAt is the next Monday', () => {
    const { usage, setNow } = book(at(2026, 11, 22, 23, 58));
    usage.tick('tester1');
    expect(usage.status('tester1').resetsAt).toBe(at(2026, 11, 23));
    setNow(at(2026, 11, 23, 0, 1));
    expect(usage.status('tester1').usedMs).toBe(0);
    expect(usage.tick('tester1').usedMs).toBe(60_000);
  });

  it('kept in its file: a new book on the same file knows the week', () => {
    const { usage, file, setNow } = book(at(2026, 11, 18, 10));
    usage.tick('tester1');
    const again = new AutoPlayUsage(file, () => at(2026, 11, 18, 11));
    expect(again.status('tester1').usedMs).toBe(60_000);
    expect(JSON.parse(readFileSync(file, 'utf8')).week).toBe(at(2026, 11, 16));
    setNow(at(2026, 11, 25));
    expect(new AutoPlayUsage(file, () => at(2026, 11, 25)).status('tester1').usedMs).toBe(0);
  });

  it('an unreadable file starts empty; no file at all works in memory', () => {
    const { dir } = book(at(2026, 11, 18, 10));
    const bad = path.join(dir, 'bad.json');
    writeFileSync(bad, '{not json');
    expect(new AutoPlayUsage(bad, () => at(2026, 11, 18)).status('x').usedMs).toBe(0);
    const memory = new AutoPlayUsage(undefined, () => at(2026, 11, 18));
    expect(memory.tick('x').usedMs).toBe(60_000);
  });
});

describe('AutoPlayUsage: the running time the game measured (owner bug 2026-11-18)', () => {
  function book(start: number) {
    let now = start;
    const usage = new AutoPlayUsage(undefined, () => now);
    return { usage, later: (ms: number) => { now += ms; } };
  }

  it('a tick counts the time it carries (at most a minute): a 20 s part-minute at a stop counts 20 s', () => {
    const { usage, later } = book(new Date(2026, 10, 18, 10).getTime());
    expect(usage.tick('tester1', 60_000).usedMs).toBe(60_000);
    later(20_000);
    expect(usage.tick('tester1', 20_000).usedMs).toBe(80_000);
    later(60_000);
    expect(usage.tick('tester1', 90_000).usedMs).toBe(140_000);
  });

  it('never more than the real time since the last tick: two tabs, or a claim too big, count once', () => {
    const { usage, later } = book(new Date(2026, 10, 18, 10).getTime());
    usage.tick('tester1', 60_000);
    later(30_000);
    expect(usage.tick('tester1', 60_000).usedMs).toBe(90_000);
  });

  it('a bad time (not a number, below 0) counts as an old game\'s minute', () => {
    const { usage } = book(new Date(2026, 10, 18, 10).getTime());
    expect(usage.tick('tester1', Number.NaN).usedMs).toBe(60_000);
  });
});

// 2026-12-21 (Auto Play Time Capsules): the World appends one line per used capsule; the book adds it as bonus time
describe('AutoPlayUsage: capsules', () => {
  const line = (account: string, minutes: number) => `AP1\t1766300000\t${account}\t${minutes}\t7\r\n`;
  function capsuleBook(start = at(2026, 12, 21, 10)) {
    let now = start;
    const dir = mkdtempSync(path.join(os.tmpdir(), 'autoplay-capsule-'));
    dirs.push(dir);
    const file = path.join(dir, 'autoplay-usage.json'), capsules = path.join(dir, 'AutoPlayCapsules.txt');
    const make = () => new AutoPlayUsage(file, () => now, capsules);
    return { usage: make(), make, capsules, tick: (ms: number) => { now += ms; }, setNow: (ms: number) => { now = ms; } };
  }
  const MIN = 60_000, LIMIT = 14 * 60 * MIN;

  it('a capsule line adds its minutes once, however often the book is asked', () => {
    const { usage, capsules } = capsuleBook();
    expect(usage.status('tester1').bonusMs).toBe(0); // no file yet
    appendFileSync(capsules, line('Tester1', 720));
    expect(usage.status('tester1').bonusMs).toBe(720 * MIN);
    expect(usage.status('tester1').bonusMs).toBe(720 * MIN);
    appendFileSync(capsules, line('tester1', 60) + line('tester2', 1440));
    expect(usage.status('tester1').bonusMs).toBe(780 * MIN);
    expect(usage.status('tester2').bonusMs).toBe(1440 * MIN);
  });

  it('a half-written line waits for its end; other lines are skipped', () => {
    const { usage, capsules } = capsuleBook();
    appendFileSync(capsules, 'AP1\t1\ttester1\t6');
    expect(usage.status('tester1').bonusMs).toBe(0);
    appendFileSync(capsules, '0\t7\r\n' + 'junk\r\n' + 'AP1\t1\ttester1\t-5\t7\r\n' + 'AP1\t1\ttester1\t99999999\t7\r\n' + 'AP1\t1\tbad name\t60\t7\r\n' + line('tester1', 60));
    expect(usage.status('tester1').bonusMs).toBe(120 * MIN);
  });

  it('the week\'s hours are spent first, then the capsule; the capsule time left stays across Monday', () => {
    const { usage, capsules, tick, setNow } = capsuleBook(at(2026, 12, 21, 10)); // a Monday
    const limit = 10 * MIN; // a small week, to fill it in a few ticks
    appendFileSync(capsules, line('tester1', 12 * 60));
    usage.tick('tester1', MIN, limit);
    for (let i = 0; i < 9; i++) { tick(MIN); usage.tick('tester1', MIN, limit); }
    expect(usage.status('tester1')).toMatchObject({ usedMs: limit, bonusMs: 720 * MIN });
    tick(MIN);
    expect(usage.tick('tester1', MIN, limit)).toMatchObject({ usedMs: limit, bonusMs: 719 * MIN });
    setNow(at(2026, 12, 28, 0, 5)); // the next Monday: the week's hours again, the capsule time left kept
    expect(usage.status('tester1')).toMatchObject({ usedMs: 0, bonusMs: 719 * MIN });
    expect(new AutoPlayUsage(path.join(path.dirname(capsules), 'autoplay-usage.json'), () => at(2026, 12, 28, 1), capsules).status('tester1').bonusMs).toBe(719 * MIN);
  });

  it('a tick that crosses the weekly line takes the rest from the capsule', () => {
    const { usage, capsules, tick } = capsuleBook();
    appendFileSync(capsules, line('tester1', 60));
    // fill the week to 30 s short, using a big limit so the tick adds the minute at once
    usage.tick('tester1', MIN, 10 * MIN); // used 1 min (limit 10 min)
    for (let i = 0; i < 8; i++) { tick(MIN); usage.tick('tester1', MIN, 10 * MIN); }
    expect(usage.status('tester1')).toMatchObject({ usedMs: 9 * MIN, bonusMs: 60 * MIN });
    tick(MIN);
    expect(usage.tick('tester1', MIN, 9.5 * MIN)).toMatchObject({ usedMs: 9.5 * MIN, bonusMs: 59.5 * MIN });
  });

  it('no limit (VIP4) spends no capsule time', () => {
    const { usage, capsules } = capsuleBook();
    appendFileSync(capsules, line('tester1', 60));
    expect(usage.tick('tester1', MIN, null)).toMatchObject({ usedMs: MIN, bonusMs: 60 * MIN });
  });

  it('a restart reads on from where it stopped (no capsule counted twice), a replaced shorter file from its start', () => {
    const { usage, make, capsules } = capsuleBook();
    appendFileSync(capsules, line('tester1', 60));
    usage.status('tester1');
    const again = make();
    expect(again.status('tester1').bonusMs).toBe(60 * MIN);
    appendFileSync(capsules, line('tester1', 60));
    expect(make().status('tester1').bonusMs).toBe(120 * MIN);
    writeFileSync(capsules, 'AP1\t1\ttester9\t60\t7\r\n'); // shorter than the offset: a new file
    const fresh = make();
    expect(fresh.status('tester9').bonusMs).toBe(60 * MIN);
  });
});
