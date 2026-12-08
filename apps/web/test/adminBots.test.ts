// 2026-12-09 (bot service): the admin panel's Bots tab, the server's side: the bot service's status and commands
// through its control API on 127.0.0.1, the shared secret from the --env file, every command in the audit log.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isReadAction } from '../src/admin/adminServer';
import { BOT_ACTIONS } from '../src/admin/actions/bots';
import { BotsSecretSetting, botsClient, parseBotsSecretEnv } from '../src/admin/botsApi';
import { testContext, testDeps } from './support/adminDeps';

const SECRET = 'a-made-up-secret-of-32-characters';
const TARGET = { host: '127.0.0.1', port: 8094 };

interface Seen { url: string; method: string; secret: string | null; body: string | undefined }

/** A fetch that answers as `answer` says, and keeps what it was asked. */
function fakeFetch(answer: (seen: Seen) => Response | Promise<Response>) {
  const seen: Seen[] = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    const s: Seen = { url: String(input), method: init?.method ?? 'GET', secret: headers.get('x-townbots-secret'), body: init?.body as string | undefined };
    seen.push(s);
    return answer(s);
  }) as typeof fetch;
  return { impl, seen };
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function setup(fetchImpl: typeof fetch, secret: string | null = SECRET) {
  const deps = testDeps();
  deps.bots = botsClient(TARGET, () => secret, fetchImpl, 200);
  return { deps, ctx: testContext(deps) };
}

