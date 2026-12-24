// 2026-12-25: the Status tab's server buttons (a new authenticator code for each run, one job at a time, both ends in
// the Log), the error files, and the lists' quick filters, the Log's time range and the count of waiting sends.

import { EventEmitter } from 'node:events';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { ACCOUNT_ACTIONS } from '../src/admin/actions/accounts';
import { CHARACTER_ACTIONS } from '../src/admin/actions/characters';
import { LOG_ACTIONS } from '../src/admin/actions/log';
import { SERVER_ACTIONS } from '../src/admin/actions/servers';
import { STATUS_ACTIONS } from '../src/admin/actions/status';
import { isReadAction, usedTotp } from '../src/admin/adminServer';
import { parseAdminConfig } from '../src/admin/config';
import { CONTROL_JOBS, readErrorLogs, scriptControl } from '../src/admin/serverControl';
import { testConfig, testContext, testDeps } from './support/adminDeps';
import { FakeControl } from './support/fakeControl';
import { MemoryAdminStore, memoryAccount, memoryCharacter } from './support/memoryAdminStore';

const run = SERVER_ACTIONS['servers.run'];

it('runs a job only with a new authenticator code, once, and writes both ends in the Log', async () => {
  const deps = testDeps();
  const control = new FakeControl(deps.now);
  deps.control = control;
  const ctx = testContext(deps);
  // the code that logged in does not work again
  usedTotp(deps).lastStep = Math.floor(deps.now() / 30_000);
  const used = await run({ job: 'stop', code: deps.code() }, ctx, deps);
  expect(used.status).toBe(400);
  expect(used.body).toMatchObject({ error: 'invalid', field: 'code' });
  expect(control.running).toBeNull();
  const wrong = await run({ job: 'stop', code: '000000' }, ctx, deps);
  expect(wrong.status).toBe(400);

  deps.setNow(deps.now() + 30_000);
  const ok = await run({ job: 'stop', code: deps.code() }, ctx, deps);
  expect(ok.status).toBe(200);
  expect(control.running?.job).toBe('stop');
  // the same code again, and another job while this one runs: refused
  expect((await run({ job: 'start', code: deps.code() }, ctx, deps)).status).toBe(400);
  deps.setNow(deps.now() + 30_000);
  const busy = await run({ job: 'start', code: deps.code() }, ctx, deps);
  expect(busy.status).toBe(409);

  control.finish(0);
  await new Promise((resolve) => setImmediate(resolve));
  const state = await SERVER_ACTIONS['servers.state']({}, ctx, deps);
  expect(state.body).toMatchObject({ on: true, running: null, last: { job: 'stop', code: 0 } });
  const actions = deps.store.log.map((r) => `${r.action}:${r.result}`);
  expect(actions).toEqual(['servers.run:refused', 'servers.run:refused', 'servers.run:ok', 'servers.run:refused', 'servers.done:ok']);
});

it('refuses a name that is not a job, and everything while the buttons are off', async () => {
  const deps = testDeps();
  const ctx = testContext(deps);
  expect((await run({ job: 'stop', code: deps.code() }, ctx, deps)).status).toBe(409);
  expect((await SERVER_ACTIONS['servers.state']({}, ctx, deps)).body).toMatchObject({ on: false });
  expect((await SERVER_ACTIONS['servers.errors']({}, ctx, deps)).body).toEqual({ on: false, logs: [] });
  deps.control = new FakeControl(deps.now);
  expect((await run({ job: 'Stop-Servers.ps1; calc', code: deps.code() }, ctx, deps)).status).toBe(400);
  expect((await run({ job: 'constructor', code: deps.code() }, ctx, deps)).status).toBe(400);
  expect(isReadAction('servers.run')).toBe(false);
  expect(isReadAction('servers.state')).toBe(true);
});

it('stops taking codes from an address after too many wrong ones', async () => {
  const deps = testDeps();
  deps.control = new FakeControl(deps.now);
  const ctx = testContext(deps);
  let last = 400;
  for (let i = 0; i < 12 && last === 400; i++) last = (await run({ job: 'backup', code: '000000' }, ctx, deps)).status;
  expect(last).toBe(429);
});

it('starts the job\'s own script with fixed options, keeps its last lines, and one at a time', () => {
  const calls: { file: string; args: string[] }[] = [];
  const children: (EventEmitter & { stdout: EventEmitter; stderr: EventEmitter; kill(): void })[] = [];
  const start = ((file: string, args: string[]) => {
    calls.push({ file, args });
    const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), kill() {} });
    children.push(child);
    return child;
  }) as unknown as Parameters<typeof scriptControl>[3];
  const control = scriptControl('C:\\FlyFF', { info() {}, warn() {} }, () => 1_763_000_000_000, start);
  const ended: (number | null | undefined)[] = [];
  expect(control.run('restart', 'Poreotix', (r) => ended.push(r.code))).toBe(true);
  expect(control.run('start', 'Poreotix', () => {})).toBe(false);
  expect(calls).toHaveLength(1);
  expect(calls[0]!.file).toBe('powershell.exe');
  expect(calls[0]!.args.slice(-3)).toEqual(['-File', path.join('C:\\FlyFF', 'deploy', 'Stop-Servers.ps1'), '-Restart']);
  children[0]!.stdout.emit('data', Buffer.from('\u001b[32m[ok]\u001b[0m Cache stopped\r\nhalf'));
  children[0]!.stdout.emit('data', Buffer.from(' a line\n'));
  expect(control.state().running?.lines).toEqual(['[ok] Cache stopped', 'half a line']);
  children[0]!.emit('close', 0);
  expect(ended).toEqual([0]);
  expect(control.state()).toMatchObject({ running: null, last: { job: 'restart', code: 0 } });
  // every job is a script of the deploy folder, by a plain name
  for (const job of Object.values(CONTROL_JOBS)) expect(job.script).toMatch(/^[A-Za-z-]+\.ps1$/);
});

