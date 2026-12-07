// @vitest-environment jsdom
// custom (owner 2026-12-02): Advance Assist. The support account's session in the main's tab: the pair asked once in the
// world, the hash kept for a reconnect and forgotten at Log out, the password never kept, and a dropped Assist trying again.
import { describe, expect, it } from 'vitest';
import type { CharacterSummary, ServerEntry, WorldMessage } from '@flyffweb/protocol';
import type { LobbyEvent, WorldEntry } from '../src/lobby/LoginFlow';
import { AssistSession, RECONNECT_TRIES } from '../src/world/assist/assistSession';
import { ALREADY_LOGGED_TEXT } from '../src/world/assist/assistLogin';
import type { AssistBodyLike, AssistFlow, AssistStatus } from '../src/world/assist/assistSession';

const SERVERS: ServerEntry[] = [
  { parent: -1, id: 1, name: 'FlyFF', address: '10.0.0.1', adult: 0, playerCount: 0, enabled: 1, maxPlayers: 100 },
  { parent: 1, id: 2, name: 'Channel 2', address: '10.0.0.1', adult: 0, playerCount: 0, enabled: 1, maxPlayers: 100 },
];
const RINGMASTER = { playerId: 501, slot: 1, name: 'Helper', job: 10, level: 60 } as CharacterSummary;

function setup() {
  const log: string[] = [];
  const statuses: Array<[AssistStatus, string | undefined]> = [];
  const flows: Array<{ emit: (e: LobbyEvent) => void }> = [];
  const bodies: Array<AssistBodyLike & { end(message: string): void }> = [];
  const timers: Array<() => void> = [];
  const session = new AssistSession({
    open: () => Promise.reject(new Error('not used')),
    certifierAddress: 'certifier',
    main: () => ({ serverId: 1, channelId: 2, playerId: 70002 }),
    body: {} as never,
    makeFlow: (emit) => {
      flows.push({ emit });
      const flow: AssistFlow = {
        login: async (account, password) => { log.push(`login ${account} ${password}`); },
        relogin: async (account, hash) => { log.push(`relogin ${account} ${hash}`); },
        selectChannel: async (c) => { log.push(`select ${c.id}`); },
        dispose: () => { log.push('dispose'); },
        handOver: (slot) => ({ passwordHash: 'h4sh', character: RINGMASTER, slot, login: { close: () => {} } }) as unknown as WorldEntry,
      };
      return flow;
    },
    makeBody: () => {
      const body: AssistBodyLike & { end(message: string): void } = {
        onMessage: undefined,
        onEnded: undefined,
        start: async () => { log.push('start'); },
        leave: () => { log.push('leave'); },
        session: {
          sendAssistBind: (other, role) => { log.push(`bind ${other} ${role}`); },
          sendAssistUnbind: () => { log.push('unbind'); },
        },
        end(message) { this.onEnded?.(message); },
      };
      bodies.push(body);
      return body;
    },
    setTimeout: (run) => { timers.push(run); return timers.length; },
    clearTimeout: () => {},
  }, {
    status: (s, m) => { statuses.push([s, m]); },
    pick: () => {},
    entered: (c) => { log.push(`entered ${c.name}`); },
    message: (_id: number, m: WorldMessage) => { log.push(`message ${m.type}`); },
  });
  const through = async (): Promise<void> => {
    const flow = flows.at(-1)!;
    flow.emit({ type: 'serverList', servers: SERVERS });
    flow.emit({ type: 'characters', characters: [RINGMASTER] });
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };
  return { session, log, statuses, bodies, timers, through, flows };
}

describe('Advance Assist session (custom, owner 2026-12-02)', () => {
  it('logs in, enters and asks for the pair once, as the support', async () => {
    const { session, log, through } = setup();
    session.login('helper', 'secret');
    expect(session.status).toBe('connecting');
    await through();
    expect(log).toEqual(['login helper secret', 'select 2', 'start', 'bind 70002 1', 'entered Helper']);
    expect(session.status).toBe('connected');
    expect(session.canReconnect).toBe(true);
  });

  it('keeps the password nowhere: not in the session, not in storage', async () => {
    const { session, through } = setup();
    session.login('helper', 'secret');
    await through();
    expect(JSON.stringify(Object.entries(session))).not.toContain('secret');
    for (let i = 0; i < localStorage.length; i++) expect(localStorage.getItem(localStorage.key(i)!)).not.toContain('secret');
  });

  it('Log out ends the pair, leaves, and forgets the hash', async () => {
    const { session, log, through } = setup();
    session.login('helper', 'secret');
    await through();
    session.logout();
    expect(log.slice(-2)).toEqual(['unbind', 'leave']);
    expect(session.status).toBe('off');
    expect(session.canReconnect).toBe(false);
  });

  it('the main dropping suspends it; the main back reconnects with the kept hash and the same character', async () => {
    const { session, log, through } = setup();
    session.login('helper', 'secret');
    await through();
    session.suspend();
    expect(session.status).toBe('reconnecting');
    session.reconnect();
    await through();
    expect(log).toContain('relogin helper h4sh');
    expect(log.filter((l) => l.startsWith('login '))).toHaveLength(1);
    expect(session.status).toBe('connected');
  });

  it('a dropped Assist tries again, and is back in', async () => {
    const { session, bodies, timers, through } = setup();
    session.login('helper', 'secret');
    await through();
    bodies.at(-1)!.end('lost');
    expect(session.status).toBe('reconnecting');
    timers.shift()!();
    await through();
    expect(session.status).toBe('connected');
  });

  it('a dropped Assist that cannot get back in tries a few times, then goes off', async () => {
    const { session, log, bodies, timers, through, statuses, flows } = setup();
    session.login('helper', 'secret');
    await through();
    bodies.at(-1)!.end('lost');
    for (let i = 0; i < RECONNECT_TRIES; i++) {
      expect(session.status).toBe('reconnecting');
      timers.shift()!();
      flows.at(-1)!.emit({ type: 'closed', message: 'Cannot reach the game gateway.' });
    }
    expect(session.status).toBe('off');
    expect(statuses.at(-1)).toEqual(['off', 'Cannot reach the game gateway.']);
    expect(log.filter((l) => l.startsWith('relogin'))).toHaveLength(RECONNECT_TRIES);
    expect(session.canReconnect).toBe(false);
  });

  it('a login that fails goes off with the reason', () => {
    const { session, statuses } = setup();
    session.login('helper', 'secret');
    session['login_']!.handle({ type: 'alreadyConnected' });
    expect(statuses.at(-1)).toEqual(['off', ALREADY_LOGGED_TEXT]); // custom (owner 2026-12-08): Advance Assist 3's text
  });
  // custom (owner 2026-12-07): Advance Assist 2, Remember password
  it('offers the account and hash to remember only once in the world; a saved login logs in with the hash alone', async () => {
    const { session, log, through } = setup();
    session.login('helper', 'secret');
    expect(session.rememberable()).toBeUndefined();
    await through();
    expect(session.rememberable()).toEqual({ account: 'helper', hash: 'h4sh' });
    session.logout();
    expect(session.rememberable()).toBeUndefined();
    session.loginSaved('helper', '0123456789abcdef0123456789abcdef');
    expect(session.status).toBe('connecting');
    await through();
    expect(log).toContain('relogin helper 0123456789abcdef0123456789abcdef');
    expect(log.filter((l) => l.startsWith('login '))).toHaveLength(1);
    expect(session.status).toBe('connected');
  });
});
