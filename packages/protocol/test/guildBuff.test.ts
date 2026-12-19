// custom (owner 2026-12-15, guild-buffs): the guild buffs. The web client's two packets as the World's patch reads them
// (CDPSrvr::OnGuildBuffAsk / OnGuildBuffBuy, outer repo patches/2026-12-15-guild-buffs.patch), and the state snapshot as
// the World writes it.
import { describe, expect, it } from 'vitest';
import { encodeBundle, writeGuildBuffState } from '@flyffweb/testkit';
import type { ScriptMessage } from '@flyffweb/testkit';
import {
  GuildBuffMessageType, PacketType, WORLD_READERS, decodeWorldPacket, encodeGuildBuffAsk, encodeGuildBuffBuy, readBundle,
} from '../src';
import type { GuildBuffEntry, GuildBuffPurchase } from '../src';

const PLAYER = 9;

function read(messages: ScriptMessage[]) {
  const result = readBundle(encodeBundle(PacketType.SNAPSHOT, PLAYER, messages), WORLD_READERS);
  expect(result.skipped).toEqual([]);
  expect(result.mismatched).toEqual([]);
  return result.messages;
}

const BUFFS: GuildBuffEntry[] = [
  { guildLevel: 10, price: 1_000_000, secondsLeft: 2530 },
  { guildLevel: 20, price: 1_000_000, secondsLeft: 0 },
  { guildLevel: 30, price: 1_000_000, secondsLeft: 0 },
];
const HISTORY: GuildBuffPurchase[] = [
  { name: 'Webby', buff: 0, boughtAt: 1_797_345_660, hours: 1 },
  { name: '', buff: 2, boughtAt: 0xfffffff0, hours: 720 }, // a deleted character; the time is unsigned
];

describe('the guild buffs (custom, owner 2026-12-15)', () => {
  it('the ids', () => {
    expect([PacketType.GUILD_BUFF_ASK, PacketType.GUILD_BUFF_BUY]).toEqual([0x8fff01b0, 0x8fff01b1]);
    expect(GuildBuffMessageType).toEqual({ GUILD_BUFF_STATE: 0x9a21 });
  });

  it('GUILD_BUFF_ASK: the type alone', () => {
    const bytes = encodeGuildBuffAsk();
    expect([...bytes.subarray(4)]).toEqual([0xb0, 0x01, 0xff, 0x8f]);
    expect(decodeWorldPacket(bytes)).toEqual({ type: 'guildBuffAsk' });
  });

  it('GUILD_BUFF_BUY: BYTE the buff 0 to 2, WORD the hours 1 to 720 (owner 2026-12-20)', () => {
    const bytes = encodeGuildBuffBuy(1, 336);
    expect([...bytes.subarray(4)]).toEqual([0xb1, 0x01, 0xff, 0x8f, 0x01, 0x50, 0x01]);
    expect(decodeWorldPacket(bytes)).toEqual({ type: 'guildBuffBuy', buff: 1, hours: 336 });
    for (const bad of [3, -1, 0.5, NaN]) expect(() => encodeGuildBuffBuy(bad, 1)).toThrow(RangeError);
    for (const bad of [0, -1, 721, 1.5, NaN]) expect(() => encodeGuildBuffBuy(0, bad)).toThrow(RangeError);
  });

  it('the state reads the buffs and the purchases, newest first, a deleted buyer with no name', () => {
    const [state] = read([writeGuildBuffState(PLAYER, BUFFS, HISTORY)]);
    expect(state?.objectId).toBe(PLAYER);
    expect(state?.value).toEqual({ type: 'guildBuffState', buffs: BUFFS, history: HISTORY });
    expect(read([writeGuildBuffState(PLAYER, BUFFS, [])])[0]?.value).toEqual({ type: 'guildBuffState', buffs: BUFFS, history: [] });
  });
});
