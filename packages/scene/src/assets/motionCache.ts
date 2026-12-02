// 2026-12-02 (asset-cache): the motions of the page (a motion glb's first clip; CPU only, nothing on the GPU), loaded
// once per key and kept, up to `limit` of them (CacheBudgets.motions), the least recently asked for let go of first.
// A clip is not changed by playing it, so every mover shares it. A failed load is forgotten; with no limit (0) nothing
// is kept, as before.

import type { AnimationClip } from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

export class MotionCache {
  private readonly clips = new Map<string, Promise<AnimationClip | null>>();

  constructor(
    private readonly load: (key: string) => Promise<Pick<GLTF, 'animations'>>,
    private readonly limit = 0,
  ) {}

  /** The first clip of motion glb `key`, or null for a glb without one; rejects when the load fails. */
  first(key: string): Promise<AnimationClip | null> {
    const kept = this.clips.get(key);
    if (kept !== undefined) {
      // the most recently asked for now
      this.clips.delete(key);
      this.clips.set(key, kept);
      return kept;
    }
    const clip = this.load(key).then((gltf) => gltf.animations[0] ?? null);
    if (this.limit === 0) return clip;
    this.clips.set(key, clip);
    clip.catch(() => {
      if (this.clips.get(key) === clip) this.clips.delete(key);
    });
    for (const old of this.clips.keys()) {
      if (this.clips.size <= this.limit) break;
      this.clips.delete(old);
    }
    return clip;
  }
}
