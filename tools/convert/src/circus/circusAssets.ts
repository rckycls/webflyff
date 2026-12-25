// custom (owner 2026-12-15): Saint Morning Circus (world 248, folder WdSaintCircus). Its map uses only the original client's
// models and textures, so unlike Frozen Kebaras nothing is recoloured: what is needed is the list of what the map places, so
// that a narrow convert finds every model and texture (circusCli.ts). The pure parts are here.

import type { ModelElem } from '@flyffweb/formats';
import { modelFileName } from '@flyffweb/formats';

/** The map folder as the converter names a world, lower case. */
export const CIRCUS_FOLDER = 'wdsaintcircus';

/** A placed object of a `.lnd` tile (the part of `LndObject` this needs). */
export interface PlacedObject {
  objType: number;
  index: number;
  scale: readonly [number, number, number];
}

/** `<object type>:<id>` of each distinct object the tiles place; an object scaled to nothing is not drawn and not listed. */
export function placedIds(tiles: Iterable<readonly PlacedObject[]>): Set<string> {
  const placed = new Set<string>();
  for (const objects of tiles) {
    for (const rec of objects) {
      if (!(rec.scale[0] === 0 && rec.scale[1] === 0 && rec.scale[2] === 0)) placed.add(`${rec.objType}:${rec.index}`);
    }
  }
  return placed;
}

/**
 * The models a map places, once each by file: `placed` is `placedIds`; an id the index does not know comes back in `unknown`;
 * an SFX or billboard entry has no mesh and is left out.
 */
export function placedModels(
  placed: Iterable<string>,
  models: ReadonlyMap<string, ModelElem>,
): { models: ModelElem[]; unknown: string[] } {
  const out = { models: [] as ModelElem[], unknown: [] as string[] };
  const seen = new Set<string>();
  for (const id of placed) {
    const elem = models.get(id);
    if (elem === undefined) {
      out.unknown.push(id);
      continue;
    }
    const file = modelFileName(elem).toLowerCase();
    if (!file.endsWith('.o3d') || seen.has(file)) continue;
    seen.add(file);
    out.models.push(elem);
  }
  return out;
}

/** `Name.o3d` or `Name.DDS` to its stem, lower case: what `--only` matches. */
export const stemOf = (file: string): string => file.replace(/\.[^.]*$/, '').toLowerCase();

/** The `--only` list of the narrow convert: the world folder (and its files) and every model and texture stem, once, sorted. */
export function onlyList(stems: Iterable<string>, folder: string = CIRCUS_FOLDER): string {
  return [`${folder}*`, ...[...new Set(stems)].sort()].join(',');
}
