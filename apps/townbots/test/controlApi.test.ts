// 2026-12-09 (bot service): the control API the admin panel's Bots tab calls: 127.0.0.1 only, the secret in a header,
// the status and the commands. A real server on a free port.
import { afterEach, describe, expect, it } from 'vitest';
import { startControl } from '../src/control/api';
import type { BotsCommand } from '../src/control/commands';
import type { BotsStatus } from '../src/manager/manager';
import type { BotSpec, TownBotsSettings } from '../src/settings';

const SECRET = 'a-made-up-secret-of-32-characters';
const settings = {
  bots: [{ account: 'acc0', home: 'r1' }, { account: 'acc1', home: 'r1' }] as BotSpec[],
  regions: { r1: {} },
} as unknown as TownBotsSettings;
const STATUS = { at: '2026-12-09T12:00:00.000Z', online: 1 } as unknown as BotsStatus;

let server: { port: number; close(): Promise<void> } | undefined;
afterEach(async () => { await server?.close(); server = undefined; });

async function start(answer: { ok: true } | { ok: false; reason: string } = { ok: true }) {
  const commands: BotsCommand[] = [];
  const lines: string[] = [];
  server = await startControl(0, SECRET, settings, { status: () => STATUS, command: (c) => { commands.push(c); return answer; } }, (l) => lines.push(l));
  const url = `http://127.0.0.1:${server.port}`;
  const call = async (path: string, init: RequestInit = {}, secret: string | null = SECRET) => {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (secret !== null) headers['x-townbots-secret'] = secret;
    const res = await fetch(`${url}${path}`, { ...init, headers });
    const text = await res.text();
    return { status: res.status, body: text === '' ? undefined : (JSON.parse(text) as unknown) };
  };
  const post = (body: unknown) => call('/command', { method: 'POST', body: JSON.stringify(body) });
  return { commands, lines, call, post };
}

describe('the control API', () => {
  it('answers the status with the right secret, 401 without it', async () => {
    const api = await start();
    expect(await api.call('/status')).toEqual({ status: 200, body: STATUS });
    expect((await api.call('/status', {}, null)).status).toBe(401);
    expect((await api.call('/status', {}, 'wrong')).status).toBe(401);
    expect((await api.call('/status', {}, `${SECRET}x`)).status).toBe(401);
    expect((await api.post({ action: 'resume' }, )).status).toBe(200);
    expect((await api.call('/command', { method: 'POST', body: '{"action":"resume"}' }, 'wrong')).status).toBe(401);
    expect(api.commands).toEqual([{ action: 'resume' }]);
  });

  it('runs a command and gives its reason when refused', async () => {
    const api = await start();
    expect(await api.post({ action: 'logout', accounts: ['acc1'] })).toEqual({ status: 200, body: { ok: true } });
    expect(api.commands).toEqual([{ action: 'logout', accounts: ['acc1'] }]);
    expect(await api.post({ action: 'logout', accounts: ['nobody'] })).toMatchObject({ status: 400, body: { reason: expect.stringMatching(/nobody/) } });
    expect(await api.call('/command', { method: 'POST', body: '{not json' })).toMatchObject({ status: 400, body: { reason: expect.any(String) } });
    const refused = await start({ ok: false, reason: 'no bot matches' });
    expect(await refused.post({ action: 'login', region: 'r1' })).toEqual({ status: 400, body: { reason: 'no bot matches' } });
  });

  it('refuses a night above the peak', async () => {
    const api = await start();
    expect(await api.post({ action: 'targets', peak: 40, night: 50 })).toMatchObject({ status: 400, body: { reason: expect.stringMatching(/night/) } });
    expect(api.commands).toEqual([]);
  });

  it('refuses a body over 4 KB and unknown paths', async () => {
    const api = await start();
    expect((await api.call('/command', { method: 'POST', body: JSON.stringify({ action: 'resume', pad: 'x'.repeat(5000) }) })).status).toBe(413);
    expect((await api.call('/nothing')).status).toBe(404);
    expect((await api.call('/status', { method: 'POST', body: '{}' })).status).toBe(404);
    expect((await api.call('/command')).status).toBe(404);
    expect(api.commands).toEqual([]);
  });
});