describe('the Bots tab (2026-12-09, bot service)', () => {
  it('passes the bot service\'s status through', async () => {
    const status = { online: 12, total: 100, bots: [] };
    const f = fakeFetch(() => json(200, status));
    const { deps, ctx } = setup(f.impl);
    const answer = await BOT_ACTIONS['bots.status']({}, ctx, deps);
    expect(answer).toEqual({ status: 200, body: status });
    expect(f.seen).toEqual([{ url: 'http://127.0.0.1:8094/status', method: 'GET', secret: SECRET, body: undefined }]);
  });

  it('says the bot service is not answering', async () => {
    const refused = setup(fakeFetch(() => { throw new TypeError('fetch failed'); }).impl);
    expect(await BOT_ACTIONS['bots.status']({}, refused.ctx, refused.deps))
      .toEqual({ status: 502, body: { error: 'bots-down', message: 'the bot service is not answering' } });
    // no answer within the timeout (200 ms here, 3 s in the service)
    const slow = setup(fakeFetch(() => new Promise<Response>(() => {})).impl);
    const started = Date.now();
    expect((await BOT_ACTIONS['bots.status']({}, slow.ctx, slow.deps)).body).toMatchObject({ error: 'bots-down' });
    expect(Date.now() - started).toBeLessThan(2_000);
  });

  it('says so when the bot service refuses the secret', async () => {
    const { deps, ctx } = setup(fakeFetch(() => json(401, { reason: 'a missing or wrong secret' })).impl);
    const answer = await BOT_ACTIONS['bots.status']({}, ctx, deps);
    expect(answer.status).toBe(502);
    expect(answer.body).toMatchObject({ error: 'bots-secret' });
    expect(String((answer.body as { message: string }).message)).toMatch(/TOWNBOTS_CONTROL_SECRET/);
  });

  it('is off without a secret', async () => {
    const f = fakeFetch(() => json(200, {}));
    const { deps, ctx } = setup(f.impl, null);
    const off = { status: 503, body: { error: 'bots-off', message: 'the Bots tab is off: no TOWNBOTS_CONTROL_SECRET in the .env file' } };
    expect(await BOT_ACTIONS['bots.status']({}, ctx, deps)).toEqual(off);
    expect(await BOT_ACTIONS['bots.command']({ requestId: 'r1', action: 'resume' }, ctx, deps)).toEqual(off);
    expect(f.seen).toHaveLength(0);
    // and without a client at all
    const none = testDeps();
    expect(await BOT_ACTIONS['bots.status']({}, testContext(none), none)).toEqual(off);
  });

  it('audits a command and passes a refusal\'s reason on', async () => {
    const f = fakeFetch((s) => (JSON.parse(s.body!).action === 'resume' ? json(200, { ok: true }) : json(400, { reason: 'the night target 50 is above the peak 40' })));
    const { deps, ctx } = setup(f.impl);
    expect(await BOT_ACTIONS['bots.command']({ requestId: 'r1', action: 'resume' }, ctx, deps)).toEqual({ status: 200, body: { ok: true } });
    expect(f.seen[0]).toMatchObject({ url: 'http://127.0.0.1:8094/command', method: 'POST', secret: SECRET });
    expect(JSON.parse(f.seen[0]!.body!)).toEqual({ action: 'resume' });
    expect(deps.store.log.at(-1)).toMatchObject({ action: 'bots.command', result: 'ok', before: '{"action":"resume"}' });

    const refused = await BOT_ACTIONS['bots.command']({ requestId: 'r2', action: 'targets', peak: 40, night: 50 }, ctx, deps);
    expect(refused).toEqual({ status: 400, body: { error: 'invalid', message: 'the night target 50 is above the peak 40' } });
    expect(deps.store.log.at(-1)).toMatchObject({ action: 'bots.command', result: 'refused' });

    const down = setup(fakeFetch(() => { throw new TypeError('fetch failed'); }).impl);
    expect((await BOT_ACTIONS['bots.command']({ requestId: 'r3', action: 'resume' }, down.ctx, down.deps)).status).toBe(502);
    expect(down.deps.store.log.at(-1)).toMatchObject({ action: 'bots.command', result: 'failed' });
  });

  it('reads the secret from the .env text, quoted or not', () => {
    expect(parseBotsSecretEnv(`A=1\nTOWNBOTS_CONTROL_SECRET=${SECRET}\n`)).toBe(SECRET);
    expect(parseBotsSecretEnv(`townbots_control_secret = "${SECRET}"\r\n`)).toBe(SECRET);
    expect(parseBotsSecretEnv(`TOWNBOTS_CONTROL_SECRET='${SECRET}' # the bots`)).toBe(SECRET);
    expect(parseBotsSecretEnv('# TOWNBOTS_CONTROL_SECRET=old\nOTHER=x')).toBeNull();
    expect(parseBotsSecretEnv('TOWNBOTS_CONTROL_SECRET=')).toBeNull();
  });

  it('re-reads the .env file every 5 s at most and never logs the secret', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bots-env-'));
    const file = join(dir, '.env');
    writeFileSync(file, `TOWNBOTS_CONTROL_SECRET=${SECRET}\n`);
    let now = 0;
    const lines: string[] = [];
    const setting = new BotsSecretSetting(file, { info: (l) => lines.push(l), warn: (l) => lines.push(l) }, () => now);
    expect(setting.current()).toBe(SECRET);
    writeFileSync(file, 'OTHER=1\n');
    now = 4_000;
    expect(setting.current()).toBe(SECRET);
    now = 5_000;
    expect(setting.current()).toBeNull();
    expect(new BotsSecretSetting(undefined, { info: (l) => lines.push(l), warn: (l) => lines.push(l) }).current()).toBeNull();
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.join('\n')).not.toContain(SECRET);
  });

  it('takes bots.status as a read action', () => {
    expect(isReadAction('bots.status')).toBe(true);
    expect(isReadAction('bots.command')).toBe(false);
  });
});

describe('admin.bots in web.config.json (2026-12-09)', () => {
  it('is the bot service control API, 127.0.0.1:8094 unless given', async () => {
    const { parseAdminConfig } = await import('../src/admin/config');
    const example = JSON.parse(readFileSync(fileURLToPath(new URL('../web.config.example.json', import.meta.url)), 'utf8')) as { admin: Record<string, unknown> };
    expect(parseAdminConfig(example.admin).bots).toEqual({ host: '127.0.0.1', port: 8094 });
    expect(parseAdminConfig({ ...example.admin, bots: { host: '127.0.0.1', port: 9094 } }).bots).toEqual({ host: '127.0.0.1', port: 9094 });
  });
});
