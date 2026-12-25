// 2026-12-25 (diagnostics): the Health tab's numbers, from the game clients' reports.

import { expect, it } from 'vitest';
import { HEALTH_ACTIONS } from '../src/admin/actions/health';
import { isReadAction } from '../src/admin/adminServer';
import type { StoredReport } from '../src/diag/clientReports';
import { gpuName, healthOf } from '../src/diag/health';
import { testContext, testDeps } from './support/adminDeps';

let n = 0;
const report = (k: StoredReport['k'], p: string, d: StoredReport['d'], more: Partial<StoredReport> = {}): StoredReport =>
  ({ at: '2026-12-25T00:00:00.000Z', ip: '10.0.0.1', dev: 'android-chrome', k, p, n: n++, t: 0, d, ...more });

const REPORTS: StoredReport[] = [
  report('start', 'aaaaaaaa', { gpu: 'ANGLE (ARM, Mali-G52, OpenGL ES 3.2)', touch: true, step: 2, last: 'shown', lastWorld: true }, { a: 'Webby' }),
  report('start', 'bbbbbbbb', { gpu: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002503) Direct3D11 vs_5_0 ps_5_0, D3D11)', touch: false, step: 4, last: 'clean' }, { dev: 'windows-chrome', a: 'webby' }),
  report('start', 'cccccccc', { gpu: 'ANGLE (ARM, Mali-G52, OpenGL ES 3.2)', touch: true, step: 2, last: 'shown', lastWorld: false }),
  // the minutes the world loaded in: counted as time played, not as frame rate
  report('fps', 'aaaaaaaa', { sec: 60, frames: 600, hist: [0, 0, 0, 0, 600, 0, 0, 0], freezes: 9, step: 2, first: true }),
  report('fps', 'aaaaaaaa', { sec: 300, frames: 9000, hist: [0, 0, 8100, 450, 400, 40, 8, 2], freezes: 2, step: 2 }),
  report('fps', 'bbbbbbbb', { sec: 300, frames: 18000, hist: [18000, 0, 0, 0, 0, 0, 0, 0], freezes: 0, step: 4 }),
  report('drop', 'aaaaaaaa', { text: 'The connection was lost.', hidden: true, online: true, sec: 400 }),
  report('drop', 'aaaaaaaa', { text: 'The connection was lost.', hidden: false, online: false, sec: 30 }),
  report('drop', 'bbbbbbbb', { text: 'The server closed the connection.', hidden: false, online: true, sec: 300 }),
  report('drop', 'cccccccc', { text: 'The world server did not answer.', early: true, hidden: false, online: true, sec: 8 }),
  report('back', 'aaaaaaaa', { ms: 4200 }),
  report('back', 'aaaaaaaa', { ms: 9000 }),
  report('error', 'aaaaaaaa', { text: 'TypeError: x is undefined' }),
  report('error', 'aaaaaaaa', { text: 'TypeError: x is undefined' }),
  report('error', 'bbbbbbbb', { text: 'WebGL context lost' }),
];

it('shortens a GPU name to the chip', () => {
  expect(gpuName('ANGLE (ARM, Mali-G52, OpenGL ES 3.2)')).toBe('Mali-G52');
  expect(gpuName('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002503) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('NVIDIA GeForce RTX 3060');
  expect(gpuName('Apple GPU')).toBe('Apple GPU');
  expect(gpuName(undefined)).toBe('not told');
});

it('adds the reports up: pages, endings, drops, returns, frame rate and errors', () => {
  const health = healthOf(REPORTS, 24);
  expect(health).toMatchObject({ hours: 24, reports: REPORTS.length, pages: 3, accounts: 1, playHours: 0.2 });
  expect(health.lastRuns).toEqual({ first: 0, clean: 1, shown: 2, hidden: 0, discarded: 0 });
  // a bad ending counts for the chip only when that run had entered the world
  expect(health.gpus[0]).toEqual({ gpu: 'Mali-G52', pages: 2, badEnds: 1, drops: 2, fps: 30, minutes: 5 });
  expect(health.devices).toEqual([
    { dev: 'android-chrome', pages: 2, drops: 2, badEnds: 1 }, { dev: 'windows-chrome', pages: 1, drops: 1, badEnds: 0 },
  ]);
  expect(health.drops).toEqual([
    { text: 'The connection was lost.', count: 2, hidden: 1, offline: 1 },
    { text: 'The server closed the connection.', count: 1, hidden: 0, offline: 0 },
  ]);
  // an entry that failed is no drop
  expect(health.failedEntries).toEqual([{ text: 'The world server did not answer.', count: 1 }]);
  expect(health.dropsPerPlayHour).toBeCloseTo(3 / (660 / 3600), 1);
  expect(health.back).toEqual({ count: 2, medianSeconds: 9 });
  expect(health.fps).toEqual([
    { step: 'Balanced', kind: 'phone', pages: 1, minutes: 5, fps: 30, slowPercent: 5, freezesPerHour: 24 },
    { step: 'Best Looking', kind: 'pc', pages: 1, minutes: 5, fps: 60, slowPercent: 0, freezesPerHour: 0 },
  ]);
  expect(health.errors).toEqual([
    { text: 'TypeError: x is undefined', count: 2, pages: 1 }, { text: 'WebGL context lost', count: 1, pages: 1 },
  ]);
});

// 2026-12-25 (review): anyone can post a report, so one that the game could not have made is left out of the sums
it('leaves out fps reports no game page could send, and counts the play before a drop', () => {
  const good = report('fps', 'aaaaaaaa', { sec: 300, frames: 15_000, hist: [15_000], step: 2 });
  const health = healthOf([
    report('start', 'aaaaaaaa', {}),
    good,
    report('fps', 'bbbbbbbb', { sec: 1e12, frames: 1, step: 2 }),
    report('fps', 'bbbbbbbb', { sec: 300, frames: 1e9, step: 2 }),
    report('fps', 'bbbbbbbb', { sec: 300, frames: 15_000, hist: [15_000], step: 123.5 }),
    report('drop', 'aaaaaaaa', { text: 'lost', part: 60 }),
    report('drop', 'bbbbbbbb', { text: 'lost', part: 1e12 }),
  ], 24);
  expect(health.playHours).toBe(0.2); // 660 s: the two good windows and the 60 s before the drop
  expect(health.dropsPerPlayHour).toBeCloseTo(2 / (660 / 3600), 1);
  expect(health.fps.map((row) => row.step).sort()).toEqual(['Balanced', 'own settings'].sort());
});

it('says nothing happened for no reports', () => {
  expect(healthOf([], 24)).toMatchObject({ reports: 0, pages: 0, drops: [], fps: [], dropsPerPlayHour: null, back: { count: 0, medianSeconds: null } });
});

it('health.read reads the hours asked for, and only reads', async () => {
  expect(isReadAction('health.read')).toBe(true);
  const deps = testDeps();
  const asked: number[] = [];
  deps.clientReports = (since) => { asked.push(since); return REPORTS; };
  const answer = await HEALTH_ACTIONS['health.read']({ hours: 72 }, testContext(deps), deps);
  expect(answer.status).toBe(200);
  expect(answer.body).toMatchObject({ hours: 72, pages: 3 });
  expect(asked).toEqual([deps.now() - 72 * 3_600_000]);
  expect((await HEALTH_ACTIONS['health.read']({ hours: 9999 }, testContext(deps), deps)).status).toBe(400);
  delete deps.clientReports;
  expect((await HEALTH_ACTIONS['health.read']({}, testContext(deps), deps)).body).toEqual({ off: true });
});
