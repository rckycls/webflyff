// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OptionWindow } from '../src/world/hud/optionWindow';
import type { OptionHost } from '../src/world/hud/optionWindow';
import { DEFAULT_GAME_OPTIONS, presetValues } from '../src/world/options/gameOptions';
import type { GameOptions } from '../src/world/options/gameOptions';
import { DEFAULT_OPTIONS } from '../src/world/friends/messenger';

const ART = { url: (key: string) => key, sheets: null };

let made: OptionWindow[] = [];
afterEach(() => {
  for (const w of made) w.dispose();
  made = [];
  document.body.replaceChildren();
});

function make(settings: { effects: number; music: number } | null = { effects: 10, music: 5 }, mode = 0, game: Partial<GameOptions> = {}, antialiasActive = true) {
  const calls: string[] = [];
  const audio = settings === null ? null : {
    settings,
    setEffects: (step: number) => { calls.push(`effects ${step}`); audio!.settings = { ...audio!.settings, effects: step }; },
    setMusic: (step: number) => { calls.push(`music ${step}`); audio!.settings = { ...audio!.settings, music: step }; },
  };
  const host: OptionHost = {
    audio,
    game: { ...DEFAULT_GAME_OPTIONS, ...game },
    friend: { ...DEFAULT_OPTIONS },
    saveGame: () => calls.push('saveGame'),
    saveFriend: () => calls.push('saveFriend'),
    ownMode: () => mode,
    sendEquipSetting: (allow) => calls.push(`equip ${allow}`),
    sendDuelRequests: (accept) => calls.push(`duel ${accept}`),
    translucent: (on) => calls.push(`translucent ${on}`),
    display: (option) => calls.push(`display ${option}`),
    touch: () => false, // 2026-11-28 (graphics-presets)
    antialiasActive,
  };
  const w = new OptionWindow(ART, host, document);
  made.push(w);
  document.body.append(w.frame.element);
  w.toggle();
  const bar = (which: 'music' | 'effects') => w.frame.element.querySelector<HTMLElement>(`[data-volume="${which}"]`)!;
  const knob = (which: 'music' | 'effects') => bar(which).querySelector<HTMLElement>('.hud-option-knob')!;
  // jsdom lays nothing out: a bar's box is at 0, so these x are the bar's own pixels
  const press = (which: 'music' | 'effects', x: number) => bar(which).dispatchEvent(new MouseEvent('pointerdown', { clientX: x, bubbles: true }));
  const move = (which: 'music' | 'effects', x: number) => bar(which).dispatchEvent(new MouseEvent('pointermove', { clientX: x, bubbles: true }));
  const release = (which: 'music' | 'effects') => bar(which).dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
  const radio = (option: string, value: 'on' | 'off') =>
    w.frame.element.querySelector<HTMLButtonElement>(`.hud-radio[data-option="${option}"][data-value="${value}"]`)!;
  const check = (option: string) => w.frame.element.querySelector<HTMLButtonElement>(`.hud-six-frame[data-option="${option}"]`)!;
  return { w, host, calls, bar, knob, press, move, release, radio, check };
}

