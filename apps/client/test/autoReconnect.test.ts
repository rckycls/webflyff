import { describe, expect, it } from 'vitest';
import type { CharacterSummary, ServerEntry } from '@flyffweb/protocol';
import { CloseCode, MAINTENANCE_TEXT } from '@flyffweb/protocol';
import { closeText, errorText } from '../src/lobby/errorText';
import { TIMEOUT_TEXT } from '../src/lobby/LoginFlow';
import {
  EXPIRED_TEXT, KEPT_LOGIN_MS, LATER_DELAY_MS, RECONNECTING_TEXT, Reconnect, STEP_TIMEOUT_MS, STILL_WAITING_TEXT,
  TRYING_AGAIN_TEXT, retryModeFor,
} from '../src/lobby/reconnect';
import type { BoxState, KeptLogin, RetryMode } from '../src/lobby/reconnect';
import { LOST_TEXT } from '../src/world/WorldSession';
import { fakeClock } from './helpers/fakeChannel';

const KEPT: KeptLogin = { account: 'webtester', passwordHash: '0123456789abcdef0123456789abcdef', serverId: 1, channelId: 2, playerId: 500 };
const server = (over: Partial<ServerEntry>): ServerEntry => ({
  parent: -1, id: 1, name: 'FlyFF', address: '10.0.0.1', adult: 0, playerCount: 0, enabled: 1, maxPlayers: 100, ...over,
});

function setup(mode: RetryMode = 'now', step = 0) {
  const clock = fakeClock(0);
  const calls: string[] = [];
  const boxes: BoxState[] = [];
  const page = { shown: true, back: (): void => {} };
  const flow = {
    relogin: async () => { calls.push(`relogin@${clock.now()}`); },
    selectChannel: async () => { calls.push('select'); },
    dispose: () => { calls.push('dispose'); },
  };
  const out = {
    box: (state: BoxState) => { boxes.push(state); },
    enter: (c: CharacterSummary) => { calls.push(`enter ${c.playerId}`); },
    toLogin: (message?: string) => { calls.push(`login ${message ?? ''}`); },
    toServers: () => { calls.push('servers'); },
    toCharacters: () => { calls.push('characters'); },
  };
  const signals = {
    visible: () => page.shown, online: () => true,
    onBack: (callback: () => void) => { page.back = callback; return () => { page.back = () => {}; }; },
  };
  const r = new Reconnect(flow, KEPT, clock, out, LOST_TEXT, { mode, step, page: signals });
  const attempts = () => calls.filter((c) => c.startsWith('relogin')).map((c) => Number(c.split('@')[1]));
  /** The attempt in flight fails as a dead gateway does. */
  const fail = () => r.handle({ type: 'closed', message: closeText(1006) });
  return { r, clock, calls, boxes, page, attempts, fail };
}

