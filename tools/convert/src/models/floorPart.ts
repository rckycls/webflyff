// Custom (owner 2026-12-14): cFlyFF's butterfly and Valentine wing parts (`part_cf_*_ornaments*`, `..shanmaoqingrenjie`)
// are built round the floor, not on the back, so as cloaks they would hang at the ankles. Each is lifted to the back, and
// one that has no skin (`ornaments010`) is bound to the chest bone the others hang from, so that it moves with the body.

import type { GmObject, O3dModel } from '@flyffweb/formats';

const FLOOR_PART = /^part_cf_([mf])_(ornaments\d+|shanmaoqingrenjie)$/i;

/** How far up, by the part's body, and how far off the back (the file's own D3D space, where the back is +z). */
export const LIFT = { m: 1.12, f: 1.05, back: 0.06 } as const;

/** The chest bone of the player skeletons, which the backpack parts are skinned to. */
const CHEST = 4;
const NO_BONE = 0xffff;

function lifted(object: GmObject, dy: number, dz: number): GmObject {
  const positions = Float32Array.from(object.positions);
  for (let i = 0; i < positions.length; i += 3) {
    positions[i + 1]! += dy;
    positions[i + 2]! += dz;
  }
  if (object.kind === 'skin') return { ...object, positions };
  const count = positions.length / 3;
  const skinJoints = new Uint16Array(count * 2).fill(NO_BONE);
  const skinWeights = new Float32Array(count * 2);
  for (let v = 0; v < count; v++) {
    skinJoints[v * 2] = CHEST;
    skinWeights[v * 2] = 1;
  }
  return { ...object, kind: 'skin', positions, skinJoints, skinWeights, usedBones: [CHEST] };
}

/** `model` as the file `base` (no extension) is drawn: a floor part moved to the back, anything else as it is. */
export function floorPart(base: string, model: O3dModel): O3dModel {
  const sex = FLOOR_PART.exec(base)?.[1]?.toLowerCase();
  if (sex !== 'm' && sex !== 'f') return model;
  const dy = LIFT[sex];
  const up = ([x, y, z]: O3dModel['bbMin']): O3dModel['bbMin'] => [x, y + dy, z + LIFT.back];
  return {
    ...model,
    bbMin: up(model.bbMin),
    bbMax: up(model.bbMax),
    lods: model.lods.map((group) => group.map((object) => lifted(object, dy, LIFT.back))),
  };
}
