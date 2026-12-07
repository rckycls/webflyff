// custom (owner 2026-12-02): the daily dungeon's goal rules (world/dungeon/dungeonGoal.ts): the timer's text, the goal
// list's lines, the walls' distance and crossing, the own ground with the walls in it, and the barriers' curtain.

import { describe, expect, it } from 'vitest';
import type { DungeonWall, Vec3 } from '@flyffweb/protocol';
import {
  NO_GOAL, WALL_REACH, activeGoal, clearTimeText, clockText, elapsedSeconds, goalHeader, goalRows, goalStateOf, segmentsCross,
  timerText, wallBlocks, wallDistance, wallGround,
} from '../src/world/dungeon/dungeonGoal';
import type { DungeonGoalState } from '../src/world/dungeon/dungeonGoal';
import { BARRIER_HEIGHT, curtainShape } from '../src/world/dungeon/dungeonBarriers';
import { HAttr, collideMove, terrainGround } from '../src/world/sim/collision';

/** Wall 1 of Ivillis: x 1052, z 592 to 624 (a line along z). */
const WALL_1: DungeonWall = [1052, 592, 1052, 624];
/** Wall 6: a slanted one. */
const WALL_6: DungeonWall = [1298, 1010, 1345, 1050];

type Inside = Extract<DungeonGoalState, { inside: true }>;
const inside = (over: Partial<Inside> = {}): Inside => ({
  inside: true, worldId: 245, elapsed: 205, running: true, goal: 1, goals: 3, title: 'Kill the Mid-boss',
  lines: [{ monster: 861, killed: 2, total: 4 }, { monster: 1157, killed: 1, total: 1 }], walls: [WALL_1], dungeon: '', difficultyName: '',
  receivedAt: 10_000, ...over,
});

describe('the timer (custom, owner 2026-12-02)', () => {
  it('writes HH:MM:SS as V15 writes the Secret Room time', () => {
    expect(clockText(0)).toBe('00:00:00');
    expect(clockText(205)).toBe('00:03:25');
    expect(clockText(3 * 3600 + 7 * 60 + 9)).toBe('03:07:09');
    expect(clockText(200 * 3600)).toBe('99:00:00');
    expect(timerText(205)).toBe('Elapsed time 00:03:25');
    expect(clearTimeText(754)).toBe('Clear time 00:12:34');
  });

  it("ticks from the World's seconds while running, and stays frozen after the clear", () => {
    const goal = inside();
    expect(elapsedSeconds(goal, 10_000)).toBe(205);
    expect(elapsedSeconds(goal, 10_999)).toBe(205);
    expect(elapsedSeconds(goal, 12_500)).toBe(207);
    expect(elapsedSeconds(goal, 9_000)).toBe(205); // a clock behind the snapshot never counts down
    expect(elapsedSeconds(inside({ running: false, elapsed: 754 }), 99_000)).toBe(754);
  });

  it('applies only inside, in the run world', () => {
    expect(activeGoal(NO_GOAL, 245)).toBeNull();
    expect(activeGoal(inside(), 1)).toBeNull();
    expect(activeGoal(inside(), undefined)).toBeNull();
    expect(activeGoal(inside(), 245)?.title).toBe('Kill the Mid-boss');
  });

  it('a snapshot becomes the state, with the clock it came at', () => {
    expect(goalStateOf({ type: 'dungeonGoal', inside: false }, 5)).toEqual(NO_GOAL);
    const goal = inside();
    expect(goalStateOf({
      type: 'dungeonGoal', inside: true, worldId: goal.worldId, elapsed: goal.elapsed, running: goal.running, goal: goal.goal,
      goals: goal.goals, title: goal.title, lines: goal.lines, walls: goal.walls, dungeon: 'Dark Ivillis', difficultyName: 'Hard',
    }, 1234)).toEqual(inside({ receivedAt: 1234, dungeon: 'Dark Ivillis', difficultyName: 'Hard' }));
  });
});

