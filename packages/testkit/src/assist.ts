// custom (owner 2026-12-02): Advance Assist's ASSIST_STATE snapshot as the World's patch writes it (`CUser::AddAssistState`,
// under the player's own id, outer repo patches/2026-12-02-advance-assist.patch), in the order of the reader
// (`@flyffweb/protocol` world/assist.ts).

import { ArWriter, AssistMessageType } from '@flyffweb/protocol';
import type { AssistState } from '@flyffweb/protocol';
import type { ScriptMessage } from './world';

/** ASSIST_STATE: the pair as one side sees it. */
export function writeAssistState(objectId: number, s: AssistState): ScriptMessage {
  const w = new ArWriter().u8(s.state).u8(s.role).u32(s.mainPlayerId).u32(s.supportPlayerId).u8(s.withMain ? 1 : 0)
    .u32(s.cooldownLeftSec).u32(s.cooldownTotalSec).u16(s.note);
  return { objectId, type: AssistMessageType.ASSIST_STATE, fields: w.toBytes() };
}
