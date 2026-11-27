// The phone's flight buttons. Piece 7 M5 (Decision 4) had a held Accelerate in Jump's place; 2026-11-28 (owner, "flying
// on the phone is hard"): the stick's push flies now, and held Climb and Dive take Jump's and the Action Slot button's
// places, with Turbo (a toggle, as X) and Land (the worn ride used) beside them, each a drawn icon (`icons/flight_*.svg`).
// Attack and the quick slots stay. They are `AttackButton`s, so they show by the same touch rule, and their group shows
// only while flying.

import { AttackButton } from './attackButton';

export interface FlightButtonActions {
  /** Climb pressed (true) or let go (false): the nose up, as W on the PC. */
  climb(held: boolean): void;
  /** Dive pressed (true) or let go (false): the nose down, as S on the PC. */
  dive(held: boolean): void;
  turbo(): void;
  land(): void;
}

export class FlightButtons {
  readonly element: HTMLDivElement;
  private readonly climb: AttackButton;
  private readonly dive: AttackButton;
  private readonly turbo: AttackButton;
  private readonly land: AttackButton;

  constructor(doc: Document, actions: FlightButtonActions) {
    const element = doc.createElement('div');
    element.className = 'hud-flight';
    element.hidden = true;
    const make = (name: string, label: string, onPress: () => void, onRelease?: () => void): AttackButton => {
      const button = new AttackButton(onPress, doc, { label, className: `hud-flight-button hud-flight-${name}`, onRelease });
      button.element.dataset.flight = name;
      element.append(button.element);
      return button;
    };
    this.climb = make('climb', 'Climb', () => actions.climb(true), () => actions.climb(false));
    this.dive = make('dive', 'Dive', () => actions.dive(true), () => actions.dive(false));
    this.turbo = make('turbo', 'Turbo', () => actions.turbo());
    this.land = make('land', 'Land', () => actions.land());
    this.element = element;
  }

  /** Whether the touch rule shows the buttons (a finger plays): the phone's flight, with its level nose. */
  get touch(): boolean {
    return !this.land.element.hidden;
  }

  /** Shown while the own mover flies; Turbo is enabled while the turbo has fuel (`m_tmAccFuel > 0`). */
  update(flying: boolean, turboAvailable: boolean): void {
    if (this.element.hidden === flying) this.element.hidden = !flying;
    this.climb.update(flying);
    this.dive.update(flying);
    this.land.update(flying);
    this.turbo.update(flying && turboAvailable);
  }

  dispose(): void {
    this.climb.dispose();
    this.dive.dispose();
    this.turbo.dispose();
    this.land.dispose();
    this.element.remove();
  }
}
