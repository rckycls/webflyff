import { describe, expect, it } from 'vitest';
import { JOYSTICK_LOCK_AT, JOYSTICK_RADIUS, Joystick, joystickIntent } from '../src/input/joystick';
import { KeyboardInput, NO_INTENT, combineIntents } from '../src/input/keyboard';

function key(type: 'keydown' | 'keyup', code: string): Event {
  return Object.assign(new Event(type), { code });
}

describe('KeyboardInput', () => {
  it('forgets the presses no one took, and prevents the default of the keys asked (Piece 7 M5)', () => {
    const target = new EventTarget();
    const keyboard = new KeyboardInput(target);
    target.dispatchEvent(key('keydown', 'KeyX'));
    keyboard.clearPressed();
    expect(keyboard.takePressed('KeyX')).toBe(false);
    keyboard.preventDefault = (code) => code === 'Tab';
    const cancelable = (code: string): Event => Object.assign(new Event('keydown', { cancelable: true }), { code });
    const tab = cancelable('Tab');
    target.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
    const z = cancelable('KeyZ');
    target.dispatchEvent(z);
    expect(z.defaultPrevented).toBe(false);
    keyboard.dispose();
  });

  it('tells a key held, and a press once (Piece 7 M5)', () => {
    const target = new EventTarget();
    const keyboard = new KeyboardInput(target);
    target.dispatchEvent(key('keydown', 'KeyX'));
    target.dispatchEvent(key('keydown', 'KeyX')); // the key's repeat
    expect(keyboard.held('KeyX')).toBe(true);
    expect(keyboard.takePressed('KeyX')).toBe(true);
    expect(keyboard.takePressed('KeyX')).toBe(false);
    target.dispatchEvent(key('keyup', 'KeyX'));
    expect(keyboard.held('KeyX')).toBe(false);
    target.dispatchEvent(key('keydown', 'KeyX'));
    expect(keyboard.takePressed('KeyX')).toBe(true);
    keyboard.dispose();
  });

  it('can reserve arrows for camera control while WASD still moves', () => {
    const target = new EventTarget();
    const keyboard = new KeyboardInput(target, { arrows: false });
    target.dispatchEvent(key('keydown', 'ArrowUp'));
    target.dispatchEvent(key('keydown', 'ArrowRight'));
    expect(keyboard.intent()).toEqual(NO_INTENT);
    target.dispatchEvent(key('keydown', 'KeyW'));
    expect(keyboard.intent().forward).toBe(1);
    keyboard.dispose();
  });
  it('latches Space once per press and clears it on focus loss', () => {
    const target = new EventTarget();
    const keyboard = new KeyboardInput(target);
    target.dispatchEvent(key('keydown', 'Space'));
    expect(keyboard.takeJump()).toBe(true);
    target.dispatchEvent(key('keydown', 'Space'));
    expect(keyboard.takeJump()).toBe(false);
    target.dispatchEvent(key('keyup', 'Space'));
    target.dispatchEvent(key('keydown', 'Space'));
    target.dispatchEvent(new Event('blur'));
    expect(keyboard.takeJump()).toBe(false);
    keyboard.dispose();
  });
  it('maps WASD and the arrows to forward and turn, Shift to run', () => {
    const target = new EventTarget();
    const keyboard = new KeyboardInput(target);
    expect(keyboard.intent()).toEqual({ forward: 0, turn: 0, run: false });

    target.dispatchEvent(key('keydown', 'KeyW'));
    target.dispatchEvent(key('keydown', 'KeyD'));
    expect(keyboard.intent()).toEqual({ forward: 1, turn: 1, run: false });

    target.dispatchEvent(key('keydown', 'ShiftLeft'));
    expect(keyboard.intent().run).toBe(true);

    target.dispatchEvent(key('keyup', 'KeyW'));
    target.dispatchEvent(key('keyup', 'KeyD'));
    target.dispatchEvent(key('keydown', 'ArrowDown'));
    target.dispatchEvent(key('keydown', 'ArrowLeft'));
    expect(keyboard.intent()).toEqual({ forward: -1, turn: -1, run: true });

    target.dispatchEvent(key('keydown', 'KeyS'));
    target.dispatchEvent(key('keydown', 'KeyW'));
    expect(keyboard.intent().forward).toBe(0);
  });

  it('lets go of every key when the window loses focus', () => {
    const target = new EventTarget();
    const keyboard = new KeyboardInput(target);
    target.dispatchEvent(key('keydown', 'KeyW'));
    target.dispatchEvent(new Event('blur'));
    expect(keyboard.intent()).toEqual({ forward: 0, turn: 0, run: false });
  });

  it('lets go of every key on reset', () => {
    const target = new EventTarget();
    const keyboard = new KeyboardInput(target);
    target.dispatchEvent(key('keydown', 'KeyW'));
    target.dispatchEvent(key('keydown', 'ShiftLeft'));
    keyboard.reset();
    expect(keyboard.intent()).toEqual({ forward: 0, turn: 0, run: false });
  });

  it('stops listening on dispose', () => {
    const target = new EventTarget();
    const keyboard = new KeyboardInput(target);
    keyboard.dispose();
    target.dispatchEvent(key('keydown', 'KeyW'));
    expect(keyboard.intent().forward).toBe(0);
  });
});

