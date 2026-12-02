/**
 * 2026-12-02 (asset-cache): how much the page keeps of what nobody uses any more, so that a crowd walking back into
 * view, a teleport back or a return from a dungeon finds it ready instead of parsing, transcoding and uploading it again.
 * One place for the caps, picked by the pointer like the pixel ratio: phones and tablets (a coarse pointer) keep less.
 * Over a cap the least recently used goes first (map tiles: the farthest from the player). A cap of 0 keeps nothing,
 * as before.
 */
export interface CacheBudgets {
  /** Textures nobody holds, by the overlay's GPU estimate (TextureCache). */
  textureBytes: number;
  /** World objects' models no tile places, by their geometry's and their textures' bytes (ObjectModels; 2026-12-02 review). */
  objectModelBytes: number;
  /** Mover models (skeletons, parts, items, rides) no mover wears, by their geometry's bytes (ModelCache)... */
  moverModelBytes: number;
  /** ... and by count (a skeleton has no geometry). */
  moverModels: number;
  /** Map tiles of the world the player is in that left the 5 x 5 round the player (TileStreamer). */
  tiles: number;
  /** Motions (the first clip of a motion glb; CPU only), by count (MotionCache). */
  motions: number;
}

const MIB = 1024 * 1024;

export const PC_BUDGETS: Readonly<CacheBudgets> = Object.freeze({
  textureBytes: 256 * MIB, objectModelBytes: 128 * MIB, moverModelBytes: 64 * MIB, moverModels: 300, tiles: 25, motions: 400,
});

export const TOUCH_BUDGETS: Readonly<CacheBudgets> = Object.freeze({
  textureBytes: 64 * MIB, objectModelBytes: 32 * MIB, moverModelBytes: 16 * MIB, moverModels: 100, tiles: 9, motions: 150,
});

/** The caps for this device: `coarse` as `(pointer: coarse)` matches, by default asked of the page (a PC without it). */
export function cacheBudgets(coarse?: boolean): CacheBudgets {
  const touch = coarse ?? (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
  return { ...(touch ? TOUCH_BUDGETS : PC_BUDGETS) };
}
