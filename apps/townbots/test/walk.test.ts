// A bot's walk with the client's own rules (2026-11-24, the first live run: bots that never got going, "no walk
// target" in their stuck lines): a walk like a tap on the ground ends where it meets something or starts to fall
// (`m_nCorr` -1, OnActCollision / OnActDrop); the World walks a player on there. A bot's walk goes on, as the World's.
import { describe, expect, it } from 'vitest';
import type { AddedMover, Vec3 } from '@flyffweb/protocol';
import { ServerClock } from '@flyffweb/client/src/net/serverClock';
import { OwnState } from '@flyffweb/client/src/world/OwnState';
import { OwnMover } from '@flyffweb/client/src/world/ownMover';
import { terrainGround } from '@flyffweb/client/src/world/sim/collision';
import { ObjSta } from '@flyffweb/client/src/world/sim/constants';
import { WorldState } from '@flyffweb/client/src/world/WorldState';
import { webMoverOf } from '../../client/test/helpers/movers';
import { MERCENARY, OWN_ID, STARTER_EQUIPMENT, VAGRANT, ownAdded, ownGameData } from '../../client/test/helpers/ownState';
import { botWalkTo } from '../src/body';

const STAND = { forward: 0, turn: 0, run: false };
const AT: Vec3 = [100, 0, 100];

/** The own character at `AT` on ground that drops 3 m past x 103, its own mover, and the walk east 10 m. */
function walkEast(walk: (mover: OwnMover, self: ReturnType<WorldState['self']> & object, to: Vec3) => void): number {
  const data = ownGameData({ jobs: [VAGRANT, MERCENARY], movers: new Map([[11, webMoverOf({ index: 11, name: 'Male', speed: 0.1, ai: 1 })]]) });
  const added: AddedMover = { ...ownAdded(1), pos: AT, angle: 90, state: ObjSta.STAND };
  const time = { now: 1000 };
  const clock = new ServerClock(() => time.now);
  clock.start(1000, 1_000_000_000_000n);
  const world = new WorldState(data, clock, terrainGround((x) => (x < 103 ? 0 : -3)), new OwnState(data, added, STARTER_EQUIPMENT));
  world.apply(OWN_ID, { type: 'addMover', mover: added }, true);
  const mover = new OwnMover({ sendMoved: () => {}, sendBehavior: () => {}, sendDestPos: () => {}, sendCorr: () => {} } as never, clock, { show: () => {} });
  const self = world.self()!;
  walk(mover, self, [AT[0] + 10, 0, AT[2]]);
  for (let i = 0; i < 300; i++) {
    mover.control(self, STAND, null);
    world.step();
    mover.corrected(self);
  }
  return self.act.body.pos[0] - AT[0];
}

describe('botWalkTo', () => {
  it('a tap on the ground stops where the ground drops (the client rule the bots walked by)', () => {
    expect(walkEast((mover, self, to) => mover.walkTo(self, to, true))).toBeLessThan(6);
  });

  it("a bot's walk goes on over the drop to its point, as the World walks it", () => {
    expect(walkEast((mover, self, to) => botWalkTo(mover, self, to))).toBeGreaterThan(8.5);
  });
});
