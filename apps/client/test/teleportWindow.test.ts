// @vitest-environment jsdom
// custom (owner 2026-11-19): the Teleport window (hud/teleportWindow.ts). 2026-12-08 (owner, "Remove vip for teleporting.
// Make it 100k per teleport 80k for vip1 and 2 the. 50k for 3 and 4", "Add the designated error messages when using this on
// their limits"): every place for everyone, the player's own price, and short penya said with it.

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UiArt } from '../src/world/hud/art';
import { TELEPORT_LAYOUT, TeleportWindow } from '../src/world/hud/teleportWindow';
import type { TeleportHost } from '../src/world/hud/teleportWindow';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

interface Fake extends TeleportHost {
  letter: string;
  penya: number;
  said: string[];
  sent: number[];
}

function opened(letter = 'F', penya = 1_000_000): { window: TeleportWindow; host: Fake; rows: HTMLElement[] } {
  const host: Fake = {
    letter, penya, said: [], sent: [],
    authorization() { return this.letter.charCodeAt(0); },
    gold() { return this.penya; },
    say(text) { this.said.push(text); },
    send(place) { this.sent.push(place); },
  };
  const window = new TeleportWindow(host, art);
  document.body.append(window.element);
  window.open();
  return { window, host, rows: [...window.window.control('WIDC_LISTBOX1').querySelectorAll<HTMLElement>('[role="option"]')] };
}

/** A row's press: the window takes a click only after a press of its own (the phone's ghost click). */
function press(window: TeleportWindow, row: HTMLElement): void {
  window.window.frame.element.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  row.click();
}

const apply = (window: TeleportWindow): void => window.window.button('WIDC_APPLY').click();
const price = (window: TeleportWindow): string | null => window.window.control('WIDC_STATIC2').textContent;
const line = (window: TeleportWindow): HTMLElement => window.window.control('WIDC_TEXT1');

