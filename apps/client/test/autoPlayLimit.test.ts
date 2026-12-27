// @vitest-environment jsdom
// custom (owner 2026-11-17): Auto Play's weekly hours in the game: the site session opened at the game's login, the
// server's count (world/autoplay/usageLimit.ts), and the lobby handing the login over once the game accepted it.
import { afterEach, describe, expect, it } from 'vitest';
import type { CharacterSummary, ServerEntry } from '@flyffweb/protocol';
import { AutoPlayLimit, usageLeftMin } from '../src/world/autoplay/usageLimit';
import type { UsageApi, UsageState } from '../src/world/autoplay/usageLimit';
import { LobbyApp } from '../src/lobby/LobbyApp';
import type { LobbyEvent, LoginFlow, WorldEntry } from '../src/lobby/LoginFlow';
import { fakeClock } from './helpers/fakeChannel';

afterEach(() => document.body.replaceChildren());
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

/** `token`: what the login hands out as the tab's own pass ('' as an older web service does). */
function api(state: UsageState | null, loginOk = true, token = 'tok-webby') {
  const calls: string[] = [];
  const fake: UsageApi = {
    login: async (account, password) => { calls.push(`login ${account} ${password}`); return loginOk ? token : undefined; },
    session: async () => { calls.push('session'); return loginOk ? { account: 'webby', token } : undefined; },
    status: async (given) => { calls.push(`status ${given}`); return state; },
    tick: async (_ms, given) => { calls.push(`tick ${given}`); if (state !== null) state = { ...state, usedMin: state.usedMin + 1 }; return state; },
  };
  return { fake, calls };
}

/** A tab's sessionStorage. */
function tabStorage(): Pick<Storage, 'getItem' | 'setItem'> & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (key) => map.get(key) ?? null, setItem: (key, value) => { map.set(key, value); } };
}

