// custom (owner 2026-12-12): Forsaken Tower EX Floor 1's map. The server's map (tools/make-heaven-ex01.mjs of the server
// repo) keeps Floor 1's terrain and model ids, so the World needs no new files; this swaps them for the lava copies that
// exFloorCli.ts makes, for the world folder WdHeavenEX01 alone. Floor 1 is converted as it always was.

import type { ModelElem, TerrainTexture } from '@flyffweb/formats';
import type { WorldIndexes } from '../world/convertWorld';
import { FROST_FOLDER, FROST_OBJECTS, frostObject } from '../frost/frostAssets';

/** The map's folder, lower case. */
export const EX_FLOOR_FOLDER = 'wdheavenex01';

/** The floor's textures (Terrain.inc 127-130). */
export const EX_FLOOR_TERRAIN: readonly string[] = ['Heaven_Tile01.dds', 'Heaven_Tile02.dds', 'Heaven_Tile03.dds', 'Heaven_Tile04.dds'];

/** The models the map still has (mdlObj.inc 899, 900, 863, 871, 247, 249): walls, ceiling, joints, gate, plants. */
export const EX_FLOOR_MODELS: readonly string[] = ['HeavenWall08', 'HeavenWall09', 'HeavenColumn01', 'HeavenGate01', 'MaCoPrGr3', 'MaCoPrGr5'];

/** The torches' flames, left burning on the ground (mdlDyna.inc XI_GEN_HEAVENFIRE01): green, so they get an orange copy. */
export const EX_FLOOR_FLAME = 'sfx_heavenfire01';

/** `Heaven_Tile01.dds` -> `ex_Heaven_Tile01.dds`: an EX copy of a texture. */
export const exTexture = (file: string): string => `ex_${file}`;
/** `sfx_heavenfire01` -> `exf_heavenfire01`: an effect's or its textures' copy, as long as the name (a `.sfx` is renamed in place). */
export const exFlame = (name: string): string => `exf${name.slice(3)}`;
/** `HeavenWall08` -> `ExHeavenWall08`: an EX copy of a map model, as mdlObj.inc would name it. */
export const exModel = (name: string): string => `Ex${name}`;

const lower = (names: readonly string[]): ReadonlySet<string> => new Set(names.map((name) => name.toLowerCase()));
const TERRAIN = lower(EX_FLOOR_TERRAIN);
const MODELS = lower(EX_FLOOR_MODELS);

/** The indexes `folder` is converted against: for the EX floor its ids lead to the lava copies, else `indexes` as given. */
export function indexesForWorld(folder: string, indexes: WorldIndexes): WorldIndexes {
  if (folder.toLowerCase() === FROST_FOLDER) return frostIndexes(indexes);
  if (folder.toLowerCase() !== EX_FLOOR_FOLDER) return indexes;
  const terrain = new Map<number, TerrainTexture>();
  for (const [id, texture] of indexes.terrain) {
    terrain.set(id, TERRAIN.has(texture.file.toLowerCase()) ? { ...texture, file: exTexture(texture.file) } : texture);
  }
  const models = new Map<string, ModelElem>();
  for (const [id, elem] of indexes.models) {
    const name = elem.name.toLowerCase();
    if (id.startsWith('0:') && MODELS.has(name)) models.set(id, { ...elem, name: exModel(elem.name) });
    else if (name === EX_FLOOR_FLAME) models.set(id, { ...elem, name: exFlame(name) });
    else models.set(id, elem);
  }
  return { terrain, models, sfxObjects: new Set([exFlame(EX_FLOOR_FLAME)]) };
}

const FROST_MODELS: ReadonlySet<string> = new Set(FROST_OBJECTS.map((name) => name.toLowerCase()));

// custom (owner 2026-12-15): Frozen Kebaras. Its map keeps the field's model ids; the folder WdFrozenKebaras alone is
// pointed at the frost copies that frost/frostCli.ts makes (the terrain is the map's own baked colours).
function frostIndexes(indexes: WorldIndexes): WorldIndexes {
  const models = new Map<string, ModelElem>();
  for (const [id, elem] of indexes.models) {
    models.set(id, id.startsWith('0:') && FROST_MODELS.has(elem.name.toLowerCase()) ? { ...elem, name: frostObject(elem.name) } : elem);
  }
  return { ...indexes, models };
}
