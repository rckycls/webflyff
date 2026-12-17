// custom (owner 2026-12-01): the daily dungeon's snapshots as the World's patch writes them, under the player's own id, in
// the order of the readers (`@flyffweb/protocol` world/dungeon.ts); 2026-12-02: and DUNGEON_GOAL (0x9A0B); 2026-12-06 (Dark
// Ivillis): the difficulties in the list, the ready check, the run and the goal, and DUNGEON_BOSS (0x9A0C); 2026-12-08: each
// difficulty's level and boss rates, the chest's upgrade and DUNGEON_LOOT (0x9A0E); VIP perks: the chest peek, the loot's VIP level;
// 2026-12-15: DUNGEON_GRADE (0x9A0F); 2026-12-16: DUNGEON_RANK (0x9A23).

import { ArWriter, DungeonMessageType } from '@flyffweb/protocol';
import type {
  ChestKind, DungeonChestItem, DungeonChestPeekState, DungeonChestResult, DungeonDifficulty, DungeonEntry, DungeonGoal, DungeonGrade, DungeonLoot,
  DungeonRankBoard, DungeonRankEntry, DungeonReadyMember,
} from '@flyffweb/protocol';
import type { ScriptMessage } from './world';

const KIND_BYTE: Record<ChestKind, number> = { bronze: 0, silver: 1, gold: 2, platinum: 3 };
const STATE_BYTE: Record<DungeonReadyMember['state'], number> = { waiting: 0, ready: 1, notReady: 2, cannot: 3 };

/** 2026-12-06: RunDungeon.lua's three (the World sends "Normal" x1 for a dungeon without any). */
/** 2026-12-08: levels 60 / 80 / 120. 2026-12-09: the bosses' HP per bar in 1 / 2 / 4 stacked bars, damage x1 / x2 / x4. */
export const DARK_IVILLIS_DIFFICULTIES: readonly DungeonDifficulty[] = Object.freeze([
  {
    name: 'Easy', hp: 100, damage: 100, exp: 100, bossDrops: 1, minLevel: 60,
    bossDamage: 100, midBossHp: 1_250_000, finalBossHp: 3_750_000, bossBars: 1,
  },
  {
    name: 'Medium', hp: 300, damage: 300, exp: 200, bossDrops: 1, minLevel: 80,
    bossDamage: 200, midBossHp: 2_500_000, finalBossHp: 7_500_000, bossBars: 2,
  },
  {
    name: 'Hard', hp: 800, damage: 800, exp: 400, bossDrops: 2, minLevel: 120,
    bossDamage: 400, midBossHp: 5_000_000, finalBossHp: 15_000_000, bossBars: 4,
  },
]);

type DifficultyExtra = 'minLevel' | 'bossDamage' | 'midBossHp' | 'finalBossHp' | 'bossBars';

/** A difficulty as a test writes it: 2026-12-08's level (absent: the dungeon's) and the boss fields (absent: 0) may be left out. */
export type DungeonDifficultyInput = Omit<DungeonDifficulty, DifficultyExtra> & Partial<Pick<DungeonDifficulty, DifficultyExtra>>;

/**
 * A list row as a test writes it: the difficulties may be left out (one "Normal" x1, as the World's default), and the
 * description (2026-12-07: '', none).
 */
export type DungeonEntryInput = Omit<DungeonEntry, 'difficulties' | 'description'> & {
  difficulties?: readonly DungeonDifficultyInput[];
  description?: string;
};

const NORMAL: readonly DungeonDifficultyInput[] = [{ name: 'Normal', hp: 100, damage: 100, exp: 100, bossDrops: 1 }];