describe('OptionWindow: Neuz\'s Option window, its Game / Audio page (APP_OPTEX_GAME12, WndOptionGame.cpp)', () => {
  it('has the two tabs, Game / Audio chosen (2026-11-27: Video no longer greyed), and every group of the page at its resdata.inc rect', () => {
    const { w, radio } = make();
    expect(w.frame.isOpen).toBe(true);
    const text = w.frame.element.textContent ?? '';
    for (const label of [
      'Option', 'Game Options', 'Trading', 'Whispers & Messages', 'Friend Invites', 'Duel Requests', 'Party Invites',
      'Automatic Attack', 'Allow Inventory View', 'Message Alarm', 'Help Option', 'Beginner Guide', 'Info Pang',
      'Window Effects', 'Translucency', 'Sound Option', 'BGM', 'Sound Effect', 'Battle Music',
    ]) expect(text).toContain(label);
    // Automatic P.K Mode is hidden (__CSC_VER9_REMOVE_PKSETTING)
    expect(text).not.toContain('P.K');
    const tabs = [...w.frame.element.querySelectorAll<HTMLButtonElement>('.hud-tab-title')];
    // custom (owner 2026-11-30): a third, Controls
    // custom (owner 2026-12-14): a fourth, Top Icons
    expect(tabs.map((t) => t.textContent)).toEqual(['Video', 'Game / Audio', 'Controls', 'Top Icons']);
    expect(tabs[0]!.disabled).toBe(false);
    expect(tabs[1]!.getAttribute('aria-selected')).toBe('true');
    expect(w.frame.element.querySelector<HTMLElement>('[data-page="video"]')!.hidden).toBe(true);
    expect(w.frame.element.querySelector<HTMLElement>('[data-page="game"]')!.hidden).toBe(false);
    // the page at (15, 6) of the client area (the tab control's 10, 6 and the page's 5): Trading's Allow at 8,44;
    // Duel Requests moved up to the hidden P.K mode's 8,182
    expect([radio('trade', 'on').style.left, radio('trade', 'on').style.top]).toEqual(['23px', '50px']);
    expect([radio('duel', 'off').style.left, radio('duel', 'off').style.top]).toEqual(['119px', '188px']);
    expect([radio('equip', 'off').style.left, radio('equip', 'off').style.top]).toEqual(['347px', '50px']);
  });

  it('shows the kept options and the own mode: duels and the inventory view refused by PVPCONFIRM_MODE and EQUIP_DENIAL_MODE', () => {
    const open = make(undefined, 0);
    for (const option of ['trade', 'say', 'messenger', 'duel', 'party', 'autoAttack', 'equip', 'join']) {
      expect(open.radio(option, 'on').getAttribute('aria-checked')).toBe('true');
      expect(open.radio(option, 'off').getAttribute('aria-checked')).toBe('false');
    }
    const refused = make(undefined, 0x2000 | 0x20000);
    expect(refused.radio('duel', 'off').getAttribute('aria-checked')).toBe('true');
    expect(refused.radio('equip', 'off').getAttribute('aria-checked')).toBe('true');
  });

  it('a radio sets its option and keeps it, or tells the server, and shows the press', () => {
    const { host, calls, radio } = make();
    radio('trade', 'off').click();
    radio('party', 'off').click();
    radio('autoAttack', 'off').click();
    expect([host.game.trade, host.game.party, host.game.autoAttack]).toEqual([false, false, false]);
    radio('say', 'off').click();
    radio('messenger', 'off').click();
    radio('join', 'off').click();
    expect(host.friend).toEqual({ say: false, messenger: false, join: false });
    radio('duel', 'off').click();
    radio('equip', 'off').click();
    radio('equip', 'on').click();
    expect(calls).toEqual(['saveGame', 'saveGame', 'saveGame', 'saveFriend', 'saveFriend', 'saveFriend', 'duel false', 'equip false', 'equip true']);
    expect(radio('trade', 'off').getAttribute('aria-checked')).toBe('true');
    expect(radio('trade', 'on').getAttribute('aria-checked')).toBe('false');
  });

  it('Translucency and Battle Music are checks kept with the options; the instant help and Info Pang are greyed', () => {
    const { host, calls, check } = make();
    check('translucent').click();
    check('battleMusic').click();
    expect([host.game.translucent, host.game.battleMusic]).toEqual([true, true]);
    expect(calls).toEqual(['translucent true', 'saveGame', 'saveGame']);
    expect(check('translucent').getAttribute('aria-checked')).toBe('true');
    expect(check('instantHelp').disabled).toBe(true);
    expect(check('guide').disabled).toBe(true);
  });

  it('2026-11-21 (desktop-camera-invert): the desktop page has "Invert Camera" between Duel Requests and Party Invites', () => {
    const { w, host, calls, check, radio } = make();
    const heading = w.frame.element.querySelector<HTMLElement>('[data-static="camera"]')!;
    expect(heading.textContent).toBe('Invert Camera');
    const up = check('invertCameraUp');
    const turn = check('invertCameraTurn');
    expect(up.getAttribute('aria-label')).toBe('Invert Camera: Up/Down');
    expect(turn.getAttribute('aria-label')).toBe('Invert Camera: Left/Right');
    // the page's 8,208 heading and 8,228 / 104,228 checks, at (15, 6) of the client area: as a pair of radios stands
    expect([heading.style.left, heading.style.top]).toEqual(['23px', '214px']);
    expect([up.style.left, up.style.top]).toEqual(['23px', '234px']);
    expect([turn.style.left, turn.style.top]).toEqual(['119px', '234px']);
    expect([turn.style.left, up.style.left]).toEqual([radio('duel', 'off').style.left, radio('duel', 'on').style.left]);
    const top = (element: HTMLElement) => parseFloat(element.style.top);
    const bottom = (element: HTMLElement) => top(element) + parseFloat(element.style.height);
    const party = w.frame.element.querySelector<HTMLElement>('[data-static="party"]')!;
    expect(top(heading)).toBeGreaterThanOrEqual(bottom(radio('duel', 'on')));
    expect(bottom(up)).toBeLessThanOrEqual(top(party));
    up.click();
    turn.click();
    expect([host.game.invertCameraUp, host.game.invertCameraTurn]).toEqual([true, true]);
    expect(calls).toEqual(['saveGame', 'saveGame']);
    expect(up.getAttribute('aria-checked')).toBe('true');
  });

  it('2026-11-20 (phone-camera-invert): the phone has "Invert Camera", Up/Down and Left/Right side by side, kept with the options', () => {
    const original = window.matchMedia;
    window.matchMedia = vi.fn().mockReturnValue({ matches: true });
    try {
      const { w, host, calls, check } = make();
      expect(w.frame.element.hasAttribute('data-phone')).toBe(true);
      const heading = w.frame.element.querySelector<HTMLElement>('[data-static="camera"]')!;
      expect(heading.textContent).toBe('Invert Camera');
      const up = check('invertCameraUp');
      const turn = check('invertCameraTurn');
      expect(up.getAttribute('aria-label')).toBe('Invert Camera: Up/Down');
      expect(turn.getAttribute('aria-label')).toBe('Invert Camera: Left/Right');
      expect([up.getAttribute('aria-checked'), turn.getAttribute('aria-checked')]).toEqual(['false', 'false']);
      // under its heading, the two in one row, as a pair of radios stands
      const top = (element: HTMLElement) => parseFloat(element.style.top);
      const left = (element: HTMLElement) => parseFloat(element.style.left);
      expect(top(up)).toBeGreaterThan(top(heading));
      expect(top(turn)).toBe(top(up));
      expect(left(turn)).toBeGreaterThan(left(up));
      // the second column: under Automatic Attack, at its left
      const autoAttack = w.frame.element.querySelector<HTMLElement>('[data-static="autoAttack"]')!;
      expect(left(heading)).toBe(left(autoAttack));
      expect(top(heading)).toBeGreaterThan(top(autoAttack));
      up.click();
      expect(host.game.invertCameraUp).toBe(true);
      expect(host.game.invertCameraTurn).toBe(false);
      expect(up.getAttribute('aria-checked')).toBe('true');
      turn.click();
      turn.click();
      expect(host.game.invertCameraTurn).toBe(false);
      expect(calls).toEqual(['saveGame', 'saveGame', 'saveGame']);
      // shown as kept the next time it opens
      w.toggle();
      host.game.invertCameraTurn = true;
      w.toggle();
      expect([up.getAttribute('aria-checked'), turn.getAttribute('aria-checked')]).toEqual(['true', 'true']);
    } finally { window.matchMedia = original; }
  });

  it('2026-11-20 (phone-camera-invert): the new group keeps the phone window at its height (the fourth column is taller)', () => {
    const original = window.matchMedia;
    window.matchMedia = vi.fn().mockReturnValue({ matches: true });
    try {
      const { w } = make();
      const bottomOf = (selector: string) => {
        const element = w.frame.element.querySelector<HTMLElement>(selector)!;
        return parseFloat(element.style.top) + parseFloat(element.style.height);
      };
      expect(bottomOf('.hud-six-frame[data-option="invertCameraUp"]')).toBeLessThan(bottomOf('.hud-six-frame[data-option="battleMusic"]'));
    } finally { window.matchMedia = original; }
  });

  it('the sliders at the saved steps, at their rects', () => {
    const { bar, knob } = make();
    expect(bar('music').getAttribute('role')).toBe('slider');
    expect(bar('music').getAttribute('aria-valuenow')).toBe('5');
    expect(bar('music').style.left).toBe('363px');
    expect(bar('music').style.top).toBe('250px');
    expect(bar('effects').style.top).toBe('272px');
    expect(knob('music').style.left).toBe('50px'); // step 5 of the 110 px bar: 5 * trunc(110 / 11)
    expect(knob('effects').style.left).toBe('100px');
  });

  it('a press on the bar beside the knob moves it one step toward the press', () => {
    const { calls, press, knob } = make();
    press('music', 80);
    expect(calls).toEqual(['music 6']);
    expect(knob('music').style.left).toBe('60px');
    press('music', 10);
    expect(calls).toEqual(['music 6', 'music 5']);
  });

  it('a press on the knob drags it one step per move toward the pointer', () => {
    const { calls, press, move, release } = make();
    press('music', 55);
    expect(calls).toEqual([]);
    move('music', 200);
    move('music', 200);
    move('music', 200);
    release('music');
    move('music', 200);
    expect(calls).toEqual(['music 6', 'music 7', 'music 8']);
  });

  it('at step 10 the knob covers the bar\'s right end, so a press there changes nothing', () => {
    const { calls, press, move } = make();
    press('effects', 108);
    move('effects', 300);
    expect(calls).toEqual([]);
  });

  it('takes the arrow keys on a focused bar, kept to 0..10', () => {
    const { calls, bar } = make({ effects: 10, music: 0 });
    bar('effects').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    bar('effects').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    bar('effects').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    bar('music').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(calls).toEqual(['effects 9', 'effects 10']);
  });

  it('shows the steps and the options as they are when it opens again', () => {
    const { w, host, knob, radio } = make();
    w.toggle();
    expect(w.frame.isOpen).toBe(false);
    (host.audio as unknown as { settings: { effects: number; music: number } }).settings = { effects: 2, music: 9 };
    host.game.trade = false;
    w.toggle();
    expect(knob('music').style.left).toBe('90px');
    expect(knob('effects').style.left).toBe('20px');
    expect(radio('trade', 'off').getAttribute('aria-checked')).toBe('true');
  });

  describe('custom (owner 2026-11-30): the Controls page and the task bar keys', () => {
    const controls = (w: OptionWindow) => w.frame.element.querySelector<HTMLElement>('[data-page="controls"]')!;
    const tab = (w: OptionWindow, i: number) => w.frame.element.querySelectorAll<HTMLButtonElement>('.hud-tab-title')[i]!;
    const note = (w: OptionWindow) => controls(w).querySelector('[data-static="slotKeysNote"]')!.textContent;

    it('its tab shows the page, the others hidden: Task Bar Keys, F1-F9 chosen by default, and what the keys do', () => {
      const { w, radio } = make();
      expect(controls(w).hidden).toBe(true);
      tab(w, 2).click();
      expect(controls(w).hidden).toBe(false);
      expect(w.frame.element.querySelector<HTMLElement>('[data-page="game"]')!.hidden).toBe(true);
      expect(w.frame.element.querySelector<HTMLElement>('[data-page="video"]')!.hidden).toBe(true);
      expect(tab(w, 2).getAttribute('aria-selected')).toBe('true');
      const text = controls(w).textContent ?? '';
      for (const label of ['Control Options', 'Task Bar Keys', 'F1-F9', '1-9']) expect(text).toContain(label);
      expect(radio('slotKeys', 'on').getAttribute('aria-label')).toBe('Task Bar Keys: F1-F9');
      expect(radio('slotKeys', 'on').getAttribute('aria-checked')).toBe('true');
      expect(radio('slotKeys', 'off').getAttribute('aria-label')).toBe('Task Bar Keys: 1-9');
      expect(radio('slotKeys', 'off').getAttribute('aria-checked')).toBe('false');
      expect(note(w)).toBe('F1-F9 use the slots of the bar shown; 1-8 switch the bar.');
      // the desktop: at the Game / Audio page's first group's rects (the page at 15, 6)
      expect([radio('slotKeys', 'on').style.left, radio('slotKeys', 'on').style.top]).toEqual(['23px', '50px']);
      expect([radio('slotKeys', 'off').style.left, radio('slotKeys', 'off').style.top]).toEqual(['119px', '50px']);
      w.toggle();
      w.toggle();
      expect(controls(w).hidden).toBe(false);
    });

    it('1-9 chosen: set, kept and applied at once; F1-F9 again the same', () => {
      const { w, host, calls, radio } = make();
      tab(w, 2).click();
      radio('slotKeys', 'off').click();
      expect(host.game.slotKeys).toBe('digits');
      expect(calls).toEqual(['saveGame', 'display slotKeys']);
      expect(radio('slotKeys', 'off').getAttribute('aria-checked')).toBe('true');
      expect(radio('slotKeys', 'on').getAttribute('aria-checked')).toBe('false');
      expect(note(w)).toBe('1-9 use the slots of the bar shown; F1-F8 switch the bar.');
      radio('slotKeys', 'on').click();
      expect(host.game.slotKeys).toBe('f');
      expect(calls).toEqual(['saveGame', 'display slotKeys', 'saveGame', 'display slotKeys']);
      expect(note(w)).toBe('F1-F9 use the slots of the bar shown; 1-8 switch the bar.');
    });

    it('opens on the kept choice', () => {
      const { radio, w } = make(undefined, 0, { slotKeys: 'digits' });
      expect(radio('slotKeys', 'off').getAttribute('aria-checked')).toBe('true');
      expect(note(w)).toBe('1-9 use the slots of the bar shown; F1-F8 switch the bar.');
    });

    const sideNote = (w: OptionWindow) => controls(w).querySelector('[data-static="nearbyItemsSideNote"]')!.textContent;

    it('custom (owner 2026-12-01): Nearby Items (Show / Hide) and Nearby Items Place (Left / Right) under Task Bar Keys, Show and Left by default', () => {
      const { w, radio } = make();
      tab(w, 2).click();
      const text = controls(w).textContent ?? '';
      for (const label of ['Nearby Items', 'Show', 'Hide', 'Nearby Items Place', 'Left', 'Right']) expect(text).toContain(label);
      expect(radio('nearbyItems', 'on').getAttribute('aria-label')).toBe('Nearby Items: Show');
      expect(radio('nearbyItems', 'off').getAttribute('aria-label')).toBe('Nearby Items: Hide');
      expect(radio('nearbyItemsSide', 'on').getAttribute('aria-label')).toBe('Nearby Items Place: Left');
      expect(radio('nearbyItemsSide', 'off').getAttribute('aria-label')).toBe('Nearby Items Place: Right');
      expect(radio('nearbyItems', 'on').getAttribute('aria-checked')).toBe('true');
      expect(radio('nearbyItems', 'off').getAttribute('aria-checked')).toBe('false');
      expect(radio('nearbyItemsSide', 'on').getAttribute('aria-checked')).toBe('true');
      expect(radio('nearbyItemsSide', 'off').getAttribute('aria-checked')).toBe('false');
      expect(sideNote(w)).toBe('Where the list sits on a phone or tablet; a PC keeps it on the right.');
      // the desktop: 46 px a group under Task Bar Keys' line (the page at 15, 6), the line under Place's radios
      expect([radio('nearbyItems', 'on').style.left, radio('nearbyItems', 'on').style.top]).toEqual(['23px', '118px']);
      expect([radio('nearbyItems', 'off').style.left, radio('nearbyItems', 'off').style.top]).toEqual(['119px', '118px']);
      expect([radio('nearbyItemsSide', 'on').style.left, radio('nearbyItemsSide', 'on').style.top]).toEqual(['23px', '164px']);
      expect([radio('nearbyItemsSide', 'off').style.left, radio('nearbyItemsSide', 'off').style.top]).toEqual(['119px', '164px']);
      const noteTop = parseFloat(controls(w).querySelector<HTMLElement>('[data-static="nearbyItemsSideNote"]')!.style.top);
      expect(noteTop).toBe(186);
    });

    it('custom (owner 2026-12-01): Hide and Right chosen: set, kept and applied at once; Show and Left again the same', () => {
      const { w, host, calls, radio } = make();
      tab(w, 2).click();
      radio('nearbyItems', 'off').click();
      expect(host.game.nearbyItems).toBe(false);
      expect(calls).toEqual(['saveGame', 'display nearbyItems']);
      expect(radio('nearbyItems', 'off').getAttribute('aria-checked')).toBe('true');
      expect(radio('nearbyItems', 'on').getAttribute('aria-checked')).toBe('false');
      radio('nearbyItemsSide', 'off').click();
      expect(host.game.nearbyItemsSide).toBe('right');
      expect(calls).toEqual(['saveGame', 'display nearbyItems', 'saveGame', 'display nearbyItemsSide']);
      expect(radio('nearbyItemsSide', 'off').getAttribute('aria-checked')).toBe('true');
      expect(radio('nearbyItemsSide', 'on').getAttribute('aria-checked')).toBe('false');
      // the Task Bar Keys untouched
      expect(host.game.slotKeys).toBe('f');
      expect(radio('slotKeys', 'on').getAttribute('aria-checked')).toBe('true');
      calls.length = 0;
      radio('nearbyItems', 'on').click();
      radio('nearbyItemsSide', 'on').click();
      expect([host.game.nearbyItems, host.game.nearbyItemsSide]).toEqual([true, 'left']);
      expect(calls).toEqual(['saveGame', 'display nearbyItems', 'saveGame', 'display nearbyItemsSide']);
      expect(radio('nearbyItems', 'on').getAttribute('aria-checked')).toBe('true');
      expect(radio('nearbyItemsSide', 'on').getAttribute('aria-checked')).toBe('true');
    });

    it('custom (owner 2026-12-19): Auto Battery Saver (ON / OFF) under Nearby Items Place, ON by default; OFF and ON kept', () => {
      const { w, host, calls, radio } = make();
      tab(w, 2).click();
      expect(radio('autoSaver', 'on').getAttribute('aria-label')).toBe('Auto Battery Saver: ON');
      expect(radio('autoSaver', 'off').getAttribute('aria-label')).toBe('Auto Battery Saver: OFF');
      expect(radio('autoSaver', 'on').getAttribute('aria-checked')).toBe('true');
      expect(controls(w).querySelector('[data-static="autoSaverNote"]')!.textContent)
        .toBe('On a phone, Auto Play darkens the screen after 2 minutes with no touch.');
      expect([radio('autoSaver', 'on').style.left, radio('autoSaver', 'on').style.top]).toEqual(['23px', '232px']);
      radio('autoSaver', 'off').click();
      expect(host.game.autoSaver).toBe(false);
      expect(calls).toEqual(['saveGame']);
      expect(radio('autoSaver', 'off').getAttribute('aria-checked')).toBe('true');
      radio('autoSaver', 'on').click();
      expect(host.game.autoSaver).toBe(true);
      expect(make(undefined, 0, { autoSaver: false }).radio('autoSaver', 'off').getAttribute('aria-checked')).toBe('true');
    });

    it('custom (owner 2026-12-01): opens on the kept Hide and Right', () => {
      const { radio } = make(undefined, 0, { nearbyItems: false, nearbyItemsSide: 'right' });
      expect(radio('nearbyItems', 'off').getAttribute('aria-checked')).toBe('true');
      expect(radio('nearbyItemsSide', 'off').getAttribute('aria-checked')).toBe('true');
    });

    it('custom (owner 2026-12-01): the phone: the two pairs in the first column under Task Bar Keys\' line, each line under its radios, all in the window', () => {
      const original = window.matchMedia;
      window.matchMedia = vi.fn().mockReturnValue({ matches: true });
      try {
        const { w, radio } = make();
        tab(w, 2).click();
        const at = (selector: string) => {
          const element = controls(w).querySelector<HTMLElement>(selector)!;
          const [left, top] = [parseFloat(element.style.left), parseFloat(element.style.top)];
          return { left, top, bottom: top + parseFloat(element.style.height) };
        };
        const order = ['[data-static="slotKeys"]', '.hud-radio[data-option="slotKeys"][data-value="on"]', '[data-static="slotKeysNote"]',
          '[data-static="nearbyItems"]', '.hud-radio[data-option="nearbyItems"][data-value="on"]', '[data-static="nearbyItemsSide"]',
          '.hud-radio[data-option="nearbyItemsSide"][data-value="on"]', '[data-static="nearbyItemsSideNote"]',
          '[data-static="autoSaver"]', '.hud-radio[data-option="autoSaver"][data-value="on"]', '[data-static="autoSaverNote"]'].map(at);
        // one under the other, none over the one before it, all at the first column's left
        for (let i = 1; i < order.length; i++) {
          expect(order[i]!.top).toBeGreaterThanOrEqual(order[i - 1]!.bottom);
          expect(order[i]!.left).toBe(order[0]!.left);
        }
        // each pair's two radios side by side
        expect(radio('nearbyItems', 'off').style.top).toBe(radio('nearbyItems', 'on').style.top);
        expect(parseFloat(radio('nearbyItemsSide', 'off').style.left)).toBeGreaterThan(parseFloat(radio('nearbyItemsSide', 'on').style.left));
        // the page's last line above the tab strip
        const strip = w.frame.element.querySelector<HTMLElement>('.hud-option-tabs')!;
        expect(order[order.length - 1]!.bottom).toBeLessThanOrEqual(parseFloat(strip.style.top));
      } finally { window.matchMedia = original; }
    });
  });

  describe('2026-11-27 (display-options): the Video page (APP_OPTEX_AV12, CWndOptVideo)', () => {
    const level = (w: OptionWindow, option: string, value: 0 | 1 | 2) =>
      w.frame.element.querySelector<HTMLButtonElement>(`.hud-radio[data-option="${option}"][data-value="${value}"]`)!;
    const video = (w: OptionWindow) => w.frame.element.querySelector<HTMLElement>('[data-page="video"]')!;
    const tab = (w: OptionWindow, i: number) => w.frame.element.querySelectorAll<HTMLButtonElement>('.hud-tab-title')[i]!;

    it('its tab shows the page, the other hidden, and the window opens again on the tab last chosen', () => {
      const { w } = make();
      tab(w, 0).click();
      expect(video(w).hidden).toBe(false);
      expect(w.frame.element.querySelector<HTMLElement>('[data-page="game"]')!.hidden).toBe(true);
      expect(tab(w, 0).getAttribute('aria-selected')).toBe('true');
      expect(tab(w, 1).getAttribute('aria-selected')).toBe('false');
      const text = video(w).textContent ?? '';
      for (const label of [
        'Video Option', 'Resolution', 'Object Range', 'Characters', 'High', 'Middle', 'Low', 'Item effect', 'My Items',
        "Others' Items", 'Expand Camera Viewpoint', 'Show Monster Name', 'Show My Name', 'Show Others Name', 'Show Pet Name',
        'Camera Fix', 'Weather', 'Off', 'Normal', // custom (owner 2026-12-14): Weather
      ]) expect(text).toContain(label);
      // left out: what the browser does not have
      for (const label of ['Field Detail', 'Object Detail', 'Shadow Detail', 'Gamma', 'View Mask']) expect(text).not.toContain(label);
      w.toggle();
      w.toggle();
      expect(video(w).hidden).toBe(false);
      tab(w, 1).click();
      expect(video(w).hidden).toBe(true);
    });

    it('the desktop: the radios at V15\'s rows and rects, the checks down the right column 26 px apart', () => {
      const { w, check } = make();
      // the page at (15, 6): Resolution in Field Detail's row (WIDC_TERRAIN_LOD_HIGH 108,30), Object Range at its own
      // (WIDC_OBJECT_DISTANT_MID 170,52), Characters in Object Detail's (WIDC_OBJECT_LOD_LOW 234,74)
      // 2026-11-28 (graphics-presets): 24 px left of V15's, so that Resolution's four radios (Auto too) fit its row
      expect([level(w, 'resolution', 0).style.left, level(w, 'resolution', 0).style.top]).toEqual(['99px', '36px']);
      expect([level(w, 'objectRange', 1).style.left, level(w, 'objectRange', 1).style.top]).toEqual(['185px', '58px']);
      expect([level(w, 'crowd', 2).style.left, level(w, 'crowd', 2).style.top]).toEqual(['249px', '80px']);
      expect([check('zoomExpand').style.left, check('zoomExpand').style.top]).toEqual(['303px', '34px']);
      expect(check('cameraLock').style.top).toBe('164px');
      expect([check('myItemGlow').style.left, check('myItemGlow').style.top]).toEqual(['119px', '134px']);
    });

    it('shows the kept options: 2026-11-28 a PC\'s Best Looking, Object Range, the crowd and the resolution High, every name and glow on', () => {
      const { w, check } = make();
      expect(level(w, 'objectRange', 0).getAttribute('aria-checked')).toBe('true');
      expect(level(w, 'objectRange', 1).getAttribute('aria-checked')).toBe('false');
      expect(level(w, 'crowd', 0).getAttribute('aria-checked')).toBe('true');
      expect(level(w, 'resolution', 0).getAttribute('aria-checked')).toBe('true');
      for (const id of ['showMyName', 'showOthersName', 'showMonsterName', 'showPetName', 'myItemGlow', 'othersItemGlow', 'cameraLock']) {
        expect(check(id).getAttribute('aria-checked')).toBe('true');
      }
      // ZOOMLIMIT on: Expand Camera Viewpoint unticked (`SetCheck( !g_Option.m_bZoomLimit )`, WndOption.cpp:838)
      expect(check('zoomExpand').getAttribute('aria-checked')).toBe('false');
    });

    it('a radio or a check sets its option, keeps it and has it applied at once', () => {
      const { w, host, calls, check } = make();
      level(w, 'crowd', 2).click();
      level(w, 'resolution', 1).click();
      level(w, 'objectRange', 0).click();
      expect([host.game.crowd, host.game.resolution, host.game.objectRange]).toEqual([2, 1, 0]);
      expect(level(w, 'crowd', 2).getAttribute('aria-checked')).toBe('true');
      expect(level(w, 'crowd', 0).getAttribute('aria-checked')).toBe('false');
      check('showOthersName').click();
      check('othersItemGlow').click();
      check('zoomExpand').click();
      expect([host.game.showOthersName, host.game.othersItemGlow, host.game.zoomLimit]).toEqual([false, false, false]);
      expect(calls).toEqual([
        'saveGame', 'display crowd', 'saveGame', 'display resolution', 'saveGame', 'display objectRange',
        'saveGame', 'display showOthersName', 'saveGame', 'display othersItemGlow', 'saveGame', 'display zoomLimit',
      ]);
      // shown as kept the next time it opens
      w.toggle();
      host.game.showPetName = false;
      host.game.zoomLimit = true;
      w.toggle();
      expect(check('showPetName').getAttribute('aria-checked')).toBe('false');
      expect(check('zoomExpand').getAttribute('aria-checked')).toBe('false');
    });

    it('the phone: four columns, a group\'s three radios in one row, the page within the window', () => {
      const original = window.matchMedia;
      window.matchMedia = vi.fn().mockReturnValue({ matches: true });
      try {
        const { w, check } = make();
        const top = (element: HTMLElement) => parseFloat(element.style.top);
        const left = (element: HTMLElement) => parseFloat(element.style.left);
        const bottom = (element: HTMLElement) => top(element) + parseFloat(element.style.height);
        expect(top(level(w, 'objectRange', 1))).toBe(top(level(w, 'objectRange', 0)));
        expect(left(level(w, 'objectRange', 2))).toBeGreaterThan(left(level(w, 'objectRange', 1)));
        expect(left(check('showMyName'))).toBeGreaterThan(left(check('myItemGlow')));
        expect(left(check('zoomExpand'))).toBeGreaterThan(left(check('showMyName')));
        expect(w.frame.element.querySelector('[data-static="videoNames"]')!.textContent).toBe('Names');
        // nothing of the page under the strip of tabs
        const strip = w.frame.element.querySelector<HTMLElement>('.hud-option-tabs')!;
        for (const control of video(w).querySelectorAll<HTMLElement>('.hud-radio, .hud-six-frame')) {
          expect(bottom(control)).toBeLessThanOrEqual(top(strip));
        }
      } finally { window.matchMedia = original; }
    });

    it('custom (owner 2026-12-02): Animation, Status (T) and Inventory, on by default; a press sets, keeps and applies it', () => {
      const { w, host, calls, check } = make();
      expect(video(w).textContent).toContain('Animation');
      expect(check('statusAnimation').textContent).toContain('Status (T)');
      expect(check('inventoryAnimation').textContent).toContain('Inventory');
      for (const id of ['statusAnimation', 'inventoryAnimation']) expect(check(id).getAttribute('aria-checked')).toBe('true');
      // the desktop: under the Graphics slider, as Item effect's row (the static at 8, the checks from 104)
      expect([check('statusAnimation').style.left, check('statusAnimation').style.top]).toEqual(['119px', '312px']);
      expect(check('inventoryAnimation').style.top).toBe('312px');
      check('statusAnimation').click();
      check('inventoryAnimation').click();
      expect([host.game.statusAnimation, host.game.inventoryAnimation]).toEqual([false, false]);
      // not the Graphics slider's: it stays on its step
      expect(host.game.graphics).toBe(4);
      expect(calls).toEqual(['saveGame', 'display statusAnimation', 'saveGame', 'display inventoryAnimation']);
      w.toggle();
      host.game.inventoryAnimation = true;
      w.toggle();
      expect(check('statusAnimation').getAttribute('aria-checked')).toBe('false');
      expect(check('inventoryAnimation').getAttribute('aria-checked')).toBe('true');
      // nothing of the page under the strip of tabs
      const strip = w.frame.element.querySelector<HTMLElement>('.hud-option-tabs')!;
      expect(parseFloat(check('inventoryAnimation').style.top) + 16).toBeLessThanOrEqual(parseFloat(strip.style.top));
    });

    it('custom (owner 2026-12-02): the phone: Window Size, Small, Medium (the default) or Large, under Picture; a press sets, keeps and applies it', () => {
      const original = window.matchMedia;
      window.matchMedia = vi.fn().mockReturnValue({ matches: true });
      try {
        const { w, host, calls, check } = make();
        const top = (element: HTMLElement) => parseFloat(element.style.top);
        expect(w.frame.element.querySelector('[data-static="windowSize"]')!.textContent).toBe('Window Size');
        expect(([0, 1, 2] as const).map((v) => level(w, 'windowSize', v).textContent)).toEqual(['Small', 'Medium', 'Large']);
        expect(([0, 1, 2] as const).map((v) => level(w, 'windowSize', v).getAttribute('aria-checked'))).toEqual(['false', 'true', 'false']);
        // the fourth column, under Picture's Anti-Aliasing
        expect(level(w, 'windowSize', 0).style.left).toBe(check('antiAliasing').style.left);
        expect(top(level(w, 'windowSize', 0))).toBeGreaterThan(top(check('antiAliasing')));
        level(w, 'windowSize', 2).click();
        expect(host.game.windowSize).toBe(2);
        expect(host.game.graphics).toBe(4); // not the Graphics slider's
        expect(calls).toEqual(['saveGame', 'display windowSize']);
        expect(level(w, 'windowSize', 2).getAttribute('aria-checked')).toBe('true');
        expect(level(w, 'windowSize', 1).getAttribute('aria-checked')).toBe('false');
        const strip = w.frame.element.querySelector<HTMLElement>('.hud-option-tabs')!;
        expect(top(level(w, 'windowSize', 2)) + parseFloat(level(w, 'windowSize', 2).style.height)).toBeLessThanOrEqual(top(strip));
      } finally { window.matchMedia = original; }
    });

    it('custom (owner 2026-12-02): a PC has no Window Size (its windows keep Neuz\'s sizes)', () => {
      const { w } = make();
      expect(w.frame.element.querySelector('[data-option="windowSize"]')).toBeNull();
      expect(w.frame.element.querySelector('[data-static="windowSize"]')).toBeNull();
    });

    it('custom (owner 2026-12-02): the phone: Animation under the names, within the window', () => {
      const original = window.matchMedia;
      window.matchMedia = vi.fn().mockReturnValue({ matches: true });
      try {
        const { w, check } = make();
        const top = (element: HTMLElement) => parseFloat(element.style.top);
        expect(w.frame.element.querySelector('[data-static="animation"]')!.textContent).toBe('Animation');
        expect(check('statusAnimation').style.left).toBe(check('showPetName').style.left);
        expect(top(check('statusAnimation'))).toBeGreaterThan(top(check('showPetName')));
        expect(top(check('inventoryAnimation'))).toBeGreaterThan(top(check('statusAnimation')));
        const strip = w.frame.element.querySelector<HTMLElement>('.hud-option-tabs')!;
        expect(top(check('inventoryAnimation')) + parseFloat(check('inventoryAnimation').style.height)).toBeLessThanOrEqual(top(strip));
      } finally { window.matchMedia = original; }
    });
  });

  it('without sound the sliders are greyed and take nothing', () => {
    const { calls, bar, press } = make(null);
    expect(bar('music').getAttribute('aria-disabled')).toBe('true');
    press('music', 80);
    expect(calls).toEqual([]);
  });
});