describe('joystickIntent', () => {
  it('has a 120 px base', () => {
    expect(JOYSTICK_RADIUS * 2).toBe(120);
  });

  it('pushes forward when the knob goes up, turns with left and right', () => {
    const intent = joystickIntent(0, -30);
    expect(intent.forward).toBeCloseTo(0.5);
    expect(intent.turn).toBeCloseTo(0);
    expect(intent.run).toBe(false);
    expect(joystickIntent(30, 0).turn).toBeCloseTo(0.5);
  });

  it('runs at full push, and clamps beyond the base', () => {
    const full = joystickIntent(0, -JOYSTICK_RADIUS);
    expect(full).toEqual({ forward: 1, turn: 0, run: true });
    const beyond = joystickIntent(300, -400);
    expect(beyond.forward).toBeCloseTo(0.8);
    expect(beyond.turn).toBeCloseTo(0.6);
    expect(beyond.run).toBe(true);
  });

  it('ignores a small push (dead zone)', () => {
    expect(joystickIntent(3, -4)).toEqual({ forward: 0, turn: 0, run: false });
  });

  it('keeps running down to 0.85 of the radius once it runs, so a thumb at the edge does not switch every frame', () => {
    const running = joystickIntent(0, -58); // 0.97: runs
    expect(running.run).toBe(true);
    expect(joystickIntent(0, -56).run).toBe(false); // 0.93, from walking: still walks
    expect(joystickIntent(0, -56, running).run).toBe(true); // from running: still runs
    expect(joystickIntent(0, -52, running).run).toBe(true);
    expect(joystickIntent(0, -50, running).run).toBe(false); // 0.83: walks again
  });

  it('keeps pushing down to 0.10 of the radius once it pushes, so a thumb at the dead zone\'s edge does not start and stop', () => {
    const pushing = joystickIntent(0, -10); // 0.17: out of the dead zone
    expect(pushing.forward).toBeCloseTo(10 / 60);
    expect(joystickIntent(0, -8)).toEqual(NO_INTENT); // 0.13, from rest: inside it
    expect(joystickIntent(0, -8, pushing).forward).toBeCloseTo(8 / 60); // from a push: still pushing
    expect(joystickIntent(0, -5, pushing)).toEqual(NO_INTENT); // 0.08: let go
  });
});

/** Just enough of an element for the joystick: children, listeners, a style, a 120 px box at (0, 0), pointer capture. */
class FakeElement {
  className = '';
  readonly style: Record<string, string> = { cssText: '' };
  readonly children: FakeElement[] = [];
  readonly listeners = new Map<string, (event: unknown) => void>();
  constructor(readonly ownerDocument: FakeDocument) {}
  append(...nodes: FakeElement[]): void {
    this.children.push(...nodes);
  }
  remove(): void {}
  addEventListener(type: string, listener: (event: unknown) => void): void {
    this.listeners.set(type, listener);
  }
  removeEventListener(type: string): void {
    this.listeners.delete(type);
  }
  getBoundingClientRect(): { left: number; top: number; width: number; height: number } {
    return { left: 0, top: 0, width: 2 * JOYSTICK_RADIUS, height: 2 * JOYSTICK_RADIUS };
  }
  setPointerCapture(): void {}
}

class FakeDocument {
  /** A window whose main pointer is a finger (`coarse`) or a mouse, with listeners for the touch rule (`watchTouch`). */
  readonly defaultView: EventTarget & { matchMedia(query: string): { matches: boolean } };
  constructor(coarse = true) {
    this.defaultView = Object.assign(new EventTarget(), { matchMedia: (query: string) => ({ matches: coarse && query === '(pointer: coarse)' }) });
  }
  readonly created: FakeElement[] = [];
  createElement(): FakeElement {
    const element = new FakeElement(this);
    this.created.push(element);
    return element;
  }
}

/** A joystick on a fake page, and a finger to put on its base at a point counted from the base's centre. */
function stick() {
  const doc = new FakeDocument();
  const joystick = new Joystick(new FakeElement(doc) as unknown as HTMLElement);
  const [base, knob] = doc.created as [FakeElement, FakeElement];
  const finger = (type: string, dx: number, dy: number, pointerId = 1): void => {
    base.listeners.get(type)!({
      pointerId, pointerType: 'touch', clientX: JOYSTICK_RADIUS + dx, clientY: JOYSTICK_RADIUS + dy, preventDefault() {},
    });
  };
  return { joystick, knob, finger };
}

