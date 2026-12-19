// custom (owner 2026-12-15, guild-buffs): the guild buffs' state as the World's patch writes it (outer repo
// patches/2026-12-15-guild-buffs.patch), in the order of the reader (`@flyffweb/protocol` world/guildBuff.ts).

import { ArWriter, GuildBuffMessageType } from '@flyffweb/protocol';
import type { GuildBuffEntry, GuildBuffPurchase } from '@flyffweb/protocol';
import type { ScriptMessage } from './world';

/** GUILD_BUFF_STATE: the buffs, then the purchases, newest first. */
export function writeGuildBuffState(
  objectId: number, buffs: readonly GuildBuffEntry[], history: readonly GuildBuffPurchase[],
): ScriptMessage {
  const w = new ArWriter().u8(buffs.length);
  for (const b of buffs) w.u8(b.guildLevel).u32(b.price).u32(b.secondsLeft);
  w.u8(history.length);
  for (const h of history) w.string(h.name).u8(h.buff).u32(h.boughtAt).u16(h.hours);
  return { objectId, type: GuildBuffMessageType.GUILD_BUFF_STATE, fields: w.toBytes() };
}