describe('2026-11-28 (graphics-presets): the Video page\'s Graphics slider and its settings', () => {
  const slider = (w: OptionWindow) => w.frame.element.querySelector<HTMLElement>('[data-option="graphics"]')!;
  const stepName = (w: OptionWindow) => w.frame.element.querySelector<HTMLElement>('[data-static="graphicsStep"]')!.textContent;
  const radio = (w: OptionWindow, option: string, value: number) =>
    w.frame.element.querySelector<HTMLButtonElement>(`.hud-radio[data-option="${option}"][data-value="${value}"]`)!;
  const key = (w: OptionWindow, name: string) => slider(w).dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
  const reloadNote = (w: OptionWindow) => w.frame.element.querySelector<HTMLElement>('[data-static="reloadNote"]')!;

  it('the slider shows the kept step and its name; Custom says "Custom"', () => {
    const { w } = make();
    expect(slider(w).getAttribute('role')).toBe('slider');
    expect(slider(w).getAttribute('aria-valuemax')).toBe('4');
    expect(slider(w).getAttribute('aria-valuenow')).toBe('4');
    expect(stepName(w)).toBe('Best Looking');
    const text = w.frame.element.textContent ?? '';
    for (const label of ['Fastest', 'Best Looking', 'Graphics', 'Detail', 'Effects', 'Frame Rate', 'Auto', 'Max', 'Anti-Aliasing']) expect(text).toContain(label);
    expect(text).not.toContain('Water');
    expect(stepName(make(undefined, 0, { graphics: 'custom' }).w)).toBe('Custom');
    expect(stepName(make(undefined, 0, { graphics: 2, ...presetValues(2, false) }).w)).toBe('Balanced');
  });

  it('a step down sets the step\'s values, keeps them, applies only those that changed, and shows them', () => {
    const { w, host, calls } = make();
    calls.length = 0;
    key(w, 'ArrowLeft'); // Best Looking -> Good: only Object Range changes on a PC
    expect(host.game).toMatchObject({ graphics: 3, ...presetValues(3, false) });
    expect(calls).toEqual(['saveGame', 'display objectRange']);
    expect(stepName(w)).toBe('Good');
    calls.length = 0;
    key(w, 'ArrowLeft'); // Good -> Balanced
    expect(host.game).toMatchObject({ graphics: 2, ...presetValues(2, false) });
    expect(calls).toEqual([
      'saveGame', 'display resolution', 'display crowd', 'display detail', 'display effects', 'display frameRate', 'display antiAliasing',
    ]);
    expect(radio(w, 'resolution', 3).getAttribute('aria-checked')).toBe('true');
    expect(radio(w, 'detail', 1).getAttribute('aria-checked')).toBe('true');
    expect(radio(w, 'frameRate', 1).getAttribute('aria-checked')).toBe('true');
    expect(slider(w).getAttribute('aria-valuenow')).toBe('2');
  });

  it('a press on the bar moves one step towards it, as the volume sliders do; never past the ends', () => {
    const { w, host } = make();
    slider(w).dispatchEvent(new MouseEvent('pointerdown', { clientX: 0, bubbles: true }));
    expect(host.game.graphics).toBe(3);
    key(w, 'ArrowRight');
    key(w, 'ArrowRight');
    expect(host.game.graphics).toBe(4);
  });

  it('a setting the slider covers changed by hand makes it say Custom; a name or camera check does not', () => {
    const { w, host, check } = make();
    radio(w, 'detail', 2).click();
    expect(host.game).toMatchObject({ detail: 2, graphics: 'custom' });
    expect(stepName(w)).toBe('Custom');
    const other = make();
    other.check('showOthersName').click();
    other.check('cameraLock').click();
    expect(other.host.game.graphics).toBe(4);
    check('myItemGlow').click();
    expect(host.game.graphics).toBe('custom');
  });

  it('Resolution has High, Middle, Low and Auto; Frame Rate 30, 60 and Max; Detail and Effects High, Middle, Low', () => {
    const { w, host, calls } = make();
    expect([0, 1, 2, 3].map((v) => radio(w, 'resolution', v).textContent)).toEqual(['High', 'Middle', 'Low', 'Auto']);
    expect([0, 1, 2].map((v) => radio(w, 'frameRate', v).textContent)).toEqual(['30', '60', 'Max']);
    for (const option of ['detail', 'effects']) expect([0, 1, 2].map((v) => radio(w, option, v).textContent)).toEqual(['High', 'Middle', 'Low']);
    radio(w, 'resolution', 3).click();
    radio(w, 'frameRate', 0).click();
    expect(host.game).toMatchObject({ resolution: 3, frameRate: 0, graphics: 'custom' });
    expect(calls).toContain('display resolution');
    expect(calls).toContain('display frameRate');
    expect(radio(w, 'resolution', 3).getAttribute('aria-checked')).toBe('true');
    expect(radio(w, 'resolution', 0).getAttribute('aria-checked')).toBe('false');
  });

  it('the reload line shows only while Anti-Aliasing differs from what the page\'s renderer was made with', () => {
    const { w, host, check } = make();
    expect(reloadNote(w).hidden).toBe(true);
    check('antiAliasing').click();
    expect(host.game.antiAliasing).toBe(false);
    expect(reloadNote(w).hidden).toBe(false);
    check('antiAliasing').click();
    expect(reloadNote(w).hidden).toBe(true);
    // the slider changing it says so too
    const slid = make(undefined, 0, {}, true);
    for (let i = 0; i < 2; i++) key(slid.w, 'ArrowLeft');
    expect(slid.host.game.antiAliasing).toBe(false);
    expect(reloadNote(slid.w).hidden).toBe(false);
  });

  describe('2026-11-28 (final review): from Custom', () => {
    it('a first-visit Custom shows the knob at the device\'s step and says Custom to assistive tools', () => {
      const { w } = make(undefined, 0, { graphics: 'custom', crowd: 2 });
      expect(slider(w).getAttribute('aria-valuenow')).toBe('4'); // a PC: Best Looking
      expect(slider(w).getAttribute('aria-valuetext')).toBe('Custom');
      expect(stepName(w)).toBe('Custom');
    });

    it('the step under the knob can be applied again: an arrow at the end, or a press on the knob', () => {
      const { w, host } = make();
      radio(w, 'detail', 2).click();
      expect(host.game.graphics).toBe('custom');
      key(w, 'ArrowRight'); // the knob is at Best Looking already: Best Looking applied again
      expect(host.game).toMatchObject({ graphics: 4, detail: 0 });
      expect(slider(w).getAttribute('aria-valuetext')).toBe('Best Looking');
      radio(w, 'detail', 2).click();
      const knobX = 4 * Math.trunc(200 / 5) + 2; // the bar is 200 px, five steps
      slider(w).dispatchEvent(new MouseEvent('pointerdown', { clientX: knobX, bubbles: true }));
      slider(w).dispatchEvent(new MouseEvent('pointerup', { clientX: knobX, bubbles: true }));
      expect(host.game).toMatchObject({ graphics: 4, detail: 0 });
    });

    it('a press on the knob at a step that is not Custom changes nothing', () => {
      const { w, calls } = make();
      calls.length = 0;
      const knobX = 4 * Math.trunc(200 / 5) + 2;
      slider(w).dispatchEvent(new MouseEvent('pointerdown', { clientX: knobX, bubbles: true }));
      slider(w).dispatchEvent(new MouseEvent('pointerup', { clientX: knobX, bubbles: true }));
      expect(calls).toEqual([]);
    });
  });
});

