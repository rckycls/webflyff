// custom (owner 2026-12-25, Photo Mode): the camera views of Photo Mode and the swing between them. A FlyffWeb feature with
// no Neuz counterpart. The views are poses of the game's own chase camera (`BackCamera`: its heading, `m_fRoty` and
// `m_fZoom`), so its limits and its wall and terrain check (`CheckBound`) hold in Photo Mode as in play: the camera can
// be nowhere a player's own drag and wheel could not put it.

/** The view buttons. */
export type PhotoView = 'front' | 'back' | 'left' | 'right' | 'drone' | 'default';

/** A pose of `BackCamera`, in its own units: the web heading in radians, `m_fRoty` in degrees, `m_fZoom`. */
export interface CameraPose {
  heading: number;
  rotY: number;
  zoom: number;
}

/** `m_fZoom` and `m_fRoty` as Neuz starts them (`Camera.cpp:118-120`): the Default view. */
const DEFAULT_ZOOM = 6;
const DEFAULT_ROT_Y = -12;
/** The four side views look from this many degrees above the character; the Drone from this many, this far out. */
const SIDE_TILT = 10;
const DRONE_TILT = 70;
const DRONE_ZOOM = 7;
/** `m_fRoty`'s limits (`WndWorld.cpp:7569-7590`): at least -80, at most `80 - m_fZoom * 4`. */
const ROT_Y_MIN = -80;
/** A swing between two views: half a second of the rules' 60 steps. */
export const SWING_STEPS = 30;

/** The heading of the camera behind a mover at FlyFF `angle` (`BackCamera.behind`). */
const behind = (angle: number): number => Math.PI - (angle * Math.PI) / 180;

/** `m_fRoty` for a camera `tilt` degrees up at `zoom` (`m_fCurRoty = m_fRoty + m_fZoom * 4`), inside its limits. */
function rotYFor(tilt: number, zoom: number): number {
  return Math.max(ROT_Y_MIN, Math.min(80 - zoom * 4, tilt - zoom * 4));
}

/**
 * The pose of `view` for the own character at FlyFF `angle`, from the pose the camera is at `now`: Front, Back, Left and
 * Right go round the character at 10 degrees up and keep the zoom (at most `zoomMax`, the wheel's own limit); the Drone
 * looks down from 70 degrees, 7 out; Default is the game's start view from behind.
 */
export function viewPose(view: PhotoView, angle: number, now: CameraPose, zoomMax: number): CameraPose {
  const back = behind(angle);
  if (view === 'default') return { heading: back, rotY: DEFAULT_ROT_Y, zoom: DEFAULT_ZOOM };
  if (view === 'drone') {
    const zoom = Math.min(DRONE_ZOOM, zoomMax);
    return { heading: back, rotY: rotYFor(DRONE_TILT, zoom), zoom };
  }
  const zoom = Math.min(now.zoom, zoomMax);
  const turn = view === 'back' ? 0 : view === 'front' ? Math.PI : view === 'left' ? Math.PI / 2 : -Math.PI / 2;
  return { heading: back + turn, rotY: rotYFor(SIDE_TILT, zoom), zoom };
}

/** `to` moved by whole turns to within half a turn of `from`: the short way round. */
export function nearestTurn(from: number, to: number): number {
  const turn = Math.PI * 2;
  let change = (to - from) % turn;
  if (change > Math.PI) change -= turn;
  else if (change < -Math.PI) change += turn;
  return from + change;
}

/** The swing from a pose to another, a rules step at a time: slow, fast, slow (smoothstep), the short way round. */
export class PoseEase {
  private from: CameraPose | null = null;
  private to: CameraPose | null = null;
  private steps = 0;
  private done = 0;

  get running(): boolean {
    return this.to !== null;
  }

  /** Starts (or starts anew: the newest wins) the swing from `from` to `to` over `steps` steps. */
  start(from: CameraPose, to: CameraPose, steps = SWING_STEPS): void {
    this.from = { ...from };
    this.to = { ...to, heading: nearestTurn(from.heading, to.heading) };
    this.steps = Math.max(1, Math.trunc(steps));
    this.done = 0;
  }

  /** One step: the pose now, the last one being the swing's end exactly; null when no swing runs. */
  step(): CameraPose | null {
    const { from, to } = this;
    if (from === null || to === null) return null;
    this.done++;
    if (this.done >= this.steps) {
      this.cancel();
      return to;
    }
    const t = this.done / this.steps;
    const eased = t * t * (3 - 2 * t);
    const mix = (a: number, b: number): number => a + (b - a) * eased;
    return { heading: mix(from.heading, to.heading), rotY: mix(from.rotY, to.rotY), zoom: mix(from.zoom, to.zoom) };
  }

  /** Ends the swing where it is (the player's own drag or wheel takes the camera). */
  cancel(): void {
    this.from = this.to = null;
  }
}
