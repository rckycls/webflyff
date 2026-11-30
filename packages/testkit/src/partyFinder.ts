// custom (owner 2026-11-30): the Party Finder's two snapshots as the World's patch writes them (`CUser::AddPartyPublic`,
// `CUser::AddPartyFinder`, under the player's own id, outer repo patches/2026-11-30-party-finder.patch), in the order of
// the readers (`@flyffweb/protocol` world/partyFinder.ts).

import { ArWriter, PartyFinderMessageType } from '@flyffweb/protocol';
import type { PartyFinderEntry } from '@flyffweb/protocol';
import type { ScriptMessage } from './world';

/** PARTY_PUBLIC: the own party's flag. */
export function writePartyPublic(objectId: number, isPublic: boolean): ScriptMessage {
  return { objectId, type: PartyFinderMessageType.PARTY_PUBLIC, fields: new ArWriter().u8(isPublic ? 1 : 0).toBytes() };
}

/** PARTY_FINDER: the public parties, the names as `CAr::WriteString` writes them. */
export function writePartyFinderList(objectId: number, parties: readonly PartyFinderEntry[]): ScriptMessage {
  const w = new ArWriter().u8(parties.length);
  for (const p of parties) {
    w.u32(p.partyId).u32(p.leaderId).string(p.leaderName).i32(p.leaderLevel).i32(p.leaderJob).u8(p.leaderSex)
      .u8(p.members).i32(p.partyLevel).u8(p.kind).string(p.name);
  }
  return { objectId, type: PartyFinderMessageType.PARTY_FINDER, fields: w.toBytes() };
}
