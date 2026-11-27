// @vitest-environment jsdom
// The phone's flight buttons (2026-11-28, the phone flight remake): Climb and Dive held, Turbo and Land, shown only while
// flying, each a drawn icon with its name for screen readers.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { FlightButtons } from '../src/world/hud/flightButtons';

const touch = (type: string): Event => Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
  pointerType: 'touch', pointerId: 1, isPrimary: true, button: 0,
});

afterEach(() => {
  document.body.replaceChildren();
});

function rig() {
  const actions = { climb: vi.fn(), dive: vi.fn(), turbo: vi.fn(), land: vi.fn() };
  const buttons = new FlightButtons(document, actions);
  document.body.append(buttons.element);
  const button = (name: string) => buttons.element.querySelector<HTMLButtonElement>(`[data-flight="${name}"]`);
  return { actions, buttons, button };
}

describe('FlightButtons', () => {
  it('Climb and Dive report held on press and false on let-go', () => {
    const { actions, buttons, button } = rig();
    buttons.update(true, false);
    button('climb')!.dispatchEvent(touch('pointerdown'));
    expect(actions.climb.mock.calls).toEqual([[true]]);
    button('climb')!.dispatchEvent(touch('pointerup'));
    expect(actions.climb.mock.calls).toEqual([[true], [false]]);
    button('dive')!.dispatchEvent(touch('pointerdown'));
    button('dive')!.dispatchEvent(touch('pointerup'));
    expect(actions.dive.mock.calls).toEqual([[true], [false]]);
    buttons.dispose();
  });

  it('there is no Go button any more; each button is named for screen readers and shows no text', () => {
    const { buttons, button } = rig();
    expect(button('accelerate')).toBeNull();
    const all = [...buttons.element.querySelectorAll<HTMLButtonElement>('[data-flight]')];
    expect(all.map((b) => b.getAttribute('aria-label'))).toEqual(['Climb', 'Dive', 'Turbo', 'Land']);
    for (const b of all) expect(b.dataset.label).toBeUndefined();
    buttons.dispose();
  });

  it('Turbo and Land run their actions; Turbo only with fuel for it', () => {
    const { actions, buttons, button } = rig();
    buttons.update(true, false);
    expect(button('turbo')!.disabled).toBe(true);
    button('turbo')!.dispatchEvent(touch('pointerdown'));
    expect(actions.turbo).not.toHaveBeenCalled();
    buttons.update(true, true);
    button('turbo')!.dispatchEvent(touch('pointerdown'));
    button('land')!.dispatchEvent(touch('pointerdown'));
    expect(actions.turbo).toHaveBeenCalledTimes(1);
    expect(actions.land).toHaveBeenCalledTimes(1);
    buttons.dispose();
  });

  it('they show only while flying', () => {
    const { buttons, button } = rig();
    expect(buttons.element.hidden).toBe(true);
    buttons.update(true, true);
    expect(buttons.element.hidden).toBe(false);
    expect(button('climb')!.disabled).toBe(false);
    buttons.update(false, true);
    expect(buttons.element.hidden).toBe(true);
    expect(button('climb')!.disabled).toBe(true);
    buttons.dispose();
  });
});
