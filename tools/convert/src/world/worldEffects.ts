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

/** The mdlObj.inc names (lower case) of the MODELTYPE_SFX models whose objects are drawn. */
export const WORLD_EFFECT_MODELS: ReadonlySet<string> = new Set(['enterdungeon']);
