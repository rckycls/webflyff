// The JSON files the converter writes next to the tiles and models, and the viewer reads. Types only: the shapes
// are the contract, `tiles` and the asset index map logical keys to content-hashed file names
// (`<webName>.<first 10 hex of sha256>.<ext>`, global constraints).

import type { Vec3 } from '../binary/BinaryReader';

/** Every converted file by logical key (such as `models/obj_tree.glb`), mapped to its hashed path. */
export interface AssetIndex {
  version: 1;
  /** Logical key to hashed path. */
  files: Record<string, string>;
}

/** One world, ready to stream: what the viewer needs before it asks for the first tile. */
export interface WorldManifest {
  name: string;
  /** Landscape tiles across and down (`WorldInfo.size`). */
  size: [number, number];
  /** "Meter per unit" (`WorldInfo.mpu`). */
  mpu: number;
  /** Native indoor flag: Navigator draws dungeon fog instead of outdoor markers. */
  indoor?: boolean;
  /** Cells per tile side (`MAP_SIZE`), always 128. */
  mapSize: 128;
  /** `WorldInfo.ambient`: D3DCOLOR 0xAARRGGBB. */
  ambient: number;
  /**
   * 2026-11-15 (post-merge): `WorldInfo.diffuse` (D3DCOLOR 0xAARRGGBB) and `lightDir` (D3D), which only an indoor world's
   * light reads (`CWorld::SetLight`, World3D.cpp:1837-1893). Written for indoor worlds only; missing in a manifest written
   * before it existed.
   */
  diffuse?: number;
  lightDir?: Vec3;
  /** `WorldInfo.bgColor`: D3DCOLOR 0xAARRGGBB. */
  bgColor: number;
  /** `WorldInfo.fog`: start and end distance, and density. */
  fog: { start: number; end: number; density: number };
  /** `WorldInfo.camera`, with the position already in web space (`toWebPosition`). */
  camera: { position: Vec3; angle: number; angleX: number };
  /** Logical keys; `WebTileLayer.texture` indexes this. */
  terrainTextures: string[];
  /** Logical keys; `WebTileObject.model` indexes this. */
  models: string[];
  /**
   * Parallel to `models`: the model turns see-through between the camera and the player (`MODELELEM::m_bTrans`, the
   * `bTrans` column of mdlObj.inc, `CModelMng::LoadScript`, ModelMng.cpp:398), so the chase camera's object test
   * passes through it. Missing in a manifest written before it existed; a missing entry is false.
   */
  modelTrans?: boolean[];
  /**
   * Parallel to `models`: a click on the model sets a destination on it (`MODELELEM::m_bPick`, the `bPick` column of
   * mdlObj.inc, `CModelMng::LoadScript`, ModelMng.cpp:396, which `CWorld::PickObject`'s `bOnlyTopPick` reads); a click
   * on any other model goes through it to what is behind. Missing in a manifest written before it existed; a missing
   * entry is false.
   */
  modelPick?: boolean[];
  /**
   * Parallel to `models`: the model's view-distance class, 0 to 3 (`MODELELEM::m_dwDistant`, the `dwDistant` column of
   * mdlObj.inc, `CModelMng::LoadScript`, ModelMng.cpp:395), which `CWorld::Render`'s `fDistant` table turns into the
   * distance from the camera past which an object of the model is not drawn (World3D.cpp:672-683). Missing in a manifest
   * written before it existed: every object is then drawn at every distance.
   */
  modelDistant?: number[];
  /** Tile `"x_y"` to its hashed path. A tile the world does not have is simply absent. */
  tiles: Record<string, string>;
  /**
   * 2026-12-02: the objects whose model is an effect (`MODELTYPE_SFX`, a `CSfxModel`, ModelMng.cpp:190-197) that the
   * converter keeps (its `WORLD_EFFECT_MODELS`: the dungeon gates' and tower exits' "enterdungeon"), in tile order. Missing
   * in a manifest written before it existed, or with none.
   */
  effects?: WorldEffect[];
}

/**
 * 2026-12-02: one world object drawn as an effect, as `CObj::Render` draws it (Obj.cpp:316-325): the effect file at the
 * object's position lifted 0.2 m, turned by its angle, scaled by its scale, looping (`CObj::Process`, :235-238).
 */
export interface WorldEffect {
  /** The effect file's logical key (`effects/obj_enterdungeon.json`). */
  effect: string;
  /** `GetPos()`, in D3D space (as the movers' positions), the tile's origin added. */
  pos: Vec3;
  /** `GetAngle()`, degrees around Y. */
  angle: number;
  /** `GetScale()`. */
  scale: Vec3;
  /** The model's view-distance class (`m_dwDistant`, 0 to 3), as `modelDistant`. */
  distant: number;
}
