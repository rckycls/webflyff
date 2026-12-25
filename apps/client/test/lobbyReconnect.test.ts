// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import type { CharacterSummary, ServerEntry } from '@flyffweb/protocol';
import { LobbyApp } from '../src/lobby/LobbyApp';
import type { LobbyEvent, LoginFlow, WorldEntry } from '../src/lobby/LoginFlow';
import { errorText } from '../src/lobby/errorText';
import { NO_CHANNEL_TEXT, RECONNECTING_TEXT } from '../src/lobby/reconnect';
import type { BoxState } from '../src/lobby/reconnect';
import type { DroppedWorld } from '../src/world/WorldScreen';
import { DISCARDED_TEXT, discardedNote } from '../src/world/backgroundAwake';
import { fakeClock } from './helpers/fakeChannel';

const server = (over: Partial<ServerEntry>): ServerEntry => ({
  parent: -1, id: 1, name: 'FlyFF', address: '10.0.0.1', adult: 0, playerCount: 0, enabled: 1, maxPlayers: 100, ...over,
});
const SERVERS = [server({}), server({ parent: 1, id: 2, name: 'Channel 2' })];
const WEBBY = { slot: 0, playerId: 500, name: 'Webby' } as CharacterSummary;

afterEach(() => document.body.replaceChildren());
// jsdom lays nothing out: the lobby's alert scrolls itself into view
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

function setup() {
  const root = document.createElement('div');
  document.body.append(root);
  const calls: string[] = [];
  const flow = {
    login: async () => { calls.push('login'); },
    relogin: async (account: string) => { calls.push(`relogin ${account}`); },
    selectChannel: async (c: ServerEntry) => { calls.push(`select ${c.parent}/${c.id}`); },
    dispose: () => { calls.push('dispose'); },
    handOver: (slot: number) => ({ character: { ...WEBBY, slot } }) as unknown as WorldEntry,
  } as unknown as LoginFlow;
  const entered: Array<(drop: DroppedWorld) => void> = [];
  const reconnected: boolean[] = [];
  const clock = fakeClock(0);
  const app = new LobbyApp(root, flow, (_entry, _done, onDrop, again) => {
    entered.push(onDrop);
    reconnected.push(again);
  }, () => {}, null, clock);
  const event = (e: LobbyEvent) => app.handle(e);
  // in the world with Webby, as the lobby puts the player there
  event({ type: 'serverList', servers: SERVERS });
  event({ type: 'characters', characters: [WEBBY] });
  root.querySelector<HTMLButtonElement>('[aria-label="Enter Webby"]')!.click();
  const boxes: BoxState[] = [];
  let closed = 0;
  const drop: DroppedWorld = {
    message: 'The connection to the game was lost.',
    kept: { account: 'webtester', passwordHash: '0123456789abcdef0123456789abcdef', serverId: 1, channelId: 2, playerId: 500 },
    box: (state) => { boxes.push(state); },
    onReconnect: () => {},
    onBack: () => {},
    close: () => { closed++; },
  };
  return { root, calls, entered, reconnected, event, boxes, drop, closedCount: () => closed, clock };
}

describe('LobbyApp: the one-tap reconnect (Piece 6 M3)', () => {
  it('reconnects to the same character: the frozen world closes and a new one is entered', () => {
    const s = setup();
    s.entered[0]!(s.drop);
    expect(s.boxes.at(-1)!.text).toBe('The connection to the game was lost.');
    s.drop.onReconnect();
    expect(s.boxes.at(-1)!.text).toBe(RECONNECTING_TEXT);
    s.event({ type: 'serverList', servers: SERVERS });
    expect(s.root.querySelector('[data-screen="servers"]')).toBeNull(); // no lobby screen behind the world
    s.event({ type: 'characters', characters: [WEBBY] });
    expect(s.closedCount()).toBe(1);
    expect(s.entered).toHaveLength(2);
    expect(s.calls.slice(-2)).toEqual(['relogin webtester', 'select 1/2']);
  });

  it('Back to login closes the frozen world and shows the login form, the account kept', () => {
    const s = setup();
    s.entered[0]!(s.drop);
    s.drop.onBack();
    expect(s.closedCount()).toBe(1);
    expect(s.calls.at(-1)).toBe('dispose');
    expect(s.root.querySelector('input[name="account"], #account, input[autocomplete="username"]')).not.toBeNull();
  });

  it('a wrong password goes to the login form with the server\'s message', () => {
    const s = setup();
    s.entered[0]!(s.drop);
    s.drop.onReconnect();
    s.event({ type: 'error', message: errorText(120) });
    expect(s.closedCount()).toBe(1);
    expect(s.root.textContent).toContain(errorText(120));
  });

  it('a channel gone from the fresh list goes to the server list with why', () => {
    const s = setup();
    s.entered[0]!(s.drop);
    s.drop.onReconnect();
    s.event({ type: 'serverList', servers: [server({})] });
    expect(s.closedCount()).toBe(1);
    expect(s.root.querySelector('[data-screen="servers"]')).not.toBeNull();
    expect(s.root.textContent).toContain(NO_CHANNEL_TEXT);
  });

  it('after the reconnect is over, the flow\'s events are the lobby\'s again', () => {
    const s = setup();
    s.entered[0]!(s.drop);
    s.drop.onBack();
    s.event({ type: 'serverList', servers: SERVERS });
    expect(s.root.querySelector('[data-screen="servers"]')).not.toBeNull();
  });
});

