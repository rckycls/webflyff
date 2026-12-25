// custom (owner 2026-12-25, Photo Mode): the mode: on and off, the views, the switches, one picture a Capture, the Back button.

import { describe, expect, it, vi } from 'vitest';
import { PHOTO_LINE } from '../src/world/photo/photoCapture';
import { CAPTURE_LOCK_MS, PhotoMode } from '../src/world/photo/photoMode';
import type { PhotoCamera, PhotoHistory, PhotoHost } from '../src/world/photo/photoMode';
import { SWING_STEPS } from '../src/world/photo/photoViews';

/** A page's history: entries, and `back()` that tells its listeners later, as a browser does. */
class FakeHistory implements PhotoHistory {
  entries: unknown[] = [null];
  listeners = new Set<() => void>();
  private pending = 0;
  get state(): unknown { return this.entries[this.entries.length - 1]; }
  pushState(data: unknown): void { this.entries.push(data); }
  back(): void { this.pending++; }
  /** The browser gets round to the `back()`s asked (or the player presses Back: `pressed`). */
  settle(pressed = false): void {
    const count = this.pending + (pressed ? 1 : 0);
    this.pending = 0;
    for (let i = 0; i < count; i++) {
      if (this.entries.length > 1) this.entries.pop();
      for (const listener of [...this.listeners]) listener();
    }
  }
}

function rig(over: Partial<PhotoHost> = {}) {
  const wheel = vi.fn<(notches: number) => void>();
  const camera: PhotoCamera = { heading: 1, rotY: -12, zoom: 6, wheel };
  const history = new FakeHistory();
  const waits: Array<() => void> = [];
  const pictures: Array<{ resolve: (line: string) => void; reject: (error: Error) => void }> = [];
  const said: string[] = [];
  const host = {
    camera: () => camera,
    zoomMax: () => 7,
    ownAngle: () => 0,
    refusal: vi.fn((): string | null => null),
    refuse: vi.fn(),
    shown: vi.fn(),
    takePicture: vi.fn((_watermark: boolean) => new Promise<string>((resolve, reject) => { pictures.push({ resolve, reject }); })),
    busy: vi.fn(),
    flash: vi.fn(),
    say: (line: string) => { said.push(line); },
    optionChanged: vi.fn(),
    history,
    onBack: (handler: () => void) => {
      history.listeners.add(handler);
      return () => { history.listeners.delete(handler); };
    },
    wait: (_ms: number) => new Promise<void>((resolve) => { waits.push(resolve); }),
  } satisfies PhotoHost;
  const mode = new PhotoMode({ ...host, ...over });
  const steps = (count: number): void => { for (let i = 0; i < count; i++) mode.step(); };
  const settle = async (): Promise<void> => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
  return { mode, host, camera, wheel, history, waits, pictures, said, steps, settle };
}