describe('OptionWindow: custom (owner 2026-12-14): the Top Icons page', () => {
  const icons = (w: OptionWindow) => w.frame.element.querySelector<HTMLElement>('[data-page="icons"]')!;
  const open = (w: OptionWindow) => w.frame.element.querySelectorAll<HTMLButtonElement>('.hud-tab-title')[3]!.click();
  const row = (w: OptionWindow, id: string) => {
    const at = (selector: string) => icons(w).querySelector<HTMLButtonElement>(selector)!;
    return { check: at(`.hud-six-frame[data-shortcut="${id}"]`), up: at(`[data-move="up"][data-shortcut="${id}"]`),
      down: at(`[data-move="down"][data-shortcut="${id}"]`) };
  };
  /** The ticked or unticked names as the page's rows stand, column by column (shown) or row by row (the others). */
  const names = (w: OptionWindow, ticked: boolean) => [...icons(w).querySelectorAll<HTMLElement>(`.hud-six-frame[data-shortcut][aria-checked="${ticked}"]`)]
    .sort((a, b) => {
      const [ax, ay, bx, by] = [a.style.left, a.style.top, b.style.left, b.style.top].map(parseFloat) as [number, number, number, number];
      return ticked ? ax - bx || ay - by : ay - by || ax - bx;
    })
    .map((b) => b.getAttribute('aria-label')!.replace('Show ', ''));
  const head = (w: OptionWindow) => icons(w).querySelector('[data-static="shownHead"]')!.textContent;
  const FIRST = ['Character', 'Bag', 'Skill', 'Dungeons', 'Teleport', 'Item Directory', 'World Map', 'Party',
    'Messenger', 'Pet Filter', 'Siege Ranking', 'Redeem Code'];

  it('shows its page from its tab: the 12 shown with arrows, the other windows unticked and greyed', () => {
    const { w } = make();
    expect(icons(w).hidden).toBe(true);
    open(w);
    expect(icons(w).hidden).toBe(false);
    expect(names(w, true)).toEqual(FIRST);
    expect(names(w, false)).toHaveLength(26); // 2026-12-16: and My Stall; 2026-12-19: and Cases; 2026-12-23: VIP Drops; 2026-12-25: Invite Friends, and Arena 6v6 again
    expect(names(w, false).slice(0, 2)).toEqual(['Duration', 'Status']);
    expect(head(w)).toBe('On screen: 12 of 12. Untick one to add another.');
    expect(row(w, 'character').up.disabled).toBe(true);
    expect(row(w, 'redeemCode').down.disabled).toBe(true);
    expect(row(w, 'inventory').up.disabled).toBe(false);
    expect(row(w, 'awaken').check.disabled).toBe(true);
    expect(row(w, 'awaken').up.hidden).toBe(true);
    expect(row(w, 'awaken').down.hidden).toBe(true);
    expect(row(w, 'party').check.disabled).toBe(false);
  });

  it('a shown one unticked makes room; another ticked comes last; kept and applied at once', () => {
    const { w, host, calls } = make();
    open(w);
    row(w, 'party').check.click();
    expect(host.game.shortcuts).toHaveLength(11);
    expect(host.game.shortcuts).not.toContain('party');
    expect(calls).toEqual(['saveGame', 'display shortcuts']);
    expect(head(w)).toBe('On screen: 11 of 12');
    expect(row(w, 'awaken').check.disabled).toBe(false);
    row(w, 'awaken').check.click();
    expect(host.game.shortcuts!.at(-1)).toBe('awaken');
    expect(names(w, true).at(-1)).toBe('Awaken');
    expect(row(w, 'awaken').up.hidden).toBe(false);
    expect(row(w, 'party').check.disabled).toBe(true);
  });

  it('the arrows move an icon one place', () => {
    const { w, host } = make();
    open(w);
    row(w, 'inventory').up.click();
    expect(host.game.shortcuts!.slice(0, 2)).toEqual(['inventory', 'character']);
    expect(names(w, true).slice(0, 3)).toEqual(['Bag', 'Character', 'Skill']);
    expect(row(w, 'inventory').up.disabled).toBe(true);
    row(w, 'inventory').down.click();
    expect(names(w, true).slice(0, 3)).toEqual(['Character', 'Bag', 'Skill']);
  });

  it('opens on what is kept, and Reset puts the first choice back', () => {
    const { w, host, calls } = make(undefined, 0, { shortcuts: ['teleport', 'awaken'] });
    open(w);
    expect(names(w, true)).toEqual(['Teleport', 'Awaken']);
    expect(head(w)).toBe('On screen: 2 of 12');
    icons(w).querySelector<HTMLButtonElement>('[data-shortcuts-reset]')!.click();
    expect(host.game.shortcuts).toBeNull();
    expect(calls).toEqual(['saveGame', 'display shortcuts']);
    expect(names(w, true)).toEqual(FIRST);
  });

  it('the desktop: every row above the tab strip with 12 shown, 6 shown and none', () => {
    for (const shortcuts of [null, ['character', 'inventory', 'skills', 'party', 'guild', 'awaken'], []]) {
      const { w } = make(undefined, 0, { shortcuts });
      open(w);
      const scroll = icons(w).querySelector<HTMLElement>('.hud-option-scroll')!;
      for (const element of scroll.querySelectorAll<HTMLElement>('button:not([hidden])')) {
        expect(parseFloat(element.style.top) + parseFloat(element.style.height)).toBeLessThanOrEqual(parseFloat(scroll.style.height));
      }
    }
  });

  it('the phone: the shown in two columns, the others beside them, in a box above the tab strip that scrolls', () => {
    const original = window.matchMedia;
    window.matchMedia = vi.fn().mockReturnValue({ matches: true });
    try {
      const { w } = make();
      open(w);
      const lefts = (ticked: boolean) => [...icons(w).querySelectorAll<HTMLElement>(`.hud-six-frame[data-shortcut][aria-checked="${ticked}"]`)]
        .map((c) => parseFloat(c.style.left));
      expect(new Set(lefts(true)).size).toBe(2);
      expect(new Set(lefts(false)).size).toBe(2);
      expect(Math.min(...lefts(false))).toBeGreaterThan(Math.max(...lefts(true)));
      const scroll = icons(w).querySelector<HTMLElement>('.hud-option-scroll')!;
      const strip = parseFloat(w.frame.element.querySelector<HTMLElement>('.hud-option-tabs')!.style.top);
      expect(parseFloat(scroll.style.top) + parseFloat(scroll.style.height)).toBeLessThanOrEqual(strip);
    } finally { window.matchMedia = original; }
  });
});

