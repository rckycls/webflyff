// custom (owner 2026-12-02): Advance Assist. The support account's login inside the main's tab: the main's channel only,
// the Assist and Ringmaster characters only (0 refused, 1 entered at once, 2 or more picked), and a reconnect with the
// kept password hash and the same character.
import { describe, expect, it, vi } from 'vitest';
import type { CharacterSummary, ServerEntry } from '@flyffweb/protocol';
import { ServerError, errorText } from '../src/lobby/errorText';
import { forgetsRememberedLogin } from '../src/world/assist/advanceAssist';
import {
  ALREADY_LOGGED_TEXT, AssistLogin, CHANNEL_FULL_TEXT, GONE_TEXT, NO_ASSIST_TEXT, eligibleAssists,
} from '../src/world/assist/assistLogin';

const server = (over: Partial<ServerEntry>): ServerEntry => ({
  parent: -1, id: 1, name: 'FlyFF', address: '10.0.0.1', adult: 0, playerCount: 0, enabled: 1, maxPlayers: 100, ...over,
});
const SERVERS = [server({}), server({ parent: 1, id: 1, name: 'Channel 1' }), server({ parent: 1, id: 2, name: 'Channel 2' })];
const MAIN = { serverId: 1, channelId: 2 };
const character = (playerId: number, slot: number, job: number, level = 60): CharacterSummary =>
  ({ playerId, slot, name: `c${playerId}`, job, level }) as CharacterSummary;

function setup(kept?: { account: string; passwordHash: string; playerId: number }) {
  const calls: string[] = [];
  const picks: CharacterSummary[][] = [];
  const flow = {
    login: async (account: string, password: string) => { calls.push(`login ${account} ${password}`); },
    relogin: async (account: string, hash: string) => { calls.push(`relogin ${account} ${hash}`); },
    selectChannel: async (channel: ServerEntry) => { calls.push(`select ${channel.parent}/${channel.id}`); },
    dispose: () => { calls.push('dispose'); },
  };
  const out = {
    pick: (characters: CharacterSummary[]) => { picks.push(characters); },
    enter: (c: CharacterSummary) => { calls.push(`enter ${c.playerId}`); },
    fail: (message: string) => { calls.push(`fail ${message}`); },
  };
  const login = new AssistLogin(flow, MAIN, out);
  if (kept === undefined) login.start('helper', 'secret');
  else login.restart(kept.account, kept.passwordHash, kept.playerId);
  return { login, calls, picks };
}