describe('Joystick', () => {
  it('follows the finger, remembers that it ran, and lets go when the finger lifts', () => {
    const { joystick, knob, finger } = stick();
    finger('pointerdown', 0, -30);
    expect(joystick.intent().forward).toBeCloseTo(0.5);
    finger('pointermove', 0, -58);
    expect(joystick.intent().run).toBe(true);
    finger('pointermove', 0, -56);
    expect(joystick.intent().run).toBe(true);
    expect(knob.style.transform).toBe('translate(0px,-56px)');
    finger('pointerup', 0, -56);
    expect(joystick.intent()).toEqual(NO_INTENT);
    expect(knob.style.transform).toBe('');
  });

  it('stands 56 px above the bottom, or where its owner says (above a task bar, out of a safe area)', () => {
    const doc = new FakeDocument();
    new Joystick(new FakeElement(doc) as unknown as HTMLElement);
    expect(doc.created[0]!.style.cssText).toContain('bottom:56px;');
    const raised = new FakeDocument();
    new Joystick(new FakeElement(raised) as unknown as HTMLElement, { bottom: 'calc(env(safe-area-inset-bottom, 0px) + 56px)' });
    expect(raised.created[0]!.style.cssText).toContain('bottom:calc(env(safe-area-inset-bottom, 0px) + 56px);');
  });

  it('shows where the main pointer is a finger, and elsewhere from the first touch on (the touch rule, watchTouch)', () => {
    const phone = new FakeDocument(true);
    new Joystick(new FakeElement(phone) as unknown as HTMLElement);
    expect(phone.created[0]!.style.cssText).toContain('display:block;');
    const pc = new FakeDocument(false);
    const joystick = new Joystick(new FakeElement(pc) as unknown as HTMLElement);
    const base = pc.created[0]!;
    expect(base.style.cssText).toContain('display:none;');
    pc.defaultView.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerType: 'mouse' }));
    expect(base.style.display).toBeUndefined();
    pc.defaultView.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerType: 'touch' }));
    expect(base.style.display).toBe('block');
    joystick.dispose();
  });

  it('reset lets go of a push whose finger never lifted, and that finger moves it no more', () => {
    const { joystick, knob, finger } = stick();
    finger('pointerdown', 0, -50);
    expect(joystick.intent().forward).toBeGreaterThan(0);
    joystick.reset();
    expect(joystick.intent()).toEqual(NO_INTENT);
    expect(knob.style.transform).toBe('');
    finger('pointermove', 0, -50);
    expect(joystick.intent()).toEqual(NO_INTENT);
    // a new touch works as before
    finger('pointerdown', 0, -30, 2);
    expect(joystick.intent().forward).toBeCloseTo(0.5);
  });
});

/**
 * custom (owner 2026-12-28): the game's floating stick with its run lock, on a fake 800 x 360 page: `finger` touches the
 * page at a point, and `lock` is the page's own lock (the auto-run), which the page may end by itself.
 */
function lockStick(options: { available?: boolean } = {}) {
  const doc = new FakeDocument();
  const container = new FakeElement(doc);
  Object.assign(container, {
    classList: { contains: () => false },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 360 }),
  });
  const lock = { locked: false, on: () => lock.locked, set: (on: boolean) => { lock.locked = on; }, available: () => options.available ?? true };
  const joystick = new Joystick(container as unknown as HTMLElement, { floating: true, lock });
  const [base, knob, mark] = doc.created as [FakeElement, FakeElement, FakeElement];
  Object.assign(base, {
    getBoundingClientRect: () => ({ left: parseFloat(base.style.left!), top: parseFloat(base.style.top!), width: 120, height: 120 }),
  });
  /** Sends a touch to the page; true when the world under it never sees it. */
  const finger = (type: string, x: number, y: number, pointerId = 1): boolean => {
    let stopped = false;
    container.listeners.get(type)!({
      type, pointerId, pointerType: 'touch', clientX: x, clientY: y, target: { tagName: 'CANVAS' },
      preventDefault() {}, stopPropagation() { stopped = true; },
    });
    return stopped;
  };
  /** The thumb down at (120, 220), pushed up onto the lock and lifted there. */
  const lockIt = (): void => {
    finger('pointerdown', 120, 220);
    finger('pointermove', 120, 170);
    finger('pointermove', 122, 220 - JOYSTICK_LOCK_AT);
    finger('pointerup', 122, 220 - JOYSTICK_LOCK_AT);
  };
  return { joystick, base, knob, mark, lock, finger, lockIt };
}

