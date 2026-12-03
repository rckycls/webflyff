// 2026-12-02 (owner: "forsaken tower cant see the exit circle"): the world objects whose model is an effect.
//
// A `.lnd` object of type OT_OBJ whose mdlObj.inc entry is MODELTYPE_SFX gets a `CSfxModel` for its model
// (`CModelMng::LoadModel`, ModelMng.cpp:190-197), the `.sfx` of `obj_<name>`, which loops (`CObj::Process`, Obj.cpp:235-238)
// and is drawn at the object's position lifted 0.2 m, turned by its angle and scaled by its scale (`CObj::Render`,
// Obj.cpp:316-325). The converter had no mesh for them and dropped them. "enterdungeon" (635) is the swirl of light over
// every dungeon gate and tower exit (the Forsaken Tower's floors WdHeaven01-06, the Madrigal dungeon gates, Volcane, the
// guild war's): those are kept, as the manifest's `effects`, and their `.sfx` converted. The other 33 effect models (fires,
// glow flies, clouds, rivers, lodestars; about 2,000 in Madrigal alone) are scenery left out for the phones' sake: a name
// added here brings its objects in at the next convert of the effects and the worlds.
//
// 2026-12-03 (owner: "Dungeon exit and entrance circle missing"): a `.lnd`'s second list, its SFX objects
// (`CLandscape::LoadLandscape`, lod.cpp:1398-1418: each a `CSfx` read with `ReadObj`, the tile's origin added for a file of
// version 1 or later, then `SetIndex( OT_SFX, dwIndex )`), is where the instance dungeons keep their circles: the exit
// circle of Aminus (DuOminous, DuOminous_1), The Wilds (DuRustia, DuRustia_1) and the Dreadful Cave, the cave's inner
// gate, and the entrance circles in Madrigal (and its copy WdIvilisTemple) over the portals to them. A `CSfx` made by
// `CreateObj( OT_SFX )` loops (`m_nSec = -1`, SfxObj.cpp:23; `CSfx::Process` :143-155) and is drawn at its position lifted
// 0.2 m, turned by its angle and scaled by its scale (`CSfx::Render`, SfxObj.cpp:253-257): what the client already does
// for a manifest effect. The effects stage converts every OT_SFX `.sfx` already. The rest of the SFX objects (lights,
// fires, the guild war ground's markings) stay out, as the scenery above does.

/** The mdlObj.inc names (lower case) of the MODELTYPE_SFX models whose objects are drawn. */
export const WORLD_EFFECT_MODELS: ReadonlySet<string> = new Set(['enterdungeon']);

/**
 * 2026-12-03: the mdlDyna.inc names (lower case) of the OT_SFX entries whose `.lnd` SFX objects are drawn: the instance
 * dungeons' exit circle (`sfx_exit01`) and their entrance circles (`sfx_gate01` Aminus, `sfx_gate02` Aminus's second
 * map, `sfx_gate03` the Dreadful Cave's inner gate, `sfx_rustiagate01` The Wilds).
 */
export const WORLD_SFX_OBJECTS: ReadonlySet<string> = new Set([
  'sfx_exit01',
  'sfx_gate01',
  'sfx_gate02',
  'sfx_gate03',
  'sfx_rustiagate01',
]);
