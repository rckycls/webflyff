// custom (owner 2026-12-19, "my speed is normal speed on other screens"): another player's run. The World sends each
// player's run (values[12] of HIGH_RATE_STATS) to that player alone, so the browser drew everyone else at the table's
// speed: no awakening, blessing, pet or set DST_SPEED. A server addition (patches/2026-12-19-run-speed.patch):
//
//   snapshot  SNAPSHOTTYPE_RUN_SPEED 0x9A24 (Source/_Network/MsgHdr.h), object the player, to the players around:
//             int GetSpeed( m_fSpeed ) x 1000000 (CUserMng::AddRunSpeed on each change; CUser::AddAddObj to a new viewer)
//
// Display only: the World moves each player by its own numbers.

import type { ArReader } from '../ar/ArReader';

/** The snapshot's type (`MsgHdr.h`). */
export const RunSpeedMessageType = { RUN_SPEED: 0x9a24 } as const;

export type RunSpeedMessage = {
  type: 'runSpeed';
  /** The player's run, as `CMover::GetSpeed` gives it (every DST_SPEED in it). */
  speed: number;
};

export function readRunSpeed(r: ArReader): RunSpeedMessage {
  return { type: 'runSpeed', speed: r.i32() / 1000000 };
}

export const RUN_SPEED_READERS: ReadonlyArray<[number, (r: ArReader) => RunSpeedMessage]> = [
  [RunSpeedMessageType.RUN_SPEED, readRunSpeed],
];
