// custom (owner 2026-12-23): the World's answer to Bozman's Craft Accessory (CUser::AddCraftAccessory, under the player's own id, outer
// repo patches/2026-12-23-craft-accessory.patch), in the order of the reader (`@flyffweb/protocol` world/craftAccessory.ts).

import { ArWriter, CraftAccessoryMessageType } from '@flyffweb/protocol';
import type { ScriptMessage } from './world';

/** CRAFT_ACCESSORY: the code, then the item made (0 for a fail). */
export function writeCraftAccessory(objectId: number, code: number, made: number): ScriptMessage {
  return { objectId, type: CraftAccessoryMessageType.CRAFT_ACCESSORY, fields: new ArWriter().u8(code).u32(made).toBytes() };
}