describe('PhotoMode', () => {
  it('opens with the players, the names and the watermark shown', () => {
    const { mode, host } = rig();
    expect(mode.options).toEqual({ players: true, names: true, watermark: true });
    expect(mode.enter()).toBe(true);
    expect(mode.on).toBe(true);
    expect(host.shown).toHaveBeenCalledExactlyOnceWith(true);
    expect(mode.hidesPlayers).toBe(false);
    expect(mode.hidesNames).toBe(false);
    expect(mode.enter()).toBe(false); // already open
  });

  it('does not open while it may not, and says why', () => {
    const { mode, host } = rig();
    host.refusal.mockReturnValue('Land first to use Photo Mode.');
    expect(mode.enter()).toBe(false);
    expect(mode.on).toBe(false);
    expect(host.refuse).toHaveBeenCalledExactlyOnceWith('Land first to use Photo Mode.');
    expect(host.shown).not.toHaveBeenCalled();
  });

  it('swings to a view, and back to the player\'s own camera on Reset and on leaving', () => {
    const { mode, camera, steps } = rig();
    mode.enter();
    mode.view('front');
    steps(SWING_STEPS);
    expect(camera.heading).toBeCloseTo(0, 10); // behind is pi (angle 0): the front is 0, the short way from 1
    expect(camera.rotY + camera.zoom * 4).toBe(10);
    mode.reset();
    steps(SWING_STEPS);
    expect(camera).toMatchObject({ heading: 1, rotY: -12, zoom: 6 });
    mode.view('drone');
    steps(SWING_STEPS);
    expect(camera.zoom).toBe(7);
    mode.exit();
    expect(mode.on).toBe(false);
    steps(SWING_STEPS);
    expect(camera).toMatchObject({ heading: 1, rotY: -12, zoom: 6 });
  });

  it('puts the camera back at once when the world goes away', () => {
    const { mode, camera, steps } = rig();
    mode.enter();
    mode.view('left');
    steps(SWING_STEPS);
    mode.dispose();
    expect(camera).toMatchObject({ heading: 1, rotY: -12, zoom: 6 });
  });

  it('lets the newest input win: a second view, and the player\'s own drag', () => {
    const { mode, camera, steps } = rig();
    mode.enter();
    mode.view('front');
    steps(5);
    mode.view('back');
    steps(SWING_STEPS);
    expect(camera.heading).toBeCloseTo(Math.PI, 10);
    mode.view('front');
    steps(5);
    const at = camera.heading;
    mode.manual(); // a drag: the swing ends where it is
    steps(SWING_STEPS);
    expect(camera.heading).toBe(at);
  });

  it('zooms by the wheel, inside its limits, and ends a swing', () => {
    const { mode, camera, wheel, steps } = rig();
    mode.zoom(1);
    expect(wheel).not.toHaveBeenCalled(); // not open
    mode.enter();
    mode.view('front');
    steps(3);
    const at = camera.heading;
    mode.zoom(1);
    mode.zoom(-1);
    expect(wheel.mock.calls).toEqual([[2], [-2]]);
    steps(SWING_STEPS);
    expect(camera.heading).toBe(at);
  });

  it('turns the switches', () => {
    const { mode, host } = rig();
    mode.enter();
    mode.toggle('players');
    mode.toggle('names');
    mode.toggle('watermark');
    expect(mode.options).toEqual({ players: false, names: false, watermark: false });
    expect(mode.hidesPlayers).toBe(true);
    expect(mode.hidesNames).toBe(true);
    expect(host.optionChanged.mock.calls).toEqual([['players', false], ['names', false], ['watermark', false]]);
    mode.exit();
    expect(mode.hidesPlayers).toBe(false); // only while open
    expect(mode.hidesNames).toBe(false);
  });

  it('saves one picture for repeated taps', async () => {
    const { mode, host, pictures, waits, said, settle } = rig();
    mode.enter();
    void mode.capture();
    void mode.capture();
    void mode.capture();
    expect(host.takePicture).toHaveBeenCalledExactlyOnceWith(true);
    expect(host.flash).toHaveBeenCalledOnce();
    expect(mode.busy).toBe(true);
    pictures[0]!.resolve(PHOTO_LINE.saved);
    await settle();
    expect(said).toEqual([PHOTO_LINE.saved]);
    // saved at once (a PC's download), the lock still holds a double click off
    expect(mode.busy).toBe(true);
    void mode.capture();
    expect(host.takePicture).toHaveBeenCalledOnce();
    waits[0]!();
    await settle();
    expect(mode.busy).toBe(false);
    expect(host.busy.mock.calls).toEqual([[true], [false]]);
    void mode.capture();
    expect(host.takePicture).toHaveBeenCalledTimes(2);
    expect(CAPTURE_LOCK_MS).toBeGreaterThanOrEqual(500);
  });

  it('says so and unlocks when the picture cannot be made', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { mode, pictures, waits, said, settle } = rig();
    mode.enter();
    void mode.capture();
    pictures[0]!.reject(new Error('the WebGL context is lost'));
    waits[0]!();
    await settle();
    expect(said).toEqual([PHOTO_LINE.failed]);
    expect(mode.busy).toBe(false);
    warn.mockRestore();
  });

  it('takes the picture without the watermark when its switch is off, and does nothing when closed', async () => {
    const { mode, host } = rig();
    void mode.capture();
    expect(host.takePicture).not.toHaveBeenCalled();
    mode.enter();
    mode.toggle('watermark');
    void mode.capture();
    expect(host.takePicture).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('leaves on the phone\'s Back button, in place of the page', () => {
    const { mode, history, host } = rig();
    mode.enter();
    expect(history.entries).toEqual([null, { photoMode: true }]);
    history.settle(true); // Back
    expect(mode.on).toBe(false);
    expect(host.shown).toHaveBeenLastCalledWith(false);
    expect(history.entries).toEqual([null]);
    expect(history.listeners.size).toBe(0);
  });

  it('takes its history entry out when left another way, so a later Back is the page\'s own', () => {
    const { mode, history } = rig();
    mode.enter();
    mode.exit();
    history.settle();
    expect(history.entries).toEqual([null]);
    expect(history.listeners.size).toBe(0);
    expect(mode.on).toBe(false);
    // and again: one entry in, one out, each time
    mode.enter();
    expect(history.entries).toEqual([null, { photoMode: true }]);
    mode.exit();
    history.settle();
    expect(history.entries).toEqual([null]);
  });

  it('opened again before its own back() came through, stays open through it', () => {
    const { mode, history } = rig();
    mode.enter();
    mode.exit();
    mode.enter();
    history.settle(); // the first leaving's own back()
    expect(mode.on).toBe(true);
    mode.exit();
    history.settle();
    expect(mode.on).toBe(false);
    expect(history.entries).toEqual([null]);
  });

  it('works on a page with no history', () => {
    const { mode } = rig({ history: null });
    expect(mode.enter()).toBe(true);
    mode.exit();
    expect(mode.on).toBe(false);
  });
});
