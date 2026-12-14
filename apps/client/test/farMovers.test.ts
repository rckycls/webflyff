import { describe, expect, it } from 'vitest';
import { ServerClock } from '../src/net/serverClock';
import { terrainGround } from '../src/world/sim/collision';
import { ObjSta } from '../src/world/sim/constants';
import { FULL_STEP_RANGE_M, needsFullStep } from '../src/world/sim/farMovers';
import { WorldState } from '../src/world/WorldState';
import type { Mover } from '../src/world/WorldState';
import { addedNpc, addedPlayer, gameDataOf, moverFrom, webMoverOf } from './helpers/movers';

const AII_MONSTER = 2;
const data = gameDataOf({ movers: new Map([[20, webMoverOf({ index: 20, name: 'Aibatt', speed: 0.2, ai: AII_MONSTER })]]) });

describe('the movers the frame does not draw (2026-12-12, lag batch 1)', () => {
  it('are stepped the cheap way, but a near monster, a fighter and a walker without a destination in full', () => {
    const player = moverFrom(addedPlayer(2, {}, { pos: [500, 0, 500] }));
    expect(needsFullStep(player, [100, 0, 100])).toBe(false);
    player.act.state |= ObjSta.FMOVE; // walking by its state: only its own steps move it
    expect(needsFullStep(player, [100, 0, 100])).toBe(true);
    const monster = moverFrom(addedNpc(1, 20, {}, { pos: [100 + FULL_STEP_RANGE_M, 0, 100] }), data);
    expect(monster.kind).toBe('monster');
    expect(needsFullStep(monster, [100, 0, 100])).toBe(true);
    expect(needsFullStep(monster, [99, 0, 100])).toBe(false);
    monster.act.state |= ObjSta.ATK1;
    expect(needsFullStep(monster, [0, 0, 0])).toBe(true);
  });

  it('a settled one is at its destination at once, and a pet of the screen\'s world is as before', () => {
    const world = new WorldState(gameDataOf(), new ServerClock(() => 0), terrainGround(() => 0));
    world.apply(2, { type: 'addMover', mover: addedPlayer(2) });
    world.stepsOthers = (m: Mover) => m.objectId !== 2;
    world.settlesOthers = true;
    world.apply(2, { type: 'destPos', pos: [130, 0, 140], forward: true });
    world.step();
    const mover = world.movers.get(2)!;
    expect(mover.act.body.pos).toEqual([130, 0, 140]);
    expect(mover.dest?.pos ?? null).toBeNull();
    expect(mover.act.state & ObjSta.MOVE_ALL).toBe(ObjSta.STAND);
  });
});
