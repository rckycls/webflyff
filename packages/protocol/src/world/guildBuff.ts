// custom (owner 2026-12-15, guild-buffs): the guild buffs, any member buys one for the whole guild
// (docs/superpowers/specs/2026-12-15-guild-buffs-design.md, outer repo). Not in V15: the outer repo's
// patches/2026-12-15-guild-buffs.patch adds them to the World.
//
//   packet    PACKETTYPE_GUILD_BUFF_ASK 0x8FFF01B0, web client -> World: empty, asks for the state
//   packet    PACKETTYPE_GUILD_BUFF_BUY 0x8FFF01B1, web client -> World: BYTE the buff, 0 Harvest, 1 Battle, 2 Kinship; WORD
//             the hours to buy (owner 2026-12-20; a World before it buys one hour whatever this says)
//   snapshot  SNAPSHOTTYPE_GUILD_BUFF_STATE 0x9A21, World -> web client, under the player's own id: BYTE count (3), each
//             BYTE guild level, DWORD price, DWORD seconds left; then BYTE purchases (0-30), newest first, each the
//             buyer's name (empty: deleted), BYTE buff, DWORD when (unix seconds), WORD the hours bought (owner 2026-12-20)
//
// The World answers an ASK, and sends every member the state after a purchase; one without the patch ignores both packets.
// 2026-12-16: a BUY on a buff that is up is accepted too: it adds an hour to the end (now + time left + 1 hour), refused only when
// the time left would pass 30 days (720 hours). The price stays per hour.

import type { ArReader } from '../ar/ArReader';
import { PacketType } from '../constants';
import { clientPacket } from './packet';

/** The snapshot's type (`MsgHdr.h`). */
export const GuildBuffMessageType = { GUILD_BUFF_STATE: 0x9a21 } as const;

/** How many guild buffs there are. */
export const GUILD_BUFF_COUNT = 3;

/** The most hours one buy can ask for: the whole 30 days. */
export const GUILD_BUFF_MAX_HOURS = 720;

/** A player's name buffer as the World's strings are read elsewhere (`MAX_PLAYER`). */
const PLAYER_NAME_BUFFER = 64;

/** One buff: the guild level that opens it, its price in penya and how long it still runs (0: not up). */
export interface GuildBuffEntry {
  guildLevel: number;
  price: number;
  secondsLeft: number;
}

/** One purchase: the buyer ('' : a deleted character), the buff, when (unix seconds) and how many hours. */
export interface GuildBuffPurchase {
  name: string;
  buff: number;
  boughtAt: number;
  hours: number;
}

export type GuildBuffMessage = { type: 'guildBuffState'; buffs: GuildBuffEntry[]; history: GuildBuffPurchase[] };

/** The packets as the pretend servers read them (`decodeWorldPacket`). */
export type GuildBuffPacket = { type: 'guildBuffAsk' } | { type: 'guildBuffBuy'; buff: number; hours: number };

export function encodeGuildBuffAsk(): Uint8Array {
  return clientPacket(PacketType.GUILD_BUFF_ASK).toBytes();
}

export function encodeGuildBuffBuy(buff: number, hours: number): Uint8Array {
  if (!Number.isInteger(buff) || buff < 0 || buff >= GUILD_BUFF_COUNT) throw new RangeError('invalid guild buff');
  if (!Number.isInteger(hours) || hours < 1 || hours > GUILD_BUFF_MAX_HOURS) throw new RangeError('invalid guild buff hours');
  return clientPacket(PacketType.GUILD_BUFF_BUY).u8(buff).u16(hours).toBytes();
}

/** The two packets' bodies, after the type (`decodeWorldPacket`). */
export function readGuildBuffPacket(packetType: number, r: ArReader): GuildBuffPacket {
  if (packetType === PacketType.GUILD_BUFF_ASK) {
    r.expectEnd();
    return { type: 'guildBuffAsk' };
  }
  const buff = r.u8(), hours = r.u16();
  r.expectEnd();
  return { type: 'guildBuffBuy', buff, hours };
}

function readGuildBuffState(r: ArReader): GuildBuffMessage {
  const buffs: GuildBuffEntry[] = [];
  for (let left = r.u8(); left > 0; left--) buffs.push({ guildLevel: r.u8(), price: r.u32(), secondsLeft: r.u32() });
  const history: GuildBuffPurchase[] = [];
  for (let left = r.u8(); left > 0; left--) {
    history.push({ name: r.string(PLAYER_NAME_BUFFER), buff: r.u8(), boughtAt: r.u32(), hours: r.u16() });
  }
  return { type: 'guildBuffState', buffs, history };
}

export const GUILD_BUFF_READERS: ReadonlyArray<[number, (r: ArReader) => GuildBuffMessage]> = [
  [GuildBuffMessageType.GUILD_BUFF_STATE, readGuildBuffState],
];
