// @vitest-environment jsdom
// Custom (owner 2026-12-02, char-anim-mail): the status window's face and the bag's body playing their standing motion
// (render/livePortrait.ts): stepped like CWndInventory::Process's FrameMove, drawn one read at a time and at most every
// DRAW_INTERVAL ms, the model let go with the window.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnimationClip, AnimationMixer, BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial } from 'three';
import type { WebGLRenderer } from 'three';
import type { AssembledCharacter, LoopedMotion } from '@flyffweb/scene';
import { DRAW_INTERVAL, LivePortrait } from '../src/world/render/livePortrait';
import { motionTimeOf, nextMotionFrame } from '../src/world/render/petPortrait';
import { BODY_VIEW, FACE_VIEW } from '../src/world/render/portrait';

afterEach(() => vi.restoreAllMocks());

/** A renderer whose asynchronous reads the test settles, one by one. */
function stubRenderer() {
  const reads: Array<() => void> = [];
  let renders = 0;
  const renderer = {
    getPixelRatio: () => 1,
    getRenderTarget: () => null,
    getClearColor: (color: unknown) => color,
    getClearAlpha: () => 1,
    setRenderTarget: () => {},
    setClearColor: () => {},
    clear: () => {},
    render: () => { renders++; },
    readRenderTargetPixelsAsync: () => new Promise<void>((resolve) => { reads.push(resolve); }),
  };
  return { renderer: renderer as unknown as WebGLRenderer, reads, renders: () => renders };
}

function character(): AssembledCharacter & { released: number } {
  const root = new Group();
  root.add(new Mesh(new BoxGeometry(), new MeshLambertMaterial()));
  const model = { root, mixer: new AnimationMixer(root), released: 0 };
  return model as unknown as AssembledCharacter & { released: number };
}

/** A stand motion of `frames` key frames at 30 a second, moved `perSlerp` a step. */
function motion(frames: number, perSlerp = 0.5): LoopedMotion {
  return {
    clip: new AnimationClip('stand', frames / 30, []), frames, events: { perSlerp },
    frameTime: (n: number) => n / 30,
  } as unknown as LoopedMotion;
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('LivePortrait', () => {
  it('the motion moves on by m_fPerSlerp a step, round and round (FrameMove); 1 frame stays', () => {
    const m = motion(4);
    let frame = 0;
    const seen = [];
    for (let i = 0; i < 8; i++) { frame = nextMotionFrame(m, frame); seen.push(frame); }
    // (past the last key the frame runs on to the clip's end, then 4 wraps to 0: `m_fFrameCurrent` round the loop)
    expect(seen).toEqual([0.5, 1, 1.5, 2, 2.5, 3, 3.5, 0]);
    expect(nextMotionFrame(motion(1), 0)).toBe(0);
    expect(motionTimeOf(m, 1.5)).toBeCloseTo(1.5 / 30);
  });

  it('shows the model as the still picture places it, unlit; draws a new frame only when stepped, one read at a time, at most every DRAW_INTERVAL ms', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const { renderer, reads, renders } = stubRenderer();
    const live = new LivePortrait(document, BODY_VIEW);
    const model = character();
    live.show(model, motion(10), () => { model.released++; });
    expect(live.shown).toBe(true);
    expect([model.root.scale.x, model.root.position.y]).toEqual([1.2, -0.6]);
    expect((model.root.children[0] as Mesh).material).toBeInstanceOf(MeshBasicMaterial);
    expect(live.canvas.style.width).toBe('120px');

    live.draw(renderer, 1000);
    expect(renders()).toBe(1);
    // the same frame is not drawn again, nor anything while a read is on its way
    live.draw(renderer, 2000);
    live.step();
    live.draw(renderer, 2000);
    expect(renders()).toBe(1);
    reads.shift()!();
    await flush();
    // the next frame, but too soon after the last picture
    live.draw(renderer, 1000 + DRAW_INTERVAL - 1);
    expect(renders()).toBe(1);
    live.draw(renderer, 1000 + DRAW_INTERVAL);
    expect(renders()).toBe(2);
    reads.shift()!();
    await flush();
    live.draw(renderer, 5000);
    expect(renders()).toBe(2); // not stepped since
  });

  it('a new model lets the old one go; clear lets it go and draws nothing more', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const { renderer, renders } = stubRenderer();
    const live = new LivePortrait(document, FACE_VIEW);
    const first = character();
    const second = character();
    live.show(first, motion(10), () => { first.released++; });
    live.show(second, null, () => { second.released++; });
    expect([first.released, second.released]).toEqual([1, 0]);
    expect(second.root.scale.x).toBe(6);
    live.clear();
    expect(second.released).toBe(1);
    expect(live.shown).toBe(false);
    live.step();
    live.draw(renderer, 9999);
    expect(renders()).toBe(0);
    live.clear(); // twice is nothing
    expect(second.released).toBe(1);
  });

  it('a read that comes back for a model let go meanwhile draws nothing', async () => {
    const drawn: unknown[] = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return { createImageData: () => ({ data: new Uint8ClampedArray(4) }), putImageData: () => {}, clearRect: () => {},
        drawImage: (from: unknown) => { drawn.push(from); } } as unknown as CanvasRenderingContext2D;
    } as never);
    const { renderer, reads } = stubRenderer();
    const live = new LivePortrait(document, FACE_VIEW);
    const model = character();
    live.show(model, motion(10), () => {});
    live.draw(renderer, 0);
    live.clear();
    reads.shift()!();
    await flush();
    expect(drawn).toEqual([]);
    // a model shown again draws: its read copies the picture to the canvas
    live.show(character(), motion(10), () => {});
    live.draw(renderer, 100);
    reads.shift()!();
    await flush();
    expect(drawn).toHaveLength(1);
  });
});
