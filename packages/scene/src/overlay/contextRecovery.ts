// 2026-12-07 (render-fixes, owner: "sudden white screen on PC, forcing a restart"): bringing the picture back after the
// WebGL context was lost and the browser gave it back. three.js makes all its GPU objects anew then and uploads every
// texture again at its next use; but the textures' CPU copies were let go of once uploaded (loaders.ts, TerrainTile.ts),
// and three.js throws on a compressed texture with no levels, which ended every frame before anything but the sky's
// clear colour was drawn (Madrigal's lavender). The page's parts (`add`: the texture cache, the stage's tiles) load
// their data again when the context comes back; `ready` says when the world may be drawn again. The connection to the
// server is not touched.

type ErrorSink = { error(message: string): void };

/** One part's work after a restored context: loads its data again. A rejection is said on the overlay. */
export type RecoveryPart = () => Promise<void> | void;

function messageOf(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

export class ContextRecovery {
  private lost = false;
  private running = 0;
  private readonly parts = new Set<{ part: RecoveryPart }>();
  /** How many times the context came back (for the tests and the overlay). */
  restoredCount = 0;

  /** `canvas` is the renderer's (`renderer.domElement`), where the browser says that the context went and came back. */
  constructor(canvas: EventTarget, private readonly overlay: ErrorSink) {
    canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      void this.run();
    });
  }

  /**
   * Whether the world may be drawn: the context is there and no part is still loading its data again. While not, draw
   * nothing with the renderer (a texture without its data would throw); the HTML windows go on.
   */
  ready(): boolean {
    return !this.lost && this.running === 0;
  }

  /** Whether the context is gone now (the browser has not given it back yet). */
  isLost(): boolean {
    return this.lost;
  }

  /** Adds a part to run each time the context comes back; the function returned takes it away again. */
  add(part: RecoveryPart): () => void {
    const holder = { part };
    this.parts.add(holder);
    return () => {
      this.parts.delete(holder);
    };
  }

  /** Every part's work, side by side; resolves once all are over. Never rejects. */
  private async run(): Promise<void> {
    this.running++;
    this.restoredCount++;
    try {
      const results = await Promise.allSettled([...this.parts].map(async ({ part }) => part()));
      for (const result of results) {
        if (result.status === 'rejected') this.overlay.error(`after the lost WebGL context: ${messageOf(result.reason)}`);
      }
    } finally {
      this.running--;
    }
  }
}