// custom (owner 2026-12-30): the Video page's Day and night check
describe('OptionWindow: Day and night', () => {
  const box = (element: HTMLElement) => {
    const left = parseFloat(element.style.left), top = parseFloat(element.style.top);
    return { left, top, right: left + parseFloat(element.style.width), bottom: top + parseFloat(element.style.height) };
  };
  /** The Video page's other controls and labels that `element` lies over. */
  const overlapped = (w: OptionWindow, element: HTMLElement): string[] => {
    const mine = box(element);
    const page = w.frame.element.querySelector<HTMLElement>('[data-page="video"]')!;
    expect(page.contains(element)).toBe(true);
    return [...page.querySelectorAll<HTMLElement>('.hud-radio, .hud-six-frame, [data-static], [data-option="graphics"]')]
      .filter((other) => other !== element && !other.contains(element))
      .filter((other) => {
        const b = box(other);
        return mine.left < b.right && b.left < mine.right && mine.top < b.bottom && b.top < mine.bottom;
      })
      .map((other) => other.dataset.static ?? `${other.dataset.option} ${other.dataset.value ?? ''}`);
  };
  const onPhone = (run: () => void): void => {
    const original = window.matchMedia;
    window.matchMedia = vi.fn().mockReturnValue({ matches: true });
    try { run(); } finally { window.matchMedia = original; }
  };

  it('a check on the Video page, on by default; a press sets, keeps and applies it, as Anti-Aliasing\'s does; not the Graphics slider\'s', () => {
    const { w, host, calls, check } = make();
    expect(check('dayNight').textContent).toContain('Day and night');
    expect(check('dayNight').getAttribute('role')).toBe('checkbox');
    expect(check('dayNight').getAttribute('aria-checked')).toBe('true');
    expect(check('dayNight').title).toBe('The light and the sky follow the time in the Philippines. Off: always noon.');
    calls.length = 0;
    check('dayNight').click();
    expect(host.game.dayNight).toBe(false);
    expect(host.game.graphics).toBe(4);
    expect(calls).toEqual(['saveGame', 'display dayNight']);
    expect(check('dayNight').getAttribute('aria-checked')).toBe('false');
    check('dayNight').click();
    expect(host.game.dayNight).toBe(true);
    // kept Off: shown Off when the window opens
    expect(make(undefined, 0, { dayNight: false }).check('dayNight').getAttribute('aria-checked')).toBe('false');
    // the page: in Weather's row, to its right, over nothing
    expect(box(check('dayNight')).top).toBe(box(w.frame.element.querySelector<HTMLElement>('.hud-radio[data-option="weather"]')!).top);
    expect(overlapped(w, check('dayNight'))).toEqual([]);
  });

  it('the phone: in Picture, above Anti-Aliasing (whose reload line stays right under it), over nothing, within the window', () => {
    onPhone(() => {
      const { w, check } = make();
      const note = w.frame.element.querySelector<HTMLElement>('[data-static="reloadNote"]')!;
      const size = w.frame.element.querySelector<HTMLElement>('[data-static="windowSize"]')!;
      const strip = w.frame.element.querySelector<HTMLElement>('.hud-option-tabs')!;
      expect(check('dayNight').style.left).toBe(check('antiAliasing').style.left);
      const picture = w.frame.element.querySelector<HTMLElement>('[data-static="videoPicture"]')!;
      const row = box(check('antiAliasing')).bottom - box(check('antiAliasing')).top;
      expect(box(check('dayNight')).top).toBeGreaterThanOrEqual(box(picture).bottom);
      expect(box(check('antiAliasing')).top).toBeGreaterThanOrEqual(box(check('dayNight')).bottom);
      // no empty row between Anti-Aliasing and its line, as before
      expect(box(note).top).toBeGreaterThanOrEqual(box(check('antiAliasing')).bottom);
      expect(box(note).top - box(check('antiAliasing')).bottom).toBeLessThan(row);
      expect(box(size).top).toBeGreaterThanOrEqual(box(note).bottom);
      expect(overlapped(w, check('dayNight'))).toEqual([]);
      expect(box(check('dayNight')).bottom).toBeLessThanOrEqual(parseFloat(strip.style.top));
      for (const control of w.frame.element.querySelectorAll<HTMLElement>('[data-page="video"] .hud-radio, [data-page="video"] .hud-six-frame')) {
        expect(box(control).bottom).toBeLessThanOrEqual(parseFloat(strip.style.top));
      }
    });
  });
});

