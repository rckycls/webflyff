// custom (owner 2026-12-25, Photo Mode): the mode itself: on and off, the camera's views and its way back, the three
// switches, the one-picture-at-a-time Capture and the phone's Back button. It knows nothing of the page: the world screen
// is its `PhotoHost` (it hides the screen, makes the picture, says the lines).
//
// The camera is the game's own (`BackCamera`), posed through its three numbers (photoViews.ts). Entering keeps the pose the
// player had; Reset and leaving swing back to it.
//
// The phone's Back button: entering puts one entry in the page's history, and going back to before it (`popstate`) leaves
// Photo Mode in place of the page. Left another way (Exit, Esc, a hit), Photo Mode takes its entry out again.

import { PHOTO_LINE } from './photoCapture';
import { PoseEase, viewPose } from './photoViews';
import type { CameraPose, PhotoView } from './photoViews';

/** What Photo Mode turns of `BackCamera`. */
export interface PhotoCamera {
  heading: number | null;
  rotY: number;
  zoom: number;
  /** The wheel, positive in (`BackCamera.wheel`): the zoom buttons, inside the wheel's own limits. */
  wheel(notches: number): void;
}

/** The page's history, as far as the Back button needs it. */
export interface PhotoHistory {
  readonly state: unknown;
  pushState(data: unknown, unused: string): void;
  back(): void;
}

/** The switches: whether the picture shows the other players, the name tags and the watermark. */
export interface PhotoOptions {
  players: boolean;
  names: boolean;
  watermark: boolean;
}
export type PhotoOption = keyof PhotoOptions;

export interface PhotoHost {
  /** The game's camera now (the world screen makes a new one at each world). */
  camera(): PhotoCamera;
  /** The wheel's farthest zoom (7, or 15 with Zoom Limit off). */
  zoomMax(): number;
  /** The own character's FlyFF angle. */
  ownAngle(): number;
  /** Why Photo Mode cannot open now (flying, dead, Auto Play), or null. */
  refusal(): string | null;
  /** Said when it cannot open (the game's message lines). */
  refuse(line: string): void;
  /** Photo Mode went on or off: the screen hides or shows, the controls let go. */
  shown(on: boolean): void;
  /** Makes the picture of the next frame and saves it; the line to say ('' for none). */
  takePicture(watermark: boolean): Promise<string>;
  /** The Capture button locks and unlocks; the flash; a line by the toolbar. */
  busy(on: boolean): void;
  flash(): void;
  say(line: string): void;
  /** A switch was turned. */
  optionChanged(option: PhotoOption, on: boolean): void;
  /** The page's history and its `popstate`; null where there is none (the tests). */
  history: PhotoHistory | null;
  onBack(handler: () => void): () => void;
  /** Resolves after `ms`: a Capture's shortest lock. */
  wait(ms: number): Promise<void>;
}

/** The history entry's mark. */
const ENTRY = { photoMode: true } as const;
const isEntry = (state: unknown): boolean => typeof state === 'object' && state !== null && (state as { photoMode?: unknown }).photoMode === true;

/** Capture stays locked this long at least: a double tap or a double click saves one picture. */
export const CAPTURE_LOCK_MS = 800;
/** A zoom button's press: two notches of the wheel (1 of `m_fZoom`). */
const ZOOM_NOTCHES = 2;
/** The swing back to the player's own camera on leaving: a third of a second. */
const LEAVE_STEPS = 20;

export class PhotoMode {
  private on_ = false;
  private busy_ = false;
  /** The switches, kept while the page is open. The watermark is on from the start (owner 2026-12-25). */
  readonly options: PhotoOptions = { players: true, names: true, watermark: true };
  /** The camera the player had on entering. */
  private kept: CameraPose | null = null;
  private readonly ease = new PoseEase();
  /** Photo Mode's entry is in the page's history. */
  private pushed = false;
  /** The `popstate` of Photo Mode's own `back()` is on its way. */
  private ownBack = false;
  private stopBack: (() => void) | null = null;

  constructor(private readonly host: PhotoHost) {}

  get on(): boolean { return this.on_; }
  get busy(): boolean { return this.busy_; }
  /** While on with Players off: the other players are not drawn. */
  get hidesPlayers(): boolean { return this.on_ && !this.options.players; }
  /** While on with Names off: no name tag is drawn. */
  get hidesNames(): boolean { return this.on_ && !this.options.names; }

