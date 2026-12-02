// custom (owner 2026-12-01): the daily dungeon's snapshots as the World's patch writes them, under the player's own id, in
// the order of the readers (`@flyffweb/protocol` world/dungeon.ts); 2026-12-02: and DUNGEON_GOAL (0x9A0B).

import { ArWriter, DungeonMessageType } from '@flyffweb/protocol';
import type { ChestKind, DungeonChestResult, DungeonEntry, DungeonGoal, DungeonReadyMember } from '@flyffweb/protocol';
import type { ScriptMessage } from './world';

const KIND_BYTE: Record<ChestKind, number> = { bronze: 0, silver: 1, gold: 2, platinum: 3 };
const STATE_BYTE: Record<DungeonReadyMember['state'], number> = { waiting: 0, ready: 1, notReady: 2, cannot: 3 };

export function writeDungeonList(objectId: number, dungeons: readonly DungeonEntry[], returnWorldId: number): ScriptMessage {
  const w = new ArWriter().u8(dungeons.length);
  for (const d of dungeons) {
    w.u32(d.worldId).string(d.name).u8(d.kind === 'weekly' ? 1 : 0).u16(d.minLevel).u16(d.maxLevel).u8(d.minPlayers)
      .u8(d.maxPlayers).u8(d.clearsPerReset).u8(d.myClears).u32(d.secondsToReset);
  }
  w.u32(returnWorldId);
  return { objectId, type: DungeonMessageType.DUNGEON_LIST, fields: w.toBytes() };
}

/** `ready` null writes the closed form (open 0). */
export function writeDungeonReady(
  objectId: number,
  ready: null | {
    worldId: number; leaderId: number; leaderName: string; secondsLeft: number; canEnter: boolean; members: readonly DungeonReadyMember[];
  },
): ScriptMessage {
  const w = new ArWriter();
  if (!ready) return { objectId, type: DungeonMessageType.DUNGEON_READY, fields: w.u8(0).toBytes() };
  w.u8(1).u32(ready.worldId).u32(ready.leaderId).string(ready.leaderName).u8(ready.secondsLeft).u8(ready.canEnter ? 1 : 0)
    .u8(ready.members.length);
  for (const m of ready.members) w.u32(m.playerId).string(m.name).u8(STATE_BYTE[m.state]).string(m.reason);
  return { objectId, type: DungeonMessageType.DUNGEON_READY, fields: w.toBytes() };
}

export function writeDungeonChestOffer(objectId: number, secondsLeft: number): ScriptMessage {
  return { objectId, type: DungeonMessageType.DUNGEON_CHEST, fields: new ArWriter().u8(0).u8(secondsLeft).toBytes() };
}

export function writeDungeonChestResult(objectId: number, result: DungeonChestResult): ScriptMessage {
  const w = new ArWriter().u8(1).u8(result.picked);
  for (const k of result.kinds) w.u8(KIND_BYTE[k]);
  w.u32(result.itemId).u16(result.count).u8(result.mailed ? 1 : 0);
  return { objectId, type: DungeonMessageType.DUNGEON_CHEST, fields: w.toBytes() };
}

/** `scrollsLeft` null writes 255 (no limit). */
export function writeDungeonRun(
  objectId: number,
  run: { inside: boolean; worldId: number; scrollsLeft: number | null; secondsToLeave: number },
): ScriptMessage {
  const w = new ArWriter().u8(run.inside ? 1 : 0).u32(run.worldId).u8(run.scrollsLeft === null ? 255 : run.scrollsLeft).u16(run.secondsToLeave);
  return { objectId, type: DungeonMessageType.DUNGEON_RUN, fields: w.toBytes() };
}

/** 2026-12-02: DUNGEON_GOAL; `goal` null writes the not-inside form (inside 0, nothing more). */
export function writeDungeonGoal(objectId: number, goal: DungeonGoal | null): ScriptMessage {
  const w = new ArWriter();
  if (!goal) return { objectId, type: DungeonMessageType.DUNGEON_GOAL, fields: w.u8(0).toBytes() };
  w.u8(1).u32(goal.worldId).u32(goal.elapsed).u8(goal.running ? 1 : 0).u8(goal.goal).u8(goal.goals).string(goal.title)
    .u8(goal.lines.length);
  for (const line of goal.lines) w.u32(line.monster).u16(line.killed).u16(line.total);
  w.u8(goal.walls.length);
  for (const [x1, z1, x2, z2] of goal.walls) w.f32(x1).f32(z1).f32(x2).f32(z2);
  return { objectId, type: DungeonMessageType.DUNGEON_GOAL, fields: w.toBytes() };
}
