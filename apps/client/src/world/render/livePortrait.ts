// 2026-12-02 (char-anim-mail, owner: "character on T dont have animation (make this an option)", "Character Animation on
// inventory not working (make this an option as well)"): the own character's 3D picture that plays its standing motion
// round and round, as `CWndInventory::Process` moves the bag's model a frame each frame (`m_pModel->FrameMove()`,
// _Interface/WndField.cpp:1626-1630). The status window's face (T) stands still in V15 (`//m_pModel->FrameMove()`,
// WndField.cpp:10742); its motion here is CUSTOM. Both are the Video page's options (options/gameOptions.ts
// `statusAnimation`, `inventoryAnimation`); off, the window keeps the one still picture of portrait.ts.
//
// Drawn as the pet window's portrait is (petPortrait.ts): the model is loaded for the picture alone and kept while its
// window is open; `step` moves the motion a frame each world step, `draw` draws the frame reached into a render target
// and reads it back to the canvas, one read at a time, and at most `DRAW_INTERVAL` ms apart (the cost kept low: no more
// than about 30 reads a second, nothing at all while the window is closed or the option off, as its owner then holds no
// model).

import type { AssembledCharacter, LoopedMotion } from '@flyffweb/scene';
import { Scene } from 'three';
import type { WebGLRenderer } from 'three';
import { motionTimeOf, nextMotionFrame } from './petPortrait';
import { EYE, LOOK_AT, PictureTarget, drawPicture, portraitCamera, unlit } from './portrait';
import type { PreviewView } from './portrait';

/**
 * The least time between two pictures, in ms: about 30 a second, the motions' own key rate (a 60 Hz screen draws one every
 * second frame; 2 ms under 1000 / 30, so that a 30 Hz one draws one every frame).
 */
export const DRAW_INTERVAL = 32;

export class LivePortrait {
  readonly canvas: HTMLCanvasElement;
  /** Where a read lands before it is copied to `canvas`, so that a read for a model gone draws nothing. */
  private readonly scratch: HTMLCanvasElement;
  private readonly scene = new Scene();
  private readonly picture = new PictureTarget();
  private model: AssembledCharacter | null = null;
  private motion: LoopedMotion | null = null;
  /** Lets go of the model and what is attached to it (the held weapons). */
  private release: (() => void) | null = null;
  /** `m_fFrameCurrent`, and the frame last drawn (-1: none). */
  private frame = 0;
  private drawnFrame = -1;
  private drawnAt = -Infinity;
  private reading = false;
  /** Bumped by every `show` and `clear`: a read that comes back for an older model draws nothing. */
  private generation = 0;
  /** The pictures put in the canvas so far (the tests' count of the motion drawn). */
  pictures = 0;

  constructor(doc: Document, private readonly view: PreviewView, private readonly report: (error: unknown) => void = () => {},
    private readonly interval = DRAW_INTERVAL) {
    this.canvas = doc.createElement('canvas');
    this.canvas.style.width = `${view.width}px`;
    this.canvas.style.height = `${view.height}px`;
    this.scratch = doc.createElement('canvas');
  }

  /** Whether a model is shown (and its window's frames step and draw it). */
  get shown(): boolean {
    return this.model !== null;
  }

  /**
   * `model` (loaded for this picture alone, which owns it from now and calls `release` when done with it) placed as the
   * still picture places it (`view`: scaled, turned and lowered), unlit, playing `motion` from its first frame. A model
   * shown before is let go; the canvas keeps its picture until the new model's first one is read back.
   */
  show(model: AssembledCharacter, motion: LoopedMotion | null, release: () => void): void {
    this.drop();
    this.model = model;
    this.motion = motion;
    this.release = release;
    const { root } = model;
    unlit(root);
    root.scale.setScalar(this.view.scale);
    root.rotation.set(0, this.view.turn, 0);
    root.position.set(0, this.view.drop, 0);
    if (motion !== null) model.mixer.clipAction(motion.clip).play();
    this.scene.add(root);
    this.frame = 0;
    this.drawnFrame = -1;
    this.drawnAt = -Infinity;
  }

  /**
   * The model let go and the render target with it (the window closed, or the option turned off). The canvas keeps its
   * last picture, which the window shows until a new model's first one (or the still picture) replaces it.
   */
  clear(): void {
    this.drop();
    this.picture.dispose();
  }

  /** `FrameMove`: the motion a frame on, each step of the world. */
  step(): void {
    if (this.motion !== null) this.frame = nextMotionFrame(this.motion, this.frame);
  }

  /**
   * Draws the frame reached with `renderer` at `now` (ms): not when it is drawn already, a read is still on its way, or the
   * last picture is less than `interval` ms old.
   */
  draw(renderer: WebGLRenderer, now: number): void {
    const { model } = this;
    if (model === null || this.reading || this.frame === this.drawnFrame || now - this.drawnAt < this.interval) return;
    if (this.motion !== null) model.mixer.setTime(motionTimeOf(this.motion, this.frame));
    const camera = portraitCamera(this.view.width, this.view.height);
    camera.position.set(...EYE);
    camera.lookAt(...LOOK_AT);
    this.drawnFrame = this.frame;
    this.drawnAt = now;
    this.reading = true;
    const generation = this.generation;
    drawPicture(renderer, this.scene, camera, this.scratch, this.view.width, this.view.height, this.picture)
      .then(() => {
        if (generation !== this.generation) return;
        const { canvas, scratch } = this;
        if (canvas.width !== scratch.width) canvas.width = scratch.width;
        if (canvas.height !== scratch.height) canvas.height = scratch.height;
        const context = canvas.getContext('2d');
        context?.clearRect(0, 0, canvas.width, canvas.height);
        context?.drawImage(scratch, 0, 0);
        this.pictures++;
      })
      .catch((error: unknown) => { if (generation === this.generation) this.report(error); })
      .finally(() => { this.reading = false; });
  }

  dispose(): void {
    this.clear();
  }

  /** The model out of the scene and let go; a read on its way for it draws nothing. */
  private drop(): void {
    this.generation++;
    if (this.model !== null) this.scene.remove(this.model.root);
    const release = this.release;
    this.model = null;
    this.motion = null;
    this.release = null;
    this.drawnFrame = -1;
    release?.();
  }
}