describe('the goal list (custom, owner 2026-12-02)', () => {
  it("the header: the dungeon's name and the goal's number, or the name alone", () => {
    expect(goalHeader({ goal: 1, goals: 3 }, 'Ivillis Dungeon')).toBe('Ivillis Dungeon · Goal 1 of 3');
    expect(goalHeader({ goal: 2, goals: 3 }, undefined)).toBe('Dungeon · Goal 2 of 3');
    expect(goalHeader({ goal: 0, goals: 3 }, 'Ivillis Dungeon')).toBe('Ivillis Dungeon');
    expect(goalHeader({ goal: 0, goals: 0 }, '')).toBe('Dungeon');
  });

  it("2026-12-06: the World's dungeon and difficulty names first: \"Dark Ivillis · Hard · Goal 1 of 3\"", () => {
    expect(goalHeader({ goal: 1, goals: 3, dungeon: 'Dark Ivillis', difficultyName: 'Hard' }, 'Ivillis')).toBe('Dark Ivillis · Hard · Goal 1 of 3');
    expect(goalHeader({ goal: 1, goals: 3, dungeon: '', difficultyName: 'Easy' }, 'Ivillis')).toBe('Ivillis · Easy · Goal 1 of 3');
    expect(goalHeader({ goal: 0, goals: 3, dungeon: 'Dark Ivillis', difficultyName: '' }, 'Ivillis')).toBe('Dark Ivillis');
  });

  it('one row per monster kind, "Kill <name>" and killed/total, done when all are dead', () => {
    const names = (id: number) => (id === 861 ? 'Crasher' : null);
    expect(goalRows(inside(), names)).toEqual([
      { text: 'Kill Crasher', count: '2/4', done: false, monster: 861 },
      { text: 'Kill Monster #1157', count: '1/1', done: true, monster: 1157 },
    ]);
    // the World never says more than the total, but the list holds to it anyway
    expect(goalRows({ lines: [{ monster: 861, killed: 9, total: 4 }] }, names)[0]).toMatchObject({ count: '4/4', done: true });
    expect(goalRows({ lines: [] }, names)).toEqual([]);
  });
});

