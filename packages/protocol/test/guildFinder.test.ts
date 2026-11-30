// custom (owner 2026-11-30): public guilds and the Guild Finder. The web client's three packets as the World's patch reads
// them (CDPSrvr::OnGuildPublic / OnGuildFinder / OnGuildFinderJoin, outer repo patches/2026-11-30-guild-finder.patch), and
// the list snapshot as CUser::AddGuildFinder writes it.
import { describe, expect, it } from 'vitest';
import { encodeBundle, writeGuildFinderList } from '@flyffweb/testkit';
import type { ScriptMessage } from '@flyffweb/testkit';
import {
  GuildFinderMessageType, PacketType, WORLD_READERS, decodeWorldPacket, encodeGuildFinder, encodeGuildFinderJoin,
  encodeGuildPublic, readBundle,
} from '../src';
import type { GuildFinderEntry } from '../src';

const PLAYER = 9;

function read(messages: ScriptMessage[]) {
  const result = readBundle(encodeBundle(PacketType.SNAPSHOT, PLAYER, messages), WORLD_READERS);
  expect(result.skipped).toEqual([]);
  expect(result.mismatched).toEqual([]);
  return result.messages;
}

const HUNTERS: GuildFinderEntry = { guildId: 12, name: 'Hunters', level: 5, members: 12, cap: 40, masterName: 'Kingpin' };
const LONG: GuildFinderEntry = {
  guildId: 7001, name: 'Longnamedguildofthewest', level: 1, members: 1, cap: 30, masterName: 'Longnamedhero',
};

describe('the Guild Finder packets (custom, owner 2026-11-30)', () => {
  it('the ids', () => {
    expect([PacketType.GUILD_PUBLIC, PacketType.GUILD_FINDER, PacketType.GUILD_FINDER_JOIN]).toEqual([0x8fff0146, 0x8fff0147, 0x8fff0148]);
    expect(GuildFinderMessageType).toEqual({ GUILD_FINDER: 0x9a04 });
  });

  it('GUILD_PUBLIC: one BYTE, 1 public and 0 private', () => {
    expect(encodeGuildPublic(true).length).toBe(4 + 4 + 1);
    expect(decodeWorldPacket(encodeGuildPublic(true))).toEqual({ type: 'guildPublicSet', isPublic: true });
    expect(decodeWorldPacket(encodeGuildPublic(false))).toEqual({ type: 'guildPublicSet', isPublic: false });
  });

  it('GUILD_FINDER: empty; GUILD_FINDER_JOIN: the guild id', () => {
    expect(encodeGuildFinder().length).toBe(4 + 4);
    expect(decodeWorldPacket(encodeGuildFinder())).toEqual({ type: 'guildFinderAsk' });
    expect(encodeGuildFinderJoin(7001).length).toBe(4 + 4 + 4);
    expect(decodeWorldPacket(encodeGuildFinderJoin(7001))).toEqual({ type: 'guildFinderJoin', guildId: 7001 });
    expect(() => encodeGuildFinderJoin(-1)).toThrow(RangeError);
  });

  it('the GUILD_FINDER snapshot reads every guild, names included, and an empty list', () => {
    const [list] = read([writeGuildFinderList(PLAYER, [HUNTERS, LONG])]);
    expect(list?.objectId).toBe(PLAYER);
    expect(list?.value).toEqual({ type: 'guildFinderList', guilds: [HUNTERS, LONG] });
    expect(read([writeGuildFinderList(PLAYER, [])])[0]?.value).toEqual({ type: 'guildFinderList', guilds: [] });
  });
});
