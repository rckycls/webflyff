// custom (owner 2026-11-30): public guilds and the Guild Finder (docs/superpowers/specs/2026-11-30-guild-finder-design.md).
// Not in V15: the outer repo's patches/2026-11-30-guild-finder.patch adds them to the World and the Core.
//
//   packet    PACKETTYPE_GUILD_PUBLIC 0x8FFF0146, web client -> World (CDPSrvr::OnGuildPublic): BYTE 1 public, 0 private;
//             the guild master's only. The flag itself comes back in V15's rights update (PF_PUBLIC_GUILD 0x00010000 in
//             the Rookie rank's rights, world/guild.ts GUILD_AUTHORITY), so it has no snapshot of its own.
//   packet    PACKETTYPE_GUILD_FINDER 0x8FFF0147, web client -> World (CDPSrvr::OnGuildFinder): empty, asks for the list
//   packet    PACKETTYPE_GUILD_FINDER_JOIN 0x8FFF0148, web client -> World (CDPSrvr::OnGuildFinderJoin): u_long the guild id
//   snapshot  SNAPSHOTTYPE_GUILD_FINDER 0x9A04, World -> web client (CUser::AddGuildFinder), under the player's own id:
//             BYTE count, then per guild u_long id, the name, LONG level, BYTE members, BYTE cap, the master's name
//
// The Core decides every join; a World without the patch ignores the packets.

import type { ArReader } from '../ar/ArReader';
import { PacketType } from '../constants';
import { clientPacket } from './packet';
import { MAX_G_NAME } from './guild';

/** The snapshot's type (`MsgHdr.h`, after the Party Finder's 0x9A03). */
export const GuildFinderMessageType = { GUILD_FINDER: 0x9a04 } as const;

/** A player's name buffer as the World's strings are read elsewhere (`MAX_PLAYER`). */
const PLAYER_NAME_BUFFER = 64;

/** One public guild of the list. */
export interface GuildFinderEntry {
  guildId: number;
  name: string;
  level: number;
  members: number;
  /** The guild's member cap at its level (`CGuild::GetMaxMemberSize`). */
  cap: number;
  masterName: string;
}

export type GuildFinderMessage = { type: 'guildFinderList'; guilds: GuildFinderEntry[] };

/** The packets as the pretend servers read them (`decodeWorldPacket`). */
export type GuildFinderPacket =
  | { type: 'guildPublicSet'; isPublic: boolean }
  | { type: 'guildFinderAsk' }
  | { type: 'guildFinderJoin'; guildId: number };

export function encodeGuildPublic(isPublic: boolean): Uint8Array {
  return clientPacket(PacketType.GUILD_PUBLIC).u8(isPublic ? 1 : 0).toBytes();
}

export function encodeGuildFinder(): Uint8Array {
  return clientPacket(PacketType.GUILD_FINDER).toBytes();
}

export function encodeGuildFinderJoin(guildId: number): Uint8Array {
  if (!Number.isInteger(guildId) || guildId < 0 || guildId > 0xffffffff) throw new RangeError('invalid id');
  return clientPacket(PacketType.GUILD_FINDER_JOIN).u32(guildId).toBytes();
}

/** The three packets' bodies, after the type (`decodeWorldPacket`). */
export function readGuildFinderPacket(packetType: number, r: ArReader): GuildFinderPacket {
  if (packetType === PacketType.GUILD_PUBLIC) {
    const isPublic = r.u8() !== 0;
    r.expectEnd();
    return { type: 'guildPublicSet', isPublic };
  }
  if (packetType === PacketType.GUILD_FINDER) {
    r.expectEnd();
    return { type: 'guildFinderAsk' };
  }
  const guildId = r.u32();
  r.expectEnd();
  return { type: 'guildFinderJoin', guildId };
}

function readGuildFinderList(r: ArReader): GuildFinderMessage {
  const count = r.u8();
  const guilds: GuildFinderEntry[] = [];
  for (let i = 0; i < count; i++) {
    const guildId = r.u32();
    const name = r.string(MAX_G_NAME);
    const level = r.i32(), members = r.u8(), cap = r.u8();
    const masterName = r.string(PLAYER_NAME_BUFFER);
    guilds.push({ guildId, name, level, members, cap, masterName });
  }
  return { type: 'guildFinderList', guilds };
}

export const GUILD_FINDER_READERS: ReadonlyArray<[number, (r: ArReader) => GuildFinderMessage]> = [
  [GuildFinderMessageType.GUILD_FINDER, readGuildFinderList],
];
