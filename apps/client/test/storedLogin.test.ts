// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import type { CharacterSummary, ServerEntry } from '@flyffweb/protocol';
import { LobbyApp } from '../src/lobby/LobbyApp';
import type { LoginFlow, WorldEntry } from '../src/lobby/LoginFlow';
import { KEPT_LOGIN_MS } from '../src/lobby/reconnect';
import type { KeptLogin } from '../src/lobby/reconnect';
import { REFRESH_MS, STORED_LOGIN_KEY, loginKeeper } from '../src/lobby/storedLogin';
import { fakeClock } from './helpers/fakeChannel';

const KEPT: KeptLogin = { account: 'webtester', passwordHash: '0123456789abcdef0123456789abcdef', serverId: 1, channelId: 2, playerId: 500 };
const stored = () => sessionStorage.getItem(STORED_LOGIN_KEY);
/** A keeper whose wall clock is the fake one. */
const keeperOn = (clock: ReturnType<typeof fakeClock>, reloaded: boolean) =>
  loginKeeper(sessionStorage, clock, reloaded, null, () => clock.now());

afterEach(() => {
  sessionStorage.clear();
  document.body.replaceChildren();
});
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

describe('loginKeeper (2026-12-12, lag batch 1)', () => {
  it('gives a reload the login it held, refreshed while held, for 5 minutes', () => {
    const clock = fakeClock(1000);
    keeperOn(clock, false).hold(KEPT);
    clock.advance(10 * REFRESH_MS);
    expect(keeperOn(clock, true).resume()).toEqual(KEPT);
    keeperOn(clock, false).hold(KEPT);
    const paused = keeperOn(clock, false);
    paused.hold(KEPT);
    paused.pause();
    const later = fakeClock(clock.now() + KEPT_LOGIN_MS + 1);
    expect(keeperOn(later, true).resume()).toBeUndefined();
    expect(stored()).toBeNull();
  });

  it('stamps it with the wall clock: the reloaded page\'s own clock starts again at 0', () => {
    loginKeeper(sessionStorage, fakeClock(100_000), false).hold(KEPT);
    expect(loginKeeper(sessionStorage, fakeClock(0), true).resume()).toEqual(KEPT);
    expect(JSON.parse(stored()!).savedAt).toBeGreaterThan(1_700_000_000_000);
  });

  it('a page that is not a reload gets nothing, and what was kept is removed', () => {
    const clock = fakeClock(1000);
    keeperOn(clock, false).hold(KEPT);
    expect(keeperOn(clock, false).resume()).toBeUndefined();
    expect(stored()).toBeNull();
  });

  it('forget removes it and stops the refresh', () => {
    const clock = fakeClock(1000);
    const keeper = keeperOn(clock, false);
    keeper.hold(KEPT);
    keeper.forget();
    clock.advance(5 * REFRESH_MS);
    expect(stored()).toBeNull();
    expect(clock.pending()).toBe(0);
  });

  it('takes nothing that does not have the shape', () => {
    for (const text of ['', 'null', '{}', '{"account":"a","passwordHash":"plain","serverId":1,"channelId":1,"playerId":1,"savedAt":0}']) {
      sessionStorage.setItem(STORED_LOGIN_KEY, text);
      expect(keeperOn(fakeClock(0), true).resume()).toBeUndefined();
    }
  });
});

describe('LobbyApp: the login kept across a reload', () => {
  const server = (over: Partial<ServerEntry>): ServerEntry => ({
    parent: -1, id: 1, name: 'FlyFF', address: '10.0.0.1', adult: 0, playerCount: 0, enabled: 1, maxPlayers: 100, ...over,
  });
  function open(reloaded: boolean) {
    const root = document.createElement('div');
    document.body.append(root);
    const calls: string[] = [];
    const flow = {
      relogin: async (account: string) => { calls.push(`relogin ${account}`); },
      selectChannel: async () => { calls.push('select'); },
      dispose: () => { calls.push('dispose'); },
      handOver: () => ({ ...KEPT, character: { playerId: 500 } }) as unknown as WorldEntry,
    } as unknown as LoginFlow;
    const clock = fakeClock(1000);
    let leaveWorld: ((message?: string) => void) | undefined;
    const app = new LobbyApp(root, flow, (_entry, done) => { leaveWorld = done; }, () => {}, null, clock, '', () => {}, '',
      undefined, keeperOn(clock, reloaded), (account) => { calls.push(`site ${account}`); });
    const enter = () => {
      app.handle({ type: 'serverList', servers: [server({}), server({ parent: 1, id: 2 })] });
      app.handle({ type: 'characters', characters: [{ slot: 0, playerId: 500, name: 'Webby' } as CharacterSummary] });
    };
    return { root, app, calls, clock, enter, leave: () => leaveWorld?.() };
  }

  it('holds it in the world and removes it at Log out', () => {
    const s = open(false);
    s.enter();
    s.root.querySelector<HTMLButtonElement>('[aria-label="Enter Webby"]')!.click();
    expect(stored()).toContain(KEPT.passwordHash);
    s.leave();
    expect(stored()).toBeNull();
  });

  it('a reload logs back in by itself, into the world', () => {
    keeperOn(fakeClock(1000), false).hold(KEPT);
    const s = open(true);
    expect(s.root.querySelector('[data-screen="resume"]')).not.toBeNull();
    s.clock.advance(0);
    s.enter();
    expect(s.calls).toEqual(['site webtester', 'relogin webtester', 'select']);
    expect(s.root.querySelector('[data-screen]')).toBeNull(); // in the world
  });

  it('Back to login on the reload\'s screen removes it', () => {
    keeperOn(fakeClock(1000), false).hold(KEPT);
    const s = open(true);
    [...s.root.querySelectorAll('button')].find((b) => b.textContent === 'Back to login')!.click();
    expect(stored()).toBeNull();
    expect(s.root.querySelector('[data-screen="login"]')).not.toBeNull();
  });
});