describe('Joystick: the run lock (custom, owner 2026-12-28)', () => {
  it('a push lifted on the lock goes on running straight ahead, the stick staying on the screen', () => {
    const { joystick, base, lock, lockIt } = lockStick();
    lockIt();
    expect(lock.locked).toBe(true);
    expect(joystick.locked).toBe(true);
    expect(joystick.intent()).toEqual({ forward: 1, turn: 0, run: true });
    expect(base.style.display).toBe('block');
  });

  it('a push lifted anywhere else stops, a full push up included', () => {
    for (const [x, y] of [[120, 160], [120, 145], [190, 220 - JOYSTICK_LOCK_AT], [120, 330]] as const) {
      const { joystick, base, lock, finger } = lockStick();
      finger('pointerdown', 120, 220);
      finger('pointermove', x, y);
      finger('pointerup', x, y);
      expect(lock.locked, `lifted at ${x}, ${y}`).toBe(false);
      expect(joystick.intent()).toEqual(NO_INTENT);
      expect(base.style.display).toBe('none');
    }
  });

  it('a finger the browser takes away on the lock does not lock', () => {
    const { joystick, lock, finger } = lockStick();
    finger('pointerdown', 120, 220);
    finger('pointermove', 120, 220 - JOYSTICK_LOCK_AT);
    finger('pointercancel', 120, 220 - JOYSTICK_LOCK_AT);
    expect(lock.locked).toBe(false);
    expect(joystick.intent()).toEqual(NO_INTENT);
  });

  it('a touch on the locked stick stops the run, and the world under it never sees the tap', () => {
    const { joystick, base, lock, finger, lockIt } = lockStick();
    lockIt();
    expect(finger('pointerdown', 130, 230, 2)).toBe(true);
    expect(lock.locked).toBe(false);
    expect(joystick.intent()).toEqual(NO_INTENT);
    finger('pointerup', 130, 230, 2);
    expect(joystick.intent()).toEqual(NO_INTENT);
    expect(base.style.display).toBe('none');
  });

  it('a touch elsewhere on the stick\'s side stops the run too, and is the world\'s to see; dragged on, it steers', () => {
    const { joystick, lock, finger, lockIt } = lockStick();
    lockIt();
    expect(finger('pointerdown', 260, 120, 2)).toBe(false);
    expect(lock.locked).toBe(false);
    finger('pointermove', 320, 120, 2);
    expect(joystick.intent()).toEqual({ forward: 0, turn: 1, run: true });
  });

  it('a touch on the camera\'s side leaves the run alone', () => {
    const { joystick, lock, finger, lockIt } = lockStick();
    lockIt();
    finger('pointerdown', 600, 150, 2);
    expect(lock.locked).toBe(true);
    expect(joystick.intent().forward).toBe(1);
  });

  it('the page ending the lock (a tap on the ground, an attack, a death) puts the stick away', () => {
    const { joystick, base, lock, lockIt } = lockStick();
    lockIt();
    lock.locked = false;
    expect(joystick.intent()).toEqual(NO_INTENT);
    expect(joystick.locked).toBe(false);
    expect(base.style.display).toBe('none');
  });

  it('reset lets go of a finger, not of the lock', () => {
    const { joystick, base, lock, lockIt } = lockStick();
    lockIt();
    joystick.reset();
    expect(joystick.intent().forward).toBe(1);
    expect(base.style.display).toBe('block');
    lock.locked = false;
    joystick.reset();
    expect(base.style.display).toBe('none');
  });

  it('shows no lock where it cannot be reached or used: too near the top, or while flying', () => {
    const { mark, lock, finger } = lockStick();
    finger('pointerdown', 120, 100);
    finger('pointermove', 120, 60);
    expect(mark.style.display).toBe('none');
    finger('pointermove', 120, 0);
    finger('pointerup', 120, 0);
    expect(lock.locked).toBe(false);
    const flying = lockStick({ available: false });
    flying.lockIt();
    expect(flying.mark.style.display).toBe('none');
    expect(flying.lock.locked).toBe(false);
    const ground = lockStick();
    ground.finger('pointerdown', 120, 220);
    expect(ground.mark.style.display).toBe('none'); // a tap shows none
    ground.finger('pointermove', 120, 200);
    expect(ground.mark.style.display).toBe('block');
  });
});

describe('combineIntents', () => {
  it('adds the inputs up, clamped, and runs if any says run', () => {
    expect(
      combineIntents({ forward: 1, turn: 0, run: false }, { forward: 0.5, turn: -0.25, run: true }),
    ).toEqual({ forward: 1, turn: -0.25, run: true });
  });
});
