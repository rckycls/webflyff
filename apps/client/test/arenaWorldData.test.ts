// custom (owner 2026-12-23): Arena 6v6's world in the game data (world/arena/arenaWorldData.ts). The converted world list
// comes from the client's own World.inc, which has no world 249: the client said the map was not available.
import { describe, expect, it } from 'vitest';
import type { GameData } from '../src/world/gameData';
import { ARENA_6V6_FOLDER, withArenaWorld } from '../src/world/arena/arenaWorldData';

const data = (worlds: [number, string][] = [[1, 'wdmadrigal']]): GameData =>
  ({ worlds: new Map(worlds), noFlyWorlds: new Set([202]) }) as unknown as GameData;
const converted = (key: string): boolean => key === `worlds/${ARENA_6V6_FOLDER}/manifest.json`;

describe('Arena 6v6 game data', () => {
  it('world 249 is the arena map once it is converted; until then it is unmapped, so the screen says so', () => {
    expect(withArenaWorld(data(), converted).worlds.get(249)).toBe('wdarena6v6');
    expect(withArenaWorld(data()).worlds.has(249)).toBe(false);
  });

  it('a world list that has it keeps its own', () => {
    expect(withArenaWorld(data([[249, 'other']]), converted).worlds.get(249)).toBe('other');
  });

  it('nobody flies there (WdArena6v6.wld: fly 0)', () => {
    const { noFlyWorlds } = withArenaWorld(data(), converted);
    expect([noFlyWorlds.has(202), noFlyWorlds.has(249)]).toEqual([true, true]);
  });
});
