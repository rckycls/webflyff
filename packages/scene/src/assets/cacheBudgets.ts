/**
 * 2026-12-02 (asset-cache): how much the page keeps of what nobody uses any more, so that a crowd walking back into
 * view, a teleport back or a return from a dungeon finds it ready instead of parsing, transcoding and uploading it again.
 * One place for the caps, picked by the pointer like the pixel ratio: phones and tablets (a coarse pointer) keep less.
 * Over a cap the least recently used goes first (map tiles: the farthest from the player). A cap of 0 keeps nothing,
 * as before.
 * 2026-12-09 (white-screen, owner: "Why does the white screen happen often?"): the caps that hold GPU memory about
 * halved or more (PC 256/128/64 MB, 300 models, 25 tiles; touch 64/32/16 MB, 100 models, 9 tiles). The white screen is
 * the browser dropping the WebGL context, most often when the GPU runs short; the first reports came after these
 * caches. A parked tile keeps its objects' models too, so the tiles count most. Motions are CPU only and stay.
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
  textureBytes: 96 * MIB, objectModelBytes: 48 * MIB, moverModelBytes: 32 * MIB, moverModels: 150, tiles: 12, motions: 400,
});

export const TOUCH_BUDGETS: Readonly<CacheBudgets> = Object.freeze({
  textureBytes: 32 * MIB, objectModelBytes: 16 * MIB, moverModelBytes: 8 * MIB, moverModels: 60, tiles: 4, motions: 150,
});

/** The caps for this device: `coarse` as `(pointer: coarse)` matches, by default asked of the page (a PC without it). */
export function cacheBudgets(coarse?: boolean): CacheBudgets {
  const touch = coarse ?? (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
  return { ...(touch ? TOUCH_BUDGETS : PC_BUDGETS) };
}