export function writeDungeonList(objectId: number, dungeons: readonly DungeonEntryInput[], returnWorldId: number): ScriptMessage {
  const w = new ArWriter().u8(dungeons.length);
  for (const d of dungeons) {
    w.u32(d.worldId).string(d.name).u8(d.kind === 'weekly' ? 1 : 0).u16(d.minLevel).u16(d.maxLevel).u8(d.minPlayers)
      .u8(d.maxPlayers).u8(d.clearsPerReset).u8(d.myClears).u32(d.secondsToReset);
    const difficulties = d.difficulties ?? NORMAL;
    w.u8(difficulties.length);
    for (const k of difficulties) {
      w.string(k.name).u16(k.hp).u16(k.damage).u16(k.exp).u8(k.bossDrops)
        .u16(k.minLevel ?? d.minLevel).u16(k.bossDamage ?? 0)
        .u32(k.midBossHp ?? 0).u32(k.finalBossHp ?? 0).u8(k.bossBars ?? 0);
    }
    w.string(d.description ?? '');
  }
  w.u32(returnWorldId);
  return { objectId, type: DungeonMessageType.DUNGEON_LIST, fields: w.toBytes() };
}

/** `ready` null writes the closed form (open 0); 2026-12-06: `difficulty` 0 when left out. */
export function writeDungeonReady(
  objectId: number,
  ready: null | {
    worldId: number; leaderId: number; leaderName: string; secondsLeft: number; canEnter: boolean; members: readonly DungeonReadyMember[];
    difficulty?: number;
  },
): ScriptMessage {
  const w = new ArWriter();
  if (!ready) return { objectId, type: DungeonMessageType.DUNGEON_READY, fields: w.u8(0).toBytes() };
  w.u8(1).u32(ready.worldId).u32(ready.leaderId).string(ready.leaderName).u8(ready.secondsLeft).u8(ready.canEnter ? 1 : 0)
    .u8(ready.members.length);
  for (const m of ready.members) w.u32(m.playerId).string(m.name).u8(STATE_BYTE[m.state]).string(m.reason);
  w.u8(ready.difficulty ?? 0);
  return { objectId, type: DungeonMessageType.DUNGEON_READY, fields: w.toBytes() };
}

export function writeDungeonChestOffer(objectId: number, secondsLeft: number): ScriptMessage {
  return { objectId, type: DungeonMessageType.DUNGEON_CHEST, fields: new ArWriter().u8(0).u8(secondsLeft).toBytes() };
}

/** 2026-12-08: `upgrade` 0 when left out; VIP perks: `peek` (4 items) none when left out or empty. */
/** owner 2026-12-16, chest peek: phase 2, the peeks left and the chests looked into. */
export function writeDungeonChestPeek(objectId: number, state: DungeonChestPeekState): ScriptMessage {
  const w = new ArWriter().u8(2).u8(state.left).u8(state.chests.length);
  for (const c of state.chests) w.u8(c.slot).u8(['bronze', 'silver', 'gold', 'platinum'].indexOf(c.kind));
  return { objectId, type: DungeonMessageType.DUNGEON_CHEST, fields: w.toBytes() };
}

export function writeDungeonChestResult(
  objectId: number, result: Omit<DungeonChestResult, 'upgrade' | 'peek'> & { upgrade?: number; peek?: DungeonChestItem[] },
): ScriptMessage {
  const w = new ArWriter().u8(1).u8(result.picked);
  for (const k of result.kinds) w.u8(KIND_BYTE[k]);
  w.u32(result.itemId).u16(result.count).u8(result.mailed ? 1 : 0).u8(result.upgrade ?? 0);
  const peek = result.peek ?? [];
  w.u8(peek.length > 0 ? 1 : 0);
  for (const p of peek) w.u32(p.itemId).u16(p.count).u8(p.upgrade);
  return { objectId, type: DungeonMessageType.DUNGEON_CHEST, fields: w.toBytes() };
}

/** `scrollsLeft` null writes 255 (no limit); 2026-12-06: the difficulty 0 and "" when left out. */
export function writeDungeonRun(
  objectId: number,
  run: {
    inside: boolean; worldId: number; scrollsLeft: number | null; secondsToLeave: number; difficulty?: number; difficultyName?: string;
  },
): ScriptMessage {
  const w = new ArWriter().u8(run.inside ? 1 : 0).u32(run.worldId).u8(run.scrollsLeft === null ? 255 : run.scrollsLeft)
    .u16(run.secondsToLeave).u8(run.difficulty ?? 0).string(run.difficultyName ?? '');
  return { objectId, type: DungeonMessageType.DUNGEON_RUN, fields: w.toBytes() };
}

