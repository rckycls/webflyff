// 2026-11-25 (final review C1): a tower bot in world 1 walks into its world from where it stands, through the real
// controller (`BotController.step` -> `entryStep` -> `EntryWalk`): from where its town Blinkwing lands it (the walk's
// first point), or from the revival point further along it. The world here is a line of clear legs: a straight walk
// moves the bot only along a leg of the entry walk (either way) or a few metres; any other walk is blocked, as the
// walk from the landing straight to the revival point is in town. Made-up points, ~200 m apart as in the game.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Vec3 } from '@flyffweb/protocol';
import type { Region } from '../src/settings';
import { controllerRig } from './fakeBody';

const LANDING: Vec3 = [1200, 50, 1000];
const MID: Vec3 = [1100, 50, 1010];
const REVIVAL: Vec3 = [1000, 50, 1060];
const NPC: Vec3 = [1010, 50, 1040];
const WALK: Vec3[] = [LANDING, MID, REVIVAL, NPC];

const ground = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[2] - b[2]);
/** A straight walk from `a` to `b` is clear: along one leg of the walk (either way), or a short step. */
function clear(a: Vec3, b: Vec3): boolean {
  if (ground(a, b) <= 3) return true;
  for (let i = 1; i < WALK.length; i++) {
    const p = WALK[i - 1]!, q = WALK[i]!;
    const on = (x: Vec3, y: Vec3): boolean => ground(a, x) <= 3 && ground(b, y) <= 3;
    if (on(p, q) || on(q, p)) return true;
  }
  return false;
}

const region = { world: 23, homeItem: 4803, entry: { walk: WALK, towerFloor: 3 } } as unknown as Region;
const rig = (at: Vec3) => controllerRig({ at, worldId: 1, region, clear });

describe('BotController: the walk into a tower floor from world 1', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-25T08:00:00Z')); });
  afterEach(() => { vi.useRealTimers(); });

  it('a bot where its town Blinkwing lands walks in from there and sends its floor', () => {
    const c = rig(LANDING);
    // the bot stays in world 1 here: within the 30 s it waits for the teleport to take it
    c.run(25_000);
    expect(c.walks.slice(0, 3)).toEqual([MID.join(','), REVIVAL.join(','), NPC.join(',')]);
    expect(c.pos).toEqual(NPC);
    expect(c.floors).toEqual([3]);
  });

  it('a bot at the revival point walks on from there, not back to the landing first', () => {
    const c = rig(REVIVAL);
    c.run(25_000);
    expect(c.walks).not.toContain(LANDING.join(','));
    expect(c.walks[0]).toBe(NPC.join(','));
    expect(c.floors).toEqual([3]);
  });

  it('a bot where no walk gets it on tries 3 times, then waits 10 minutes (no walking meanwhile)', () => {
    const c = rig([1300, 50, 1300]);
    c.run(5 * 60_000);
    const walksThen = c.walks.length;
    expect(c.logs.filter((l) => l.includes('10 minutes'))).toHaveLength(1);
    c.run(4 * 60_000);
    expect(c.walks.length).toBe(walksThen);
    expect(c.floors).toEqual([]);
  });
});