describe('LobbyApp: the kept login, after the final review', () => {
  it('takes the kept login from the dropped world, so only the reconnect holds it, for its 5 minutes', () => {
    const s = setup();
    s.entered[0]!(s.drop);
    expect(s.drop.kept).toBeUndefined();
    s.drop.onReconnect();
    expect(s.calls.at(-1)).toBe('relogin webtester'); // the reconnect has it
  });

  it('tells the world it opens for a reconnect so, as its endings are drops from the start: the box stays, the login kept', () => {
    const s = setup();
    s.entered[0]!(s.drop);
    s.drop.onReconnect();
    s.event({ type: 'serverList', servers: SERVERS });
    s.event({ type: 'characters', characters: [WEBBY] });
    expect(s.reconnected).toEqual([false, true]);
  });
});

// 2026-12-12 (lag batch 1): a world that drops soon after a reconnect entered it; custom (owner 2026-12-25): but for an
// Arena 6v6 channel move, which is a drop and a reconnect the game asked for
describe('LobbyApp: drops soon after a reconnect', () => {
  /** The world last entered drops (`move`: for a channel move), and what the reconnect does by itself in the next `ms`. */
  function dropAndWait(s: ReturnType<typeof setup>, ms: number, move = false): number {
    const before = s.calls.filter((c) => c.startsWith('relogin')).length;
    s.entered.at(-1)!({ ...s.drop, kept: { ...KEPT }, ...(move ? { retry: 'now' as const, channelMove: true } : {}) });
    s.clock.advance(ms);
    return s.calls.filter((c) => c.startsWith('relogin')).length - before;
  }
  /** The attempt running finds the character: the next world is entered. */
  function enterAgain(s: ReturnType<typeof setup>): void {
    s.event({ type: 'serverList', servers: SERVERS });
    s.event({ type: 'characters', characters: [WEBBY] });
  }
  const KEPT = { account: 'webtester', passwordHash: '0123456789abcdef0123456789abcdef', serverId: 1, channelId: 2, playerId: 500 };

  it('real drops in a row wait longer each time, and after four only the button reconnects', () => {
    const s = setup();
    expect(dropAndWait(s, 0)).toBe(1);
    for (const wait of [3_000, 5_000, 10_000]) {
      enterAgain(s);
      expect(dropAndWait(s, wait - 1)).toBe(0);
      s.clock.advance(1);
      expect(s.calls.at(-1)).toBe('relogin webtester');
    }
    enterAgain(s);
    expect(dropAndWait(s, 60_000)).toBe(0);
    expect(s.entered).toHaveLength(5);
  });

  it('owner 2026-12-25: Arena channel moves in a row are not counted, each reconnects at once, and neither is the next real drop held back', () => {
    const s = setup();
    for (let move = 0; move < 6; move++) {
      expect(dropAndWait(s, 0, true)).toBe(1);
      enterAgain(s);
      s.clock.advance(10_000);
    }
    expect(s.entered).toHaveLength(7);
    expect(dropAndWait(s, 0)).toBe(1); // a real drop right after them: the first one, tried at once
  });

  it('owner 2026-12-25: a channel move between two real drops changes nothing for them', () => {
    const s = setup();
    expect(dropAndWait(s, 0)).toBe(1);
    enterAgain(s);
    s.clock.advance(20_000);
    expect(dropAndWait(s, 0, true)).toBe(1);
    enterAgain(s);
    s.clock.advance(20_000);
    // 40 s after the real reconnect: the second drop of the same trouble, as without the move
    expect(dropAndWait(s, 2_999)).toBe(0);
    s.clock.advance(1);
    expect(s.calls.at(-1)).toBe('relogin webtester');
  });
});

// 2026-12-07 (mobile-fixes-1207): Chrome closed the hidden tab to save memory and loaded it again when it was seen
describe('LobbyApp: the first status line', () => {
  it('2026-12-07: says why a page the browser closed in the background starts at the login again', () => {
    const root = document.createElement('div');
    document.body.append(root);
    new LobbyApp(root, {} as LoginFlow, () => {}, () => {}, null, fakeClock(0), '', () => {},
      discardedNote({ wasDiscarded: true }));
    expect(root.querySelector('.status')?.textContent).toBe(DISCARDED_TEXT);
    expect(root.querySelector('form, [aria-label]')).not.toBeNull();
    const plain = document.createElement('div');
    new LobbyApp(plain, {} as LoginFlow, () => {}, () => {}, null, fakeClock(0), '', () => {}, discardedNote({}));
    expect(plain.querySelector('.status')?.textContent).toBe('');
  });
});