describe('Advance Assist login (custom, owner 2026-12-02)', () => {
  it('only Assist and Ringmaster characters (jobs 3, 10, 20, 28) are eligible', () => {
    const list = [1, 2, 3, 4, 9, 10, 11, 20, 21, 28, 29].map((job, i) => character(100 + i, i % 3, job));
    expect(eligibleAssists(list).map((c) => c.job)).toEqual([3, 10, 20, 28]);
  });

  it('joins the main\'s channel, and enters the only eligible character at once', () => {
    const { login, calls } = setup();
    login.handle({ type: 'serverList', servers: SERVERS });
    login.handle({ type: 'characters', characters: [character(400, 0, 1), character(500, 1, 10)] });
    expect(calls).toEqual(['login helper secret', 'select 1/2', 'enter 500']);
  });

  it('offers a picker for 2 or more, and enters the one picked', () => {
    const { login, calls, picks } = setup();
    login.handle({ type: 'serverList', servers: SERVERS });
    login.handle({ type: 'characters', characters: [character(500, 0, 3), character(501, 1, 28), character(502, 2, 7)] });
    expect(picks).toHaveLength(1);
    expect(picks[0]!.map((c) => c.playerId)).toEqual([500, 501]);
    login.pick(501);
    expect(calls.at(-1)).toBe('enter 501');
    login.pick(502); // not offered
    expect(calls.at(-1)).toBe('enter 501');
  });

  it('refuses an account with no Assist or Ringmaster, and closes the flow', () => {
    const { login, calls } = setup();
    login.handle({ type: 'serverList', servers: SERVERS });
    login.handle({ type: 'characters', characters: [character(400, 0, 1)] });
    expect(calls.slice(-2)).toEqual(['dispose', `fail ${NO_ASSIST_TEXT}`]);
  });

  it('refuses when the main\'s channel is missing, offline or full', () => {
    for (const servers of [SERVERS.slice(0, 2), [server({}), server({ parent: 1, id: 2, enabled: 0 })],
      [server({}), server({ parent: 1, id: 2, playerCount: 100 })]]) {
      const { login, calls } = setup();
      login.handle({ type: 'serverList', servers });
      expect(calls.slice(-2)).toEqual(['dispose', `fail ${CHANNEL_FULL_TEXT}`]);
    }
  });

  it('says the account is already logged in, and passes the server\'s own errors through', () => {
    const a = setup();
    a.login.handle({ type: 'alreadyConnected' });
    expect(a.calls.slice(-2)).toEqual(['dispose', `fail ${ALREADY_LOGGED_TEXT}`]);
    const b = setup();
    b.login.handle({ type: 'error', message: errorText(120) });
    expect(b.calls.slice(-2)).toEqual(['dispose', `fail ${errorText(120)}`]);
  });

  it('reconnects with the kept hash, never a password, and enters the same character', () => {
    const { login, calls, picks } = setup({ account: 'helper', passwordHash: 'h4sh', playerId: 501 });
    login.handle({ type: 'serverList', servers: SERVERS });
    login.handle({ type: 'characters', characters: [character(500, 0, 3), character(501, 1, 28)] });
    expect(calls).toEqual(['relogin helper h4sh', 'select 1/2', 'enter 501']);
    expect(picks).toEqual([]);
  });

  it('a reconnect fails when the character is no longer an Assist or no longer there', () => {
    const { login, calls } = setup({ account: 'helper', passwordHash: 'h4sh', playerId: 501 });
    login.handle({ type: 'serverList', servers: SERVERS });
    login.handle({ type: 'characters', characters: [character(500, 0, 3), character(501, 1, 7)] });
    expect(calls.slice(-2)).toEqual(['dispose', `fail ${GONE_TEXT}`]);
  });

  // custom (owner 2026-12-08): Advance Assist 3: "add safety net for logging in account that is already logged in and do
  // not add an option to log it out"
  it('an account already logged in is refused on every path, and the other session is never closed', () => {
    const paths: Array<[string, (login: AssistLogin) => void]> = [
      ['first login', (login) => login.start('helper', 'secret')],
      ['remembered login', (login) => login.startHash('helper', '0123456789abcdef0123456789abcdef')],
      ['reconnect', (login) => login.restart('helper', 'h4sh', 501)],
    ];
    for (const [path, go] of paths) {
      for (const refusal of [{ type: 'alreadyConnected' } as const, { type: 'error', message: errorText(ServerError.DUPLICATE_ACCOUNT) } as const]) {
        const calls: string[] = [];
        const closeExistingConnection = vi.fn();
        const flow = {
          login: async () => {}, relogin: async () => {}, selectChannel: async () => {},
          dispose: () => { calls.push('dispose'); },
          closeExistingConnection, // the real LoginFlow has it: it must stay unused
        };
        const login = new AssistLogin(flow, MAIN, {
          pick: () => { calls.push('pick'); }, enter: () => { calls.push('enter'); }, fail: (m) => { calls.push(`fail ${m}`); },
        });
        go(login);
        login.handle(refusal);
        expect(calls, path).toEqual(['dispose', `fail ${ALREADY_LOGGED_TEXT}`]);
        expect(closeExistingConnection, path).not.toHaveBeenCalled();
      }
    }
    expect(ALREADY_LOGGED_TEXT).toBe('This account is already logged in. Whoever is playing on it must log out first, then try again.');
    expect(ALREADY_LOGGED_TEXT).not.toMatch(/disconnect/i);
  });

  it('the refusal keeps a remembered login; only a wrong password forgets it', () => {
    expect(forgetsRememberedLogin(ALREADY_LOGGED_TEXT)).toBe(false);
    expect(forgetsRememberedLogin(errorText(ServerError.FLYFF_PASSWORD))).toBe(true);
    expect(forgetsRememberedLogin(undefined)).toBe(false);
  });

  it('takes no event after it ended', () => {
    const { login, calls } = setup();
    login.handle({ type: 'alreadyConnected' });
    const n = calls.length;
    login.handle({ type: 'serverList', servers: SERVERS });
    login.cancel();
    expect(calls).toHaveLength(n);
  });
});
