// 2026-11-28 (graphics-presets, custom; docs/superpowers/specs/2026-11-28-graphics-presets-design.md): a slider of a few
// steps drawn and handled as the Option window's sound sliders are (`CWndOptionGame`'s, WndOptionGame.cpp:29-52,
// :225-468): WndVolumeBar.tga stretched over the control, ButtSpin.tga 16 x 16 at `step * trunc( width / ( max + 1 ) )`;
// a press on the knob drags it one step per move toward the pointer, a press elsewhere on the bar moves it one step
// toward the press, and a focused bar takes the arrow keys. The Video page's Graphics slider (Fastest to Best Looking).
// 2026-11-28 (final review): a slider can show Custom (a setting it covers changed by hand): the knob stays where it was,
// and the step under it can be had again, by an arrow toward the end it is at or a press and let-go on the knob.

import type { UiArt } from './art';
import { themeKey } from './art';
import { place } from './button';
import type { ControlRect } from './button';

const KNOB = 16;

export interface StepSlider {
  /** The bar, with its knob, to put on the page. */
  readonly element: HTMLElement;
  /** The step shown. */
  readonly step: number;
  /** Shows `step` (kept to 0..max), without telling `onStep`; `custom`, the knob there but no step chosen (Custom). */
  show(step: number, custom?: boolean): void;
}

/**
 * A slider of steps 0..`max` at `rect`, named `name` for assistive tools; `onStep` is told each step the player moves it
 * to (not `show`'s). `option` names it in `data-option`; `valueText` is a step's name for assistive tools.
 */
export function stepSlider(
  doc: Document,
  art: Pick<UiArt, 'url'>,
  rect: ControlRect,
  options: { name: string; max: number; option: string; valueText(step: number): string; onStep(step: number): void },
): StepSlider {
  const { max } = options;
  const stepPx = Math.trunc(rect.width / (max + 1));
  const clamp = (step: number): number => Math.max(0, Math.min(max, step));
  const bar = doc.createElement('div');
  bar.className = 'hud-option-bar';
  bar.dataset.option = options.option;
  bar.tabIndex = 0;
  bar.setAttribute('role', 'slider');
  bar.setAttribute('aria-label', options.name);
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', String(max));
  place(bar, rect);
  bar.style.backgroundImage = `url(${JSON.stringify(art.url(themeKey('WndVolumeBar.tga')))})`;
  const knob = doc.createElement('span');
  knob.className = 'hud-option-knob';
  Object.assign(knob.style, {
    width: `${KNOB}px`, height: `${KNOB}px`, backgroundImage: `url(${JSON.stringify(art.url(themeKey('ButtSpin.tga')))})`,
  });
  bar.append(knob);

  let step = 0;
  let custom = false;
  let dragging = false;
  /** Whether the knob held now has moved since its press. */
  let dragged = false;
  const show = (next: number, isCustom = false): void => {
    step = clamp(next);
    custom = isCustom;
    knob.style.left = `${step * stepPx}px`;
    bar.setAttribute('aria-valuenow', String(step));
    bar.setAttribute('aria-valuetext', custom ? 'Custom' : options.valueText(step));
  };
  /** The player moved the knob to `next`: told when it is another step, or the same one out of Custom. */
  const move = (next: number): void => {
    const to = clamp(next);
    if (to === step && !custom) return;
    show(to);
    options.onStep(to);
  };
  /** The pointer's x in the bar's own pixels, whatever the HUD's scale. */
  const xOf = (event: MouseEvent): number => {
    const box = bar.getBoundingClientRect();
    return (event.clientX - box.left) * (box.width > 0 ? rect.width / box.width : 1);
  };
  bar.addEventListener('pointerdown', (event) => {
    event.stopPropagation();
    const x = xOf(event);
    const at = step * stepPx;
    if (x >= at && x < at + KNOB) {
      dragging = true;
      dragged = false;
      const pointer = (event as PointerEvent).pointerId;
      if (pointer !== undefined) bar.setPointerCapture?.(pointer);
      return;
    }
    if (x >= 0 && x < rect.width) move(step + (x > at ? 1 : -1));
  });
  bar.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const x = xOf(event);
    let next = step;
    if (x > next * stepPx + KNOB) next += 1;
    if (x < next * stepPx) next -= 1;
    if (next === step) return;
    dragged = true;
    move(next);
  });
  bar.addEventListener('pointerup', () => {
    // a press and let-go on the knob, unmoved: out of Custom, the step under it
    if (dragging && !dragged && custom) move(step);
    dragging = false;
  });
  bar.addEventListener('pointercancel', () => { dragging = false; });
  bar.addEventListener('keydown', (event) => {
    const by = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 0;
    if (by === 0) return;
    event.preventDefault();
    event.stopPropagation();
    move(step + by);
  });
  show(0);
  return {
    element: bar,
    get step() { return step; },
    show,
  };
}
