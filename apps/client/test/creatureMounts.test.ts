// 2026-12-27 (custom): the six mounts from Sakura 2.0 (world/mount/creatureMounts.ts): each mounts by its own item's buff,
// runs as fast as a golden mount, and plays its own run at the speed of the feet.
import { describe, expect, it } from 'vitest';
import { MoverBuffs } from '../src/world/buffs';
import { BOARD_MOUNTS, GOLDEN_MOUNT_SPEED, boardMountOf } from '../src/world/mount/boardMounts';
import { CREATURE_MOUNTS, creatureMountOf } from '../src/world/mount/creatureMounts';
import { GROUND_MOUNT_ITEM, isGroundMounted, isRunning, mountItemOf, mountedSpeed, wolfTimeScale } from '../src/world/mount/groundMount';
import { ObjSta, ObjStaF } from '../src/world/sim/constants';
import { SAKURA_ITEMS } from '../../../tools/sakura_items';

describe('the animals to ride', () => {
  it('are the six mounts of the list the items are made from', () => {
    expect(CREATURE_MOUNTS.map(({ item, name, model }) => ({ item, name, model }))).toEqual(SAKURA_ITEMS
      .filter((i) => i.kind === 'mount').map(({ item, name, model }) => ({ item, name, model: model!.toLowerCase() })));
  });

  it('mount by their buff, as fast as a golden mount', () => {
    const golden = BOARD_MOUNTS.find((m) => m.speed === GOLDEN_MOUNT_SPEED)!.item;
    for (const { item } of CREATURE_MOUNTS) {
      const buffs = new MoverBuffs();
      buffs.add(0, item, 1, 999_999_999, 0);
      expect(mountItemOf(buffs)).toBe(item);
      expect(isGroundMounted({ buffs, hp: 100, act: { state: ObjSta.STAND, stateFlag: 0 } })).toBe(true);
      expect(boardMountOf(item)).toBeUndefined();
      expect(mountedSpeed(0.1, item)).toBe(mountedSpeed(0.1, golden));
      expect(mountedSpeed(0.1, item)).toBeGreaterThan(mountedSpeed(0.1, GROUND_MOUNT_ITEM));
    }
    expect(creatureMountOf(GROUND_MOUNT_ITEM)).toBeUndefined();
  });

  it('run forward, but not at the slow walk, stepping back or still', () => {
    expect(isRunning(ObjSta.FMOVE, 0)).toBe(true);
    expect(isRunning(ObjSta.FMOVE, ObjStaF.WALK)).toBe(false);
    expect(isRunning(ObjSta.BMOVE, 0)).toBe(false);
    expect(isRunning(ObjSta.STAND, 0)).toBe(false);
    expect(wolfTimeScale(0.2, ObjSta.FMOVE, 0, 1, 0.2)).toBeCloseTo(1, 6);
    expect(wolfTimeScale(0.4, ObjSta.FMOVE, 0, 1, 0.2)).toBeCloseTo(2, 6);
  });
});