describe('Reconnect by itself (2026-12-12, lag batch 1)', () => {
  it('tries at once, then after 3, 5, 10 and every 15 s', () => {
    const s = setup();
    s.clock.advance(0);
    expect(s.attempts()).toEqual([0]);
    expect(s.boxes.at(-1)).toEqual({ text: RECONNECTING_TEXT, canReconnect: true, busy: true });
    for (const wait of [3000, 5000, 10000, 15000, 15000]) {
      s.fail();
      expect(s.boxes.at(-1)).toEqual({ text: `${closeText(1006)} ${TRYING_AGAIN_TEXT}`, canReconnect: true, busy: false });
      s.clock.advance(wait);
    }
    expect(s.attempts()).toEqual([0, 3000, 8000, 18000, 33000, 48000]);
  });

  it('takes "already connected" as try again soon', () => {
    const s = setup();
    s.clock.advance(0);
    s.r.handle({ type: 'alreadyConnected' });
    expect(s.boxes.at(-1)!.text).toBe(`${STILL_WAITING_TEXT} ${TRYING_AGAIN_TEXT}`);
    s.clock.advance(3000);
    expect(s.attempts()).toEqual([0, 3000]);
  });

  it('gives a silent step 8 s, then tries again', () => {
    const s = setup();
    s.clock.advance(0);
    s.clock.advance(STEP_TIMEOUT_MS);
    expect(s.boxes.at(-1)!.text).toBe(`${TIMEOUT_TEXT} ${TRYING_AGAIN_TEXT}`);
    s.clock.advance(3000);
    expect(s.attempts()).toEqual([0, STEP_TIMEOUT_MS + 3000]);
    s.r.handle({ type: 'serverList', servers: [server({}), server({ parent: 1, id: 2 })] });
    s.clock.advance(STEP_TIMEOUT_MS - 1);
    expect(s.boxes.at(-1)!.busy).toBe(true); // the second step has its own 8 s
  });

  it('waits 10 s first after the server ended the session', () => {
    const s = setup('later');
    s.clock.advance(LATER_DELAY_MS - 1);
    expect(s.attempts()).toEqual([]);
    s.clock.advance(1);
    expect(s.attempts()).toEqual([LATER_DELAY_MS]);
  });

  it('never tries by itself for a "never" drop, and stops for maintenance, a full game or a ban', () => {
    const quiet = setup('never');
    quiet.clock.advance(KEPT_LOGIN_MS - 1);
    expect(quiet.attempts()).toEqual([]);
    for (const message of [MAINTENANCE_TEXT, errorText(108), closeText(CloseCode.GATEWAY_FULL)]) {
      const s = setup();
      s.clock.advance(0);
      s.r.handle({ type: 'error', message });
      expect(s.boxes.at(-1)).toEqual({ text: message, canReconnect: true, busy: false });
      s.clock.advance(60_000);
      expect(s.attempts()).toHaveLength(1);
      s.r.tap(); // the button still works
      expect(s.attempts()).toHaveLength(2);
    }
    const banned = setup();
    banned.clock.advance(0);
    banned.r.handle({ type: 'error', message: errorText(119) });
    expect(banned.calls.at(-1)).toBe(`login ${errorText(119)}`);
    expect(banned.clock.pending()).toBe(0);
  });

  it('waits while the page is hidden and tries as it comes back', () => {
    const s = setup();
    s.page.shown = false;
    s.clock.advance(60_000);
    expect(s.attempts()).toEqual([]);
    s.page.shown = true;
    s.page.back();
    expect(s.attempts()).toEqual([60_000]);
  });

  it('a page back after the 5 minutes only says the login expired', () => {
    let now = 0;
    const s = setup();
    s.page.shown = false;
    s.clock.now = () => now; // the browser held the timers back: only the time moved
    now = KEPT_LOGIN_MS;
    s.page.shown = true;
    s.page.back();
    expect(s.attempts()).toEqual([]);
    expect(s.boxes.at(-1)).toEqual({ text: EXPIRED_TEXT, canReconnect: false, busy: false });
  });

  it('a tap starts at once, and Back to login stops the waits', () => {
    const s = setup('later');
    s.r.tap();
    expect(s.attempts()).toEqual([0]);
    s.r.back();
    s.clock.advance(60_000);
    expect(s.attempts()).toEqual([0]);
    expect(s.clock.pending()).toBe(0);
  });

  it('retryModeFor: the server ending it waits, what cannot change never, the rest at once', () => {
    expect(retryModeFor(LOST_TEXT)).toBe('now');
    expect(retryModeFor(LOST_TEXT, 1006)).toBe('now');
    expect(retryModeFor(LOST_TEXT, CloseCode.SERVER_CLOSED)).toBe('later');
    expect(retryModeFor(closeText(CloseCode.LIMIT), CloseCode.LIMIT)).toBe('now');
    expect(retryModeFor(closeText(CloseCode.FORBIDDEN_PACKET), CloseCode.FORBIDDEN_PACKET)).toBe('never');
    expect(retryModeFor(errorText(119))).toBe('never');
  });
});
