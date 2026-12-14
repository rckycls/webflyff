// 2026-12-09 (white-screen, owner: "Why does the white screen happen often?", then "Yes, do both"): a box with Reload
// once the world has not been drawn for `PICTURE_LOST_MS` while it should be. The WebGL context lost and never given back
// (Chrome refuses 3D to a site whose GPU process crashed a few times), its textures never back, or the world's draw
// throwing on every frame: the player saw only the sky's pale clear colour, with no word why, and had to know to reload.
// A loss the browser gives back within the time shows nothing (ContextRecovery brings the picture back); the box goes
// by itself once the world is drawn again. 2026-12-12 (lag batch 1): meanwhile a line says so from the first undrawn
// frame on, so the pale screen is never without a word.

/** How long the world may stay undrawn before the box shows: a context the browser gives back is back in a few seconds. */
export const PICTURE_LOST_MS = 10_000;

/** What the line says while the box is not up yet. */
export const PICTURE_RECOVERING_TEXT = 'Recovering the picture…';

/** What the box says. */
export const PICTURE_LOST_TEXT =
  'The game picture was lost (the graphics card may be short of memory). Reload the page to get it back.';

/**
 * A frame's world draw: `drawn`; or not: the WebGL context gone (`lost`), its textures loading again after it came back
 * (`loading`), or the draw threw (`failed`).
 */
export type WorldDraw = 'drawn' | 'lost' | 'loading' | 'failed';

/** The box the watch opens and closes. */
export interface PictureNotice {
  show(): void;
  hide(): void;
}

/** Counts how long the world has gone undrawn, from the frames that should have drawn it. */
export class PictureWatch {
  private missingSince: number | undefined;
  private shown = false;
  private dismissed = false;

  constructor(
    private readonly notice: PictureNotice, private readonly lostMs = PICTURE_LOST_MS,
    /** The line shown as soon as a frame goes undrawn, until the box takes over or the world is drawn. */
    private readonly recovering: PictureNotice | null = null,
  ) {}

  /** Whether the box is up. */
  get isShown(): boolean {
    return this.shown;
  }

  /** A frame that should have drawn the world, at `now` (ms), and how its draw went. */
  frame(now: number, draw: WorldDraw): void {
    if (draw === 'drawn') {
      if (this.missingSince !== undefined) this.recovering?.hide();
      this.missingSince = undefined;
      this.dismissed = false;
      if (this.shown) {
        this.shown = false;
        this.notice.hide();
      }
      return;
    }
    if (this.missingSince === undefined) {
      this.missingSince = now;
      this.recovering?.show();
    }
    if (!this.shown && !this.dismissed && now - this.missingSince >= this.lostMs) {
      this.shown = true;
      this.recovering?.hide();
      this.notice.show();
    }
  }

  /** The player chose Later: the box stays away until the world is drawn and lost again. */
  dismiss(): void {
    if (this.shown) this.notice.hide();
    this.shown = false;
    this.dismissed = true;
  }
}