it('reads the newest error files of the game folder and its Program folder', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'flyffweb-errors-'));
  mkdirSync(path.join(dir, 'Program'));
  writeFileSync(path.join(dir, 'error_1.txt'), 'first\r\nsecond\r\n');
  writeFileSync(path.join(dir, 'Program', 'error.txt'), `${'x'.repeat(40_000)}\nlast line\n`);
  writeFileSync(path.join(dir, 'notes.txt'), 'not an error file');
  const logs = await readErrorLogs(dir);
  expect(logs.map((l) => l.file).sort()).toEqual(['Program\\error.txt', 'error_1.txt']);
  expect(logs.find((l) => l.file === 'error_1.txt')!.lines).toEqual(['first', 'second']);
  expect(logs.find((l) => l.file === 'Program\\error.txt')!.lines).toEqual(['last line']);
  expect(await readErrorLogs(path.join(dir, 'missing'))).toEqual([]);
});

it('takes admin.gameDir in web.config.json, and leaves the buttons off without it', () => {
  const { servers: _servers, gateway: _gateway, bots: _bots, assetsDir: _assetsDir, sessionIdleMinutes: _idle, sessionMaxHours: _max, ...given } = testConfig.admin;
  expect(parseAdminConfig(given).gameDir).toBeUndefined();
  expect(parseAdminConfig({ ...given, gameDir: 'C:\\FlyFF' }).gameDir).toBe('C:\\FlyFF');
});

it('filters the lists by a quick filter, reads those pages each time, and refuses an unknown one', async () => {
  const store = new MemoryAdminStore({
    accounts: [memoryAccount('alpha'), memoryAccount('bravo', { blockTime: '99991231' }), memoryAccount('gm', { authority: 'L' }), memoryAccount('vip', { authority: 'B' })],
    characters: [memoryCharacter('0000001', 'One', 'alpha', { online: true }), memoryCharacter('0000002', 'Two', 'gm', { authority: 'L' }), memoryCharacter('0000003', 'Gone', 'alpha', { deleted: true })],
  });
  const deps = testDeps({ store });
  const ctx = testContext(deps);
  const names = async (show: string) => ((await ACCOUNT_ACTIONS['accounts.page']({ show }, ctx, deps)).body.rows as { account: string }[]).map((r) => r.account);
  expect(await names('banned')).toEqual(['bravo']);
  expect(await names('staff')).toEqual(['gm']);
  expect(await names('vip')).toEqual(['vip']);
  const before = store.calls.filter((c) => c === 'accountPage').length;
  await names('banned');
  expect(store.calls.filter((c) => c === 'accountPage').length).toBe(before + 1);
  expect((await ACCOUNT_ACTIONS['accounts.page']({ show: 'everything' }, ctx, deps)).status).toBe(400);
  const characters = async (show: string) => ((await CHARACTER_ACTIONS['characters.page']({ show }, ctx, deps)).body.rows as { name: string }[]).map((r) => r.name);
  expect(await characters('online')).toEqual(['One']);
  expect(await characters('staff')).toEqual(['Two']);
  expect(await characters('deleted')).toEqual(['Gone']);
  expect((await CHARACTER_ACTIONS['characters.page']({ show: 'x' }, ctx, deps)).status).toBe(400);
});

it('reads the Log between two times, and counts the sends not yet delivered', async () => {
  const deps = testDeps();
  const ctx = testContext(deps);
  const t0 = deps.now();
  const add = async (action: string) => deps.store.logEnd(await deps.store.logBegin({ admin: 'Poreotix', address: '-', action, before: '' }), 'ok', '');
  await add('old');
  deps.setNow(t0 + 86_400_000);
  await add('new');
  const read = async (body: Record<string, unknown>) => ((await LOG_ACTIONS['log.read'](body, ctx, deps)).body.rows as { action: string }[]).map((r) => r.action);
  expect(await read({ from: new Date(t0 + 3_600_000).toISOString() })).toEqual(['new']);
  expect(await read({ to: new Date(t0 + 3_600_000).toISOString() })).toEqual(['old']);
  expect((await LOG_ACTIONS['log.read']({ from: 'yesterday' }, ctx, deps)).status).toBe(400);

  expect((await STATUS_ACTIONS.status({}, ctx, deps)).body.pendingSends).toBe(0);
  deps.store.failing.add('pendingSendCount');
  expect((await STATUS_ACTIONS.status({}, ctx, deps)).body.pendingSends).toBeNull();
});