  private pose(): CameraPose {
    const camera = this.host.camera();
    return { heading: camera.heading ?? Math.PI - (this.host.ownAngle() * Math.PI) / 180, rotY: camera.rotY, zoom: camera.zoom };
  }

  private apply(pose: CameraPose): void {
    const camera = this.host.camera();
    camera.heading = pose.heading;
    camera.rotY = pose.rotY;
    camera.zoom = pose.zoom;
  }

  /** Opens Photo Mode; false (and a line said) when it cannot open now, or is open. */
  enter(): boolean {
    if (this.on_) return false;
    const refusal = this.host.refusal();
    if (refusal !== null) {
      this.host.refuse(refusal);
      return false;
    }
    this.ease.cancel();
    this.kept = this.pose();
    this.on_ = true;
    this.host.shown(true);
    const history = this.host.history;
    // (opened again before the last leaving's own `back()` came through: no new entry, which that `back()` would strand)
    if (history !== null && !this.ownBack) {
      this.stopBack?.();
      this.stopBack = this.host.onBack(this.onBack);
      try {
        history.pushState(ENTRY, '');
        this.pushed = true;
      } catch { /* a page that may not write its history: the Back button leaves the page, as before */ }
    }
    return true;
  }

  /**
   * Leaves Photo Mode: the screen shows again and the camera swings back to the player's own (`instant`: at once, for a
   * world that is going away).
   */
  exit(instant = false): void {
    if (!this.on_) return;
    this.on_ = false;
    const kept = this.kept;
    this.kept = null;
    if (kept !== null) {
      if (instant) {
        this.ease.cancel();
        this.apply(kept);
      } else this.ease.start(this.pose(), kept, LEAVE_STEPS);
    }
    this.host.shown(false);
    const history = this.host.history;
    if (this.pushed && history !== null && isEntry(history.state)) {
      // still Photo Mode's entry on top: taken out, and its own `popstate` is not the player's Back
      this.ownBack = true;
      history.back();
    } else {
      this.stopBack?.();
      this.stopBack = null;
    }
    this.pushed = false;
  }

  private readonly onBack = (): void => {
    if (this.ownBack) {
      this.ownBack = false;
      if (!this.on_) {
        this.stopBack?.();
        this.stopBack = null;
      }
      return;
    }
    // the player's Back: the entry is gone already
    this.pushed = false;
    this.exit();
  };

  /** A view button: the camera swings there. */
  view(view: PhotoView): void {
    if (!this.on_) return;
    const now = this.pose();
    this.ease.start(now, viewPose(view, this.host.ownAngle(), now, this.host.zoomMax()));
  }

  /** Reset: the camera the player had on entering. */
  reset(): void {
    if (!this.on_ || this.kept === null) return;
    this.ease.start(this.pose(), this.kept);
  }

  /** A zoom button: in (1) or out (-1), inside the wheel's limits. */
  zoom(direction: 1 | -1): void {
    if (!this.on_) return;
    this.ease.cancel();
    this.host.camera().wheel(direction * ZOOM_NOTCHES);
  }

  /** The player's own drag, wheel or pinch took the camera: a swing ends where it is. */
  manual(): void {
    this.ease.cancel();
  }

  /** One rules step: the swing's (also the one back after leaving). */
  step(): void {
    const pose = this.ease.step();
    if (pose !== null) this.apply(pose);
  }

  /** Turns a switch. */
  toggle(option: PhotoOption): void {
    this.options[option] = !this.options[option];
    this.host.optionChanged(option, this.options[option]);
  }

  /** Capture: one picture; a press while one is being made or saved does nothing. */
  async capture(): Promise<void> {
    if (!this.on_ || this.busy_) return;
    this.busy_ = true;
    this.host.busy(true);
    this.host.flash();
    let line: string;
    const lock = this.host.wait(CAPTURE_LOCK_MS);
    try {
      line = await this.host.takePicture(this.options.watermark);
    } catch (error) {
      console.warn('Photo Mode:', error);
      line = PHOTO_LINE.failed;
    }
    if (line !== '') this.host.say(line);
    await lock;
    this.busy_ = false;
    this.host.busy(false);
  }

  /** The world screen ends: out at once, and the history's listener goes. */
  dispose(): void {
    this.exit(true);
    this.ease.cancel();
    this.stopBack?.();
    this.stopBack = null;
    this.ownBack = false;
  }
}
