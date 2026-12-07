// custom (owner 2026-12-07): Hide and Seek's HIDESEEK_STATE snapshot as the World's patch writes it
// (`CUser::AddHideSeekState`, under the player's own id, outer repo patches/2026-12-07-hide-and-seek.patch), in the order
// of the reader (`@flyffweb/protocol` world/hideSeek.ts). The pretend servers read the "Found You!" packet with
// `decodeWorldPacket` ({ type: 'hideSeekFound', objectId }).

import { ArWriter, HideSeekMessageType } from '@flyffweb/protocol';
import type { HideSeekState } from '@flyffweb/protocol';
import type { ScriptMessage } from './world';

/** HIDESEEK_STATE: the event as one player sees it. */
export function writeHideSeekState(objectId: number, s: HideSeekState): ScriptMessage {
  const w = new ArWriter().u8(s.phase).u8(s.round).u8(s.rounds).u16(s.secLeft).u8(s.points).u8(s.minPoints);
  return { objectId, type: HideSeekMessageType.HIDESEEK_STATE, fields: w.toBytes() };
}
