// @vitest-environment jsdom
// custom (owner 2026-12-25, Photo Mode): the toolbar and the HUD button.

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UiArt } from '../src/world/hud/art';
import { PhotoBar } from '../src/world/photo/photoBar';
import type { PhotoBarActions } from '../src/world/photo/photoBar';
import { PHOTO_ICON, PhotoButton } from '../src/world/photo/photoButton';

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

function rig() {
  const actions = {
    capture: vi.fn(), view: vi.fn(), zoom: vi.fn(), reset: vi.fn(), toggle: vi.fn(), exit: vi.fn(),
  } satisfies PhotoBarActions;
  const bar = new PhotoBar(document, actions, { players: true, names: true, watermark: true });
  document.body.append(bar.element, bar.flashElement);
  const button = (label: string): HTMLButtonElement => bar.element.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
  return { actions, bar, button };
}

describe('PhotoBar', () => {
  it('is a toolbar of icons, each with its name under it, hidden until Photo Mode opens', () => {
    const { bar } = rig();
    expect(bar.element.hidden).toBe(true);
    const tools = bar.element.querySelector('[role="toolbar"]')!;
    expect(tools.getAttribute('aria-label')).toBe('Photo Mode');
    const buttons = [...tools.querySelectorAll('button')];
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Capture', 'Front', 'Back', 'Left', 'Right', 'Drone', 'Default', 'Zoom In', 'Zoom Out', 'Reset',
      'Players', 'Names', 'Watermark', 'Exit',
    ]);
    for (const button of buttons) {
      expect(button.querySelector('svg')).not.toBeNull();
      expect(button.querySelector('.photo-name')!.textContent).not.toBe('');
    }
    bar.show(true);
    expect(bar.element.hidden).toBe(false);
  });

  it('runs each button\'s action', () => {
    const { actions, button } = rig();
    button('Capture').click();
    button('Front').click();
    button('Drone').click();
    button('Default').click();
    button('Zoom In').click();
    button('Zoom Out').click();
    button('Reset').click();
    button('Names').click();
    button('Exit').click();
    expect(actions.capture).toHaveBeenCalledOnce();
    expect(actions.view.mock.calls).toEqual([['front'], ['drone'], ['default']]);
    expect(actions.zoom.mock.calls).toEqual([[1], [-1]]);
    expect(actions.reset).toHaveBeenCalledOnce();
    expect(actions.toggle).toHaveBeenCalledExactlyOnceWith('names');
    expect(actions.exit).toHaveBeenCalledOnce();
  });

  it('shows the switches\' states, and locks Capture while a picture is made', () => {
    const { actions, bar, button } = rig();
    expect(button('Watermark').getAttribute('aria-pressed')).toBe('true');
    bar.setOption('watermark', false);
    expect(button('Watermark').getAttribute('aria-pressed')).toBe('false');
    bar.setBusy(true);
    expect(button('Capture').disabled).toBe(true);
    button('Capture').click(); // a disabled button gives no click
    expect(actions.capture).not.toHaveBeenCalled();
    bar.setBusy(false);
    expect(button('Capture').disabled).toBe(false);
  });

  it('says a line for a moment, and flashes', () => {
    vi.useFakeTimers();
    const { bar } = rig();
    bar.show(true);
    const line = bar.element.querySelector<HTMLElement>('.photo-line')!;
    expect(line.hidden).toBe(true);
    bar.say('Picture saved.');
    expect(line.hidden).toBe(false);
    expect(line.textContent).toBe('Picture saved.');
    vi.advanceTimersByTime(3000);
    expect(line.hidden).toBe(true);
    bar.flash();
    expect(bar.flashElement.hidden).toBe(false);
    bar.flashElement.dispatchEvent(new Event('animationend'));
    expect(bar.flashElement.hidden).toBe(true);
    // closed: nothing of it stays on the screen
    bar.say('Picture saved.');
    bar.flash();
    bar.show(false);
    expect(line.hidden).toBe(true);
    expect(bar.flashElement.hidden).toBe(true);
  });
});

describe('PhotoButton', () => {
  const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };

  it('is a shortcut icon named Photo Mode that opens it', () => {
    const press = vi.fn();
    const photo = new PhotoButton(art, document, press);
    document.body.append(photo.element);
    expect(photo.element.getAttribute('aria-label')).toBe('Photo Mode');
    expect(photo.element.classList.contains('hud-photo')).toBe(true);
    expect(photo.element.querySelector<HTMLElement>('.hud-mobile-tool-icon')!.style.backgroundImage).toContain(PHOTO_ICON);
    photo.element.click();
    expect(press).toHaveBeenCalledOnce();
    photo.dispose();
    expect(document.body.contains(photo.element)).toBe(false);
  });
});
