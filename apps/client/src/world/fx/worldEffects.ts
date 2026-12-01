// 2026-12-02 (owner: "forsaken tower cant see the exit circle"): the world objects whose model is an effect.
//
// The swirl of light over a dungeon gate or a tower's exit ("enterdungeon", mdlObj.inc 635) is an OT_OBJ object of a
// MODELTYPE_SFX model: Neuz gives it a `CSfxModel` (ModelMng.cpp:190-197), steps it each tick back to frame 0 at its end
// (`CObj::Process`, Obj.cpp:235-238), and draws it at the object's position lifted 0.2 m, turned by the object's angle and
// scaled by its scale (`CObj::Render`, Obj.cpp:316-325). The converter used to drop these objects (no mesh); it now lists
// them in the world's manifest (`effects`, tools/convert/src/world/worldEffects.ts), and the world plays each as a looping
// effect for as long as its effect manager lives (one a world). One farther than its model's view distance from the own
// player (`fDistant`, the Video page's Object Range, as the objects, World3D.cpp:672-683) is stepped but not drawn.

import type { Vec3, WorldEffect } from '@flyffweb/formats';
import { OBJECT_DISTANCE_ROWS } from '@flyffweb/scene';
import type { EffectRequest } from './EffectManager';

/** `m_vPos.y += 0.2f` (`CObj::Render`, Obj.cpp:319). */
const LIFT = 0.2;

/**
 * What plays each of the world's effect objects: its effect file at its position (no 0.01 of `CreateSfx`), lifted 0.2 m,
 * its angle and scale, looping. `viewer` is the own player's position (D3D), or null while it is not in view (then all
 * are drawn); `range` the Object Range (0 High, 1 Middle, 2 Low).
 */
export function worldEffectRequests(
  effects: readonly WorldEffect[], viewer: () => Vec3 | null, range: () => number,
): EffectRequest[] {
  return effects.map((e) => {
    const pos: Vec3 = [e.pos[0], e.pos[1], e.pos[2]];
    return {
      xi: 0, effect: e.effect, pos, angle: e.angle, scale: [e.scale[0], e.scale[1], e.scale[2]], fixed: true, lift: LIFT,
      whileTrue: () => true,
      hidden: () => {
        const at = viewer();
        if (at === null) return false;
        const limit = (OBJECT_DISTANCE_ROWS[range()] ?? OBJECT_DISTANCE_ROWS[1]!)[e.distant] ?? Infinity;
        return Math.hypot(at[0] - pos[0], at[1] - pos[1], at[2] - pos[2]) > limit;
      },
    };
  });
}
