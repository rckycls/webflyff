// @vitest-environment jsdom
// 2026-12-02 (resurrection-confirm): the box an Assist's Resurrection opens on the dead player (`CWndResurrectionConfirm`,
// _Interface/WndField.cpp:12771-12836; APP_RESURRECTION, Resource/resdata.inc:22185-22231).
import { afterEach, describe, expect, it } from 'vitest';
import type { UiArt } from '../src/world/hud/art';
import { ResurrectionConfirm } from '../src/world/hud/resurrectionConfirm';
import { ReviveWindow } from '../src/world/hud/reviveWindow';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };

function layer(width = 800, height = 450): HTMLElement {
  const element = document.createElement('div');
  Object.defineProperty(element, 'clientWidth', { value: width });
  Object.defineProperty(element, 'clientHeight', { value: height });
  document.body.append(element);
  return element;
}

const boxes: ResurrectionConfirm[] = [];
afterEach(() => {
  for (const box of boxes.splice(0)) box.dispose();
  document.body.replaceChildren();
});

/** The box in a layer 800 px wide; `answers` what its Yes (true) and No (false) sent. */
function confirmOn(width = 800) {
  const answers: boolean[] = [];
  const box = new ResurrectionConfirm(art, (yes) => void answers.push(yes));
  boxes.push(box);
  const windows = layer(width);
  windows.append(box.element);
  return { box, answers, windows };
}

const control = (box: ResurrectionConfirm, id: string) =>
  box.window.frame.element.querySelector<HTMLElement>(`[data-control="${id}"]`)!;
const rectOf = (element: HTMLElement) =>
  [element.style.left, element.style.top, element.style.width, element.style.height];

describe('ResurrectionConfirm (CWndResurrectionConfirm)', () => {
  it('is APP_RESURRECTION: 288 x 144, its title, no close button, the two lines and Yes / No where resdata.inc has them', () => {
    const { box } = confirmOn();
    box.open();
    const element = box.window.frame.element;
    expect(element.classList.contains('hud-resurrection-confirm')).toBe(true);
    expect([element.style.width, element.style.height]).toEqual(['288px', '144px']);
    expect(element.querySelector('.hud-window-title')!.textContent).toBe('Resurrection Confirm Window');
    // m_wndTitleBar.SetVisible( FALSE ) (WndField.cpp:12787): no close button
    expect(element.querySelector('.hud-window-close')).toBeNull();
    expect(rectOf(control(box, 'WIDC_STATIC1'))).toEqual(['22px', '18px', '228px', '20px']);
    expect(control(box, 'WIDC_STATIC1').textContent).toBe('Another player is trying to resurrect you.');
    expect(rectOf(control(box, 'WIDC_STATIC2'))).toEqual(['78px', '40px', '108px', '20px']);
    expect(control(box, 'WIDC_STATIC2').textContent).toBe('Do you want to be resurrected?');
    const yes = box.window.button('WIDC_BUTTON1'), no = box.window.button('WIDC_BUTTON2');
    expect([...rectOf(yes), yes.getAttribute('aria-label'), yes.style.backgroundImage])
      .toEqual(['44px', '68px', '72px', '20px', 'Yes', 'url("/assets/ui/buttyes.png")']);
    expect([...rectOf(no), no.getAttribute('aria-label'), no.style.backgroundImage])
      .toEqual(['160px', '68px', '72px', '20px', 'No', 'url("/assets/ui/buttno.png")']);
  });

  it('opens across the middle, 70 px down, on a modal backdrop; once (OnResurrectionMessage: m_pWndResurrectionConfirm == NULL)', () => {
    const { box } = confirmOn(800);
    expect([box.isOpen, box.modal.isShown, box.element.hidden]).toEqual([false, false, true]);
    box.play([{ kind: 'resurrectionAsked' }]);
    const element = box.window.frame.element;
    expect([element.style.left, element.style.top]).toEqual(['256px', '70px']); // (800 - 288) / 2
    expect([box.isOpen, box.modal.isShown, box.element.classList.contains('hud-modal')]).toEqual([true, true, true]);
    box.play([{ kind: 'resurrectionAsked' }]);
    expect(box.isOpen).toBe(true);
  });

  it('Yes sends RESURRECTION_OK once and closes; No sends RESURRECTION_CANCEL', () => {
    const { box, answers } = confirmOn();
    box.open();
    box.window.button('WIDC_BUTTON1').click();
    box.window.button('WIDC_BUTTON1').click();
    expect([answers, box.isOpen, box.modal.isShown]).toEqual([[true], false, false]);
    box.open();
    box.window.button('WIDC_BUTTON2').click();
    expect([answers, box.isOpen]).toEqual([[true, false], false]);
  });

  it('a revival of any kind closes it with no answer (OnRevival*, DPClient.cpp:3496-3544); other events leave it', () => {
    const { box, answers } = confirmOn();
    box.play([{ kind: 'resurrectionAsked' }, { kind: 'refilled' }, { kind: 'died' }]);
    expect(box.isOpen).toBe(true);
    box.play([{ kind: 'revived' }]);
    expect([box.isOpen, answers]).toEqual([false, []]);
    box.play([{ kind: 'resurrectionAsked' }]);
    box.play([{ kind: 'revived', resurrection: true }]);
    expect([box.isOpen, answers]).toEqual([false, []]);
  });

  it('is modal: no key reaches the game, Escape does not close it', () => {
    const { box } = confirmOn();
    const heard: string[] = [];
    const listen = (event: KeyboardEvent) => void heard.push(event.key);
    window.addEventListener('keydown', listen);
    box.open();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', code: 'KeyH', bubbles: true }));
    expect([heard, box.isOpen]).toEqual([[], true]);
    box.window.button('WIDC_BUTTON2').click();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', code: 'KeyH', bubbles: true }));
    expect(heard).toEqual(['h']);
    window.removeEventListener('keydown', listen);
  });

  it('stands over the open revive window: put after it in the layer, both backdrops shown, its own on top', () => {
    const { box, windows } = confirmOn();
    const revive = new ReviveWindow(art, new Map(), () => {});
    windows.prepend(revive.element);
    revive.play([{ kind: 'died' }]);
    box.play([{ kind: 'resurrectionAsked' }]);
    expect([revive.modal.isShown, box.modal.isShown]).toEqual([true, true]);
    expect([...windows.children].indexOf(box.element)).toBeGreaterThan([...windows.children].indexOf(revive.element));
    // Yes: the World's RESURRECTION then closes the revive window too
    box.window.button('WIDC_BUTTON1').click();
    revive.play([{ kind: 'revived', resurrection: true }]);
    expect([revive.isOpen, box.isOpen]).toEqual([false, false]);
    revive.dispose();
  });

  it('dispose takes it off its layer with no answer (a world change)', () => {
    const { box, answers, windows } = confirmOn();
    box.open();
    box.dispose();
    expect([windows.contains(box.element), answers]).toEqual([false, []]);
  });
});
