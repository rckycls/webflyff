// What the tools that make recoloured copies of a client's models share (darkIvillisCli.ts, ex/exFloorCli.ts).

import fs from 'node:fs';
import path from 'node:path';
import type { O3dModel } from '@flyffweb/formats';

/** The client's packs, copied into a work folder so the converter opens it as a client. */
export const PACKS = ['data.res', 'dataSub1.res', 'dataSub2.res'];

/** The file `name` of `dir`, whatever its case. */
export function findFile(dir: string, name: string): string {
  const hit = fs.readdirSync(dir).find((entry) => entry.toLowerCase() === name.toLowerCase());
  if (hit === undefined) throw new Error(`${path.join(dir, name)} not found`);
  return path.join(dir, hit);
}

/** The textures a model's materials name, with how many name each. */
export function materialTextures(model: O3dModel): Map<string, number> {
  const counts = new Map<string, number>();
  const objects = [...(model.collision ? [model.collision] : []), ...model.lods.flat()];
  for (const object of objects) {
    for (const material of object.materials) {
      if (material.texture !== '') counts.set(material.texture, (counts.get(material.texture) ?? 0) + 1);
    }
  }
  return counts;
}

/** The model as readO3d sees it, texture names, the file and the stored name left out: equal for the copy and its original. */
export function shape(model: O3dModel): string {
  return JSON.stringify(model, (key, value: unknown) => {
    if (['texture', 'file', 'internalName', 'nameMatches'].includes(key)) return undefined;
    if (ArrayBuffer.isView(value)) return Array.from(value as unknown as ArrayLike<number>);
    return value;
  });
}

/** The files of `textureFiles` that are the texture `texture` or its texture-ex variants (`-et`, `-et01`, ...). */
export function textureVariants(textureFiles: readonly string[], texture: string): string[] {
  const stemOf = (file: string): string => file.slice(0, file.indexOf('.') < 0 ? undefined : file.indexOf('.')).toLowerCase();
  const title = stemOf(texture);
  return textureFiles.filter((file) => {
    const stem = stemOf(file);
    return stem === title || (stem.startsWith(`${title}-et`) && /^\d*$/.test(stem.slice(title.length + 3)));
  });
}
