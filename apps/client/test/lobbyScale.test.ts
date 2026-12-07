// @vitest-environment jsdom
// 2026-12-07 (owner: "fix login, select channel and select character windows. Its too big in mobile"): a phone's lobby
// windows follow the game windows' size rule (lobbyScale.ts) at the chosen Window Size, above the message line's band;
// the PC sets nothing.
import { afterEach, describe, expect, it } from 'vitest';
import { LobbyScale, MESSAGE_ROOM, lobbyWindowScale, messageRoom, savedWindowScale } from '../src/lobby/lobbyScale';

const storage = (options: object | null): Pick<Storage, 'getItem'> => ({
  getItem: () => (options === null ? null : JSON.stringify(options)),
});

function phone(on: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({ matches: on && query.includes('pointer: coarse'), addEventListener: () => {} }),
  });
}

function sized<T extends HTMLElement>(element: T, sizes: Record<string, number>): T {
  for (const [name, value] of Object.entries(sizes)) Object.defineProperty(element, name, { configurable: true, value });
  document.body.append(element);
  return element;
}

afterEach(() => { document.body.replaceChildren(); });

describe('the phone lobby window scale', () => {
  it('is the chosen Window Size when the window fits, smaller only when it would not', () => {
    // 844 x 390: the 288 x 200 log-in window at Medium; Select Character (544 x 368) is held to the room's height
    expect(lobbyWindowScale({ width: 288, height: 200 }, { width: 844, height: 390 }, 0, 0.8)).toBe(0.8);
    const tall = lobbyWindowScale({ width: 544, height: 368 }, { width: 568, height: 320 }, 0, 0.8);
    expect(tall).toBeCloseTo((320 - MESSAGE_ROOM - 8) / 368, 5);
    expect(368 * tall + MESSAGE_ROOM + 8).toBeLessThanOrEqual(320);
  });

  it('keeps a band for the message line, taller for a message of two lines', () => {
    expect(messageRoom(0)).toBe(MESSAGE_ROOM);
    expect(messageRoom(32)).toBe(MESSAGE_ROOM);
    expect(messageRoom(50.5)).toBe(59);
  });

  it('reads the Window Size from the saved options, Medium when none', () => {
    expect(savedWindowScale(null)).toBe(0.8);
    expect(savedWindowScale(storage({ windowSize: 0 }))).toBe(0.7);
    expect(savedWindowScale(storage({ windowSize: 2 }))).toBe(0.9);
  });

  it('sets the scale, the band and the margins on a phone, and nothing on a PC', () => {
    phone(true);
    const root = sized(document.createElement('div'), { clientWidth: 568, clientHeight: 320 });
    const notice = sized(document.createElement('div'), { offsetHeight: 0 });
    const window = sized(document.createElement('section'), { offsetWidth: 544, offsetHeight: 368 });
    const scale = new LobbyScale(root, [notice], () => storage({ windowSize: 1 }));
    scale.show(window);
    const shown = Number(root.style.getPropertyValue('--lobby-scale'));
    expect(shown).toBeCloseTo(272 / 368, 3);
    expect(root.style.getPropertyValue('--lobby-message-room')).toBe(`${MESSAGE_ROOM}px`);
    expect(parseFloat(root.style.getPropertyValue('--lobby-shrink-y'))).toBeCloseTo((368 * (1 - shown)) / 2, 3);
    expect(parseFloat(root.style.getPropertyValue('--lobby-shrink-x'))).toBeCloseTo((544 * (1 - shown)) / 2, 3);

    scale.hide();
    expect(root.style.getPropertyValue('--lobby-scale')).toBe('');

    phone(false);
    const pc = new LobbyScale(root, [notice], () => null);
    pc.show(window);
    expect(root.getAttribute('style') ?? '').toBe('');
  });
});