/** A goal as a test writes it: the dungeon's and the difficulty's names may be left out (""). */
export type DungeonGoalInput = Omit<DungeonGoal, 'dungeon' | 'difficultyName'> & { dungeon?: string; difficultyName?: string };

/** 2026-12-02: DUNGEON_GOAL; `goal` null writes the not-inside form (inside 0, nothing more). */
export function writeDungeonGoal(objectId: number, goal: DungeonGoalInput | null): ScriptMessage {
  const w = new ArWriter();
  if (!goal) return { objectId, type: DungeonMessageType.DUNGEON_GOAL, fields: w.u8(0).toBytes() };
  w.u8(1).u32(goal.worldId).u32(goal.elapsed).u8(goal.running ? 1 : 0).u8(goal.goal).u8(goal.goals).string(goal.title)
    .u8(goal.lines.length);
  for (const line of goal.lines) w.u32(line.monster).u16(line.killed).u16(line.total);
  w.u8(goal.walls.length);
  for (const [x1, z1, x2, z2] of goal.walls) w.f32(x1).f32(z1).f32(x2).f32(z2);
  w.string(goal.dungeon ?? '').string(goal.difficultyName ?? '');
  return { objectId, type: DungeonMessageType.DUNGEON_GOAL, fields: w.toBytes() };
}

/** 2026-12-06: DUNGEON_BOSS, a boss of the run appeared (its MoverProp id and name). */
export function writeDungeonBoss(objectId: number, monster: number, name: string): ScriptMessage {
  return { objectId, type: DungeonMessageType.DUNGEON_BOSS, fields: new ArWriter().u32(monster).string(name).toBytes() };
}

/** 2026-12-08: DUNGEON_LOOT, what a member of the clear got from a chest (`upgrade` and VIP perks' `vip` 0 when left out). */
export function writeDungeonLoot(
  objectId: number, loot: Omit<DungeonLoot, 'upgrade' | 'vip'> & { upgrade?: number; vip?: number },
): ScriptMessage {
  const w = new ArWriter().u32(loot.playerId).string(loot.name).u8(KIND_BYTE[loot.kind]).u32(loot.itemId).u16(loot.count)
    .u8(loot.upgrade ?? 0).u8(loot.vip ?? 0);
  return { objectId, type: DungeonMessageType.DUNGEON_LOOT, fields: w.toBytes() };
}

const GRADE_BYTE: Readonly<Record<DungeonGrade['grade'], number>> = { C: 0, B: 1, A: 2, S: 3, SS: 4, SSS: 5 };

/** 2026-12-15: DUNGEON_GRADE, the own player's grade of a cleared run, right before the chest offer. */
export function writeDungeonGrade(objectId: number, grade: DungeonGrade): ScriptMessage {
  const w = new ArWriter().u8(GRADE_BYTE[grade.grade]).u32(grade.seconds).u16(grade.deaths).u32(grade.worldId).string(grade.dungeon)
    .u8(grade.difficulty).string(grade.difficultyName).u8(grade.members.length);
  for (const member of grade.members) w.u32(member.playerId).string(member.name).u32(member.job).u16(member.level);
  return { objectId, type: DungeonMessageType.DUNGEON_GRADE, fields: w.toBytes() };
}

/** 2026-12-16: DUNGEON_RANK, a dungeon's and difficulty's best times; `mine` null writes has mine 0. */
export function writeDungeonRank(objectId: number, board: DungeonRankBoard): ScriptMessage {
  const w = new ArWriter().u32(board.worldId).u8(board.difficulty);
  const entry = (e: DungeonRankEntry) => {
    w.u32(e.rank).u32(e.playerId).string(e.name).u8(e.job).u16(e.level).u8(e.grade === null ? 255 : GRADE_BYTE[e.grade])
      .u32(e.seconds).u16(e.deaths);
  };
  w.u8(board.mine === null ? 0 : 1);
  if (board.mine !== null) entry(board.mine);
  w.u8(board.top.length);
  for (const e of board.top) entry(e);
  return { objectId, type: DungeonMessageType.DUNGEON_RANK, fields: w.toBytes() };
}
