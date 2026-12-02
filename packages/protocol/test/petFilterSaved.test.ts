// custom (owner 2026-12-03, pet-filter-save): SNAPSHOTTYPE_PETFILTER (0x9A10) as CUser::AddPetFilter writes it
// (the outer repo's patches/2026-12-03-pet-filter-save.patch): BYTE saved, DWORD boxes 0-31, DWORD boxes 32-34.
import { describe, expect, it } from 'vitest';
import { encodeBundle, writePetFilterSaved } from '@flyffweb/testkit';
import type { ScriptMessage } from '@flyffweb/testkit';
import { PacketType, PetFilterSavedMessageType, WORLD_READERS, readBundle } from '../src';

const PLAYER = 9;

function read(messages: ScriptMessage[]) {
  const result = readBundle(encodeBundle(PacketType.SNAPSHOT, PLAYER, messages), WORLD_READERS);
  expect(result.skipped).toEqual([]);
  expect(result.mismatched).toEqual([]);
  return result.messages;
}

describe('PETFILTER (custom, owner 2026-12-03)', () => {
  it('0x9a10 reads saved, then the two DWORDs (bit 31 kept unsigned)', () => {
    expect(PetFilterSavedMessageType).toEqual({ PETFILTER: 0x9a10 });
    const [saved, none] = read([writePetFilterSaved(PLAYER, true, 0x80090000, 1), writePetFilterSaved(PLAYER, false, 0, 0)]);
    expect(saved!.value).toEqual({ type: 'petFilterSaved', saved: true, lo: 0x80090000, hi: 1 });
    expect(none!.value).toEqual({ type: 'petFilterSaved', saved: false, lo: 0, hi: 0 });
  });
});
