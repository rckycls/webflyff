// custom (owner 2026-11-30): the Guild Finder's list as the World's patch writes it (`CUser::AddGuildFinder`, under the
// player's own id, outer repo patches/2026-11-30-guild-finder.patch), in the order of the reader (`@flyffweb/protocol`
// world/guildFinder.ts).

import { ArWriter, GuildFinderMessageType } from '@flyffweb/protocol';
import type { GuildFinderEntry } from '@flyffweb/protocol';
import type { ScriptMessage } from './world';

/** GUILD_FINDER: the public guilds, the names as `CAr::WriteString` writes them. */
export function writeGuildFinderList(objectId: number, guilds: readonly GuildFinderEntry[]): ScriptMessage {
  const w = new ArWriter().u8(guilds.length);
  for (const g of guilds) w.u32(g.guildId).string(g.name).i32(g.level).u8(g.members).u8(g.cap).string(g.masterName);
  return { objectId, type: GuildFinderMessageType.GUILD_FINDER, fields: w.toBytes() };
}
