// custom (owner 2026-11-30): public parties and the Party Finder. The web client's three packets as the World's patch reads
// them (CDPSrvr::OnPartyPublic / OnPartyFinder / OnPartyFinderJoin, outer repo patches/2026-11-30-party-finder.patch), and
// the World's two snapshots as CUser::AddPartyPublic / AddPartyFinder write them.
import { describe, expect, it } from 'vitest';
import { encodeBundle, writePartyFinderList, writePartyPublic } from '@flyffweb/testkit';
import type { ScriptMessage } from '@flyffweb/testkit';
import {
  PacketType, PartyFinderMessageType, WORLD_READERS, decodeWorldPacket, encodePartyFinder, encodePartyFinderJoin,
  encodePartyPublic, readBundle,
} from '../src';
import type { PartyFinderEntry } from '../src';

const PLAYER = 9;

function read(messages: ScriptMessage[]) {
  const result = readBundle(encodeBundle(PacketType.SNAPSHOT, PLAYER, messages), WORLD_READERS);
  expect(result.skipped).toEqual([]);
  expect(result.mismatched).toEqual([]);
  return result.messages;
}

const LEAD: PartyFinderEntry = {
  partyId: 3, leaderId: 70002, leaderName: 'Lead', leaderLevel: 64, leaderJob: 7, leaderSex: 0, members: 3, partyLevel: 12,
  kind: 0, name: '',
};
const WINNERS: PartyFinderEntry = {
  partyId: 8, leaderId: 70004, leaderName: 'Longnamedhero', leaderLevel: 121, leaderJob: 25, leaderSex: 1, members: 7,
  partyLevel: 20, kind: 1, name: 'Winners',
};

describe('the Party Finder packets (custom, owner 2026-11-30)', () => {
  it('the ids', () => {
    expect([PacketType.PARTY_PUBLIC, PacketType.PARTY_FINDER, PacketType.PARTY_FINDER_JOIN]).toEqual([0x8fff0140, 0x8fff0141, 0x8fff0142]);
    expect(PartyFinderMessageType).toEqual({ PARTY_PUBLIC: 0x9a02, PARTY_FINDER: 0x9a03 });
  });

  it('PARTY_PUBLIC: one BYTE, 1 public and 0 private', () => {
    expect(encodePartyPublic(true).length).toBe(4 + 4 + 1);
    expect(decodeWorldPacket(encodePartyPublic(true))).toEqual({ type: 'partyPublicSet', isPublic: true });
    expect(decodeWorldPacket(encodePartyPublic(false))).toEqual({ type: 'partyPublicSet', isPublic: false });
  });

  it('PARTY_FINDER: empty; PARTY_FINDER_JOIN: the party id and its leader id', () => {
    expect(encodePartyFinder().length).toBe(4 + 4);
    expect(decodeWorldPacket(encodePartyFinder())).toEqual({ type: 'partyFinderAsk' });
    expect(encodePartyFinderJoin(8, 70004).length).toBe(4 + 4 + 8);
    expect(decodeWorldPacket(encodePartyFinderJoin(8, 70004))).toEqual({ type: 'partyFinderJoin', partyId: 8, leaderId: 70004 });
  });

  it('the PARTY_PUBLIC snapshot reads the flag', () => {
    const [on] = read([writePartyPublic(PLAYER, true)]);
    expect(on?.objectId).toBe(PLAYER);
    expect(on?.value).toEqual({ type: 'partyPublic', isPublic: true });
    expect(read([writePartyPublic(PLAYER, false)])[0]?.value).toEqual({ type: 'partyPublic', isPublic: false });
  });

  it('the PARTY_FINDER snapshot reads every party, names included, and an empty list', () => {
    expect(read([writePartyFinderList(PLAYER, [LEAD, WINNERS])])[0]?.value).toEqual({ type: 'partyFinderList', parties: [LEAD, WINNERS] });
    expect(read([writePartyFinderList(PLAYER, [])])[0]?.value).toEqual({ type: 'partyFinderList', parties: [] });
  });
});