describe('AutoPlayLimit (owner 2026-11-17)', () => {
  it('unknown before the sign-in (no limit applied); known after it', async () => {
    const { fake, calls } = api({ usedMin: 600, limitMin: 840, resetsAt: '2026-11-23T00:00:00.000Z' });
    const limit = new AutoPlayLimit(fake);
    expect(limit.leftMin()).toBeNull();
    await limit.signIn('webby', 'pw');
    expect(calls).toEqual(['login webby pw', 'status tok-webby']);
    expect(limit.leftMin()).toBe(240);
    expect(limit.state).toEqual({ usedMin: 600, limitMin: 840, resetsAt: '2026-11-23T00:00:00.000Z' });
  });

  it('a tick takes the server\'s new count', async () => {
    const { fake } = api({ usedMin: 839, limitMin: 840, resetsAt: '2026-11-23T00:00:00.000Z' });
    const limit = new AutoPlayLimit(fake);
    await limit.signIn('webby', 'pw');
    await limit.tick(60_000);
    expect(limit.leftMin()).toBe(0);
  });

  it('no limit (VIP4), a failed sign-in, or the service off: leftMin null (Auto Play is not held back)', async () => {
    const vip4 = new AutoPlayLimit(api({ usedMin: 9000, limitMin: null, resetsAt: '2026-11-23T00:00:00.000Z' }).fake);
    await vip4.signIn('webby', 'pw');
    expect(vip4.leftMin()).toBeNull();
    expect(vip4.state?.limitMin).toBeNull();
    const failed = new AutoPlayLimit(api({ usedMin: 0, limitMin: 840, resetsAt: '' }, false).fake);
    await failed.signIn('webby', 'pw');
    expect(failed.leftMin()).toBeNull();
    const off = new AutoPlayLimit(api(null).fake);
    await off.signIn('webby', 'pw');
    expect(off.leftMin()).toBeNull();
  });

  // 2026-12-21 (Auto Play Time Capsules): the capsule time counts after the week's hours
  it('the capsule time is added to the time left; a refresh takes the new count (a capsule was used)', async () => {
    const { fake, calls } = api({ usedMin: 840, limitMin: 840, resetsAt: '' });
    const limit = new AutoPlayLimit(fake);
    await limit.signIn('webby', 'pw');
    expect(limit.leftMin()).toBe(0);
    fake.status = async (given) => { calls.push(`status ${given}`); return { usedMin: 840, limitMin: 840, bonusMin: 720, resetsAt: '' }; };
    await limit.refresh();
    expect(limit.leftMin()).toBe(720);
    fake.status = async () => null; // the service does not answer: the old count stays
    await limit.refresh();
    expect(limit.leftMin()).toBe(720);
    expect(usageLeftMin({ usedMin: 0, limitMin: 840, bonusMin: 720, resetsAt: '' })).toBe(26 * 60);
    expect(usageLeftMin({ usedMin: 100, limitMin: 840, resetsAt: '' })).toBe(740); // an older web service sends no bonus
    expect(usageLeftMin({ usedMin: 9000, limitMin: null, bonusMin: 60, resetsAt: '' })).toBeNull();
  });

  it('never below 0', async () => {
    const limit = new AutoPlayLimit(api({ usedMin: 900, limitMin: 840, resetsAt: '' }).fake);
    await limit.signIn('webby', 'pw');
    expect(limit.leftMin()).toBe(0);
  });

  // owner bug 2026-12-27 ("APT Capsule not reflecting to autoplay window"): the hours were asked for on the site's cookie,
  // one for the whole browser: another tab's account, or none after 12 hours. Now on the tab's own token.
  it('every count is asked for with the token of this tab\'s login', async () => {
    const { fake, calls } = api({ usedMin: 10, limitMin: 840, resetsAt: '' });
    const limit = new AutoPlayLimit(fake);
    await limit.signIn('webby', 'pw');
    await limit.tick(60_000);
    await limit.refresh();
    expect(calls).toEqual(['login webby pw', 'status tok-webby', 'tick tok-webby', 'status tok-webby']);
  });

  it('before a sign-in nothing is asked: the cookie\'s session may be another account\'s', async () => {
    const { fake, calls } = api({ usedMin: 840, limitMin: 840, resetsAt: '' }, false);
    const limit = new AutoPlayLimit(fake);
    await limit.signIn('webby', 'pw'); // refused
    await limit.refresh();
    await limit.tick(60_000);
    expect(calls).toEqual(['login webby pw']);
    expect(limit.state).toBeNull();
  });

  it('a new sign-in forgets the count of the login before it', async () => {
    const first = api({ usedMin: 840, limitMin: 840, resetsAt: '' });
    const limit = new AutoPlayLimit(first.fake);
    await limit.signIn('webby', 'pw');
    expect(limit.leftMin()).toBe(0);
    first.fake.login = async () => undefined; // the next login (another account) is refused by the site
    await limit.signIn('other', 'pw');
    expect(limit.state).toBeNull();
  });

  it('a reload: the tab\'s kept token, not the cookie\'s session (another tab may have logged another account in)', async () => {
    const storage = tabStorage();
    const before = new AutoPlayLimit(api({ usedMin: 5, limitMin: 840, resetsAt: '' }).fake, storage);
    await before.signIn('Webby', 'pw');
    // the reloaded page: the cookie is now another account's
    const { fake, calls } = api({ usedMin: 5, limitMin: 840, bonusMin: 120, resetsAt: '' });
    fake.session = async () => { calls.push('session'); return { account: 'other', token: 'tok-other' }; };
    const limit = new AutoPlayLimit(fake, storage);
    await limit.resume('webby');
    expect(calls).toEqual(['status tok-webby']);
    expect(limit.leftMin()).toBe(835 + 120);
    await limit.tick(60_000);
    expect(calls).toEqual(['status tok-webby', 'tick tok-webby']);
  });

  it('a reload with nothing kept: the cookie\'s session when it is this account\'s, else nothing (never another account\'s hours)', async () => {
    const own = api({ usedMin: 5, limitMin: 840, resetsAt: '' });
    const limit = new AutoPlayLimit(own.fake, tabStorage());
    await limit.resume('WEBBY');
    expect(own.calls).toEqual(['session', 'status tok-webby']);
    expect(limit.leftMin()).toBe(835);
    const foreign = api({ usedMin: 840, limitMin: 840, resetsAt: '' });
    const other = new AutoPlayLimit(foreign.fake, tabStorage());
    await other.resume('someone');
    await other.refresh();
    expect(foreign.calls).toEqual(['session']);
    expect(other.state).toBeNull();
  });

  it('a kept token of another account, or one the service no longer takes, is not used', async () => {
    const storage = tabStorage();
    await new AutoPlayLimit(api({ usedMin: 5, limitMin: 840, resetsAt: '' }, true, 'tok-old').fake, storage).signIn('webby', 'pw');
    // another account's reload in this tab: the cookie's session, which is not its either
    const foreign = api({ usedMin: 5, limitMin: 840, resetsAt: '' });
    await new AutoPlayLimit(foreign.fake, storage).resume('someone');
    expect(foreign.calls).toEqual(['session']);
    // the service refuses the kept token (it ran out): the cookie's session, with its new token
    const { fake, calls } = api({ usedMin: 5, limitMin: 840, resetsAt: '' });
    fake.status = async (given) => { calls.push(`status ${given}`); return given === 'tok-old' ? null : { usedMin: 7, limitMin: 840, resetsAt: '' }; };
    const limit = new AutoPlayLimit(fake, storage);
    await limit.resume('webby');
    expect(calls).toEqual(['status tok-old', 'session', 'status tok-webby']);
    expect(limit.leftMin()).toBe(833);
  });

  it('an older web service hands out no token: the cookie\'s session as before, and nothing is kept', async () => {
    const storage = tabStorage();
    const { fake, calls } = api({ usedMin: 10, limitMin: 840, resetsAt: '' }, true, '');
    const limit = new AutoPlayLimit(fake, storage);
    await limit.signIn('webby', 'pw');
    await limit.tick(60_000);
    expect(calls).toEqual(['login webby pw', 'status ', 'tick ']);
    expect(limit.leftMin()).toBe(829);
    expect(storage.map.size).toBe(0);
  });
});

describe('LobbyApp: the login handed over once the game accepted it', () => {
  const SERVERS: ServerEntry[] = [{ parent: -1, id: 1, name: 'FlyFF', address: '10.0.0.1', adult: 0, playerCount: 0, enabled: 1, maxPlayers: 100 }];

  it('after the server list (CERTIFY accepted), once, with the typed account and password; not before', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const flow = {
      login: async () => {}, relogin: async () => {}, selectChannel: async () => {}, dispose: () => {},
      handOver: () => ({ character: { slot: 0, playerId: 500, name: 'Webby' } as CharacterSummary }) as unknown as WorldEntry,
    } as unknown as LoginFlow;
    const handed: string[] = [];
    const app = new LobbyApp(root, flow, () => {}, () => {}, null, fakeClock(0), '', (account, password) => handed.push(`${account} ${password}`));
    const form = root.querySelector('form')!;
    form.querySelector<HTMLInputElement>('input[name="account"]')!.value = ' Webby ';
    form.querySelector<HTMLInputElement>('input[name="password"]')!.value = 'secret-1';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(handed).toEqual([]);
    const event = (e: LobbyEvent) => app.handle(e);
    event({ type: 'serverList', servers: SERVERS });
    event({ type: 'serverList', servers: SERVERS });
    expect(handed).toEqual(['Webby secret-1']);
  });
});