describe('the Teleport window', () => {
  it('lists the 14 places, none starred or locked, Flaris chosen, its map and line, the price and Apply', () => {
    const { window, rows } = opened();
    expect(window.window.frame.element.querySelector('.hud-window-title')!.textContent).toBe('Teleport');
    expect([TELEPORT_LAYOUT.width, TELEPORT_LAYOUT.height]).toEqual([448, 336]);
    expect(rows.map((r) => r.querySelector('.teleport-name')!.textContent)).toEqual([
      'Flaris', 'Saint Morning', 'Darkon', 'Darkon 1', 'Darkon 3', 'Shaduwar', 'Garden of Rhisis', 'Mars Dungeon',
      'Dekane Mine', 'Ivillis Temple', 'Dead Wilderness', 'Volcane', 'Aminus Dungeon', 'Aminus Dungeon (Hero)',
    ]);
    // 2026-12-08 (owner): no VIP star, nothing greyed for a regular player
    expect(rows.some((r) => r.hasAttribute('data-vip') || r.hasAttribute('data-locked'))).toBe(false);
    expect(window.window.frame.element.querySelector('.teleport-vip')).toBeNull();
    expect(rows[0]!.getAttribute('aria-selected')).toBe('true');
    expect(window.window.control('WIDC_STATIC1').textContent).toBe('Flaris');
    expect(window.window.control('WIDC_CUSTOM1').style.backgroundImage).toContain('world_flaris');
    expect(line(window).textContent).toContain('Madrigal\'s first town');
    expect(price(window)).toBe('100,000 Penya');
    expect(window.window.button('WIDC_APPLY').dataset.word).toBe('Apply');
    expect(window.window.frame.overBag).toBe(true);
  });

  it('shows only the player\'s own price (VIP1-2 80,000, VIP3-4 50,000), read again on every open', () => {
    const expected: Record<string, string> = {
      F: '100,000 Penya', A: '80,000 Penya (VIP 1)', B: '80,000 Penya (VIP 2)', C: '50,000 Penya (VIP 3)', E: '50,000 Penya (VIP 4)', P: '100,000 Penya',
    };
    for (const [letter, text] of Object.entries(expected)) {
      const { window } = opened(letter);
      expect(price(window), letter).toBe(text);
      document.body.replaceChildren();
    }
    const { window, host } = opened('F');
    host.letter = 'C'; // the VIP came after the window was made
    window.close();
    window.open();
    expect(price(window)).toBe('50,000 Penya (VIP 3)');
  });

  it('shows a chosen place: its name, its region map with the landing point, and its line', () => {
    const { window, rows } = opened();
    press(window, rows[5]!);
    expect(rows[5]!.getAttribute('aria-selected')).toBe('true');
    expect(rows[0]!.getAttribute('aria-selected')).toBe('false');
    expect(window.window.control('WIDC_STATIC1').textContent).toBe('Shaduwar');
    const picture = window.window.control('WIDC_CUSTOM1');
    expect(picture.style.backgroundImage).toContain('world_harmonin');
    const marker = picture.querySelector<HTMLElement>('.teleport-marker')!;
    expect(marker.style.left).toMatch(/%$/);
    expect(marker.style.top).toMatch(/%$/);
    expect(line(window).textContent).toContain('Shaduwar, the far land past Darkon');
    expect(line(window).textContent).not.toContain('VIP');
  });

  it('sends a regular player\'s far place (once VIP only), and closes once the teleport starts (owner 2026-11-20)', () => {
    const { window, host, rows } = opened('F');
    press(window, rows[11]!);
    apply(window);
    expect(host.sent).toEqual([11]);
    expect(host.said).toEqual([]);
    // open, waiting for the World's move; a second press sends nothing
    expect(window.isOpen).toBe(true);
    expect(window.window.frame.element.hasAttribute('data-sending')).toBe(true);
    apply(window);
    expect(host.sent).toEqual([11]);
    window.moved();
    expect(window.isOpen).toBe(false);
  });

  it('stays open when the World refuses (no move): Apply works again after 2 s, and a late move does not close it', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-20T00:00:00Z'));
    const { window, host, rows } = opened('F');
    press(window, rows[1]!);
    apply(window);
    vi.advanceTimersByTime(1_999);
    apply(window);
    expect(host.sent).toEqual([1]);
    vi.advanceTimersByTime(1);
    expect(window.window.frame.element.hasAttribute('data-sending')).toBe(false);
    apply(window);
    expect(host.sent).toEqual([1, 1]);
    // a move long after the last press is no teleport of the window's: it stays
    vi.advanceTimersByTime(10_000);
    window.moved();
    expect(window.isOpen).toBe(true);
    // a move with no press at all neither
    window.close();
    window.open();
    window.moved();
    expect(window.isOpen).toBe(true);
  });

  it('refuses penya under the player\'s own price with its line, in red in the window and in the chat, and sends nothing', () => {
    const poor = opened('F', 99_999);
    press(poor.window, poor.rows[1]!);
    apply(poor.window);
    const short = 'Not enough penya to teleport: it costs 100,000 and you have 99,999.';
    expect(poor.host.said).toEqual([short]);
    expect(line(poor.window).textContent).toBe(short);
    expect(line(poor.window).hasAttribute('data-refused')).toBe(true);
    expect(poor.host.sent).toEqual([]);
    // another place: its own line again
    press(poor.window, poor.rows[2]!);
    expect(line(poor.window).hasAttribute('data-refused')).toBe(false);
    expect(line(poor.window).textContent).toContain('The city of Darkon');
    document.body.replaceChildren();

    const vip = opened('A', 79_999);
    apply(vip.window);
    expect(vip.host.said).toEqual(['Not enough penya to teleport: it costs 80,000 (VIP 1) and you have 79,999.']);
    expect(vip.host.sent).toEqual([]);
    document.body.replaceChildren();

    // exactly the price: sent (the World takes it)
    for (const [letter, penya] of [['F', 100_000], ['B', 80_000], ['E', 50_000]] as const) {
      const exact = opened(letter, penya);
      press(exact.window, exact.rows[2]!);
      apply(exact.window);
      expect(exact.host.sent, letter).toEqual([2]);
      expect(exact.host.said, letter).toEqual([]);
      document.body.replaceChildren();
    }
  });

  it('ignores a click that came with the opening tap, and opens again on the place picked last', () => {
    const { window, rows } = opened();
    rows[3]!.click(); // no press on the window since it opened: the phone's ghost click
    expect(window.window.control('WIDC_STATIC1').textContent).toBe('Flaris');
    press(window, rows[1]!);
    window.close();
    window.open();
    expect(window.window.control('WIDC_STATIC1').textContent).toBe('Saint Morning');
    window.toggle();
    expect(window.isOpen).toBe(false);
    window.toggle();
    expect(window.isOpen).toBe(true);
  });
});
