import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { STATUS_ACTIONS } from '../src/admin/actions/status';
import type { Logger } from '../src/log';
import type { StatusAnswer } from '../src/status';
import { OFFSET_HOLD_MS, OFFSET_STEP, OffsetSetting, parseOffsetEnv, StatusOffset, type OffsetRange } from '../src/statusOffset';
import { MemoryAdminStore, memoryCharacter } from './support/memoryAdminStore';
import { testContext, testDeps } from './support/adminDeps';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
function envFile(text: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'status-offset-'));
  dirs.push(dir);
  const path = join(dir, '.env');
  writeFileSync(path, text);
  return path;
}
function memoryLog(): Logger & { lines: string[] } {
  const lines: string[] = [];
  return { lines, info: (line) => lines.push(line), warn: (line) => lines.push(`WARN ${line}`) };
}

const up = (players: number | null): StatusAnswer => ({ online: true, players, checkedAt: 'x' });
const ON: OffsetRange = { min: 1, max: 15 };

it('reads the setting: off when missing, empty or 0; N or A-B; anything else off with a warning', () => {
  expect(parseOffsetEnv('PREREG_ONLY=false\n')).toEqual({ range: null });
  expect(parseOffsetEnv('STATUS_COUNT_OFFSET=\n')).toEqual({ range: null });
  expect(parseOffsetEnv('STATUS_COUNT_OFFSET=0\n')).toEqual({ range: null });
  expect(parseOffsetEnv('STATUS_COUNT_OFFSET=0-0\n')).toEqual({ range: null });
  expect(parseOffsetEnv('﻿status_count_offset = "1 - 15"  \r\n')).toEqual({ range: ON });
  expect(parseOffsetEnv('STATUS_COUNT_OFFSET=4 # four\n')).toEqual({ range: { min: 4, max: 4 } });
  expect(parseOffsetEnv('STATUS_COUNT_OFFSET=2-3\nSTATUS_COUNT_OFFSET=1-15\n')).toEqual({ range: ON });
  for (const bad of ['15-1', '-3', '1-15-2', 'many', '1-1001', '2.5']) {
    const parsed = parseOffsetEnv(`STATUS_COUNT_OFFSET=${bad}\n`);
    expect(parsed.range).toBeNull();
    expect(parsed.warning).toContain('nothing is added');
  }
});

it('adds nothing by default: no --env file, no file there, or no line in it', () => {
  const log = memoryLog();
  const settings = [
    new OffsetSetting(undefined, log),
    new OffsetSetting(join(tmpdir(), 'no-such-dir-status-offset', '.env'), log),
    new OffsetSetting(envFile('PREREG_ONLY=true\nPREREG_ALLOWED_ACCOUNTS=a\n'), log),
  ];
  for (const setting of settings) {
    const offset = new StatusOffset(() => setting.range(), () => 0);
    expect(offset.apply(up(7))).toEqual(up(7));
    expect(offset.apply(up(0))).toEqual(up(0));
  }
});

it('adds a number from the range when it is on, over many windows', () => {
  let now = 0;
  const offset = new StatusOffset(() => ON, () => now);
  const seen = new Set<number>();
  for (let window = 0; window < 2000; window += 1) {
    const extra = offset.apply(up(10)).players! - 10;
    expect(extra).toBeGreaterThanOrEqual(1);
    expect(extra).toBeLessThanOrEqual(15);
    seen.add(extra);
    now += OFFSET_HOLD_MS;
  }
  expect(seen.size).toBe(15); // every number of the range turns up, the ends too
});

it('keeps the extra steady within the window, then moves it gently', () => {
  let now = 1_000_000;
  const offset = new StatusOffset(() => ON, () => now);
  const first = offset.apply(up(5)).players! - 5;
  for (const later of [1, 30_000, OFFSET_HOLD_MS - 1]) {
    now = 1_000_000 + later;
    expect(offset.apply(up(5)).players! - 5).toBe(first);
    // the real count still moves: only the extra stays
    expect(offset.apply(up(6)).players! - 6).toBe(first);
  }
  let previous = first;
  for (let window = 1; window <= 200; window += 1) {
    now = 1_000_000 + window * OFFSET_HOLD_MS;
    const extra = offset.apply(up(5)).players! - 5;
    expect(Math.abs(extra - previous)).toBeLessThanOrEqual(OFFSET_STEP);
    previous = extra;
  }
});

it('picks from the ends of the random numbers without leaving the range', () => {
  let now = 0;
  for (const r of [0, 0.999999999]) {
    const offset = new StatusOffset(() => ON, () => now, () => r);
    for (let window = 0; window < 10; window += 1) {
      const extra = offset.apply(up(0)).players!;
      expect(extra).toBeGreaterThanOrEqual(1);
      expect(extra).toBeLessThanOrEqual(15);
      now += OFFSET_HOLD_MS;
    }
  }
});

it('adds nothing while offline or while the count is not known', () => {
  const offset = new StatusOffset(() => ON, () => 0);
  const offline: StatusAnswer = { online: false, players: 0, checkedAt: 'x' };
  expect(offset.apply(offline)).toEqual(offline);
  expect(offset.apply({ ...offline, players: 3 })).toEqual({ ...offline, players: 3 });
  expect(offset.apply(up(null))).toEqual(up(null));
});

it('reads the file again on each load: a change shows without a restart, and is logged once', () => {
  const path = envFile('STATUS_COUNT_OFFSET=0\n');
  const log = memoryLog();
  const setting = new OffsetSetting(path, log);
  const offset = new StatusOffset(() => setting.range(), () => 0);
  expect(offset.apply(up(2))).toEqual(up(2));
  writeFileSync(path, 'STATUS_COUNT_OFFSET=1-15\n');
  const extra = offset.apply(up(2)).players! - 2;
  expect(extra).toBeGreaterThanOrEqual(1);
  expect(extra).toBeLessThanOrEqual(15);
  offset.apply(up(2));
  writeFileSync(path, 'STATUS_COUNT_OFFSET=lots\n');
  expect(offset.apply(up(2))).toEqual(up(2));
  expect(log.lines).toEqual([
    'status: count as it is',
    'status: count offset 1-15',
    'WARN status: STATUS_COUNT_OFFSET=lots is not N or A-B (whole numbers, A <= B <= 1000): nothing is added',
  ]);
});

it('leaves the admin panel on the real count', async () => {
  const offset = new StatusOffset(() => ON, () => 0);
  const store = new MemoryAdminStore({
    characters: [
      memoryCharacter('0000001', 'Hero', 'tester1', { online: true }),
      memoryCharacter('0000002', 'Sage', 'tester2', { online: true }),
    ],
  });
  const deps = testDeps({ store });
  const admin = await STATUS_ACTIONS.status({}, testContext(deps), deps);
  expect(admin.body).toMatchObject({ players: 2 });
  expect(offset.apply(up(2)).players).toBeGreaterThan(2);
});