describe('the walls (custom, owner 2026-12-02)', () => {
  it("measures the distance to the wall's segment, its ends included", () => {
    expect(wallDistance(1052, 600, WALL_1)).toBe(0);
    expect(wallDistance(1050, 600, WALL_1)).toBe(2);
    expect(wallDistance(1052, 590, WALL_1)).toBe(2); // past the end: to the end
    expect(wallDistance(1055, 628, WALL_1)).toBe(5);
    expect(wallDistance(1298, 1010, WALL_6)).toBe(0);
  });

  it('segments cross, touching included', () => {
    expect(segmentsCross(1050, 600, 1054, 600, ...WALL_1)).toBe(true);
    expect(segmentsCross(1050, 600, 1051, 600, ...WALL_1)).toBe(false);
    expect(segmentsCross(1050, 600, 1052, 600, ...WALL_1)).toBe(true); // ends on the line
    expect(segmentsCross(1050, 590, 1054, 590, ...WALL_1)).toBe(false); // past the end
    expect(segmentsCross(1050, 592, 1054, 592, ...WALL_1)).toBe(true); // through the end point
    expect(segmentsCross(1052, 580, 1052, 590, ...WALL_1)).toBe(false); // on its line, short of it
  });

  it('the band of 1.5 blocks a mover coming from outside it, and any move over the line', () => {
    expect(WALL_REACH).toBe(1.5);
    expect(wallBlocks([WALL_1], [1049, 600], 1050.4, 600)).toBe(false); // 1.6 from the line
    expect(wallBlocks([WALL_1], [1049, 600], 1050.6, 600)).toBe(true); // 1.4: into the band
    expect(wallBlocks([WALL_1], [1049, 600], 1049, 601)).toBe(false); // along it, outside
    expect(wallBlocks([WALL_1], [1040, 600], 1060, 600)).toBe(true); // a blink over it
    expect(wallBlocks([WALL_1], [1049, 590.8], 1052, 590.8)).toBe(true); // into the band round its end
    expect(wallBlocks([WALL_1], [1049, 588], 1052, 588)).toBe(false); // past its end
    expect(wallBlocks([WALL_1, WALL_6], [1320, 1000], 1320, 1040)).toBe(true); // the slanted one
    expect(wallBlocks([], [1049, 600], 1052, 600)).toBe(false);
    // where the mover stands is unknown: the band itself
    expect(wallBlocks([WALL_1], null, 1051, 600)).toBe(true);
    expect(wallBlocks([WALL_1], null, 1049, 600)).toBe(false);
  });

  it('a mover already in the band (the walls came after it) walks out, and along, but never over the line', () => {
    expect(wallBlocks([WALL_1], [1051, 600], 1050.9, 600)).toBe(false); // away
    expect(wallBlocks([WALL_1], [1051, 600], 1051, 600.1)).toBe(false); // along
    expect(wallBlocks([WALL_1], [1051, 600], 1051.5, 600)).toBe(false); // nearer, not over
    expect(wallBlocks([WALL_1], [1051, 600], 1052.1, 600)).toBe(true); // over
    expect(wallBlocks([WALL_1], [1052, 600], 1051.9, 600)).toBe(false); // off the line itself
  });

  it('the own ground is NOMOVE where the walls block, the land as it was elsewhere', () => {
    let pos: Vec3 = [1049, 5, 600];
    let walls: readonly DungeonWall[] = [WALL_1];
    const base = terrainGround(() => 5, (x) => (x > 1100 ? HAttr.NOWALK : HAttr.NONE));
    const ground = wallGround(base, () => walls, () => pos);
    expect(ground.terrainHeight(1, 1)).toBe(5);
    expect(ground.landAttr(1050.6, 600)).toBe(HAttr.NOMOVE);
    expect(ground.landAttr(1049.5, 600)).toBe(HAttr.NONE);
    expect(ground.landAttr(1101, 600)).toBe(HAttr.NOWALK); // the land's own
    walls = [];
    expect(ground.landAttr(1050.6, 600)).toBe(HAttr.NONE);
    walls = [WALL_1];
    pos = [1051, 5, 600];
    expect(ground.landAttr(1050.6, 600)).toBe(HAttr.NONE); // in the band already: out is free
    // what the base learns later (the stage's world size) reads through
    (base as { extent?: readonly [number, number] }).extent = [512, 512];
    expect((ground as { extent?: readonly [number, number] }).extent).toEqual([512, 512]);
  });

  it("a walk toward the wall stops at its band, as the movers' collision stops at NOMOVE land", () => {
    const body: Vec3 = [1049, 5, 600];
    const ground = wallGround(terrainGround(() => 5), () => [WALL_1], () => body);
    for (let i = 0; i < 200; i++) {
      const pos: Vec3 = [body[0], body[1], body[2]];
      collideMove(pos, [0.05, 0, 0.01], ground);
      body[0] = pos[0];
      body[2] = pos[2];
    }
    expect(body[0]).toBeLessThan(1052 - WALL_REACH);
    expect(body[0]).toBeGreaterThan(1052 - WALL_REACH - 0.06);
    expect(body[2]).toBeGreaterThan(601.9); // it slides along the wall
  });
});

describe('the barriers (custom, owner 2026-12-02)', () => {
  it("stand on the land along the line, a flat top 8 over its lowest point, closed up where the rock rises over it", () => {
    // a passage 5 deep between rock 40 high at both ends
    const heightAt = (_x: number, z: number) => (z < 600 || z > 616 ? 40 : 5);
    const shape = curtainShape(WALL_1, heightAt)!;
    expect(shape.floor).toBe(5);
    expect(shape.length).toBe(32);
    expect(shape.samples).toHaveLength(65); // every half metre, both ends
    const top = 5 + BARRIER_HEIGHT;
    expect(shape.samples.every(([, , , t]) => t === top)).toBe(true);
    const middle = shape.samples[32]!;
    expect(middle[0]).toBe(1052);
    expect(middle[2]).toBe(608);
    expect(middle[1]).toBeCloseTo(4.7); // a little under the land
    expect(shape.samples[0]![1]).toBe(top); // under the rock: nothing
  });

  it('wait for the land: none while a sample of the line is not loaded', () => {
    expect(curtainShape(WALL_1, (_x, z) => (z > 620 ? null : 5))).toBeNull();
  });
});
